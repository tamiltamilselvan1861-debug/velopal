import { APP_CONFIG } from '../config/appConfig';
import type { PaymentProviderType } from '../types/velopal';
import { buildUpiDeepLink, validateUtrNumber } from '../utils/velopalLogic';

export interface PaymentIntentRequest {
  bookingId: string;
  amount: number;
  customerName: string;
  description: string;
  upiIdOverride?: string;
  payeeNameOverride?: string;
}

export interface PaymentIntentResult {
  provider: PaymentProviderType;
  bookingId: string;
  amount: number;
  upiDeepLink: string;
  upiId: string;
  instructions: string;
}

export interface PaymentConfirmationResult {
  accepted: boolean;
  reference: string;
  status: 'submitted' | 'confirmed' | 'rejected';
  error?: string;
}

/**
 * Payment abstraction so Razorpay (or Stripe/Cashfree) can replace manual UPI without changing UI flows.
 */
export interface PaymentProvider {
  readonly id: PaymentProviderType;
  readonly label: string;
  createPaymentIntent(request: PaymentIntentRequest): Promise<PaymentIntentResult>;
  submitReference(bookingId: string, reference: string): Promise<PaymentConfirmationResult>;
}

export class ManualUpiPaymentProvider implements PaymentProvider {
  readonly id: PaymentProviderType = 'upi_manual';
  readonly label = 'UPI Direct (0% gateway fee)';

  async createPaymentIntent(request: PaymentIntentRequest): Promise<PaymentIntentResult> {
    const activeUpiId = request.upiIdOverride?.trim() || APP_CONFIG.upi.id;
    const activePayee = request.payeeNameOverride?.trim() || APP_CONFIG.upi.payeeName;
    const upiDeepLink = buildUpiDeepLink({
      upiId: activeUpiId,
      payeeName: activePayee,
      amount: request.amount,
      bookingId: request.bookingId,
      currency: APP_CONFIG.upi.currency,
    });
    return {
      provider: this.id,
      bookingId: request.bookingId,
      amount: request.amount,
      upiDeepLink,
      upiId: activeUpiId,
      instructions:
        'Scan the QR code or tap "Open UPI App". After paying, submit your 12-digit UTR number and/or upload a payment screenshot.',
    };
  }

  async submitReference(_bookingId: string, reference: string): Promise<PaymentConfirmationResult> {
    const check = validateUtrNumber(reference);
    if (!check.valid) {
      return {
        accepted: false,
        reference: check.normalized,
        status: 'rejected',
        error: check.error,
      };
    }
    return {
      accepted: true,
      reference: check.normalized,
      status: 'submitted',
    };
  }
}

export class RazorpayPaymentProvider implements PaymentProvider {
  readonly id: PaymentProviderType = 'razorpay';
  readonly label = 'Razorpay (Paytm UPI & Wallet)';

  async createPaymentIntent(request: PaymentIntentRequest): Promise<PaymentIntentResult> {
    const fallback = new ManualUpiPaymentProvider();
    return fallback.createPaymentIntent(request);
  }

  async submitReference(bookingId: string, reference: string): Promise<PaymentConfirmationResult> {
    const fallback = new ManualUpiPaymentProvider();
    return fallback.submitReference(bookingId, reference);
  }
}

export function getPaymentProvider(provider: PaymentProviderType = APP_CONFIG.activePaymentProvider): PaymentProvider {
  if (provider === 'razorpay') return new RazorpayPaymentProvider();
  return new ManualUpiPaymentProvider();
}
