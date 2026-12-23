import { auth } from './firebase';

const RAZORPAY_SCRIPT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayFailureResponse {
  error?: {
    code?: string;
    description?: string;
    reason?: string;
  };
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: 'payment.failed', handler: (resp: RazorpayFailureResponse) => void) => void;
}

interface RazorpayWindow extends Window {
  Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckoutInstance;
}

export interface RazorpayPayParams {
  bookingId: string;
  amountInr: number;
  description: string;
  prefill: {
    name?: string;
    email?: string;
    contact?: string;
  };
}

export type RazorpayPayResult =
  | { status: 'success'; orderId: string; paymentId: string }
  | { status: 'dismissed'; error: string }
  | { status: 'failed'; error: string; notConfigured?: boolean };

let scriptLoadPromise: Promise<boolean> | null = null;

/**
 * Dynamically loads the official Razorpay Checkout SDK once per page load.
 */
export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if ((window as RazorpayWindow).Razorpay) return Promise.resolve(true);
  if (scriptLoadPromise) return scriptLoadPromise;

  scriptLoadPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_SCRIPT_SRC}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean((window as RazorpayWindow).Razorpay)));
      existing.addEventListener('error', () => {
        scriptLoadPromise = null;
        resolve(false);
      });
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve(Boolean((window as RazorpayWindow).Razorpay));
    script.onerror = () => {
      scriptLoadPromise = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });

  return scriptLoadPromise;
}

async function getBearerHeader(): Promise<string> {
  const user = auth.currentUser;
  if (!user || user.isAnonymous) {
    throw new Error('You are not signed in');
  }
  const token = await user.getIdToken();
  return `Bearer ${token}`;
}

/**
 * Complete Razorpay Checkout flow with Paytm (UPI & Paytm Wallet) prioritized at the top:
 * 1. Load checkout.js SDK
 * 2. Call POST /create-order to get server-generated orderId + public keyId
 * 3. Open Razorpay Checkout modal with Paytm display block prioritized
 * 4. Verify signature via POST /verify-payment (HMAC-SHA256 on server)
 */
export async function launchRazorpayCheckout(
  params: RazorpayPayParams
): Promise<RazorpayPayResult> {
  let authorization: string;
  try {
    authorization = await getBearerHeader();
  } catch (err) {
    return {
      status: 'failed',
      error: err instanceof Error ? err.message : 'You are not signed in',
    };
  }

  // 1. Create Razorpay Order on backend (converts INR to paise securely on server)
  let orderData: {
    ok?: boolean;
    keyId?: string;
    orderId?: string;
    amount?: number;
    currency?: string;
    code?: string;
    error?: string;
  };
  try {
    const res = await fetch('/create-order', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authorization,
      },
      body: JSON.stringify({
        amount: params.amountInr,
        bookingId: params.bookingId,
        currency: 'INR',
      }),
    });
    orderData = (await res.json()) as typeof orderData;
    if (!res.ok || !orderData.ok || !orderData.orderId || !orderData.keyId) {
      return {
        status: 'failed',
        notConfigured: orderData.code === 'RAZORPAY_NOT_CONFIGURED',
        error: orderData.error || 'Could not start Razorpay checkout.',
      };
    }
  } catch {
    return {
      status: 'failed',
      error: 'Could not reach payment server. Check your internet and try again.',
    };
  }

  // 2. Load Razorpay Checkout script
  const loaded = await loadRazorpayScript();
  const RazorpayCtor = (window as RazorpayWindow).Razorpay;
  if (!loaded || !RazorpayCtor) {
    return {
      status: 'failed',
      error: 'Could not load Razorpay Checkout SDK. Check your connection and try again.',
    };
  }

  // 3. Open Checkout modal prioritizing Paytm (UPI & Paytm Wallet) at the top
  return new Promise<RazorpayPayResult>((resolve) => {
    let settled = false;
    const finish = (result: RazorpayPayResult) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };

    const options: Record<string, unknown> = {
      key: orderData.keyId,
      amount: orderData.amount,
      currency: orderData.currency || 'INR',
      order_id: orderData.orderId,
      name: 'VeloPal',
      description: params.description.slice(0, 200),
      prefill: {
        name: params.prefill.name || '',
        email: params.prefill.email || '',
        contact: params.prefill.contact || '',
      },
      method: {
        upi: true,
        wallet: true,
        card: true,
        netbanking: true,
      },
      config: {
        display: {
          blocks: {
            paytm_priority: {
              name: 'Pay with Paytm (Preferred)',
              instruments: [
                { method: 'upi', apps: ['paytm'] },
                { method: 'wallet', wallets: ['paytm'] },
              ],
            },
            other_methods: {
              name: 'Other Payment Methods',
              instruments: [
                { method: 'upi' },
                { method: 'wallet' },
                { method: 'card' },
                { method: 'netbanking' },
              ],
            },
          },
          sequence: ['block.paytm_priority', 'block.other_methods'],
          preferences: {
            show_default_blocks: false,
          },
        },
      },
      notes: {
        bookingId: params.bookingId,
      },
      theme: {
        color: '#7C5CFF',
      },
      modal: {
        ondismiss: () => {
          finish({
            status: 'dismissed',
            error: 'Payment popup was closed before completing payment.',
          });
        },
      },
      handler: async (response: RazorpaySuccessResponse) => {
        // 4. Verify signature on backend using HMAC-SHA256
        try {
          const freshAuth = await getBearerHeader();
          const verifyRes = await fetch('/verify-payment', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: freshAuth,
            },
            body: JSON.stringify({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              bookingId: params.bookingId,
            }),
          });
          const verifyData = (await verifyRes.json()) as {
            ok?: boolean;
            verified?: boolean;
            orderId?: string;
            paymentId?: string;
            error?: string;
          };
          if (verifyRes.ok && verifyData.ok && verifyData.verified) {
            finish({
              status: 'success',
              orderId: verifyData.orderId || response.razorpay_order_id,
              paymentId: verifyData.paymentId || response.razorpay_payment_id,
            });
          } else {
            finish({
              status: 'failed',
              error: verifyData.error || 'Payment verification failed. Contact support with your payment ID.',
            });
          }
        } catch {
          finish({
            status: 'failed',
            error: 'Payment could not be verified due to a network error. Please contact support.',
          });
        }
      },
    };

    try {
      const rzp = new RazorpayCtor(options);
      rzp.on('payment.failed', (resp: RazorpayFailureResponse) => {
        finish({
          status: 'failed',
          error:
            resp?.error?.description ||
            resp?.error?.reason ||
            'Payment failed in Razorpay Checkout.',
        });
      });
      rzp.open();
    } catch (err) {
      finish({
        status: 'failed',
        error: err instanceof Error ? err.message : 'Could not open Razorpay Checkout.',
      });
    }
  });
}
