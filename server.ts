import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import Razorpay from 'razorpay';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Read Razorpay credentials strictly from server-side environment variables.
// Never hardcode key secrets in source files or expose RAZORPAY_KEY_SECRET to clients.
function getRazorpayCredentials(): { keyId: string; keySecret: string } | null {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) return null;
  if (/^(your_|my_|placeholder|replace_)/i.test(keyId)) return null;
  if (/^(your_|my_|placeholder|replace_)/i.test(keySecret)) return null;
  return { keyId, keySecret };
}

function getFirebaseWebApiKey(): string {
  if (process.env.FIREBASE_API_KEY?.trim()) {
    return process.env.FIREBASE_API_KEY.trim();
  }
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as { apiKey?: string };
    return (parsed.apiKey || '').trim();
  } catch {
    return '';
  }
}

interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

/**
 * Verifies the caller's Firebase Auth ID token via Firebase Identity Toolkit REST API.
 * Works on any Firebase project without requiring IAM / service account credentials.
 */
async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = match?.[1]?.trim();

  if (!idToken) {
    res.status(401).json({ ok: false, error: 'You are not signed in.' });
    return;
  }

  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) {
    res.status(500).json({ ok: false, error: 'Authentication verification is not configured.' });
    return;
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!lookupRes.ok) {
      res.status(401).json({ ok: false, error: 'Your session expired, please sign in again.' });
      return;
    }

    const data = (await lookupRes.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        providerUserInfo?: Array<{ providerId?: string }>;
        disabled?: boolean;
      }>;
    };

    const user = data.users?.[0];
    if (!user?.localId || user.disabled) {
      res.status(401).json({ ok: false, error: 'Your session expired, please sign in again.' });
      return;
    }

    const providers = user.providerUserInfo?.map((p) => p.providerId || '') || [];
    const isGoogle = providers.includes('google.com');
    if (providers.length === 0 && !user.email) {
      res.status(401).json({ ok: false, error: 'Anonymous users cannot create payments.' });
      return;
    }

    // Google accounts are treated as verified; email/password requires emailVerified === true.
    if (!isGoogle && !user.emailVerified) {
      res.status(403).json({ ok: false, error: 'Your email is not verified yet.' });
      return;
    }

    req.authUser = {
      uid: user.localId,
      email: user.email || '',
      emailVerified: Boolean(user.emailVerified || isGoogle),
    };
    next();
  } catch {
    res.status(502).json({ ok: false, error: 'Could not verify session. Please try again.' });
  }
}

function isSafeId(value: unknown, maxLen = 128): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= maxLen &&
    /^[a-zA-Z0-9_-]+$/.test(value)
  );
}

/**
 * POST /create-order (and alias /api/create-order)
 * Body: { amount: number (INR), bookingId?: string, currency?: 'INR' }
 * Converts INR to paise and creates a Razorpay Order using the official Razorpay SDK.
 */
async function handleCreateOrder(req: AuthenticatedRequest, res: Response): Promise<void> {
  const creds = getRazorpayCredentials();
  if (!creds) {
    res.status(503).json({
      ok: false,
      code: 'RAZORPAY_NOT_CONFIGURED',
      error:
        'Razorpay is not configured on the server yet. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings → Secrets (or .env) and restart.',
    });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const rawAmount = Number(body.amount);
  const currency = typeof body.currency === 'string' ? body.currency.toUpperCase() : 'INR';
  const bookingId = body.bookingId !== undefined ? body.bookingId : '';

  if (!Number.isFinite(rawAmount) || rawAmount < 1 || rawAmount > 500000) {
    res.status(400).json({
      ok: false,
      error: 'Amount must be a valid number between ₹1 and ₹5,00,000.',
    });
    return;
  }

  if (currency !== 'INR') {
    res.status(400).json({ ok: false, error: 'Only INR currency is supported.' });
    return;
  }

  if (bookingId !== '' && !isSafeId(bookingId, 128)) {
    res.status(400).json({ ok: false, error: 'Invalid booking reference.' });
    return;
  }

  // Convert INR rupees to integer paise (₹1 = 100 paise)
  const amountPaise = Math.round(rawAmount * 100);
  const receipt = (
    bookingId ? `vp_${bookingId.slice(0, 32)}` : `vp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`
  ).slice(0, 40);

  try {
    const razorpay = new Razorpay({
      key_id: creds.keyId,
      key_secret: creds.keySecret,
    });

    const order = await razorpay.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt,
      notes: {
        bookingId: typeof bookingId === 'string' ? bookingId : '',
        customerUid: req.authUser?.uid || '',
        preferredOption: 'paytm_upi_wallet',
      },
    });

    res.status(200).json({
      ok: true,
      keyId: creds.keyId,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
    });
  } catch (err) {
    console.error('Razorpay create-order error:', err instanceof Error ? err.message : String(err));
    res.status(502).json({
      ok: false,
      error: 'Could not create Razorpay order. Check your Test Mode keys and try again.',
    });
  }
}

/**
 * POST /verify-payment (and alias /api/verify-payment)
 * Body: { razorpay_order_id, razorpay_payment_id, razorpay_signature }
 * Verifies the payment signature using HMAC-SHA256 with constant-time comparison.
 */
async function handleVerifyPayment(req: AuthenticatedRequest, res: Response): Promise<void> {
  const creds = getRazorpayCredentials();
  if (!creds) {
    res.status(503).json({
      ok: false,
      verified: false,
      code: 'RAZORPAY_NOT_CONFIGURED',
      error: 'Razorpay is not configured on the server yet.',
    });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const orderId = body.razorpay_order_id;
  const paymentId = body.razorpay_payment_id;
  const signature = body.razorpay_signature;

  if (!isSafeId(orderId, 128) || !isSafeId(paymentId, 128)) {
    res.status(400).json({
      ok: false,
      verified: false,
      error: 'Missing or invalid Razorpay order/payment ID.',
    });
    return;
  }

  if (typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature.trim())) {
    res.status(400).json({
      ok: false,
      verified: false,
      error: 'Invalid payment signature format.',
    });
    return;
  }

  // Compute expected HMAC-SHA256 over "<order_id>|<payment_id>" using RAZORPAY_KEY_SECRET
  const expectedHex = crypto
    .createHmac('sha256', creds.keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const receivedBuf = Buffer.from(signature.trim(), 'hex');

  const isValid =
    expectedBuf.length === receivedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, receivedBuf);

  if (!isValid) {
    res.status(400).json({
      ok: false,
      verified: false,
      error: 'Payment signature verification failed.',
    });
    return;
  }

  res.status(200).json({
    ok: true,
    verified: true,
    orderId,
    paymentId,
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  // Lightweight capability check (never exposes any secret or key value)
  app.get('/api/payment-config', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      razorpayConfigured: Boolean(getRazorpayCredentials()),
    });
  });

  // Payment endpoints (mounted at both root paths requested and /api/* aliases)
  app.post('/create-order', requireFirebaseAuth, handleCreateOrder);
  app.post('/api/create-order', requireFirebaseAuth, handleCreateOrder);
  app.post('/verify-payment', requireFirebaseAuth, handleVerifyPayment);
  app.post('/api/verify-payment', requireFirebaseAuth, handleVerifyPayment);

  if (!isProduction) {
    // Mount Vite dev middleware for seamless HMR-disabled preview on port 3000
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ ok: false, error: 'Endpoint not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VeloPal server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
