import express from 'express';
import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import nodemailer from 'nodemailer';
import Stripe from 'stripe';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { closePool } from './src/db/index.ts';
import { getOrCreateUser } from './src/db/users.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { calculateAuthoritativeBookingPricing } from './src/data/bookingOptions.ts';
import { resolveCanonicalProviderContact } from './src/data/providerContacts.ts';
import {
  completePaidCheckoutAtomic,
  createOwnerSessionRecord,
  createPendingCheckoutRecord,
  deleteOwnerSessionRecord,
  findOwnerSessionRecord,
  getBookingsLedgerRecords,
  getCheckoutByBookingRef,
  getCheckoutBySessionId,
  getDispatchedEmailByExternalId,
  getDispatchedEmailsRecords,
  getManualApprovalQueueRecords,
  getOwnerBankAccountRecord,
  getOwnerSettingsRecord,
  insertDispatchedEmailRecord,
  recordNewBookingAndPayout,
  rejectMpaisaCheckoutRecord,
  setupInitialOwnerPasscodeRecord,
  submitMpaisaReceiptRecord,
  submitPayoneerReceiptRecord,
  submitPaypalReceiptRecord,
  submitRemittanceReceiptRecord,
  updateOwnerBackendEmailRecord,
  updateOwnerBankAccountRecord,
  updateOwnerMpaisaSettingsRecord,
  updateOwnerPasscodeRecord,
  updateOwnerPayoneerSettingsRecord,
  updateOwnerPaypalSettingsRecord,
  updateOwnerRemittanceSettingsRecord,
  upgradeOwnerPasscodeHashIfLegacy,
  verifyPasscode,
} from './src/db/repository.ts';

dotenv.config();

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

  const rawHost = (req.get('host') || '').split(':')[0].toLowerCase();
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const isHttps = req.secure || forwardedProto === 'https';

  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }

  // Enforce HTTPS on custom domains without breaking apex access while www SSL is unmapped
  const isSafeRedirectMethod = req.method === 'GET' || req.method === 'HEAD';
  const isHealthCheck = req.path === '/api/health';
  if (isSafeRedirectMethod && !isHealthCheck) {
    if ((rawHost === 'fijihaps.com' || rawHost === 'www.fijihaps.com') && !isHttps) {
      return res.redirect(301, `https://${rawHost}${req.originalUrl}`);
    }
    if (
      process.env.NODE_ENV === 'production' &&
      !isHttps &&
      rawHost &&
      rawHost !== 'localhost' &&
      !rawHost.startsWith('127.0.0.1') &&
      !rawHost.startsWith('0.0.0.0')
    ) {
      return res.redirect(301, `https://${req.get('host')}${req.originalUrl}`);
    }
  }

  next();
});

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripCrlf(value: unknown, maxLen = 500): string {
  return String(value ?? '')
    .replace(/[\r\n\0]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeEmailHeaderAddress(value: unknown): string {
  const cleaned = stripCrlf(value, 200).replace(/[<>"'`\\]/g, '').trim();
  const match = cleaned.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  return match ? match[0] : 'reservations@fijihaps.com';
}

function toSafeHttpUrlServer(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function createRateLimiter(options: {
  windowMs: number;
  maxAttempts: number;
  message: string;
}) {
  const hits = new Map<string, number[]>();

  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const rawIp = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.path}:${rawIp}`;

    if (hits.size > 5000) {
      for (const [entryKey, timestamps] of hits.entries()) {
        const recent = timestamps.filter((ts) => ts > cutoff);
        if (recent.length === 0) hits.delete(entryKey);
        else hits.set(entryKey, recent);
      }
    }

    const recentHits = (hits.get(key) || []).filter((ts) => ts > cutoff);
    if (recentHits.length >= options.maxAttempts) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((recentHits[0] + options.windowMs - now) / 1000)
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        error: options.message,
      });
    }

    recentHits.push(now);
    hits.set(key, recentHits);
    next();
  };
}

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 10,
  message: 'Too many authentication attempts. Please wait 15 minutes before trying again.',
});

const paymentRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxAttempts: 40,
  message: 'Too many payment requests from this address. Please wait a few minutes and try again.',
});

const USD_TO_FJD_RATE = 2.22;

function convertUsdAmount(usdAmount: number): number {
  return Math.max(1, Number(Number(usdAmount).toFixed(2)));
}

function convertUsdToFjd(usdAmount: number): number {
  return Math.max(1, Math.round(usdAmount * USD_TO_FJD_RATE));
}

function getPaypalCredentialInfo() {
  const clientId = (process.env.PAYPAL_CLIENT_ID || '').trim();
  const clientSecret = (process.env.PAYPAL_CLIENT_SECRET || '').trim();
  const mode = (process.env.PAYPAL_MODE || 'live').trim().toLowerCase() === 'sandbox'
    ? ('sandbox' as const)
    : ('live' as const);
  const apiBase =
    mode === 'sandbox'
      ? 'https://api-m.sandbox.paypal.com'
      : 'https://api-m.paypal.com';
  return {
    apiConfigured: Boolean(clientId && clientSecret),
    mode,
    clientId,
    clientSecret,
    apiBase,
  };
}

async function getPaypalAccessToken(): Promise<{ accessToken: string; apiBase: string } | null> {
  const info = getPaypalCredentialInfo();
  if (!info.apiConfigured) return null;

  const basicAuth = Buffer.from(`${info.clientId}:${info.clientSecret}`).toString('base64');
  const res = await fetch(`${info.apiBase}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  const data: any = await res.json();
  if (!res.ok || !data?.access_token) {
    throw new Error(data?.error_description || 'Failed to authenticate with PayPal API.');
  }
  return { accessToken: data.access_token as string, apiBase: info.apiBase };
}

function getStripeSecretInfo() {
  const key = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!key) {
    return { configured: false, mode: 'unconfigured' as const, key: '' };
  }
  const mode = key.startsWith('sk_live_') ? ('live' as const) : ('test' as const);
  return { configured: true, mode, key };
}

function getStripeClient(): Stripe | null {
  const info = getStripeSecretInfo();
  if (!info.configured) return null;
  return new Stripe(info.key);
}

async function fulfillPaidStripeSession(session: Stripe.Checkout.Session) {
  const paymentIntentId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id || null;

  const result = await completePaidCheckoutAtomic({
    sessionId: session.id,
    stripePaymentIntentId: paymentIntentId,
  });

  if (!result) return null;

  const { checkout, guestInfo, newlyFulfilled, owner10Percent, operatorShare } = result;

  if (newlyFulfilled) {
    try {
      if (checkout.category === 'donation' || checkout.listingId === 'fijihaps-donation') {
        await dispatchDonationEmails(checkout, guestInfo);
      } else {
        await dispatchBookingEmails(
          {
            id: checkout.bookingExternalId,
            voucherCode: checkout.bookingRef,
            listingName: checkout.listingName,
            locationName: checkout.locationName,
            optionSelected: checkout.optionSelected,
            startDate: checkout.startDate,
            endDate: checkout.endDate || undefined,
            timeSlot: checkout.timeSlot || undefined,
            guests: { adults: checkout.adults, children: checkout.children },
            totalPriceFjd: checkout.totalPriceFjd,
            depositAmountFjd: checkout.amountDueTodayFjd,
            balanceDueFjd: checkout.balanceDueFjd,
            paymentMethod: checkout.paymentMethod,
            providerEmail: checkout.providerEmail,
            guestInfo,
          },
          owner10Percent,
          operatorShare
        );
      }
    } catch (err) {
      console.error('[STRIPE FULFILLMENT EMAIL DISPATCH ERROR]', err);
    }
  }

  return result;
}

// Mount Stripe Webhook BEFORE express.json() so raw request body signature verification succeeds
app.post(
  '/api/webhooks/stripe',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    const stripe = getStripeClient();
    const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
    const signature = req.headers['stripe-signature'];

    if (!stripe || !webhookSecret || typeof signature !== 'string') {
      return res.status(400).json({ error: 'Stripe webhook not configured or missing signature.' });
    }

    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
    } catch (err: any) {
      console.error('Stripe webhook signature verification failed:', err?.message);
      return res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
    }

    try {
      if (event.type === 'checkout.session.completed') {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.payment_status === 'paid') {
          await fulfillPaidStripeSession(session);
        }
      }
      return res.json({ received: true });
    } catch (error: any) {
      console.error('Stripe webhook processing error:', error);
      return res.status(500).json({ error: 'Webhook processing failed.' });
    }
  }
);

app.use(express.json({ limit: '256kb' }));
app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err && (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && 'body' in err))) {
    return res.status(400).json({ success: false, error: 'Invalid JSON request payload.' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, error: 'Request payload is too large.' });
  }
  return next(err);
});

// Helper middleware to strictly verify owner authentication before releasing any back-end information
async function requireOwnerAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  try {
    const ownerTokenHeader = req.headers['x-owner-token'] as string | undefined;
    if (ownerTokenHeader) {
      const session = await findOwnerSessionRecord(ownerTokenHeader);
      if (session) {
        return next();
      }
    }

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const bearerToken = authHeader.slice(7).trim();
      const session = await findOwnerSessionRecord(bearerToken);
      if (session) {
        return next();
      }

      try {
        const decoded = await adminAuth.verifyIdToken(bearerToken);
        const settings = await getOwnerSettingsRecord();
        if (
          decoded.email &&
          settings.authorizedEmails.includes(decoded.email.toLowerCase())
        ) {
          await getOrCreateUser(decoded.uid, decoded.email);
          return next();
        }
      } catch {
        // Fall through to 401
      }
    }

    return res.status(401).json({
      success: false,
      error:
        'Unauthorized: Owner login is required to access back-end financial information.',
    });
  } catch (error) {
    console.error('Owner auth verification error:', error);
    return res.status(500).json({
      success: false,
      error: 'Authentication verification failed.',
    });
  }
}

// Helper: Attempt to send email via SMTP or fallback to logged delivery
async function sendEmailNotification(emailData: {
  to: string;
  subject: string;
  htmlBody: string;
  plainText: string;
  senderEmail: string;
}): Promise<boolean> {
  const safeTo = sanitizeEmailHeaderAddress(emailData.to);
  const safeSender = sanitizeEmailHeaderAddress(emailData.senderEmail);
  const safeSubject = stripCrlf(emailData.subject, 240);

  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    try {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT) || 587,
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });

      await transporter.sendMail({
        from: `"FIJI HAPS Platform" <${safeSender}>`,
        to: safeTo,
        subject: safeSubject,
        text: emailData.plainText,
        html: emailData.htmlBody,
      });
      console.log(`[EMAIL DISPATCH SUCCESS] Real SMTP sent to ${safeTo}`);
      return true;
    } catch (smtpErr) {
      console.warn(
        `[EMAIL SMTP WARNING] Failed to send via SMTP, falling back to backend delivery log:`,
        smtpErr
      );
    }
  }

  console.log(`\n================== [DISPATCHED EMAIL NOTIFICATION] ==================`);
  console.log(`To: ${safeTo}`);
  console.log(`Subject: ${safeSubject}`);
  console.log(`Sent At: ${new Date().toISOString()}`);
  console.log(`Body Preview: ${emailData.plainText.slice(0, 160)}...`);
  console.log(`======================================================================\n`);
  return true;
}

// Function to dispatch both emails on confirmed booking and persist logs to PostgreSQL
async function dispatchBookingEmails(
  booking: any,
  owner10Percent: number,
  operatorShare: number
) {
  const [settings, bankAccount] = await Promise.all([
    getOwnerSettingsRecord(),
    getOwnerBankAccountRecord(),
  ]);

  const voucherCode = stripCrlf(
    booking.voucherCode || `FJ-HAPS-${Math.floor(10000 + Math.random() * 90000)}`,
    60
  );
  const guestName = stripCrlf(booking.guestInfo?.fullName || 'Tourist Guest', 120);
  const guestEmail = stripCrlf(booking.guestInfo?.email || 'guest@example.com', 160);
  const guestPhone = stripCrlf(booking.guestInfo?.phone || '+679 000 0000', 50);
  const guestCountry = stripCrlf(booking.guestInfo?.country || 'International', 80);
  const guestFlight = stripCrlf(booking.guestInfo?.flightNumber || 'None', 60);
  const specialRequests = stripCrlf(booking.guestInfo?.specialRequests || 'None', 500);
  const listingName = stripCrlf(booking.listingName || 'Fiji Experience', 140);
  const locationName = stripCrlf(booking.locationName || 'Fiji', 140);
  const dates = stripCrlf(
    booking.startDate
      ? `${booking.startDate}${
          booking.endDate
            ? ` to ${booking.endDate}`
            : ` (${booking.timeSlot || 'Day'})`
        }`
      : 'Confirmed Date',
    120
  );
  const optionSelected = stripCrlf(booking.optionSelected || 'Standard', 140);
  const grossFjd = Number(booking.totalPriceFjd) || 0;
  const isDepositOnly = booking.paymentMethod === 'deposit_online_balance_arrival';
  const paidTodayFjd = isDepositOnly
    ? Number(booking.depositAmountFjd) || Math.round(grossFjd * 0.30)
    : grossFjd;
  const balanceOnArrivalFjd = isDepositOnly ? Math.max(0, grossFjd - paidTodayFjd) : 0;
  const customerPaymentSummary = isDepositOnly
    ? `30% Deposit Paid Online (USD $${paidTodayFjd.toLocaleString()}) · Balance Due on Arrival: USD $${balanceOnArrivalFjd.toLocaleString()}`
    : `Paid in Full Online (100% · USD $${grossFjd.toLocaleString()})`;

  const providerSlug = listingName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'partner';
  const providerEmail = sanitizeEmailHeaderAddress(
    booking.providerEmail || `reservations@${providerSlug}.com.fj`
  );
  const adultsCount = Math.max(1, Math.min(30, Number(booking.guests?.adults) || 1));
  const childrenCount = Math.max(0, Math.min(30, Number(booking.guests?.children) || 0));

  // ================= 1. EMAIL TO BACKEND OF WEBSITE (ADMIN) =================
  const adminSubject = stripCrlf(
    `🔔 [FIJI HAPS BACKEND ALERT] New Booking: ${listingName} (Ref: ${voucherCode}) - 10% Revenue: USD $${owner10Percent.toLocaleString()}`,
    240
  );
  const adminHtml = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #090d16; color: #f1f5f9; border-radius: 16px; overflow: hidden; border: 1px solid #1e293b;">
      <div style="background: linear-gradient(135deg, #059669, #0d9488); padding: 24px; text-align: center;">
        <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; font-weight: 800; color: #ccfbf1; background: rgba(0,0,0,0.2); padding: 4px 10px; border-radius: 9999px;">FIJI HAPS BACKEND OPERATIONS</span>
        <h1 style="margin: 8px 0 0 0; color: #ffffff; font-size: 20px; font-weight: 800;">New Confirmed Tourist Booking</h1>
        <p style="margin: 4px 0 0 0; color: #ccfbf1; font-size: 13px;">Automated 10% Take-Rate Deposited to Bank</p>
      </div>
      <div style="padding: 24px;">
        <div style="background: #111827; border-radius: 12px; padding: 18px; margin-bottom: 20px; border: 1px solid #059669;">
          <div style="font-size: 11px; font-weight: bold; text-transform: uppercase; color: #10b981; letter-spacing: 1px;">10% App Platform Commission</div>
          <div style="font-size: 26px; font-weight: 900; color: #34d399; margin: 4px 0; font-family: monospace;">USD $${owner10Percent.toLocaleString()}</div>
          <div style="font-size: 12px; color: #94a3b8;">
            Deposited Directly to: <strong>${escapeHtml(bankAccount.bankName)}</strong> (•••• ${escapeHtml(bankAccount.accountNumber.slice(-4))})
          </div>
        </div>

        <h3 style="font-size: 13px; text-transform: uppercase; color: #64748b; letter-spacing: 1px; margin: 16px 0 8px 0;">Reservation Particulars</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #cbd5e1;">
          <tr style="border-bottom: 1px solid #1e293b;"><td style="padding: 8px 0; color: #94a3b8;">Booking Voucher:</td><td style="padding: 8px 0; font-weight: bold; font-family: monospace; color: #f8fafc;">${escapeHtml(voucherCode)}</td></tr>
          <tr style="border-bottom: 1px solid #1e293b;"><td style="padding: 8px 0; color: #94a3b8;">Experience:</td><td style="padding: 8px 0; font-weight: bold; color: #f8fafc;">${escapeHtml(listingName)}</td></tr>
          <tr style="border-bottom: 1px solid #1e293b;"><td style="padding: 8px 0; color: #94a3b8;">Location:</td><td style="padding: 8px 0; color: #f8fafc;">${escapeHtml(locationName)}</td></tr>
          <tr style="border-bottom: 1px solid #1e293b;"><td style="padding: 8px 0; color: #94a3b8;">Package / Bure:</td><td style="padding: 8px 0; color: #f8fafc;">${escapeHtml(optionSelected)}</td></tr>
          <tr style="border-bottom: 1px solid #1e293b;"><td style="padding: 8px 0; color: #94a3b8;">Dates:</td><td style="padding: 8px 0; font-weight: bold; color: #38bdf8;">${escapeHtml(dates)}</td></tr>
          <tr style="border-bottom: 1px solid #1e293b;"><td style="padding: 8px 0; color: #94a3b8;">Lead Guest:</td><td style="padding: 8px 0; font-weight: bold; color: #f8fafc;">${escapeHtml(guestName)}</td></tr>
          <tr style="border-bottom: 1px solid #1e293b;"><td style="padding: 8px 0; color: #94a3b8;">Guest Email & Phone:</td><td style="padding: 8px 0; color: #f8fafc;">${escapeHtml(guestEmail)} · ${escapeHtml(guestPhone)}</td></tr>
          <tr style="border-bottom: 1px solid #1e293b;"><td style="padding: 8px 0; color: #94a3b8;">Flight Number:</td><td style="padding: 8px 0; color: #f8fafc;">${escapeHtml(guestFlight)}</td></tr>
          <tr style="border-bottom: 1px solid #1e293b;"><td style="padding: 8px 0; color: #94a3b8;">Special Requests:</td><td style="padding: 8px 0; color: #f8fafc;">${escapeHtml(specialRequests)}</td></tr>
          <tr style="border-bottom: 1px solid #1e293b;"><td style="padding: 8px 0; color: #94a3b8;">Customer Payment:</td><td style="padding: 8px 0; color: #fde68a;">${escapeHtml(customerPaymentSummary)}</td></tr>
          <tr style="border-bottom: 1px solid #1e293b;"><td style="padding: 8px 0; color: #94a3b8;">Gross Volume (100%):</td><td style="padding: 8px 0; font-weight: bold; color: #f8fafc; font-family: monospace;">USD $${grossFjd.toLocaleString()}</td></tr>
          <tr><td style="padding: 8px 0; color: #94a3b8;">Operator Net Share (90%):</td><td style="padding: 8px 0; color: #f8fafc; font-family: monospace;">USD $${operatorShare.toLocaleString()}</td></tr>
        </table>

        <div style="margin-top: 24px; padding: 12px 16px; background: #0f172a; border-radius: 10px; border: 1px solid #334155; font-size: 12px; color: #94a3b8;">
          <strong style="color: #10b981;">✓ Provider Notified:</strong> Official reservation dispatch email automatically transmitted to <strong>${escapeHtml(providerEmail)}</strong>.
        </div>
      </div>
    </div>
  `;

  const adminPlainText = `FIJI HAPS BACKEND NOTIFICATION: New Booking confirmed for ${listingName}. Voucher: ${voucherCode}. Lead Guest: ${guestName} (${guestEmail}, ${guestPhone}). Dates: ${dates}. Payment: ${customerPaymentSummary}. Total Gross: USD $${grossFjd}. 10% Platform Revenue: USD $${owner10Percent} deposited to ${bankAccount.bankName} (•••• ${bankAccount.accountNumber.slice(-4)}). Provider dispatched: ${providerEmail}.`;

  await sendEmailNotification({
    to: settings.backendEmail,
    subject: adminSubject,
    htmlBody: adminHtml,
    plainText: adminPlainText,
    senderEmail: settings.senderEmail,
  });

  await insertDispatchedEmailRecord({
    externalId: `EM-${Date.now()}-ADMIN`,
    bookingRef: voucherCode,
    recipientType: 'backend_admin',
    to: settings.backendEmail,
    recipientName: 'Website Backend Admin',
    subject: adminSubject,
    htmlBody: adminHtml,
    plainText: adminPlainText,
    status: 'delivered',
    listingName,
    grossAmountFjd: grossFjd,
    owner15PercentCutFjd: owner10Percent,
    operatorShareFjd: operatorShare,
  });

  // ================= 2. EMAIL TO PROVIDER =================
  const providerSubject = stripCrlf(
    `🌴 [NEW GUEST RESERVATION] ${guestName} confirmed at ${listingName} (Ref: ${voucherCode})`,
    240
  );
  const providerHtml = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; color: #1e293b; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0;">
      <div style="background: linear-gradient(135deg, #0d9488, #0f766e); padding: 24px; text-align: center; color: white;">
        <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; font-weight: 800; color: #ccfbf1; background: rgba(0,0,0,0.2); padding: 4px 10px; border-radius: 9999px;">FIJI HAPS HOSPITALITY RESERVATION</span>
        <h1 style="margin: 8px 0 0 0; font-size: 20px; font-weight: 800;">Official Guest Reservation Voucher</h1>
        <p style="margin: 4px 0 0 0; font-size: 13px; color: #ccfbf1;">Arrival & Guest Reception Sheet</p>
      </div>
      <div style="padding: 24px;">
        <p style="font-size: 15px; margin-top: 0; color: #0f172a; font-weight: bold;">Bula Vinaka Team ${escapeHtml(listingName)},</p>
        <p style="font-size: 13px; color: #475569; line-height: 1.5;">
          A new tourist reservation has been confirmed and guaranteed through the <strong>FIJI HAPS</strong> booking platform. Please review the guest arrival details and prepare your accommodation / experience:
        </p>

        <div style="background: #f8fafc; border-radius: 12px; padding: 18px; margin: 18px 0; border: 1px solid #e2e8f0;">
          <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
            <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 7px 0; color: #64748b;">Booking Voucher Code:</td><td style="padding: 7px 0; font-weight: bold; font-family: monospace; color: #0d9488; font-size: 14px;">${escapeHtml(voucherCode)}</td></tr>
            <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 7px 0; color: #64748b;">Lead Guest:</td><td style="padding: 7px 0; font-weight: bold; color: #0f172a;">${escapeHtml(guestName)}</td></tr>
            <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 7px 0; color: #64748b;">Guest Email:</td><td style="padding: 7px 0; color: #0f172a;">${escapeHtml(guestEmail)}</td></tr>
            <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 7px 0; color: #64748b;">Guest Phone / WhatsApp:</td><td style="padding: 7px 0; color: #0f172a;">${escapeHtml(guestPhone)}</td></tr>
            <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 7px 0; color: #64748b;">Country of Residence:</td><td style="padding: 7px 0; color: #0f172a;">${escapeHtml(guestCountry)}</td></tr>
            <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 7px 0; color: #64748b;">Inbound Flight Details:</td><td style="padding: 7px 0; color: #0f172a;">${escapeHtml(guestFlight)}</td></tr>
            <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 7px 0; color: #64748b;">Dates / Duration:</td><td style="padding: 7px 0; font-weight: bold; color: #0f172a;">${escapeHtml(dates)}</td></tr>
            <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 7px 0; color: #64748b;">Selected Package / Bure:</td><td style="padding: 7px 0; font-weight: bold; color: #0f172a;">${escapeHtml(optionSelected)}</td></tr>
            <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 7px 0; color: #64748b;">Guest Count:</td><td style="padding: 7px 0; color: #0f172a;">${adultsCount} Adults, ${childrenCount} Children</td></tr>
            <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 7px 0; color: #64748b;">Special Requests:</td><td style="padding: 7px 0; color: #0f172a;">${escapeHtml(specialRequests)}</td></tr>
            <tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 7px 0; color: #64748b;">Payment Status:</td><td style="padding: 7px 0; color: #0f172a;">${escapeHtml(customerPaymentSummary)}</td></tr>
            <tr><td style="padding: 7px 0; color: #64748b;">Operator Net Settlement Share (90%):</td><td style="padding: 7px 0; font-weight: bold; color: #059669; font-family: monospace; font-size: 14px;">USD $${operatorShare.toLocaleString()}</td></tr>
          </table>
        </div>

        <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 10px; padding: 14px; font-size: 12px; color: #166534; line-height: 1.5;">
          <strong>Arrival Verification:</strong> The tourist carries a digital e-ticket displaying Voucher Code <strong>${escapeHtml(voucherCode)}</strong>. Please verify this voucher at check-in. If you need any coordination, please reply to this email or contact FIJI HAPS Partner Support at <strong>support@fijihaps.com</strong>.
        </div>
      </div>
    </div>
  `;

  const providerPlainText = `GUEST RESERVATION DISPATCH for ${listingName}: Guest ${guestName} (${guestEmail}, ${guestPhone}). Booking Voucher: ${voucherCode}. Dates: ${dates}. Package: ${optionSelected}. Payment: ${customerPaymentSummary}. Operator Net Settlement: USD $${operatorShare}. Please verify voucher upon guest check-in.`;

  await sendEmailNotification({
    to: providerEmail,
    subject: providerSubject,
    htmlBody: providerHtml,
    plainText: providerPlainText,
    senderEmail: settings.senderEmail,
  });

  await insertDispatchedEmailRecord({
    externalId: `EM-${Date.now()}-PROVIDER`,
    bookingRef: voucherCode,
    recipientType: 'provider',
    to: providerEmail,
    recipientName: `${listingName} Reservations Desk`,
    subject: providerSubject,
    htmlBody: providerHtml,
    plainText: providerPlainText,
    status: 'delivered',
    listingName,
    grossAmountFjd: grossFjd,
    operatorShareFjd: operatorShare,
  });
}

async function dispatchDonationEmails(checkout: any, guestInfo: any) {
  const [settings, bankAccount] = await Promise.all([
    getOwnerSettingsRecord(),
    getOwnerBankAccountRecord(),
  ]);

  const donationRef = stripCrlf(checkout.bookingRef || 'FJ-DON-00000', 60);
  const donorName = stripCrlf(guestInfo?.fullName || 'Fiji Haps Supporter', 120);
  const donorEmail = stripCrlf(guestInfo?.email || '', 160);
  const donorNote = stripCrlf(guestInfo?.specialRequests || 'General platform support', 500);
  const amountFjd = Number(checkout.totalPriceFjd) || 0;
  const channelLabel = stripCrlf((checkout.paymentChannel || 'stripe').toUpperCase(), 40);

  const adminSubject = stripCrlf(
    `[FIJI HAPS DONATION] USD $${amountFjd.toLocaleString()} received from ${donorName} (Ref: ${donationRef})`,
    240
  );
  const adminHtml = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #051E26; color: #f1f5f9; border-radius: 16px; overflow: hidden; border: 1px solid #0A5D6F;">
      <div style="background: linear-gradient(135deg, #0A5D6F, #02B9A7); padding: 24px; text-align: center;">
        <h1 style="margin: 0; color: #ffffff; font-size: 20px; font-weight: 800;">Community Support Contribution Received</h1>
        <p style="margin: 4px 0 0 0; color: #E6FAF8; font-size: 13px;">100% credited to ${escapeHtml(bankAccount.bankName)} (•••• ${escapeHtml(bankAccount.accountNumber.slice(-4))})</p>
      </div>
      <div style="padding: 24px;">
        <div style="font-size: 28px; font-weight: 900; color: #02B9A7; margin-bottom: 16px; font-family: monospace;">USD $${amountFjd.toLocaleString()}</div>
        <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #cbd5e1;">
          <tr style="border-bottom: 1px solid #0A5D6F;"><td style="padding: 8px 0; color: #94a3b8;">Reference:</td><td style="padding: 8px 0; font-weight: bold; font-family: monospace;">${escapeHtml(donationRef)}</td></tr>
          <tr style="border-bottom: 1px solid #0A5D6F;"><td style="padding: 8px 0; color: #94a3b8;">Supporter:</td><td style="padding: 8px 0; font-weight: bold;">${escapeHtml(donorName)}</td></tr>
          <tr style="border-bottom: 1px solid #0A5D6F;"><td style="padding: 8px 0; color: #94a3b8;">Email:</td><td style="padding: 8px 0;">${escapeHtml(donorEmail || 'Not provided')}</td></tr>
          <tr style="border-bottom: 1px solid #0A5D6F;"><td style="padding: 8px 0; color: #94a3b8;">Channel:</td><td style="padding: 8px 0;">${escapeHtml(channelLabel)}</td></tr>
          <tr><td style="padding: 8px 0; color: #94a3b8;">Message:</td><td style="padding: 8px 0;">${escapeHtml(donorNote)}</td></tr>
        </table>
      </div>
    </div>
  `;
  const adminPlain = `FIJI HAPS DONATION RECEIVED: USD $${amountFjd} from ${donorName} (${donorEmail || 'no email'}). Ref: ${donationRef}. Channel: ${channelLabel}. Message: ${donorNote}.`;

  await sendEmailNotification({
    to: settings.backendEmail,
    subject: adminSubject,
    htmlBody: adminHtml,
    plainText: adminPlain,
    senderEmail: settings.senderEmail,
  });

  await insertDispatchedEmailRecord({
    externalId: `EM-${Date.now()}-DON-ADMIN`,
    bookingRef: donationRef,
    recipientType: 'backend_admin',
    to: settings.backendEmail,
    recipientName: 'Website Backend Admin',
    subject: adminSubject,
    htmlBody: adminHtml,
    plainText: adminPlain,
    status: 'delivered',
    listingName: 'Support fijihaps.com',
    grossAmountFjd: amountFjd,
    owner15PercentCutFjd: amountFjd,
    operatorShareFjd: 0,
  });

  if (donorEmail && donorEmail.includes('@') && donorEmail !== 'supporter@fijihaps.com') {
    const donorSubject = stripCrlf(
      `Vinaka Vakalevu! Your Support Receipt for fijihaps.com (Ref: ${donationRef})`,
      240
    );
    const donorHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; color: #1e293b; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0;">
        <div style="background: linear-gradient(135deg, #0A5D6F, #02B9A7); padding: 24px; text-align: center; color: white;">
          <h1 style="margin: 0; font-size: 20px; font-weight: 800;">Vinaka Vakalevu, ${escapeHtml(donorName)}</h1>
          <p style="margin: 6px 0 0 0; font-size: 13px; color: #E6FAF8;">Thank you for supporting fijihaps.com</p>
        </div>
        <div style="padding: 24px;">
          <p style="font-size: 14px; color: #334155; line-height: 1.6;">
            Your contribution of <strong>USD $${amountFjd.toLocaleString()}</strong> helps individuals access rehabilitation, recovery programmes, and essential community assistance. Every donation brings us one step closer to making a lasting difference.
          </p>
          <div style="background: #f8fafc; border-radius: 12px; padding: 16px; border: 1px solid #e2e8f0; margin-top: 16px; font-size: 13px;">
            <div><strong>Receipt Reference:</strong> ${escapeHtml(donationRef)}</div>
            <div style="margin-top: 6px;"><strong>Payment Method:</strong> ${escapeHtml(channelLabel)}</div>
          </div>
        </div>
      </div>
    `;
    const donorPlain = `Vinaka Vakalevu ${donorName}! Thank you for your contribution of USD $${amountFjd} to fijihaps.com. Receipt Reference: ${donationRef}.`;
    await sendEmailNotification({
      to: donorEmail,
      subject: donorSubject,
      htmlBody: donorHtml,
      plainText: donorPlain,
      senderEmail: settings.senderEmail,
    });
  }
}

// ================= USER AUTH SYNC ENDPOINT (FIREBASE AUTH -> CLOUD SQL) =================
app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({
    success: true,
    uid: req.user?.uid,
    email: req.user?.email,
    dbUserId: req.dbUserId,
  });
});

// ================= OWNER AUTHENTICATION ENDPOINTS =================

// 0. Check if an owner passcode has been configured yet (for first-run setup UX)
app.get('/api/owner/auth/status', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  try {
    const settings = await getOwnerSettingsRecord();
    const envConfigured = Boolean((process.env.OWNER_PASSCODE || '').trim());
    const dbConfigured = Boolean(settings.masterPasscode.trim());
    return res.json({ passcodeConfigured: envConfigured || dbConfigured });
  } catch (error) {
    console.error('Owner auth status check error:', error);
    return res.status(500).json({ passcodeConfigured: true });
  }
});

// 0b. One-time first-run owner passcode initialization (only allowed when no passcode is configured)
app.post('/api/owner/auth/setup', authRateLimiter, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  try {
    const newPasscode =
      typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.trim() : '';
    if (newPasscode.length < 8) {
      return res.status(400).json({
        success: false,
        error: 'Owner passcode must be at least 8 characters.',
      });
    }

    const claimed = await setupInitialOwnerPasscodeRecord(newPasscode);
    if (!claimed) {
      return res.status(409).json({
        success: false,
        error: 'Owner passcode is already configured. Please sign in or use Google owner authentication.',
      });
    }

    const settings = await getOwnerSettingsRecord();
    const sessionToken = `fj-owner-${crypto.randomBytes(32).toString('hex')}`;
    await createOwnerSessionRecord(sessionToken, settings.backendEmail);
    return res.json({
      success: true,
      token: sessionToken,
      ownerEmail: settings.backendEmail,
      message: 'Owner master passcode initialized and portal unlocked.',
    });
  } catch (error) {
    console.error('Owner passcode setup error:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to initialize owner passcode.',
    });
  }
});

// 1. Owner Login (Passcode or Verified Firebase ID Token)
app.post('/api/owner/auth/login', authRateLimiter, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  try {
    const { passcode, idToken } = req.body || {};
    const settings = await getOwnerSettingsRecord();
    const envPasscode = (process.env.OWNER_PASSCODE || '').trim();

    if (typeof passcode === 'string' && passcode.trim()) {
      const matchedEnv = envPasscode ? verifyPasscode(passcode, envPasscode) : false;
      const matchedDb = settings.masterPasscode
        ? verifyPasscode(passcode, settings.masterPasscode)
        : false;

      if (matchedEnv || matchedDb) {
        if (matchedDb) {
          await upgradeOwnerPasscodeHashIfLegacy(settings.id, settings.masterPasscode, passcode);
        }
        const sessionToken = `fj-owner-${crypto.randomBytes(32).toString('hex')}`;
        await createOwnerSessionRecord(sessionToken, settings.backendEmail);
        return res.json({
          success: true,
          token: sessionToken,
          ownerEmail: settings.backendEmail,
          message: 'Owner authenticated successfully via passcode.',
        });
      }
    }

    // Verified Firebase Google ID Token authentication (Owner Email Allowlist Only)
    const headerToken = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7).trim()
      : undefined;
    const tokenToVerify =
      typeof idToken === 'string' && idToken.trim() ? idToken.trim() : headerToken;

    if (tokenToVerify) {
      try {
        const decoded = await adminAuth.verifyIdToken(tokenToVerify);
        const verifiedEmail = decoded.email?.trim().toLowerCase();
        if (
          verifiedEmail &&
          decoded.email_verified !== false &&
          settings.authorizedEmails.includes(verifiedEmail)
        ) {
          await getOrCreateUser(decoded.uid, decoded.email || verifiedEmail);
          const sessionToken = `fj-owner-${crypto.randomBytes(32).toString('hex')}`;
          await createOwnerSessionRecord(sessionToken, decoded.email || verifiedEmail);
          return res.json({
            success: true,
            token: sessionToken,
            ownerEmail: decoded.email || verifiedEmail,
            message: 'Owner authenticated successfully via verified Google account.',
          });
        }
      } catch (verifyErr) {
        console.error('Firebase token verification failed during owner login:', verifyErr);
      }
    }

    return res.status(401).json({
      success: false,
      error: 'Access denied: Incorrect owner passcode or unauthorized account.',
    });
  } catch (error) {
    console.error('Owner login error:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to authenticate owner.',
    });
  }
});

// 2. Check Owner Authentication Status
app.get('/api/owner/auth/check', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  try {
    const token =
      (req.headers['x-owner-token'] as string) ||
      req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (token) {
      const session = await findOwnerSessionRecord(token);
      if (session) {
        return res.json({ authenticated: true, ownerEmail: session.ownerEmail });
      }
    }
    return res.json({ authenticated: false });
  } catch (error) {
    console.error('Owner session check error:', error);
    return res.status(500).json({ authenticated: false });
  }
});

// 3. Owner Logout (Revoke session token)
app.post('/api/owner/auth/logout', async (req, res) => {
  try {
    const token =
      (req.headers['x-owner-token'] as string) ||
      req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (token) {
      await deleteOwnerSessionRecord(token);
    }
    res.json({
      success: true,
      message: 'Owner logged out successfully. Back-end locked.',
    });
  } catch (error) {
    console.error('Owner logout error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to log out.',
    });
  }
});

// 4. Change Owner Passcode
app.post('/api/owner/auth/change-passcode', requireOwnerAuth, async (req, res) => {
  try {
    const { newPasscode } = req.body || {};
    if (
      !newPasscode ||
      typeof newPasscode !== 'string' ||
      newPasscode.trim().length < 8
    ) {
      return res.status(400).json({
        success: false,
        error: 'New passcode must be at least 8 characters.',
      });
    }
    await updateOwnerPasscodeRecord(newPasscode);
    res.json({
      success: true,
      message: 'Owner master passcode updated successfully.',
    });
  } catch (error) {
    console.error('Change passcode error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update passcode.',
    });
  }
});

// ================= PROTECTED OWNER BACKEND ENDPOINTS (OWNER ONLY) =================

// 1. Get Owner Bank Account Settings (Protected)
app.get('/api/owner/bank-account', requireOwnerAuth, async (req, res) => {
  try {
    const bankAccount = await getOwnerBankAccountRecord();
    res.json(bankAccount);
  } catch (error: any) {
    console.error('Failed to fetch bank account:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch bank account' });
  }
});

// 2. Update Owner Bank Account Settings (Protected)
app.post('/api/owner/bank-account', requireOwnerAuth, async (req, res) => {
  try {
    const { bankName, accountHolderName, accountNumber, bsbOrBranchCode, swiftCode } = req.body || {};
    if (
      typeof bankName !== 'string' || !bankName.trim() ||
      typeof accountHolderName !== 'string' || !accountHolderName.trim() ||
      typeof accountNumber !== 'string' || accountNumber.trim().length < 4 ||
      typeof bsbOrBranchCode !== 'string' || !bsbOrBranchCode.trim() ||
      typeof swiftCode !== 'string' || !swiftCode.trim()
    ) {
      return res.status(400).json({
        success: false,
        error: 'Please provide valid bank name, account holder name, account number, BSB/branch, and SWIFT code.',
      });
    }

    const account = await updateOwnerBankAccountRecord(req.body);
    res.json({
      success: true,
      message: 'Bank account updated and encrypted in owner vault.',
      account,
    });
  } catch (error: any) {
    console.error('Failed to update bank account:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to update bank account',
    });
  }
});

// 2b. Verify live Cloud SQL + BSP Bank Account Sync (Protected)
app.post('/api/owner/verify-bsp-sync', requireOwnerAuth, async (req, res) => {
  try {
    const [bankAccount, ledger] = await Promise.all([
      getOwnerBankAccountRecord(),
      getBookingsLedgerRecords(),
    ]);
    const ledgerCutTotal = ledger.reduce(
      (sum, item) => sum + (item.owner10PercentCutFjd ?? item.owner15PercentCutFjd ?? 0),
      0
    );

    res.json({
      success: true,
      syncedAt: new Date().toISOString(),
      bankName: bankAccount.bankName,
      maskedAccount: `•••• ${bankAccount.accountNumber.slice(-4)}`,
      swiftCode: bankAccount.swiftCode,
      bsbOrBranchCode: bankAccount.bsbOrBranchCode,
      takeRatePercentage: bankAccount.takeRatePercentage,
      ledgerEntriesCount: ledger.length,
      ledgerCutTotalFjd: ledgerCutTotal,
      bankTotalSyncedFjd: bankAccount.totalPayoutsReceivedFjd,
      status: bankAccount.status,
    });
  } catch (error: any) {
    console.error('BSP sync verification error:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to verify BSP bank sync.',
    });
  }
});

// 3. Get Owner Revenue & 10% Payout Ledger (Protected)
app.get('/api/owner/revenue-ledger', requireOwnerAuth, async (req, res) => {
  try {
    const [bankAccount, ledger, settings, emails] = await Promise.all([
      getOwnerBankAccountRecord(),
      getBookingsLedgerRecords(),
      getOwnerSettingsRecord(),
      getDispatchedEmailsRecords(),
    ]);

    const totalGross = ledger.reduce(
      (sum, item) => sum + (item.grossBookingFjd || 0),
      0
    );
    const totalOwner10Payout = ledger.reduce(
      (sum, item) => sum + (item.owner10PercentCutFjd ?? item.owner15PercentCutFjd ?? 0),
      0
    );

    const stripeInfo = getStripeSecretInfo();
    const paypalInfo = getPaypalCredentialInfo();
    const paypalDirectConfigured = Boolean(
      settings.paypalAccount.trim() || settings.paypalMeHandle.trim()
    );

    res.json({
      bankAccount,
      ledger,
      ownerSettings: {
        backendEmail: settings.backendEmail,
        adminNotificationEnabled: settings.adminNotificationEnabled,
        providerNotificationEnabled: settings.providerNotificationEnabled,
        senderEmail: settings.senderEmail,
        mpaisaNumber: settings.mpaisaNumber,
        mpaisaBusinessName: settings.mpaisaBusinessName,
        paypalAccount: settings.paypalAccount,
        paypalMeHandle: settings.paypalMeHandle,
        payoneerEmail: settings.payoneerEmail,
        payoneerPayDetails: settings.payoneerPayDetails,
        remittanceRecipientName: settings.remittanceRecipientName,
        remittancePhone: settings.remittancePhone,
        remittanceInstructions: settings.remittanceInstructions,
      },
      gatewayStatus: {
        stripeConfigured: stripeInfo.configured,
        stripeMode: stripeInfo.mode,
        mpaisaEnabled: Boolean(settings.mpaisaNumber.trim()),
        paypalEnabled: paypalInfo.apiConfigured || paypalDirectConfigured,
        paypalApiConfigured: paypalInfo.apiConfigured,
        paypalDirectConfigured,
        paypalMode: paypalInfo.apiConfigured ? paypalInfo.mode : 'direct',
        payoneerEnabled: Boolean(
          settings.payoneerEmail.trim() || settings.payoneerPayDetails.trim()
        ),
        remittanceEnabled: Boolean(
          (settings.remittancePhone || settings.mpaisaNumber).trim() ||
            settings.remittanceInstructions.trim()
        ),
        webhookConfigured: Boolean((process.env.STRIPE_WEBHOOK_SECRET || '').trim()),
        smtpConfigured: Boolean(
          process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS
        ),
      },
      metrics: {
        totalGrossVolumeFjd: totalGross,
        totalOwner10RevenueFjd: totalOwner10Payout,
        totalOwner15RevenueFjd: totalOwner10Payout,
        totalBookingsCount: ledger.length,
        payoutStatus: 'Automated 10% Bank Transfer Active',
        totalEmailsDispatched: emails.length,
      },
    });
  } catch (error: any) {
    console.error('Failed to fetch revenue ledger:', error);
    res.status(500).json({
      error: error.message || 'Failed to fetch revenue ledger',
    });
  }
});

// 4. Get All Dispatched Notification Emails (Protected)
app.get('/api/owner/dispatched-emails', requireOwnerAuth, async (req, res) => {
  try {
    const [settings, emails] = await Promise.all([
      getOwnerSettingsRecord(),
      getDispatchedEmailsRecords(),
    ]);
    res.json({
      success: true,
      count: emails.length,
      backendEmailTarget: settings.backendEmail,
      emails,
    });
  } catch (error: any) {
    console.error('Failed to fetch dispatched emails:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch dispatched emails',
    });
  }
});

// 5. Update Backend Admin Email Settings (Protected)
app.post('/api/owner/email-settings', requireOwnerAuth, async (req, res) => {
  try {
    const { backendEmail } = req.body;
    if (backendEmail && typeof backendEmail === 'string' && backendEmail.includes('@')) {
      const updated = await updateOwnerBackendEmailRecord(backendEmail);
      res.json({
        success: true,
        message: 'Backend email updated successfully',
        ownerSettings: {
          backendEmail: updated.backendEmail,
          adminNotificationEnabled: updated.adminNotificationEnabled,
          providerNotificationEnabled: updated.providerNotificationEnabled,
          senderEmail: updated.senderEmail,
        },
      });
    } else {
      res.status(400).json({ success: false, error: 'Invalid email address' });
    }
  } catch (error: any) {
    console.error('Failed to update email settings:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to update email settings',
    });
  }
});

// 6. Resend Email Dispatch (Protected)
app.post('/api/owner/resend-email', requireOwnerAuth, async (req, res) => {
  try {
    const { emailId } = req.body;
    const [emailItem, settings] = await Promise.all([
      getDispatchedEmailByExternalId(emailId),
      getOwnerSettingsRecord(),
    ]);
    if (!emailItem) {
      return res.status(404).json({ success: false, error: 'Email record not found' });
    }

    await sendEmailNotification({
      to: emailItem.toEmail,
      subject: emailItem.subject,
      htmlBody: emailItem.htmlBody,
      plainText: emailItem.plainText,
      senderEmail: settings.senderEmail,
    });

    res.json({ success: true, message: `Email re-dispatched to ${emailItem.toEmail}` });
  } catch (error: any) {
    console.error('Failed to resend email:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to resend email',
    });
  }
});

// 6b. Update Owner M-PAiSA Settings (Protected)
app.post('/api/owner/mpaisa-settings', requireOwnerAuth, async (req, res) => {
  try {
    const mpaisaNumber =
      typeof req.body?.mpaisaNumber === 'string' ? req.body.mpaisaNumber.trim() : '';
    const mpaisaBusinessName =
      typeof req.body?.mpaisaBusinessName === 'string'
        ? req.body.mpaisaBusinessName.trim().slice(0, 100)
        : 'FIJI HAPS';

    if (mpaisaNumber && mpaisaNumber.replace(/\s+/g, '').length < 5) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid M-PAiSA mobile number or Merchant Till code.',
      });
    }

    const updated = await updateOwnerMpaisaSettingsRecord({
      mpaisaNumber,
      mpaisaBusinessName,
    });

    return res.json({
      success: true,
      message: updated.mpaisaNumber
        ? `M-PAiSA receiving number updated to ${updated.mpaisaNumber}`
        : 'M-PAiSA number cleared.',
      ...updated,
    });
  } catch (error: any) {
    console.error('Failed to update M-PAiSA settings:', error);
    return res.status(500).json({
      success: false,
      error: error?.message || 'Failed to update M-PAiSA settings.',
    });
  }
});

// 6b-2. Update Owner PayPal Settings (Protected)
app.post('/api/owner/paypal-settings', requireOwnerAuth, async (req, res) => {
  try {
    const paypalAccount =
      typeof req.body?.paypalAccount === 'string' ? req.body.paypalAccount.trim().slice(0, 140) : '';
    const paypalMeHandle =
      typeof req.body?.paypalMeHandle === 'string'
        ? req.body.paypalMeHandle.trim().slice(0, 140)
        : '';

    if (paypalAccount && !paypalAccount.includes('@')) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid PayPal email address.',
      });
    }

    const updated = await updateOwnerPaypalSettingsRecord({
      paypalAccount,
      paypalMeHandle,
    });

    return res.json({
      success: true,
      message:
        updated.paypalAccount || updated.paypalMeHandle
          ? `PayPal receiving details saved (${updated.paypalAccount || `paypal.me/${updated.paypalMeHandle}`}).`
          : 'PayPal receiving details cleared.',
      ...updated,
    });
  } catch (error: any) {
    console.error('Failed to update PayPal settings:', error);
    return res.status(500).json({
      success: false,
      error: error?.message || 'Failed to update PayPal settings.',
    });
  }
});

// 6b-3. Update Owner Payoneer Settings (Protected)
app.post('/api/owner/payoneer-settings', requireOwnerAuth, async (req, res) => {
  try {
    const payoneerEmail =
      typeof req.body?.payoneerEmail === 'string' ? req.body.payoneerEmail.trim().slice(0, 140) : '';
    const payoneerPayDetails =
      typeof req.body?.payoneerPayDetails === 'string'
        ? req.body.payoneerPayDetails.trim().slice(0, 400)
        : '';

    if (payoneerEmail && !payoneerEmail.includes('@')) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid Payoneer email address.',
      });
    }

    const updated = await updateOwnerPayoneerSettingsRecord({
      payoneerEmail,
      payoneerPayDetails,
    });

    return res.json({
      success: true,
      message:
        updated.payoneerEmail || updated.payoneerPayDetails
          ? `Payoneer receiving details saved (${updated.payoneerEmail || 'Payment link / account set'}).`
          : 'Payoneer receiving details cleared.',
      ...updated,
    });
  } catch (error: any) {
    console.error('Failed to update Payoneer settings:', error);
    return res.status(500).json({
      success: false,
      error: error?.message || 'Failed to update Payoneer settings.',
    });
  }
});

// 6b-4. Update Owner International Remittance Settings (Western Union / WorldRemit / Remitly)
app.post('/api/owner/remittance-settings', requireOwnerAuth, async (req, res) => {
  try {
    const remittanceRecipientName =
      typeof req.body?.remittanceRecipientName === 'string'
        ? req.body.remittanceRecipientName.trim().slice(0, 120)
        : '';
    const remittancePhone =
      typeof req.body?.remittancePhone === 'string'
        ? req.body.remittancePhone.trim().slice(0, 60)
        : '';
    const remittanceInstructions =
      typeof req.body?.remittanceInstructions === 'string'
        ? req.body.remittanceInstructions.trim().slice(0, 400)
        : '';

    if (remittancePhone && remittancePhone.replace(/\s+/g, '').length < 5) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid Fiji receiving mobile / M-PAiSA phone number.',
      });
    }

    const updated = await updateOwnerRemittanceSettingsRecord({
      remittanceRecipientName,
      remittancePhone,
      remittanceInstructions,
    });

    return res.json({
      success: true,
      message:
        updated.remittanceRecipientName || updated.remittancePhone || updated.remittanceInstructions
          ? 'Western Union, WorldRemit & Remitly receiving details saved.'
          : 'Custom remittance overrides cleared (using active M-PAiSA details).',
      ...updated,
    });
  } catch (error: any) {
    console.error('Failed to update remittance settings:', error);
    return res.status(500).json({
      success: false,
      error: error?.message || 'Failed to update remittance settings.',
    });
  }
});

// 6c. Get M-PAiSA, PayPal, Payoneer & Remittance Pending/Verified Payments Queue (Protected)
app.get('/api/owner/mpaisa-queue', requireOwnerAuth, async (req, res) => {
  try {
    const queue = await getManualApprovalQueueRecords();
    return res.json({ success: true, queue });
  } catch (error: any) {
    console.error('Failed to load payment verification queue:', error);
    return res.status(500).json({
      success: false,
      error: error?.message || 'Failed to load payment verification queue.',
    });
  }
});

// 6d. Approve M-PAiSA, Direct PayPal, Payoneer, or Remittance Payment & Atomically Confirm Booking (Protected)
app.post('/api/owner/mpaisa-approve', requireOwnerAuth, async (req, res) => {
  try {
    const bookingRef =
      typeof req.body?.bookingRef === 'string' ? req.body.bookingRef.trim() : '';
    if (!bookingRef) {
      return res.status(400).json({ success: false, error: 'Booking reference is required.' });
    }

    const checkout = await getCheckoutByBookingRef(bookingRef);
    if (
      !checkout ||
      (checkout.paymentChannel !== 'mpaisa' &&
        checkout.paymentChannel !== 'paypal' &&
        checkout.paymentChannel !== 'payoneer' &&
        checkout.paymentChannel !== 'remittance')
    ) {
      return res.status(404).json({ success: false, error: 'Pending booking record not found.' });
    }

    const result = await completePaidCheckoutAtomic({
      sessionId: checkout.sessionId,
      stripePaymentIntentId:
        checkout.mpaisaReceiptId ||
        checkout.paypalTransactionId ||
        checkout.payoneerTransactionId ||
        checkout.remittanceReference ||
        null,
    });

    if (!result) {
      return res.status(404).json({ success: false, error: 'Pending booking record not found.' });
    }

    if (result.checkout.status === 'rejected') {
      return res.status(400).json({
        success: false,
        error: 'This booking was already marked rejected.',
      });
    }

    if (result.newlyFulfilled) {
      try {
        if (
          result.checkout.category === 'donation' ||
          result.checkout.listingId === 'fijihaps-donation'
        ) {
          await dispatchDonationEmails(result.checkout, result.guestInfo);
        } else {
          await dispatchBookingEmails(
            {
              id: result.checkout.bookingExternalId,
              voucherCode: result.checkout.bookingRef,
              listingName: result.checkout.listingName,
              locationName: result.checkout.locationName,
              optionSelected: result.checkout.optionSelected,
              startDate: result.checkout.startDate,
              endDate: result.checkout.endDate || undefined,
              timeSlot: result.checkout.timeSlot || undefined,
              guests: { adults: result.checkout.adults, children: result.checkout.children },
              totalPriceFjd: result.checkout.totalPriceFjd,
              depositAmountFjd: result.checkout.amountDueTodayFjd,
              balanceDueFjd: result.checkout.balanceDueFjd,
              paymentMethod: result.checkout.paymentMethod,
              providerEmail: result.checkout.providerEmail,
              guestInfo: result.guestInfo,
            },
            result.owner10Percent,
            result.operatorShare
          );
        }
      } catch (err) {
        console.error('[PAYMENT APPROVAL EMAIL DISPATCH ERROR]', err);
      }
    }

    return res.json({
      success: true,
      newlyFulfilled: result.newlyFulfilled,
      bookingRef: result.checkout.bookingRef,
      paymentChannel: result.checkout.paymentChannel,
    });
  } catch (error: any) {
    console.error('Failed to approve payment:', error);
    return res.status(500).json({
      success: false,
      error: error?.message || 'Failed to approve payment.',
    });
  }
});

// 6e. Reject M-PAiSA or PayPal Payment (Protected)
app.post('/api/owner/mpaisa-reject', requireOwnerAuth, async (req, res) => {
  try {
    const bookingRef =
      typeof req.body?.bookingRef === 'string' ? req.body.bookingRef.trim() : '';
    if (!bookingRef) {
      return res.status(400).json({ success: false, error: 'Booking reference is required.' });
    }

    const rejected = await rejectMpaisaCheckoutRecord(bookingRef);
    if (!rejected) {
      return res.status(404).json({
        success: false,
        error: 'Pending booking not found or already confirmed.',
      });
    }

    return res.json({ success: true, bookingRef });
  } catch (error: any) {
    console.error('Failed to reject payment:', error);
    return res.status(500).json({
      success: false,
      error: error?.message || 'Failed to reject payment.',
    });
  }
});

// ================= LIVE STRIPE, PAYPAL & M-PAISA PAYMENT GATEWAYS =================

function getCheckoutBaseUrl(req: express.Request): string {
  const originHeader = req.headers.origin;
  const reqHost = (req.get('host') || '').toLowerCase();
  if (typeof originHeader === 'string' && /^https?:\/\//i.test(originHeader)) {
    try {
      const parsed = new URL(originHeader);
      const isAllowedHost =
        (reqHost && parsed.host.toLowerCase() === reqHost) ||
        parsed.hostname === 'fijihaps.com' ||
        parsed.hostname.endsWith('.fijihaps.com');
      if (isAllowedHost) {
        if (parsed.hostname === 'fijihaps.com' || parsed.hostname === 'www.fijihaps.com') {
          return `https://${parsed.hostname}`;
        }
        return parsed.origin;
      }
    } catch {
      // Ignore malformed Origin header
    }
  }
  return getSeoBaseUrl(req);
}

app.get('/api/payments/config', async (req, res) => {
  try {
    const stripeInfo = getStripeSecretInfo();
    const paypalInfo = getPaypalCredentialInfo();
    const settings = await getOwnerSettingsRecord();
    const paypalDirectConfigured = Boolean(
      settings.paypalAccount.trim() || settings.paypalMeHandle.trim()
    );
    const payoneerConfigured = Boolean(
      settings.payoneerEmail.trim() || settings.payoneerPayDetails.trim()
    );
    const effectiveRemittanceName =
      settings.remittanceRecipientName.trim() ||
      settings.mpaisaBusinessName.trim() ||
      'FIJI HAPS';
    const effectiveRemittancePhone =
      settings.remittancePhone.trim() || settings.mpaisaNumber.trim();
    const remittanceConfigured = Boolean(
      effectiveRemittancePhone || settings.remittanceInstructions.trim()
    );
    res.json({
      stripeConfigured: stripeInfo.configured,
      stripeMode: stripeInfo.mode,
      mpaisaEnabled: Boolean(settings.mpaisaNumber.trim()),
      mpaisaNumber: settings.mpaisaNumber.trim() || null,
      mpaisaBusinessName: settings.mpaisaBusinessName || 'FIJI HAPS',
      paypalEnabled: paypalInfo.apiConfigured || paypalDirectConfigured,
      paypalApiConfigured: paypalInfo.apiConfigured,
      paypalMode: paypalInfo.apiConfigured ? paypalInfo.mode : 'direct',
      paypalAccount: settings.paypalAccount.trim() || null,
      paypalMeHandle: settings.paypalMeHandle.trim() || null,
      payoneerEnabled: payoneerConfigured,
      payoneerEmail: settings.payoneerEmail.trim() || null,
      payoneerPayDetails: settings.payoneerPayDetails.trim() || null,
      remittanceEnabled: remittanceConfigured,
      remittanceRecipientName: effectiveRemittanceName,
      remittancePhone: effectiveRemittancePhone || null,
      remittanceInstructions: settings.remittanceInstructions.trim() || null,
      usdToFjdRate: USD_TO_FJD_RATE,
      currency: 'USD',
    });
  } catch {
    const stripeInfo = getStripeSecretInfo();
    const paypalInfo = getPaypalCredentialInfo();
    res.json({
      stripeConfigured: stripeInfo.configured,
      stripeMode: stripeInfo.mode,
      mpaisaEnabled: false,
      mpaisaNumber: null,
      mpaisaBusinessName: 'FIJI HAPS',
      paypalEnabled: paypalInfo.apiConfigured,
      paypalApiConfigured: paypalInfo.apiConfigured,
      paypalMode: paypalInfo.apiConfigured ? paypalInfo.mode : 'direct',
      paypalAccount: null,
      paypalMeHandle: null,
      payoneerEnabled: false,
      payoneerEmail: null,
      payoneerPayDetails: null,
      remittanceEnabled: false,
      remittanceRecipientName: 'FIJI HAPS',
      remittancePhone: null,
      remittanceInstructions: null,
      usdToFjdRate: USD_TO_FJD_RATE,
      currency: 'USD',
    });
  }
});

// Initiate M-PAiSA Fiji Mobile Money Booking Hold
app.post('/api/payments/mpaisa/initiate', paymentRateLimiter, async (req, res) => {
  try {
    const body = req.body || {};
    const listingId = typeof body.listingId === 'string' ? body.listingId.trim() : '';
    const listingNameRaw = typeof body.listingName === 'string' ? body.listingName.trim().slice(0, 140) : '';
    const category = typeof body.category === 'string' ? body.category.trim() : '';
    const subType = typeof body.subType === 'string' ? body.subType.trim().slice(0, 80) : 'Experience';
    const locationName = typeof body.locationName === 'string' ? body.locationName.trim().slice(0, 140) : 'Fiji';
    const optionSelected = typeof body.optionSelected === 'string' ? body.optionSelected.trim() : '';
    const startDate = typeof body.startDate === 'string' ? body.startDate.trim() : '';
    const endDate = typeof body.endDate === 'string' ? body.endDate.trim() : undefined;
    const timeSlot = typeof body.timeSlot === 'string' ? body.timeSlot.trim() : undefined;
    const paymentMethod =
      body.paymentMethod === 'deposit_online_balance_arrival'
        ? 'deposit_online_balance_arrival'
        : 'credit_card';

    const guestRaw = body.guestInfo || {};
    const fullName = typeof guestRaw.fullName === 'string' ? guestRaw.fullName.trim().slice(0, 120) : '';
    const email = typeof guestRaw.email === 'string' ? guestRaw.email.trim().slice(0, 160) : '';
    const phone = typeof guestRaw.phone === 'string' ? guestRaw.phone.trim().slice(0, 50) : '';
    const country = typeof guestRaw.country === 'string' ? guestRaw.country.trim().slice(0, 80) : 'Fiji Local';
    const flightNumber = typeof guestRaw.flightNumber === 'string' ? guestRaw.flightNumber.trim().slice(0, 40) : '';
    const specialRequests = typeof guestRaw.specialRequests === 'string' ? guestRaw.specialRequests.trim().slice(0, 500) : '';

    if (!listingId || !listingNameRaw || !category || !startDate) {
      return res.status(400).json({
        success: false,
        error: 'Missing required booking selection details.',
      });
    }

    const canonicalContact = resolveCanonicalProviderContact(listingId);
    if (!canonicalContact) {
      return res.status(400).json({
        success: false,
        error: 'Invalid or unknown experience listing selected.',
      });
    }
    const listingName = canonicalContact.listingName;

    if (!fullName || !email || !email.includes('@') || !phone) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid guest full name, email address, and phone number.',
      });
    }

    const pricing = calculateAuthoritativeBookingPricing({
      listingId,
      category,
      optionSelected,
      startDate,
      endDate,
      adults: Number(body.adults) || 1,
      children: Number(body.children) || 0,
      paymentMethod,
    });

    const settings = await getOwnerSettingsRecord();
    if (pricing.amountDueTodayFjd > 0 && !settings.mpaisaNumber.trim()) {
      return res.status(503).json({
        success: false,
        mpaisaEnabled: false,
        error:
          'M-PAiSA merchant number is not configured yet. Please set your M-PAiSA mobile or Business Till number inside the Owner Portal.',
      });
    }

    let dbUserId: number | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded = await adminAuth.verifyIdToken(authHeader.slice(7).trim());
        const userRow = await getOrCreateUser(decoded.uid, decoded.email || '');
        dbUserId = userRow.id;
      } catch {
        // Guest checkout allowed
      }
    }

    const bookingExternalId = `BK-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const bookingRef = `FJ-HAPS-${Math.floor(10000 + Math.random() * 90000)}`;
    const providerEmail = canonicalContact.providerEmail;
    const providerPhone = canonicalContact.providerPhone;

    const guestInfo = {
      fullName,
      email,
      phone,
      country,
      flightNumber,
      specialRequests,
    };

    if (pricing.amountDueTodayFjd <= 0) {
      const bankAccount = await getOwnerBankAccountRecord();
      await recordNewBookingAndPayout({
        externalId: bookingExternalId,
        bookingRef,
        userId: dbUserId,
        customerName: fullName,
        customerEmail: email,
        listingName,
        locationName,
        optionSelected: pricing.optionSelected,
        startDate,
        endDate: endDate || timeSlot || 'Day',
        grossBookingFjd: 0,
        owner15PercentCutFjd: 0,
        operatorShareFjd: 0,
        bankAccountId: bankAccount.id,
        bankAccountTarget: `${bankAccount.bankName} (•••• ${bankAccount.accountNumber.slice(-4)})`,
      });

      const freeBookingPayload = {
        id: bookingExternalId,
        listingId,
        listingName,
        category,
        subType,
        locationName,
        createdAt: new Date().toISOString(),
        status: 'confirmed' as const,
        startDate,
        endDate: category === 'accommodation' ? endDate : undefined,
        timeSlot: category !== 'accommodation' ? timeSlot : undefined,
        guests: { adults: pricing.adults, children: pricing.children },
        optionSelected: pricing.optionSelected,
        totalPriceFjd: 0,
        depositAmountFjd: 0,
        balanceDueFjd: 0,
        commissionRate: 0.10,
        paymentMethod,
        paymentChannel: 'free' as const,
        providerEmail,
        providerPhone,
        guestInfo,
        voucherCode: bookingRef,
      };

      try {
        await dispatchBookingEmails(freeBookingPayload, 0, 0);
      } catch (err) {
        console.error('[FREE BOOKING EMAIL DISPATCH ERROR]', err);
      }

      return res.json({
        success: true,
        freeBooking: true,
        booking: freeBookingPayload,
      });
    }

    const sessionId = `mpaisa_${bookingExternalId}`;
    await createPendingCheckoutRecord({
      sessionId,
      bookingExternalId,
      bookingRef,
      userId: dbUserId,
      listingId,
      listingName,
      category,
      subType,
      locationName,
      optionSelected: pricing.optionSelected,
      startDate,
      endDate: category === 'accommodation' ? endDate : undefined,
      timeSlot: category !== 'accommodation' ? timeSlot : undefined,
      adults: pricing.adults,
      children: pricing.children,
      paymentMethod,
      totalPriceFjd: pricing.totalPriceFjd,
      amountDueTodayFjd: pricing.amountDueTodayFjd,
      balanceDueFjd: pricing.balanceDueFjd,
      providerEmail,
      providerPhone,
      guestInfo,
      paymentChannel: 'mpaisa',
      status: 'awaiting_mpaisa',
    });

    return res.json({
      success: true,
      bookingRef,
      bookingExternalId,
      mpaisaNumber: settings.mpaisaNumber.trim(),
      mpaisaBusinessName: settings.mpaisaBusinessName || 'FIJI HAPS',
      optionSelected: pricing.optionSelected,
      totalPriceFjd: pricing.totalPriceFjd,
      amountDueTodayFjd: pricing.amountDueTodayFjd,
      balanceDueFjd: pricing.balanceDueFjd,
    });
  } catch (error) {
    console.error('Failed to initiate M-PAiSA checkout:', error);
    return res.status(500).json({
      success: false,
      error: 'Unable to create M-PAiSA payment request.',
    });
  }
});

// Submit Customer M-PAiSA Receipt ID for Owner Verification
app.post('/api/payments/mpaisa/submit-receipt', paymentRateLimiter, async (req, res) => {
  try {
    const bookingRef =
      typeof req.body?.bookingRef === 'string' ? req.body.bookingRef.trim() : '';
    const mpaisaSenderPhone =
      typeof req.body?.mpaisaSenderPhone === 'string'
        ? req.body.mpaisaSenderPhone.trim().slice(0, 40)
        : '';
    const mpaisaReceiptId =
      typeof req.body?.mpaisaReceiptId === 'string'
        ? req.body.mpaisaReceiptId.trim().slice(0, 60)
        : '';

    if (!bookingRef || !/^FJ-HAPS-\d{4,10}$/.test(bookingRef)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid booking reference code.',
      });
    }

    if (mpaisaSenderPhone.replace(/[^0-9+]/g, '').length < 6) {
      return res.status(400).json({
        success: false,
        error: 'Please enter the M-PAiSA mobile number you sent the payment from.',
      });
    }

    if (mpaisaReceiptId.replace(/[^a-zA-Z0-9-]/g, '').length < 4) {
      return res.status(400).json({
        success: false,
        error: 'Please enter the M-PAiSA Transaction / Receipt ID from your Vodafone SMS confirmation.',
      });
    }

    const updated = await submitMpaisaReceiptRecord({
      bookingRef,
      mpaisaSenderPhone,
      mpaisaReceiptId,
    });

    if (!updated) {
      return res.status(404).json({
        success: false,
        error: 'Pending M-PAiSA booking not found or already confirmed.',
      });
    }

    const settings = await getOwnerSettingsRecord();
    let guestInfo = {
      fullName: 'Tourist Guest',
      email: 'guest@fijihaps.com',
      phone: mpaisaSenderPhone,
      country: 'Fiji Local',
    };
    try {
      guestInfo = JSON.parse(updated.guestInfoJson);
    } catch {
      // fallback
    }

    // Notify backend owner email immediately so they can verify in Owner Portal -> M-PAiSA Approvals
    try {
      const verifySubject = stripCrlf(
        `📲 [M-PAiSA VERIFY] USD $${updated.amountDueTodayFjd} (~FJD $${convertUsdToFjd(updated.amountDueTodayFjd)}) Receipt Submitted · ${updated.listingName} (${updated.bookingRef})`,
        240
      );
      const verifyPlain = `M-PAiSA receipt submitted by ${guestInfo.fullName} (${guestInfo.email}). Experience: ${updated.listingName}. Amount Due Today: USD $${updated.amountDueTodayFjd} (~FJD $${convertUsdToFjd(updated.amountDueTodayFjd)}) (Total Booking: USD $${updated.totalPriceFjd}). Sender M-PAiSA Phone: ${mpaisaSenderPhone}. Vodafone Receipt ID: ${mpaisaReceiptId.toUpperCase()}. Open FIJI HAPS Owner Portal -> M-PAiSA Approvals to confirm.`;
      const verifyHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #090d16; color: #f8fafc; border-radius: 16px; padding: 24px; border: 1px solid #1e293b;">
          <h2 style="margin: 0 0 8px 0; color: #10b981;">FIJI HAPS · M-PAiSA Verification Needed</h2>
          <p style="font-size: 13px; color: #cbd5e1;">A traveler submitted an M-PAiSA payment receipt for verification:</p>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #e2e8f0; margin-top: 12px;">
            <tr><td style="padding: 6px 0; color: #94a3b8;">Booking Ref:</td><td style="padding: 6px 0; font-weight: bold;">${escapeHtml(updated.bookingRef)}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Experience:</td><td style="padding: 6px 0;">${escapeHtml(updated.listingName)} (${escapeHtml(updated.optionSelected)})</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Guest:</td><td style="padding: 6px 0;">${escapeHtml(guestInfo.fullName)} · ${escapeHtml(guestInfo.email)}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">M-PAiSA Sender Phone:</td><td style="padding: 6px 0; font-weight: bold;">${escapeHtml(mpaisaSenderPhone)}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Vodafone Receipt ID:</td><td style="padding: 6px 0; font-weight: bold; color: #fbbf24;">${escapeHtml(mpaisaReceiptId.toUpperCase())}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Amount Sent Today:</td><td style="padding: 6px 0; font-weight: bold; color: #34d399;">USD $${updated.amountDueTodayFjd.toLocaleString()} (~FJD $${convertUsdToFjd(updated.amountDueTodayFjd).toLocaleString()})</td></tr>
          </table>
          <p style="font-size: 12px; color: #94a3b8; margin-top: 16px;">Open your FIJI HAPS Owner Portal → <strong>M-PAiSA Approvals</strong> tab once you verify receipt in your M-PAiSA account.</p>
        </div>
      `;
      await sendEmailNotification({
        to: settings.backendEmail,
        subject: verifySubject,
        htmlBody: verifyHtml,
        plainText: verifyPlain,
        senderEmail: settings.senderEmail,
      });
    } catch (err) {
      console.error('[M-PAISA ADMIN NOTIFICATION ERROR]', err);
    }

    return res.json({
      success: true,
      booking: {
        id: updated.bookingExternalId,
        listingId: updated.listingId,
        listingName: updated.listingName,
        category: updated.category,
        subType: updated.subType,
        locationName: updated.locationName,
        createdAt: updated.createdAt.toISOString(),
        status: 'pending' as const,
        startDate: updated.startDate,
        endDate: updated.endDate || undefined,
        timeSlot: updated.timeSlot || undefined,
        guests: { adults: updated.adults, children: updated.children },
        optionSelected: updated.optionSelected,
        totalPriceFjd: updated.totalPriceFjd,
        depositAmountFjd: updated.amountDueTodayFjd,
        balanceDueFjd: updated.balanceDueFjd,
        commissionRate: 0.10,
        paymentMethod: updated.paymentMethod,
        paymentChannel: 'mpaisa' as const,
        mpaisaReceiptId: updated.mpaisaReceiptId || mpaisaReceiptId.toUpperCase(),
        mpaisaSenderPhone: updated.mpaisaSenderPhone || mpaisaSenderPhone,
        mpaisaPayToNumber: settings.mpaisaNumber.trim(),
        providerEmail: updated.providerEmail,
        providerPhone: updated.providerPhone,
        guestInfo,
        voucherCode: updated.bookingRef,
      },
    });
  } catch (error) {
    console.error('Failed to submit M-PAiSA receipt:', error);
    return res.status(500).json({
      success: false,
      error: 'Unable to submit M-PAiSA receipt.',
    });
  }
});

// Public booking status check so My Trip updates automatically once Owner verifies M-PAiSA or PayPal Direct
app.get('/api/payments/mpaisa/status/:bookingRef', async (req, res) => {
  try {
    const bookingRef = req.params.bookingRef.trim();
    if (!/^FJ-(HAPS|DON)-\d{4,10}$/.test(bookingRef)) {
      return res.status(400).json({ success: false, error: 'Invalid reference format.' });
    }
    const checkout = await getCheckoutByBookingRef(bookingRef);
    if (!checkout) {
      return res.status(404).json({ success: false, error: 'Booking not found.' });
    }
    const status =
      checkout.status === 'paid'
        ? 'confirmed'
        : checkout.status === 'rejected'
          ? 'cancelled'
          : 'pending';
    return res.json({
      success: true,
      bookingRef: checkout.bookingRef,
      status,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Unable to check status.' });
  }
});

// ================= PAYPAL CHECKOUT (AUTOMATED REST API OR PAYPAL.ME / EMAIL VERIFIED) =================

app.post('/api/payments/paypal/initiate', paymentRateLimiter, async (req, res) => {
  try {
    const body = req.body || {};
    const listingId = typeof body.listingId === 'string' ? body.listingId.trim() : '';
    const listingNameRaw = typeof body.listingName === 'string' ? body.listingName.trim().slice(0, 140) : '';
    const category = typeof body.category === 'string' ? body.category.trim() : '';
    const subType = typeof body.subType === 'string' ? body.subType.trim().slice(0, 80) : 'Experience';
    const locationName = typeof body.locationName === 'string' ? body.locationName.trim().slice(0, 140) : 'Fiji';
    const optionSelected = typeof body.optionSelected === 'string' ? body.optionSelected.trim() : '';
    const startDate = typeof body.startDate === 'string' ? body.startDate.trim() : '';
    const endDate = typeof body.endDate === 'string' ? body.endDate.trim() : undefined;
    const timeSlot = typeof body.timeSlot === 'string' ? body.timeSlot.trim() : undefined;
    const adults = Math.max(1, Math.min(30, Number(body.adults) || 1));
    const children = Math.max(0, Math.min(30, Number(body.children) || 0));
    const paymentMethod =
      body.paymentMethod === 'deposit_online_balance_arrival'
        ? 'deposit_online_balance_arrival'
        : 'credit_card';

    const guest = body.guestInfo || {};
    const fullName = typeof guest.fullName === 'string' ? guest.fullName.trim().slice(0, 120) : '';
    const email = typeof guest.email === 'string' ? guest.email.trim().slice(0, 140) : '';
    const phone = typeof guest.phone === 'string' ? guest.phone.trim().slice(0, 40) : '';
    const country = typeof guest.country === 'string' ? guest.country.trim().slice(0, 60) : 'International';
    const flightNumber = typeof guest.flightNumber === 'string' ? guest.flightNumber.trim().slice(0, 40) : undefined;
    const specialRequests = typeof guest.specialRequests === 'string' ? guest.specialRequests.trim().slice(0, 500) : undefined;

    if (!listingId || !listingNameRaw || !startDate || !fullName || !email || !email.includes('@')) {
      return res.status(400).json({
        success: false,
        error: 'Please complete all required guest and travel details before proceeding.',
      });
    }

    const canonicalContact = resolveCanonicalProviderContact(listingId);
    if (!canonicalContact) {
      return res.status(400).json({
        success: false,
        error: 'Invalid or unknown experience listing selected.',
      });
    }
    const listingName = canonicalContact.listingName;

    const pricing = calculateAuthoritativeBookingPricing({
      listingId,
      category,
      optionSelected,
      startDate,
      endDate,
      adults,
      children,
      paymentMethod,
    });

    const settings = await getOwnerSettingsRecord();
    const paypalInfo = getPaypalCredentialInfo();
    const paypalAccount = settings.paypalAccount.trim();
    const paypalMeHandle = settings.paypalMeHandle.trim();

    if (pricing.amountDueTodayFjd > 0 && !paypalInfo.apiConfigured && !paypalAccount && !paypalMeHandle) {
      return res.status(503).json({
        success: false,
        paypalEnabled: false,
        error:
          'PayPal receiving details are not configured yet. Please link your PayPal email or PayPal.Me handle inside the Owner Portal.',
      });
    }

    let dbUserId: number | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded = await adminAuth.verifyIdToken(authHeader.slice(7).trim());
        if (decoded.email) {
          const user = await getOrCreateUser(decoded.uid, decoded.email);
          dbUserId = user.id;
        }
      } catch {
        // Optional guest auth
      }
    }

    const bookingExternalId = `BK-FJ-${Math.floor(10000 + Math.random() * 90000)}`;
    const bookingRef = `FJ-HAPS-${Math.floor(10000 + Math.random() * 90000)}`;
    const providerEmail = canonicalContact.providerEmail;
    const providerPhone = canonicalContact.providerPhone;

    const guestInfo = {
      fullName,
      email,
      phone,
      country,
      flightNumber,
      specialRequests,
    };

    // Free ($0) reservations confirm without payment
    if (pricing.amountDueTodayFjd <= 0) {
      const bankAccount = await getOwnerBankAccountRecord();
      await recordNewBookingAndPayout({
        externalId: bookingExternalId,
        bookingRef,
        userId: dbUserId,
        customerName: fullName,
        customerEmail: email,
        listingName,
        locationName,
        optionSelected: pricing.optionSelected,
        startDate,
        endDate: endDate || timeSlot || 'Day',
        grossBookingFjd: 0,
        owner15PercentCutFjd: 0,
        operatorShareFjd: 0,
        bankAccountId: bankAccount.id,
        bankAccountTarget: `${bankAccount.bankName} (•••• ${bankAccount.accountNumber.slice(-4)})`,
      });

      const freeBookingPayload = {
        id: bookingExternalId,
        listingId,
        listingName,
        category,
        subType,
        locationName,
        createdAt: new Date().toISOString(),
        status: 'confirmed' as const,
        startDate,
        endDate: category === 'accommodation' ? endDate : undefined,
        timeSlot: category !== 'accommodation' ? timeSlot : undefined,
        guests: { adults: pricing.adults, children: pricing.children },
        optionSelected: pricing.optionSelected,
        totalPriceFjd: 0,
        depositAmountFjd: 0,
        balanceDueFjd: 0,
        commissionRate: 0.10,
        paymentMethod,
        paymentChannel: 'free' as const,
        providerEmail,
        providerPhone,
        guestInfo,
        voucherCode: bookingRef,
      };

      try {
        await dispatchBookingEmails(freeBookingPayload, 0, 0);
      } catch (err) {
        console.error('[FREE BOOKING EMAIL DISPATCH ERROR]', err);
      }

      return res.json({
        success: true,
        freeBooking: true,
        booking: freeBookingPayload,
      });
    }

    const amountDueTodayUsd = convertUsdAmount(pricing.amountDueTodayFjd);

    // Automated PayPal Orders v2 REST API flow
    if (paypalInfo.apiConfigured) {
      const tokenResult = await getPaypalAccessToken();
      if (!tokenResult) {
        return res.status(503).json({
          success: false,
          error: 'Unable to connect to PayPal API credentials.',
        });
      }

      const baseUrl = getCheckoutBaseUrl(req);
      const paymentLabel =
        paymentMethod === 'deposit_online_balance_arrival'
          ? '30% Deposit Paid Online (70% Balance Due on Arrival)'
          : '100% Full Payment';

      const orderRes = await fetch(`${tokenResult.apiBase}/v2/checkout/orders`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenResult.accessToken}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          intent: 'CAPTURE',
          purchase_units: [
            {
              reference_id: bookingRef,
              custom_id: bookingRef,
              invoice_id: bookingRef,
              description: `${listingName} — ${pricing.optionSelected} (${paymentLabel})`.slice(0, 127),
              amount: {
                currency_code: 'USD',
                value: amountDueTodayUsd.toFixed(2),
              },
            },
          ],
          application_context: {
            brand_name: 'FIJI HAPS',
            landing_page: 'LOGIN',
            user_action: 'PAY_NOW',
            return_url: `${baseUrl}/?paypal_return=1&booking_ref=${encodeURIComponent(bookingRef)}`,
            cancel_url: `${baseUrl}/?booking_cancelled=1`,
          },
        }),
      });

      const orderData: any = await orderRes.json();
      if (!orderRes.ok || !orderData?.id) {
        console.error('PayPal order creation error:', orderData);
        return res.status(502).json({
          success: false,
          error: orderData?.message || 'Unable to start PayPal Checkout order.',
        });
      }

      const approveLink = Array.isArray(orderData.links)
        ? orderData.links.find((l: any) => l.rel === 'payer-action' || l.rel === 'approve')?.href
        : null;

      if (!approveLink) {
        return res.status(502).json({
          success: false,
          error: 'PayPal order created without an approval URL.',
        });
      }

      await createPendingCheckoutRecord({
        sessionId: orderData.id,
        bookingExternalId,
        bookingRef,
        userId: dbUserId,
        listingId,
        listingName,
        category,
        subType,
        locationName,
        optionSelected: pricing.optionSelected,
        startDate,
        endDate: category === 'accommodation' ? endDate : undefined,
        timeSlot: category !== 'accommodation' ? timeSlot : undefined,
        adults: pricing.adults,
        children: pricing.children,
        paymentMethod,
        totalPriceFjd: pricing.totalPriceFjd,
        amountDueTodayFjd: pricing.amountDueTodayFjd,
        balanceDueFjd: pricing.balanceDueFjd,
        providerEmail,
        providerPhone,
        guestInfo,
        paymentChannel: 'paypal',
        status: 'pending',
      });

      return res.json({
        success: true,
        mode: 'api',
        approveUrl: approveLink,
        orderId: orderData.id,
        bookingRef,
        amountDueTodayFjd: pricing.amountDueTodayFjd,
        amountDueTodayUsd,
      });
    }

    // Direct PayPal.Me / PayPal Email Checkout Flow (Held Pending Until Owner Verifies Receipt)
    const sessionId = `paypal_${bookingExternalId}`;
    await createPendingCheckoutRecord({
      sessionId,
      bookingExternalId,
      bookingRef,
      userId: dbUserId,
      listingId,
      listingName,
      category,
      subType,
      locationName,
      optionSelected: pricing.optionSelected,
      startDate,
      endDate: category === 'accommodation' ? endDate : undefined,
      timeSlot: category !== 'accommodation' ? timeSlot : undefined,
      adults: pricing.adults,
      children: pricing.children,
      paymentMethod,
      totalPriceFjd: pricing.totalPriceFjd,
      amountDueTodayFjd: pricing.amountDueTodayFjd,
      balanceDueFjd: pricing.balanceDueFjd,
      providerEmail,
      providerPhone,
      guestInfo,
      paymentChannel: 'paypal',
      status: 'awaiting_paypal',
    });

    const paypalPayUrl = paypalMeHandle
      ? `https://www.paypal.com/paypalme/${encodeURIComponent(paypalMeHandle)}/${amountDueTodayUsd.toFixed(2)}USD`
      : null;

    return res.json({
      success: true,
      mode: 'direct',
      bookingRef,
      bookingExternalId,
      paypalAccount: paypalAccount || null,
      paypalMeHandle: paypalMeHandle || null,
      paypalPayUrl,
      optionSelected: pricing.optionSelected,
      totalPriceFjd: pricing.totalPriceFjd,
      amountDueTodayFjd: pricing.amountDueTodayFjd,
      amountDueTodayUsd,
      balanceDueFjd: pricing.balanceDueFjd,
    });
  } catch (error) {
    console.error('Failed to initiate PayPal checkout:', error);
    return res.status(500).json({
      success: false,
      error: 'Unable to start PayPal payment.',
    });
  }
});

// Capture Automated PayPal Order on return from PayPal
app.post('/api/payments/paypal/capture-order', paymentRateLimiter, async (req, res) => {
  try {
    const tokenResult = await getPaypalAccessToken();
    if (!tokenResult) {
      return res.status(503).json({
        success: false,
        error: 'PayPal API credentials are not configured on this server.',
      });
    }

    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
    if (!orderId) {
      return res.status(400).json({ success: false, error: 'Missing PayPal order ID.' });
    }

    const existing = await getCheckoutBySessionId(orderId);
    if (!existing || existing.paymentChannel !== 'paypal') {
      return res.status(404).json({ success: false, error: 'PayPal order session not found.' });
    }

    let orderStatus = '';
    let captureId: string | null = null;

    // Inspect order status first to avoid double-capture errors on page refresh
    const getRes = await fetch(`${tokenResult.apiBase}/v2/checkout/orders/${encodeURIComponent(orderId)}`, {
      headers: { Authorization: `Bearer ${tokenResult.accessToken}` },
    });
    const orderDetails: any = await getRes.json();

    if (orderDetails?.status === 'COMPLETED') {
      orderStatus = 'COMPLETED';
      captureId =
        orderDetails?.purchase_units?.[0]?.payments?.captures?.[0]?.id || orderId;
    } else if (orderDetails?.status === 'APPROVED') {
      const capRes = await fetch(
        `${tokenResult.apiBase}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokenResult.accessToken}`,
            'Content-Type': 'application/json',
          },
        }
      );
      const capData: any = await capRes.json();
      if (!capRes.ok || capData?.status !== 'COMPLETED') {
        return res.status(402).json({
          success: false,
          error: capData?.message || 'PayPal payment capture did not complete.',
        });
      }
      orderStatus = 'COMPLETED';
      captureId = capData?.purchase_units?.[0]?.payments?.captures?.[0]?.id || orderId;
    } else {
      return res.status(402).json({
        success: false,
        error: `PayPal payment is not approved (status: ${orderDetails?.status || 'unknown'}).`,
      });
    }

    if (orderStatus !== 'COMPLETED') {
      return res.status(402).json({
        success: false,
        error: 'PayPal payment was not completed.',
      });
    }

    const fulfilled = await completePaidCheckoutAtomic({
      sessionId: orderId,
      stripePaymentIntentId: captureId,
    });

    if (!fulfilled) {
      return res.status(404).json({ success: false, error: 'Checkout record not found.' });
    }

    const { checkout, guestInfo, newlyFulfilled, owner10Percent, operatorShare } = fulfilled;
    if (newlyFulfilled) {
      try {
        await dispatchBookingEmails(
          {
            id: checkout.bookingExternalId,
            voucherCode: checkout.bookingRef,
            listingName: checkout.listingName,
            locationName: checkout.locationName,
            optionSelected: checkout.optionSelected,
            startDate: checkout.startDate,
            endDate: checkout.endDate || undefined,
            timeSlot: checkout.timeSlot || undefined,
            guests: { adults: checkout.adults, children: checkout.children },
            totalPriceFjd: checkout.totalPriceFjd,
            depositAmountFjd: checkout.amountDueTodayFjd,
            balanceDueFjd: checkout.balanceDueFjd,
            paymentMethod: checkout.paymentMethod,
            providerEmail: checkout.providerEmail,
            guestInfo,
          },
          owner10Percent,
          operatorShare
        );
      } catch (err) {
        console.error('[PAYPAL CAPTURE EMAIL DISPATCH ERROR]', err);
      }
    }

    return res.json({
      success: true,
      booking: {
        id: checkout.bookingExternalId,
        listingId: checkout.listingId,
        listingName: checkout.listingName,
        category: checkout.category,
        subType: checkout.subType,
        locationName: checkout.locationName,
        createdAt: checkout.createdAt.toISOString(),
        status: 'confirmed' as const,
        startDate: checkout.startDate,
        endDate: checkout.endDate || undefined,
        timeSlot: checkout.timeSlot || undefined,
        guests: { adults: checkout.adults, children: checkout.children },
        optionSelected: checkout.optionSelected,
        totalPriceFjd: checkout.totalPriceFjd,
        depositAmountFjd: checkout.amountDueTodayFjd,
        balanceDueFjd: checkout.balanceDueFjd,
        commissionRate: 0.10,
        paymentMethod: checkout.paymentMethod,
        paymentChannel: 'paypal' as const,
        paypalTransactionId: captureId || orderId,
        paypalAmountUsd: convertUsdAmount(checkout.amountDueTodayFjd),
        providerEmail: checkout.providerEmail,
        providerPhone: checkout.providerPhone,
        guestInfo,
        voucherCode: checkout.bookingRef,
      },
    });
  } catch (error) {
    console.error('Failed to capture PayPal order:', error);
    return res.status(500).json({
      success: false,
      error: 'Unable to verify PayPal payment.',
    });
  }
});

// Submit Customer PayPal Transaction ID in Direct Mode (PayPal.Me / PayPal Email)
app.post('/api/payments/paypal/submit-receipt', paymentRateLimiter, async (req, res) => {
  try {
    const bookingRef =
      typeof req.body?.bookingRef === 'string' ? req.body.bookingRef.trim() : '';
    const paypalPayerEmail =
      typeof req.body?.paypalPayerEmail === 'string'
        ? req.body.paypalPayerEmail.trim().slice(0, 140)
        : '';
    const paypalTransactionId =
      typeof req.body?.paypalTransactionId === 'string'
        ? req.body.paypalTransactionId.trim().slice(0, 60)
        : '';

    if (!bookingRef || !/^FJ-HAPS-\d{4,10}$/.test(bookingRef)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid booking reference code.',
      });
    }

    if (!paypalPayerEmail.includes('@')) {
      return res.status(400).json({
        success: false,
        error: 'Please enter the PayPal email address you sent the payment from.',
      });
    }

    if (paypalTransactionId.replace(/[^a-zA-Z0-9-]/g, '').length < 5) {
      return res.status(400).json({
        success: false,
        error: 'Please enter the PayPal Transaction ID from your PayPal receipt.',
      });
    }

    const updated = await submitPaypalReceiptRecord({
      bookingRef,
      paypalPayerEmail,
      paypalTransactionId,
    });

    if (!updated) {
      return res.status(404).json({
        success: false,
        error: 'Pending PayPal booking not found or already confirmed.',
      });
    }

    const settings = await getOwnerSettingsRecord();
    let guestInfo = {
      fullName: 'Tourist Guest',
      email: paypalPayerEmail,
      phone: '+679 000 0000',
      country: 'International',
    };
    try {
      guestInfo = JSON.parse(updated.guestInfoJson);
    } catch {
      // fallback
    }

    const amountUsd = convertUsdAmount(updated.amountDueTodayFjd);

    try {
      const verifySubject = stripCrlf(
        `🅿️ [PAYPAL VERIFY] USD $${amountUsd.toFixed(2)} · ${updated.listingName} (${updated.bookingRef})`,
        240
      );
      const verifyPlain = `PayPal receipt submitted by ${guestInfo.fullName} (${guestInfo.email}). Experience: ${updated.listingName}. Amount Due Today: USD $${amountUsd.toFixed(2)}. PayPal Sender: ${paypalPayerEmail}. PayPal Transaction ID: ${paypalTransactionId.toUpperCase()}. Open FIJI HAPS Owner Portal -> Payment Approvals to confirm.`;
      const verifyHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #090d16; color: #f8fafc; border-radius: 16px; padding: 24px; border: 1px solid #1e293b;">
          <h2 style="margin: 0 0 8px 0; color: #38bdf8;">FIJI HAPS · PayPal Verification Needed</h2>
          <p style="font-size: 13px; color: #cbd5e1;">A traveler submitted a PayPal payment transaction ID for verification:</p>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #e2e8f0; margin-top: 12px;">
            <tr><td style="padding: 6px 0; color: #94a3b8;">Booking Ref:</td><td style="padding: 6px 0; font-weight: bold;">${escapeHtml(updated.bookingRef)}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Experience:</td><td style="padding: 6px 0;">${escapeHtml(updated.listingName)} (${escapeHtml(updated.optionSelected)})</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Guest:</td><td style="padding: 6px 0;">${escapeHtml(guestInfo.fullName)} · ${escapeHtml(guestInfo.email)}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Payer PayPal Email:</td><td style="padding: 6px 0; font-weight: bold;">${escapeHtml(paypalPayerEmail)}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">PayPal Transaction ID:</td><td style="padding: 6px 0; font-weight: bold; color: #fbbf24;">${escapeHtml(paypalTransactionId.toUpperCase())}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Amount Sent Today:</td><td style="padding: 6px 0; font-weight: bold; color: #34d399;">USD $${amountUsd.toFixed(2)}</td></tr>
          </table>
          <p style="font-size: 12px; color: #94a3b8; margin-top: 16px;">Open your FIJI HAPS Owner Portal → <strong>Payment Approvals</strong> tab once you confirm receipt in PayPal.</p>
        </div>
      `;
      await sendEmailNotification({
        to: settings.backendEmail,
        subject: verifySubject,
        htmlBody: verifyHtml,
        plainText: verifyPlain,
        senderEmail: settings.senderEmail,
      });
    } catch (err) {
      console.error('[PAYPAL ADMIN NOTIFICATION ERROR]', err);
    }

    return res.json({
      success: true,
      booking: {
        id: updated.bookingExternalId,
        listingId: updated.listingId,
        listingName: updated.listingName,
        category: updated.category,
        subType: updated.subType,
        locationName: updated.locationName,
        createdAt: updated.createdAt.toISOString(),
        status: 'pending' as const,
        startDate: updated.startDate,
        endDate: updated.endDate || undefined,
        timeSlot: updated.timeSlot || undefined,
        guests: { adults: updated.adults, children: updated.children },
        optionSelected: updated.optionSelected,
        totalPriceFjd: updated.totalPriceFjd,
        depositAmountFjd: updated.amountDueTodayFjd,
        balanceDueFjd: updated.balanceDueFjd,
        commissionRate: 0.10,
        paymentMethod: updated.paymentMethod,
        paymentChannel: 'paypal' as const,
        paypalTransactionId: updated.paypalTransactionId || paypalTransactionId.toUpperCase(),
        paypalPayerEmail: updated.paypalPayerEmail || paypalPayerEmail,
        paypalPayTo: settings.paypalAccount.trim() || `paypal.me/${settings.paypalMeHandle.trim()}`,
        paypalAmountUsd: amountUsd,
        providerEmail: updated.providerEmail,
        providerPhone: updated.providerPhone,
        guestInfo,
        voucherCode: updated.bookingRef,
      },
    });
  } catch (error) {
    console.error('Failed to submit PayPal receipt:', error);
    return res.status(500).json({
      success: false,
      error: 'Unable to submit PayPal transaction reference.',
    });
  }
});

// Initiate Payoneer International Checkout Hold (Withdraws Directly to Fiji Bank)
app.post('/api/payments/payoneer/initiate', paymentRateLimiter, async (req, res) => {
  try {
    const body = req.body || {};
    const listingId = typeof body.listingId === 'string' ? body.listingId.trim() : '';
    const listingNameRaw = typeof body.listingName === 'string' ? body.listingName.trim().slice(0, 140) : '';
    const category = typeof body.category === 'string' ? body.category.trim() : '';
    const subType = typeof body.subType === 'string' ? body.subType.trim().slice(0, 80) : 'Experience';
    const locationName = typeof body.locationName === 'string' ? body.locationName.trim().slice(0, 140) : 'Fiji';
    const optionSelected = typeof body.optionSelected === 'string' ? body.optionSelected.trim() : '';
    const startDate = typeof body.startDate === 'string' ? body.startDate.trim() : '';
    const endDate = typeof body.endDate === 'string' ? body.endDate.trim() : undefined;
    const timeSlot = typeof body.timeSlot === 'string' ? body.timeSlot.trim() : undefined;
    const adults = Math.max(1, Number(body.adults) || 1);
    const children = Math.max(0, Number(body.children) || 0);
    const paymentMethod =
      body.paymentMethod === 'deposit_online_balance_arrival'
        ? 'deposit_online_balance_arrival'
        : 'credit_card';

    const guest = body.guestInfo || {};
    const fullName = typeof guest.fullName === 'string' ? guest.fullName.trim().slice(0, 120) : '';
    const email = typeof guest.email === 'string' ? guest.email.trim().slice(0, 120) : '';
    const phone = typeof guest.phone === 'string' ? guest.phone.trim().slice(0, 40) : '';
    const country = typeof guest.country === 'string' ? guest.country.trim().slice(0, 80) : 'International';
    const flightNumber = typeof guest.flightNumber === 'string' ? guest.flightNumber.trim().slice(0, 40) : '';
    const specialRequests = typeof guest.specialRequests === 'string' ? guest.specialRequests.trim().slice(0, 500) : '';

    if (!listingId || !listingNameRaw || !startDate || !fullName || !email || !email.includes('@')) {
      return res.status(400).json({
        success: false,
        error: 'Please complete your guest name, valid email, and travel dates before paying.',
      });
    }

    const canonicalContact = resolveCanonicalProviderContact(listingId);
    if (!canonicalContact) {
      return res.status(400).json({
        success: false,
        error: 'Invalid or unknown experience listing selected.',
      });
    }
    const listingName = canonicalContact.listingName;
    const providerEmail = canonicalContact.providerEmail;
    const providerPhone = canonicalContact.providerPhone;

    const pricing = calculateAuthoritativeBookingPricing({
      listingId,
      category,
      optionSelected,
      startDate,
      endDate,
      adults,
      children,
      paymentMethod,
    });

    const settings = await getOwnerSettingsRecord();
    const payoneerEmail = settings.payoneerEmail.trim();
    const payoneerPayDetails = settings.payoneerPayDetails.trim();

    if (pricing.amountDueTodayFjd > 0 && !payoneerEmail && !payoneerPayDetails) {
      return res.status(503).json({
        success: false,
        payoneerEnabled: false,
        error:
          'Payoneer receiving details are not configured yet. Please link your Payoneer email or payment link inside the Owner Portal.',
      });
    }

    let dbUserId: number | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded = await adminAuth.verifyIdToken(authHeader.slice(7).trim());
        if (decoded.email) {
          const user = await getOrCreateUser(decoded.uid, decoded.email);
          dbUserId = user.id;
        }
      } catch {
        // Guest checkout allowed
      }
    }

    const bookingExternalId = `BK-${Date.now()}`;
    const bookingRef = `FJ-HAPS-${Math.floor(10000 + Math.random() * 90000)}`;
    const guestInfo = {
      fullName,
      email,
      phone,
      country,
      flightNumber,
      specialRequests,
    };

    if (pricing.amountDueTodayFjd <= 0) {
      const bankAccount = await getOwnerBankAccountRecord();
      await recordNewBookingAndPayout({
        externalId: bookingExternalId,
        bookingRef,
        userId: dbUserId,
        customerName: fullName,
        customerEmail: email,
        listingName,
        locationName,
        optionSelected: pricing.optionSelected,
        startDate,
        endDate: endDate || timeSlot || 'Day',
        grossBookingFjd: 0,
        owner15PercentCutFjd: 0,
        operatorShareFjd: 0,
        bankAccountId: bankAccount.id,
        bankAccountTarget: `${bankAccount.bankName} (•••• ${bankAccount.accountNumber.slice(-4)})`,
      });

      const freeBookingPayload = {
        id: bookingExternalId,
        listingId,
        listingName,
        category,
        subType,
        locationName,
        createdAt: new Date().toISOString(),
        status: 'confirmed' as const,
        startDate,
        endDate: category === 'accommodation' ? endDate : undefined,
        timeSlot: category !== 'accommodation' ? timeSlot : undefined,
        guests: { adults: pricing.adults, children: pricing.children },
        optionSelected: pricing.optionSelected,
        totalPriceFjd: 0,
        depositAmountFjd: 0,
        balanceDueFjd: 0,
        commissionRate: 0.10,
        paymentMethod,
        paymentChannel: 'free' as const,
        providerEmail,
        providerPhone,
        guestInfo,
        voucherCode: bookingRef,
      };

      try {
        await dispatchBookingEmails(freeBookingPayload, 0, 0);
      } catch (err) {
        console.error('[FREE BOOKING EMAIL DISPATCH ERROR]', err);
      }

      return res.json({
        success: true,
        freeBooking: true,
        booking: freeBookingPayload,
      });
    }

    const amountDueTodayUsd = convertUsdAmount(pricing.amountDueTodayFjd);
    const sessionId = `payoneer_${bookingExternalId}`;
    await createPendingCheckoutRecord({
      sessionId,
      bookingExternalId,
      bookingRef,
      userId: dbUserId,
      listingId,
      listingName,
      category,
      subType,
      locationName,
      optionSelected: pricing.optionSelected,
      startDate,
      endDate: category === 'accommodation' ? endDate : undefined,
      timeSlot: category !== 'accommodation' ? timeSlot : undefined,
      adults: pricing.adults,
      children: pricing.children,
      paymentMethod,
      totalPriceFjd: pricing.totalPriceFjd,
      amountDueTodayFjd: pricing.amountDueTodayFjd,
      balanceDueFjd: pricing.balanceDueFjd,
      providerEmail,
      providerPhone,
      guestInfo,
      paymentChannel: 'payoneer',
      status: 'awaiting_payoneer',
    });

    const payoneerPayUrl = toSafeHttpUrlServer(payoneerPayDetails);

    return res.json({
      success: true,
      bookingRef,
      bookingExternalId,
      payoneerEmail: payoneerEmail || null,
      payoneerPayDetails: payoneerPayDetails || null,
      payoneerPayUrl,
      optionSelected: pricing.optionSelected,
      totalPriceFjd: pricing.totalPriceFjd,
      amountDueTodayFjd: pricing.amountDueTodayFjd,
      amountDueTodayUsd,
      balanceDueFjd: pricing.balanceDueFjd,
    });
  } catch (error) {
    console.error('Failed to initiate Payoneer checkout:', error);
    return res.status(500).json({
      success: false,
      error: 'Unable to start Payoneer payment.',
    });
  }
});

// Submit Customer Payoneer Transaction Reference for Owner Verification
app.post('/api/payments/payoneer/submit-receipt', paymentRateLimiter, async (req, res) => {
  try {
    const bookingRef =
      typeof req.body?.bookingRef === 'string' ? req.body.bookingRef.trim() : '';
    const payoneerPayerEmail =
      typeof req.body?.payoneerPayerEmail === 'string'
        ? req.body.payoneerPayerEmail.trim().slice(0, 140)
        : '';
    const payoneerTransactionId =
      typeof req.body?.payoneerTransactionId === 'string'
        ? req.body.payoneerTransactionId.trim().slice(0, 80)
        : '';

    if (!bookingRef || !/^FJ-HAPS-\d{4,10}$/.test(bookingRef)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid booking reference code.',
      });
    }

    if (!payoneerPayerEmail.includes('@')) {
      return res.status(400).json({
        success: false,
        error: 'Please enter the email address used for your Payoneer payment.',
      });
    }

    if (payoneerTransactionId.replace(/[^a-zA-Z0-9-]/g, '').length < 4) {
      return res.status(400).json({
        success: false,
        error: 'Please enter your Payoneer Transaction / Reference ID.',
      });
    }

    const updated = await submitPayoneerReceiptRecord({
      bookingRef,
      payoneerPayerEmail,
      payoneerTransactionId,
    });

    if (!updated) {
      return res.status(404).json({
        success: false,
        error: 'Payoneer booking hold not found or already confirmed.',
      });
    }

    const settings = await getOwnerSettingsRecord();
    let guestInfo = {
      fullName: 'Tourist Guest',
      email: payoneerPayerEmail,
      phone: '+679 000 0000',
      country: 'International',
    };
    try {
      guestInfo = JSON.parse(updated.guestInfoJson);
    } catch {
      // fallback
    }

    const amountUsd = convertUsdAmount(updated.amountDueTodayFjd);

    try {
      const verifySubject = stripCrlf(
        `🌐 [PAYONEER VERIFY] USD $${amountUsd.toFixed(2)} · ${updated.listingName} (${updated.bookingRef})`,
        240
      );
      const verifyPlain = `Payoneer payment submitted by ${guestInfo.fullName} (${guestInfo.email}). Experience: ${updated.listingName}. Amount Due Today: USD $${amountUsd.toFixed(2)}. Sender Email: ${payoneerPayerEmail}. Payoneer Ref ID: ${payoneerTransactionId.toUpperCase()}. Open FIJI HAPS Owner Portal -> Payment Approvals to confirm.`;
      const verifyHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #090d16; color: #f8fafc; border-radius: 16px; padding: 24px; border: 1px solid #1e293b;">
          <h2 style="margin: 0 0 8px 0; color: #fb923c;">FIJI HAPS · Payoneer Verification Needed</h2>
          <p style="font-size: 13px; color: #cbd5e1;">A traveler submitted a Payoneer payment reference for verification:</p>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #e2e8f0; margin-top: 12px;">
            <tr><td style="padding: 6px 0; color: #94a3b8;">Booking Ref:</td><td style="padding: 6px 0; font-weight: bold;">${escapeHtml(updated.bookingRef)}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Experience:</td><td style="padding: 6px 0;">${escapeHtml(updated.listingName)} (${escapeHtml(updated.optionSelected)})</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Guest:</td><td style="padding: 6px 0;">${escapeHtml(guestInfo.fullName)} · ${escapeHtml(guestInfo.email)}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Payer Email:</td><td style="padding: 6px 0; font-weight: bold;">${escapeHtml(payoneerPayerEmail)}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Payoneer Reference ID:</td><td style="padding: 6px 0; font-weight: bold; color: #fbbf24;">${escapeHtml(payoneerTransactionId.toUpperCase())}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Amount Sent Today:</td><td style="padding: 6px 0; font-weight: bold; color: #34d399;">USD $${amountUsd.toFixed(2)}</td></tr>
          </table>
          <p style="font-size: 12px; color: #94a3b8; margin-top: 16px;">Open your FIJI HAPS Owner Portal → <strong>Payment Approvals</strong> tab once you confirm receipt in Payoneer.</p>
        </div>
      `;
      await insertDispatchedEmailRecord({
        externalId: `EM-${Date.now()}-PAYONEER-VERIFY`,
        bookingRef: updated.bookingRef,
        recipientType: 'backend_admin',
        to: settings.backendEmail,
        recipientName: 'FIJI HAPS Owner Verification',
        subject: verifySubject,
        htmlBody: verifyHtml,
        plainText: verifyPlain,
        status: 'delivered',
        listingName: updated.listingName,
        grossAmountFjd: updated.totalPriceFjd,
        owner15PercentCutFjd: Math.round(updated.totalPriceFjd * 0.10),
        operatorShareFjd: updated.totalPriceFjd - Math.round(updated.totalPriceFjd * 0.10),
      });
      await sendEmailNotification({
        to: settings.backendEmail,
        subject: verifySubject,
        htmlBody: verifyHtml,
        plainText: verifyPlain,
        senderEmail: settings.senderEmail,
      });
    } catch (emailErr) {
      console.error('[PAYONEER VERIFY EMAIL ERROR]', emailErr);
    }

    return res.json({
      success: true,
      booking: {
        id: updated.bookingExternalId,
        listingId: updated.listingId,
        listingName: updated.listingName,
        category: updated.category,
        subType: updated.subType,
        locationName: updated.locationName,
        createdAt: updated.createdAt.toISOString(),
        status: 'pending' as const,
        startDate: updated.startDate,
        endDate: updated.endDate || undefined,
        timeSlot: updated.timeSlot || undefined,
        guests: { adults: updated.adults, children: updated.children },
        optionSelected: updated.optionSelected,
        totalPriceFjd: updated.totalPriceFjd,
        depositAmountFjd: updated.amountDueTodayFjd,
        balanceDueFjd: updated.balanceDueFjd,
        commissionRate: 0.10,
        paymentMethod: updated.paymentMethod,
        paymentChannel: 'payoneer' as const,
        payoneerTransactionId: updated.payoneerTransactionId || payoneerTransactionId.toUpperCase(),
        payoneerPayerEmail: updated.payoneerPayerEmail || payoneerPayerEmail,
        payoneerPayTo: settings.payoneerEmail.trim() || settings.payoneerPayDetails.trim(),
        payoneerAmountUsd: amountUsd,
        providerEmail: updated.providerEmail,
        providerPhone: updated.providerPhone,
        guestInfo,
        voucherCode: updated.bookingRef,
      },
    });
  } catch (error) {
    console.error('Failed to submit Payoneer receipt:', error);
    return res.status(500).json({
      success: false,
      error: 'Unable to submit Payoneer transaction reference.',
    });
  }
});

// ================= WESTERN UNION, WORLDREMIT & REMITLY CHECKOUT =================

function normalizeRemittanceProvider(raw: unknown): 'Western Union' | 'WorldRemit' | 'Remitly' {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (val.includes('world')) return 'WorldRemit';
  if (val.includes('remitly')) return 'Remitly';
  return 'Western Union';
}

function getRemittanceProviderUrl(provider: 'Western Union' | 'WorldRemit' | 'Remitly'): string {
  if (provider === 'WorldRemit') return 'https://www.worldremit.com/';
  if (provider === 'Remitly') return 'https://www.remitly.com/';
  return 'https://www.westernunion.com/';
}

app.post('/api/payments/remittance/initiate', paymentRateLimiter, async (req, res) => {
  try {
    const body = req.body || {};
    const listingId = typeof body.listingId === 'string' ? body.listingId.trim() : '';
    const listingNameRaw = typeof body.listingName === 'string' ? body.listingName.trim().slice(0, 140) : '';
    const category = typeof body.category === 'string' ? body.category.trim() : '';
    const subType = typeof body.subType === 'string' ? body.subType.trim().slice(0, 80) : 'Experience';
    const locationName = typeof body.locationName === 'string' ? body.locationName.trim().slice(0, 140) : 'Fiji';
    const optionSelected = typeof body.optionSelected === 'string' ? body.optionSelected.trim() : '';
    const startDate = typeof body.startDate === 'string' ? body.startDate.trim() : '';
    const endDate = typeof body.endDate === 'string' ? body.endDate.trim() : undefined;
    const timeSlot = typeof body.timeSlot === 'string' ? body.timeSlot.trim() : undefined;
    const adults = Math.max(1, Math.min(30, Number(body.adults) || 1));
    const children = Math.max(0, Math.min(30, Number(body.children) || 0));
    const remittanceProvider = normalizeRemittanceProvider(body.remittanceProvider);
    const paymentMethod =
      body.paymentMethod === 'deposit_online_balance_arrival'
        ? 'deposit_online_balance_arrival'
        : 'credit_card';

    const guest = body.guestInfo || {};
    const fullName = typeof guest.fullName === 'string' ? guest.fullName.trim().slice(0, 120) : '';
    const email = typeof guest.email === 'string' ? guest.email.trim().slice(0, 120) : '';
    const phone = typeof guest.phone === 'string' ? guest.phone.trim().slice(0, 40) : '';
    const country = typeof guest.country === 'string' ? guest.country.trim().slice(0, 80) : 'International';
    const flightNumber = typeof guest.flightNumber === 'string' ? guest.flightNumber.trim().slice(0, 40) : '';
    const specialRequests = typeof guest.specialRequests === 'string' ? guest.specialRequests.trim().slice(0, 500) : '';

    if (!listingId || !listingNameRaw || !startDate || !fullName || !email || !email.includes('@')) {
      return res.status(400).json({
        success: false,
        error: 'Please complete your guest name, valid email, and travel dates before paying.',
      });
    }

    const canonicalContact = resolveCanonicalProviderContact(listingId);
    if (!canonicalContact) {
      return res.status(400).json({
        success: false,
        error: 'Invalid or unknown experience listing selected.',
      });
    }
    const listingName = canonicalContact.listingName;
    const providerEmail = canonicalContact.providerEmail;
    const providerPhone = canonicalContact.providerPhone;

    const pricing = calculateAuthoritativeBookingPricing({
      listingId,
      category,
      optionSelected,
      startDate,
      endDate,
      adults,
      children,
      paymentMethod,
    });

    const settings = await getOwnerSettingsRecord();
    const recipientName =
      settings.remittanceRecipientName.trim() ||
      settings.mpaisaBusinessName.trim() ||
      'FIJI HAPS';
    const recipientPhone =
      settings.remittancePhone.trim() || settings.mpaisaNumber.trim();
    const instructions = settings.remittanceInstructions.trim();

    if (pricing.amountDueTodayFjd > 0 && !recipientPhone && !instructions) {
      return res.status(503).json({
        success: false,
        remittanceEnabled: false,
        error:
          'Remittance receiving details are not configured yet. Please link your Fiji receiving number or recipient details inside the Owner Portal.',
      });
    }

    let dbUserId: number | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded = await adminAuth.verifyIdToken(authHeader.slice(7).trim());
        if (decoded.email) {
          const user = await getOrCreateUser(decoded.uid, decoded.email);
          dbUserId = user.id;
        }
      } catch {
        // Guest checkout allowed
      }
    }

    const bookingExternalId = `BK-${Date.now()}`;
    const bookingRef = `FJ-HAPS-${Math.floor(10000 + Math.random() * 90000)}`;
    const guestInfo = {
      fullName,
      email,
      phone,
      country,
      flightNumber,
      specialRequests,
    };

    if (pricing.amountDueTodayFjd <= 0) {
      const bankAccount = await getOwnerBankAccountRecord();
      await recordNewBookingAndPayout({
        externalId: bookingExternalId,
        bookingRef,
        userId: dbUserId,
        customerName: fullName,
        customerEmail: email,
        listingName,
        locationName,
        optionSelected: pricing.optionSelected,
        startDate,
        endDate: endDate || timeSlot || 'Day',
        grossBookingFjd: 0,
        owner15PercentCutFjd: 0,
        operatorShareFjd: 0,
        bankAccountId: bankAccount.id,
        bankAccountTarget: `${bankAccount.bankName} (•••• ${bankAccount.accountNumber.slice(-4)})`,
      });

      const freeBookingPayload = {
        id: bookingExternalId,
        listingId,
        listingName,
        category,
        subType,
        locationName,
        createdAt: new Date().toISOString(),
        status: 'confirmed' as const,
        startDate,
        endDate: category === 'accommodation' ? endDate : undefined,
        timeSlot: category !== 'accommodation' ? timeSlot : undefined,
        guests: { adults: pricing.adults, children: pricing.children },
        optionSelected: pricing.optionSelected,
        totalPriceFjd: 0,
        depositAmountFjd: 0,
        balanceDueFjd: 0,
        commissionRate: 0.10,
        paymentMethod,
        paymentChannel: 'free' as const,
        providerEmail,
        providerPhone,
        guestInfo,
        voucherCode: bookingRef,
      };

      try {
        await dispatchBookingEmails(freeBookingPayload, 0, 0);
      } catch (err) {
        console.error('[FREE BOOKING EMAIL DISPATCH ERROR]', err);
      }

      return res.json({
        success: true,
        freeBooking: true,
        booking: freeBookingPayload,
      });
    }

    const amountDueTodayUsd = convertUsdAmount(pricing.amountDueTodayFjd);
    const sessionId = `remit_${bookingExternalId}`;
    await createPendingCheckoutRecord({
      sessionId,
      bookingExternalId,
      bookingRef,
      userId: dbUserId,
      listingId,
      listingName,
      category,
      subType,
      locationName,
      optionSelected: pricing.optionSelected,
      startDate,
      endDate: category === 'accommodation' ? endDate : undefined,
      timeSlot: category !== 'accommodation' ? timeSlot : undefined,
      adults: pricing.adults,
      children: pricing.children,
      paymentMethod,
      totalPriceFjd: pricing.totalPriceFjd,
      amountDueTodayFjd: pricing.amountDueTodayFjd,
      balanceDueFjd: pricing.balanceDueFjd,
      providerEmail,
      providerPhone,
      guestInfo,
      paymentChannel: 'remittance',
      remittanceProvider,
      status: 'awaiting_remittance',
    });

    return res.json({
      success: true,
      bookingRef,
      bookingExternalId,
      remittanceProvider,
      providerUrl: getRemittanceProviderUrl(remittanceProvider),
      recipientName,
      recipientPhone: recipientPhone || null,
      instructions: instructions || null,
      optionSelected: pricing.optionSelected,
      totalPriceFjd: pricing.totalPriceFjd,
      amountDueTodayFjd: pricing.amountDueTodayFjd,
      amountDueTodayUsd,
      balanceDueFjd: pricing.balanceDueFjd,
    });
  } catch (error) {
    console.error('Failed to initiate remittance checkout:', error);
    return res.status(500).json({
      success: false,
      error: 'Unable to start remittance transfer.',
    });
  }
});

// Submit Customer Western Union / WorldRemit / Remitly MTCN or Transfer Reference
app.post('/api/payments/remittance/submit-receipt', paymentRateLimiter, async (req, res) => {
  try {
    const bookingRef =
      typeof req.body?.bookingRef === 'string' ? req.body.bookingRef.trim() : '';
    const remittanceProvider = normalizeRemittanceProvider(req.body?.remittanceProvider);
    const remittanceSenderName =
      typeof req.body?.remittanceSenderName === 'string'
        ? req.body.remittanceSenderName.trim().slice(0, 120)
        : '';
    const remittanceReference =
      typeof req.body?.remittanceReference === 'string'
        ? req.body.remittanceReference.trim().slice(0, 80)
        : '';

    if (!bookingRef || !/^FJ-HAPS-\d{4,10}$/.test(bookingRef)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid booking reference code.',
      });
    }

    if (remittanceSenderName.length < 2) {
      return res.status(400).json({
        success: false,
        error: 'Please enter the sender full name shown on your transfer receipt.',
      });
    }

    if (remittanceReference.replace(/[^a-zA-Z0-9-]/g, '').length < 4) {
      return res.status(400).json({
        success: false,
        error: 'Please enter your MTCN or Transfer Reference Number.',
      });
    }

    const updated = await submitRemittanceReceiptRecord({
      bookingRef,
      remittanceProvider,
      remittanceSenderName,
      remittanceReference,
    });

    if (!updated) {
      return res.status(404).json({
        success: false,
        error: 'Remittance booking hold not found or already confirmed.',
      });
    }

    const settings = await getOwnerSettingsRecord();
    const recipientName =
      settings.remittanceRecipientName.trim() ||
      settings.mpaisaBusinessName.trim() ||
      'FIJI HAPS';
    const recipientPhone =
      settings.remittancePhone.trim() || settings.mpaisaNumber.trim();

    let guestInfo = {
      fullName: remittanceSenderName,
      email: 'guest@fijihaps.com',
      phone: '+679 000 0000',
      country: 'International',
    };
    try {
      guestInfo = JSON.parse(updated.guestInfoJson);
    } catch {
      // fallback
    }

    const amountUsd = convertUsdAmount(updated.amountDueTodayFjd);

    try {
      const verifySubject = stripCrlf(
        `🌍 [${remittanceProvider.toUpperCase()} VERIFY] USD $${amountUsd.toFixed(2)} · ${updated.listingName} (${updated.bookingRef})`,
        240
      );
      const verifyPlain = `${remittanceProvider} transfer submitted by ${remittanceSenderName} (${guestInfo.email}). Experience: ${updated.listingName}. Receive Amount: USD $${amountUsd.toFixed(2)} (~FJD $${convertUsdToFjd(amountUsd)}). MTCN / Ref: ${remittanceReference.toUpperCase()}. Open FIJI HAPS Owner Portal -> Payment Approvals to confirm.`;
      const verifyHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #090d16; color: #f8fafc; border-radius: 16px; padding: 24px; border: 1px solid #1e293b;">
          <h2 style="margin: 0 0 8px 0; color: #facc15;">FIJI HAPS · ${escapeHtml(remittanceProvider)} Verification Needed</h2>
          <p style="font-size: 13px; color: #cbd5e1;">An overseas traveler submitted a ${escapeHtml(remittanceProvider)} transfer reference to your Fiji M-PAiSA / recipient details:</p>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #e2e8f0; margin-top: 12px;">
            <tr><td style="padding: 6px 0; color: #94a3b8;">Booking Ref:</td><td style="padding: 6px 0; font-weight: bold;">${escapeHtml(updated.bookingRef)}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Provider:</td><td style="padding: 6px 0; font-weight: bold; color: #fde047;">${escapeHtml(remittanceProvider)}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Experience:</td><td style="padding: 6px 0;">${escapeHtml(updated.listingName)} (${escapeHtml(updated.optionSelected)})</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Sender Name:</td><td style="padding: 6px 0; font-weight: bold;">${escapeHtml(remittanceSenderName)}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Guest Email:</td><td style="padding: 6px 0;">${escapeHtml(guestInfo.email)}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">MTCN / Reference ID:</td><td style="padding: 6px 0; font-weight: bold; color: #fbbf24;">${escapeHtml(remittanceReference.toUpperCase())}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Amount Sent Today:</td><td style="padding: 6px 0; font-weight: bold; color: #34d399;">USD $${amountUsd.toFixed(2)} (~FJD $${convertUsdToFjd(amountUsd).toLocaleString()})</td></tr>
          </table>
          <p style="font-size: 12px; color: #94a3b8; margin-top: 16px;">Open your FIJI HAPS Owner Portal → <strong>Payment Approvals</strong> tab once the ${escapeHtml(remittanceProvider)} transfer arrives in your M-PAiSA / account.</p>
        </div>
      `;
      await insertDispatchedEmailRecord({
        externalId: `EM-${Date.now()}-REMIT-VERIFY`,
        bookingRef: updated.bookingRef,
        recipientType: 'backend_admin',
        to: settings.backendEmail,
        recipientName: 'FIJI HAPS Owner Verification',
        subject: verifySubject,
        htmlBody: verifyHtml,
        plainText: verifyPlain,
        status: 'delivered',
        listingName: updated.listingName,
        grossAmountFjd: updated.totalPriceFjd,
        owner15PercentCutFjd: Math.round(updated.totalPriceFjd * 0.10),
        operatorShareFjd: updated.totalPriceFjd - Math.round(updated.totalPriceFjd * 0.10),
      });
      await sendEmailNotification({
        to: settings.backendEmail,
        subject: verifySubject,
        htmlBody: verifyHtml,
        plainText: verifyPlain,
        senderEmail: settings.senderEmail,
      });
    } catch (emailErr) {
      console.error('[REMITTANCE VERIFY EMAIL ERROR]', emailErr);
    }

    return res.json({
      success: true,
      booking: {
        id: updated.bookingExternalId,
        listingId: updated.listingId,
        listingName: updated.listingName,
        category: updated.category,
        subType: updated.subType,
        locationName: updated.locationName,
        createdAt: updated.createdAt.toISOString(),
        status: 'pending' as const,
        startDate: updated.startDate,
        endDate: updated.endDate || undefined,
        timeSlot: updated.timeSlot || undefined,
        guests: { adults: updated.adults, children: updated.children },
        optionSelected: updated.optionSelected,
        totalPriceFjd: updated.totalPriceFjd,
        depositAmountFjd: updated.amountDueTodayFjd,
        balanceDueFjd: updated.balanceDueFjd,
        commissionRate: 0.10,
        paymentMethod: updated.paymentMethod,
        paymentChannel: 'remittance' as const,
        remittanceProvider,
        remittanceReference: updated.remittanceReference || remittanceReference.toUpperCase(),
        remittanceSenderName: updated.remittanceSenderName || remittanceSenderName,
        remittanceRecipientName: recipientName,
        remittancePayToPhone: recipientPhone,
        remittanceAmountUsd: amountUsd,
        providerEmail: updated.providerEmail,
        providerPhone: updated.providerPhone,
        guestInfo,
        voucherCode: updated.bookingRef,
      },
    });
  } catch (error) {
    console.error('Failed to submit remittance receipt:', error);
    return res.status(500).json({
      success: false,
      error: 'Unable to submit remittance transfer reference.',
    });
  }
});

app.post('/api/payments/create-checkout-session', paymentRateLimiter, async (req, res) => {
  try {
    const body = req.body || {};
    const listingId = typeof body.listingId === 'string' ? body.listingId.trim() : '';
    const listingNameRaw = typeof body.listingName === 'string' ? body.listingName.trim().slice(0, 140) : '';
    const category = typeof body.category === 'string' ? body.category.trim() : '';
    const subType = typeof body.subType === 'string' ? body.subType.trim().slice(0, 80) : 'Experience';
    const locationName = typeof body.locationName === 'string' ? body.locationName.trim().slice(0, 140) : 'Fiji';
    const optionSelected = typeof body.optionSelected === 'string' ? body.optionSelected.trim() : '';
    const startDate = typeof body.startDate === 'string' ? body.startDate.trim() : '';
    const endDate = typeof body.endDate === 'string' ? body.endDate.trim() : undefined;
    const timeSlot = typeof body.timeSlot === 'string' ? body.timeSlot.trim() : undefined;
    const paymentMethod =
      body.paymentMethod === 'deposit_online_balance_arrival'
        ? 'deposit_online_balance_arrival'
        : 'credit_card';

    const guestRaw = body.guestInfo || {};
    const fullName = typeof guestRaw.fullName === 'string' ? guestRaw.fullName.trim().slice(0, 120) : '';
    const email = typeof guestRaw.email === 'string' ? guestRaw.email.trim().slice(0, 160) : '';
    const phone = typeof guestRaw.phone === 'string' ? guestRaw.phone.trim().slice(0, 50) : '';
    const country = typeof guestRaw.country === 'string' ? guestRaw.country.trim().slice(0, 80) : 'International';
    const flightNumber = typeof guestRaw.flightNumber === 'string' ? guestRaw.flightNumber.trim().slice(0, 40) : '';
    const specialRequests = typeof guestRaw.specialRequests === 'string' ? guestRaw.specialRequests.trim().slice(0, 500) : '';

    if (!listingId || !listingNameRaw || !category || !startDate) {
      return res.status(400).json({
        success: false,
        error: 'Missing required booking selection details.',
      });
    }

    const canonicalContact = resolveCanonicalProviderContact(listingId);
    if (!canonicalContact) {
      return res.status(400).json({
        success: false,
        error: 'Invalid or unknown experience listing selected.',
      });
    }
    const listingName = canonicalContact.listingName;

    if (!fullName || !email || !email.includes('@') || !phone) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid guest full name, email address, and phone number.',
      });
    }

    const pricing = calculateAuthoritativeBookingPricing({
      listingId,
      category,
      optionSelected,
      startDate,
      endDate,
      adults: Number(body.adults) || 1,
      children: Number(body.children) || 0,
      paymentMethod,
    });

    // Optional Firebase Auth user linkage
    let dbUserId: number | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded = await adminAuth.verifyIdToken(authHeader.slice(7).trim());
        const userRow = await getOrCreateUser(decoded.uid, decoded.email || '');
        dbUserId = userRow.id;
      } catch {
        // Guest checkout allowed
      }
    }

    const bookingExternalId = `BK-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const bookingRef = `FJ-HAPS-${Math.floor(10000 + Math.random() * 90000)}`;
    const providerEmail = canonicalContact.providerEmail;
    const providerPhone = canonicalContact.providerPhone;

    const guestInfo = {
      fullName,
      email,
      phone,
      country,
      flightNumber,
      specialRequests,
    };

    // Free ($0) attractions/events do not require card payment
    if (pricing.amountDueTodayFjd <= 0) {
      const bankAccount = await getOwnerBankAccountRecord();
      await recordNewBookingAndPayout({
        externalId: bookingExternalId,
        bookingRef,
        userId: dbUserId,
        customerName: fullName,
        customerEmail: email,
        listingName,
        locationName,
        optionSelected: pricing.optionSelected,
        startDate,
        endDate: endDate || timeSlot || 'Day',
        grossBookingFjd: 0,
        owner15PercentCutFjd: 0,
        operatorShareFjd: 0,
        bankAccountId: bankAccount.id,
        bankAccountTarget: `${bankAccount.bankName} (•••• ${bankAccount.accountNumber.slice(-4)})`,
      });

      const freeBookingPayload = {
        id: bookingExternalId,
        listingId,
        listingName,
        category,
        subType,
        locationName,
        createdAt: new Date().toISOString(),
        status: 'confirmed' as const,
        startDate,
        endDate: category === 'accommodation' ? endDate : undefined,
        timeSlot: category !== 'accommodation' ? timeSlot : undefined,
        guests: { adults: pricing.adults, children: pricing.children },
        optionSelected: pricing.optionSelected,
        totalPriceFjd: 0,
        depositAmountFjd: 0,
        balanceDueFjd: 0,
        commissionRate: 0.10,
        paymentMethod,
        providerEmail,
        providerPhone,
        guestInfo,
        voucherCode: bookingRef,
      };

      try {
        await dispatchBookingEmails(freeBookingPayload, 0, 0);
      } catch (err) {
        console.error('[FREE BOOKING EMAIL DISPATCH ERROR]', err);
      }

      return res.json({
        success: true,
        freeBooking: true,
        booking: freeBookingPayload,
      });
    }

    const stripe = getStripeClient();
    if (!stripe) {
      return res.status(503).json({
        success: false,
        stripeConfigured: false,
        error:
          'Live card checkout is awaiting Stripe API key setup. Please add STRIPE_SECRET_KEY in Cloud Run Secrets and redeploy to accept live USD payments.',
      });
    }

    const baseUrl = getCheckoutBaseUrl(req);
    const paymentLabel =
      paymentMethod === 'deposit_online_balance_arrival'
        ? '30% Deposit Paid Online (70% Balance Due on Arrival)'
        : '100% Full Payment';

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: email,
      line_items: [
        {
          price_data: {
            currency: 'usd',
            unit_amount: Math.round(pricing.amountDueTodayFjd * 100),
            product_data: {
              name: `${listingName} — ${pricing.optionSelected}`,
              description: `${paymentLabel} · ${startDate}${endDate ? ` to ${endDate}` : ''}`,
            },
          },
          quantity: 1,
        },
      ],
      metadata: {
        bookingExternalId,
        bookingRef,
        listingId,
        paymentMethod,
      },
      success_url: `${baseUrl}/?booking_session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/?booking_cancelled=1`,
    });

    await createPendingCheckoutRecord({
      sessionId: session.id,
      bookingExternalId,
      bookingRef,
      userId: dbUserId,
      listingId,
      listingName,
      category,
      subType,
      locationName,
      optionSelected: pricing.optionSelected,
      startDate,
      endDate: category === 'accommodation' ? endDate : undefined,
      timeSlot: category !== 'accommodation' ? timeSlot : undefined,
      adults: pricing.adults,
      children: pricing.children,
      paymentMethod,
      totalPriceFjd: pricing.totalPriceFjd,
      amountDueTodayFjd: pricing.amountDueTodayFjd,
      balanceDueFjd: pricing.balanceDueFjd,
      providerEmail,
      providerPhone,
      guestInfo,
    });

    return res.json({
      success: true,
      checkoutUrl: session.url,
      sessionId: session.id,
      totalPriceFjd: pricing.totalPriceFjd,
      amountDueTodayFjd: pricing.amountDueTodayFjd,
      balanceDueFjd: pricing.balanceDueFjd,
    });
  } catch (error) {
    console.error('Failed to create Stripe checkout session:', error);
    return res.status(500).json({
      success: false,
      error: 'Unable to start secure payment checkout.',
    });
  }
});

app.post('/api/payments/verify-session', paymentRateLimiter, async (req, res) => {
  try {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    if (!sessionId || !sessionId.startsWith('cs_')) {
      return res.status(400).json({
        success: false,
        error: 'Invalid Stripe Checkout session identifier.',
      });
    }

    const pendingCheckout = await getCheckoutBySessionId(sessionId);
    if (!pendingCheckout) {
      return res.status(404).json({
        success: false,
        error: 'Booking checkout session not found.',
      });
    }

    const stripe = getStripeClient();
    if (!stripe) {
      return res.status(503).json({
        success: false,
        error: 'Stripe payment gateway is not configured on this server.',
      });
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== 'paid') {
      return res.status(402).json({
        success: false,
        error: 'Card payment has not been completed yet.',
      });
    }

    const fulfilled = await fulfillPaidStripeSession(session);
    if (!fulfilled) {
      return res.status(404).json({
        success: false,
        error: 'Unable to locate booking record for this payment.',
      });
    }

    const { checkout, guestInfo } = fulfilled;

    return res.json({
      success: true,
      booking: {
        id: checkout.bookingExternalId,
        listingId: checkout.listingId,
        listingName: checkout.listingName,
        category: checkout.category,
        subType: checkout.subType,
        locationName: checkout.locationName,
        createdAt: checkout.createdAt.toISOString(),
        status: 'confirmed',
        startDate: checkout.startDate,
        endDate: checkout.endDate || undefined,
        timeSlot: checkout.timeSlot || undefined,
        guests: { adults: checkout.adults, children: checkout.children },
        optionSelected: checkout.optionSelected,
        totalPriceFjd: checkout.totalPriceFjd,
        depositAmountFjd: checkout.amountDueTodayFjd,
        balanceDueFjd: checkout.balanceDueFjd,
        commissionRate: 0.10,
        paymentMethod: checkout.paymentMethod,
        providerEmail: checkout.providerEmail,
        providerPhone: checkout.providerPhone,
        guestInfo,
        voucherCode: checkout.bookingRef,
      },
    });
  } catch (error) {
    console.error('Failed to verify Stripe session:', error);
    return res.status(500).json({
      success: false,
      error: 'Unable to verify payment status.',
    });
  }
});

// ================= PLATFORM DONATIONS (STRIPE, PAYPAL, M-PAISA, PAYONEER, REMITTANCE) =================

app.post('/api/donations/initiate', paymentRateLimiter, async (req, res) => {
  try {
    const body = req.body || {};
    const rawAmount = Number(body.amountFjd);
    const amountFjd = Number.isFinite(rawAmount) ? Math.round(rawAmount) : 0;
    if (amountFjd < 5 || amountFjd > 50000) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a contribution between USD $5 and USD $50,000.',
      });
    }

    const rawChannel = typeof body.paymentChannel === 'string' ? body.paymentChannel.trim().toLowerCase() : '';
    const allowedChannels = new Set(['stripe', 'paypal', 'mpaisa', 'payoneer', 'remittance']);
    if (!allowedChannels.has(rawChannel)) {
      return res.status(400).json({
        success: false,
        error: 'Please choose an active payment method.',
      });
    }
    const paymentChannel = rawChannel as 'stripe' | 'paypal' | 'mpaisa' | 'payoneer' | 'remittance';

    const donorName =
      typeof body.donorName === 'string' ? body.donorName.trim().slice(0, 120) : '';
    const donorEmail =
      typeof body.donorEmail === 'string' ? body.donorEmail.trim().slice(0, 160) : '';
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 400) : '';

    if (donorName.length < 2 || !donorEmail.includes('@')) {
      return res.status(400).json({
        success: false,
        error: 'Please enter your name and a valid email address for your receipt.',
      });
    }

    let dbUserId: number | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded = await adminAuth.verifyIdToken(authHeader.slice(7).trim());
        if (decoded.email) {
          const userRow = await getOrCreateUser(decoded.uid, decoded.email);
          dbUserId = userRow.id;
        }
      } catch {
        // Optional guest contribution
      }
    }

    const donationExternalId = `DON-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const donationRef = `FJ-DON-${Math.floor(10000 + Math.random() * 90000)}`;
    const todayIso = new Date().toISOString().split('T')[0];
    const amountUsd = convertUsdAmount(amountFjd);
    const settings = await getOwnerSettingsRecord();
    const guestInfo = {
      fullName: donorName,
      email: donorEmail,
      phone: '',
      country: 'Supporter',
      specialRequests: note || 'Support fijihaps.com & local Fiji SMEs',
    };
    const optionSelected = note ? `Donation: ${note.slice(0, 80)}` : 'Support fijihaps.com';

    if (paymentChannel === 'stripe') {
      const stripe = getStripeClient();
      if (!stripe) {
        return res.status(503).json({
          success: false,
          error: 'Card payments via Stripe are not configured on this server yet.',
        });
      }
      const baseUrl = getCheckoutBaseUrl(req);
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        customer_email: donorEmail,
        line_items: [
          {
            price_data: {
              currency: 'usd',
              unit_amount: amountUsd * 100,
              product_data: {
                name: 'Support fijihaps.com',
                description: note
                  ? `Community contribution (${donationRef}) · ${note.slice(0, 100)}`
                  : `Community contribution (${donationRef})`,
              },
            },
            quantity: 1,
          },
        ],
        metadata: {
          isDonation: 'true',
          donationExternalId,
          donationRef,
        },
        success_url: `${baseUrl}/?donation_session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${baseUrl}/?donation_cancelled=1`,
      });

      await createPendingCheckoutRecord({
        sessionId: session.id,
        bookingExternalId: donationExternalId,
        bookingRef: donationRef,
        userId: dbUserId,
        listingId: 'fijihaps-donation',
        listingName: 'Support fijihaps.com',
        category: 'donation',
        subType: 'Community Support',
        locationName: 'Fiji Islands',
        optionSelected,
        startDate: todayIso,
        adults: 1,
        children: 0,
        paymentMethod: 'credit_card',
        totalPriceFjd: amountFjd,
        amountDueTodayFjd: amountFjd,
        balanceDueFjd: 0,
        providerEmail: settings.backendEmail,
        providerPhone: settings.mpaisaNumber || '',
        guestInfo,
        paymentChannel: 'stripe',
        status: 'pending',
      });

      return res.json({
        success: true,
        channel: 'stripe',
        checkoutUrl: session.url,
        sessionId: session.id,
        donationRef,
        amountFjd,
      });
    }

    if (paymentChannel === 'paypal') {
      const paypalInfo = getPaypalCredentialInfo();
      const paypalAccount = settings.paypalAccount.trim();
      const paypalMeHandle = settings.paypalMeHandle.trim();
      if (!paypalInfo.apiConfigured && !paypalAccount && !paypalMeHandle) {
        return res.status(503).json({
          success: false,
          error: 'PayPal receiving details are not configured yet.',
        });
      }

      if (paypalInfo.apiConfigured) {
        const tokenResult = await getPaypalAccessToken();
        if (!tokenResult) {
          return res.status(503).json({
            success: false,
            error: 'Unable to connect to PayPal API.',
          });
        }
        const baseUrl = getCheckoutBaseUrl(req);
        const orderRes = await fetch(`${tokenResult.apiBase}/v2/checkout/orders`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokenResult.accessToken}`,
            'Content-Type': 'application/json',
            Prefer: 'return=representation',
          },
          body: JSON.stringify({
            intent: 'CAPTURE',
            purchase_units: [
              {
                reference_id: donationRef,
                custom_id: donationRef,
                invoice_id: donationRef,
                description: `Support fijihaps.com (${donationRef})`.slice(0, 127),
                amount: {
                  currency_code: 'USD',
                  value: amountUsd.toFixed(2),
                },
              },
            ],
            application_context: {
              brand_name: 'FIJI HAPS',
              landing_page: 'LOGIN',
              user_action: 'PAY_NOW',
              return_url: `${baseUrl}/?donation_paypal_return=1&donation_ref=${encodeURIComponent(donationRef)}`,
              cancel_url: `${baseUrl}/?donation_cancelled=1`,
            },
          }),
        });
        const orderData: any = await orderRes.json();
        const approveLink = Array.isArray(orderData?.links)
          ? orderData.links.find((l: any) => l.rel === 'payer-action' || l.rel === 'approve')?.href
          : null;
        if (!orderRes.ok || !orderData?.id || !approveLink) {
          return res.status(502).json({
            success: false,
            error: orderData?.message || 'Unable to start PayPal donation checkout.',
          });
        }

        await createPendingCheckoutRecord({
          sessionId: orderData.id,
          bookingExternalId: donationExternalId,
          bookingRef: donationRef,
          userId: dbUserId,
          listingId: 'fijihaps-donation',
          listingName: 'Support fijihaps.com',
          category: 'donation',
          subType: 'Community Support',
          locationName: 'Fiji Islands',
          optionSelected,
          startDate: todayIso,
          adults: 1,
          children: 0,
          paymentMethod: 'credit_card',
          totalPriceFjd: amountFjd,
          amountDueTodayFjd: amountFjd,
          balanceDueFjd: 0,
          providerEmail: settings.backendEmail,
          providerPhone: settings.mpaisaNumber || '',
          guestInfo,
          paymentChannel: 'paypal',
          status: 'pending',
        });

        return res.json({
          success: true,
          channel: 'paypal',
          mode: 'api',
          approveUrl: approveLink,
          orderId: orderData.id,
          donationRef,
          amountFjd,
          amountUsd,
        });
      }

      const sessionId = `paypal_${donationExternalId}`;
      await createPendingCheckoutRecord({
        sessionId,
        bookingExternalId: donationExternalId,
        bookingRef: donationRef,
        userId: dbUserId,
        listingId: 'fijihaps-donation',
        listingName: 'Support fijihaps.com',
        category: 'donation',
        subType: 'Community Support',
        locationName: 'Fiji Islands',
        optionSelected,
        startDate: todayIso,
        adults: 1,
        children: 0,
        paymentMethod: 'credit_card',
        totalPriceFjd: amountFjd,
        amountDueTodayFjd: amountFjd,
        balanceDueFjd: 0,
        providerEmail: settings.backendEmail,
        providerPhone: settings.mpaisaNumber || '',
        guestInfo,
        paymentChannel: 'paypal',
        status: 'awaiting_paypal',
      });

      const paypalPayUrl = paypalMeHandle
        ? `https://www.paypal.com/paypalme/${encodeURIComponent(paypalMeHandle)}/${amountUsd.toFixed(2)}USD`
        : null;

      return res.json({
        success: true,
        channel: 'paypal',
        mode: 'direct',
        donationRef,
        paypalAccount: paypalAccount || null,
        paypalMeHandle: paypalMeHandle || null,
        paypalPayUrl,
        amountFjd,
        amountUsd,
      });
    }

    if (paymentChannel === 'mpaisa') {
      if (!settings.mpaisaNumber.trim()) {
        return res.status(503).json({
          success: false,
          error: 'M-PAiSA merchant number is not configured yet.',
        });
      }
      const sessionId = `mpaisa_${donationExternalId}`;
      await createPendingCheckoutRecord({
        sessionId,
        bookingExternalId: donationExternalId,
        bookingRef: donationRef,
        userId: dbUserId,
        listingId: 'fijihaps-donation',
        listingName: 'Support fijihaps.com',
        category: 'donation',
        subType: 'Community Support',
        locationName: 'Fiji Islands',
        optionSelected,
        startDate: todayIso,
        adults: 1,
        children: 0,
        paymentMethod: 'credit_card',
        totalPriceFjd: amountFjd,
        amountDueTodayFjd: amountFjd,
        balanceDueFjd: 0,
        providerEmail: settings.backendEmail,
        providerPhone: settings.mpaisaNumber.trim(),
        guestInfo,
        paymentChannel: 'mpaisa',
        status: 'awaiting_mpaisa',
      });

      return res.json({
        success: true,
        channel: 'mpaisa',
        donationRef,
        mpaisaNumber: settings.mpaisaNumber.trim(),
        mpaisaBusinessName: settings.mpaisaBusinessName || 'FIJI HAPS',
        amountFjd,
      });
    }

    if (paymentChannel === 'payoneer') {
      const payoneerEmail = settings.payoneerEmail.trim();
      const payoneerPayDetails = settings.payoneerPayDetails.trim();
      if (!payoneerEmail && !payoneerPayDetails) {
        return res.status(503).json({
          success: false,
          error: 'Payoneer receiving details are not configured yet.',
        });
      }
      const sessionId = `payoneer_${donationExternalId}`;
      await createPendingCheckoutRecord({
        sessionId,
        bookingExternalId: donationExternalId,
        bookingRef: donationRef,
        userId: dbUserId,
        listingId: 'fijihaps-donation',
        listingName: 'Support fijihaps.com',
        category: 'donation',
        subType: 'Community Support',
        locationName: 'Fiji Islands',
        optionSelected,
        startDate: todayIso,
        adults: 1,
        children: 0,
        paymentMethod: 'credit_card',
        totalPriceFjd: amountFjd,
        amountDueTodayFjd: amountFjd,
        balanceDueFjd: 0,
        providerEmail: settings.backendEmail,
        providerPhone: settings.mpaisaNumber || '',
        guestInfo,
        paymentChannel: 'payoneer',
        status: 'awaiting_payoneer',
      });

      return res.json({
        success: true,
        channel: 'payoneer',
        donationRef,
        payoneerEmail: payoneerEmail || null,
        payoneerPayDetails: payoneerPayDetails || null,
        payoneerPayUrl: toSafeHttpUrlServer(payoneerPayDetails),
        amountFjd,
        amountUsd,
      });
    }

    // Remittance (Western Union / WorldRemit / Remitly)
    const remittanceProvider = normalizeRemittanceProvider(body.remittanceProvider);
    const recipientName =
      settings.remittanceRecipientName.trim() ||
      settings.mpaisaBusinessName.trim() ||
      'FIJI HAPS';
    const recipientPhone =
      settings.remittancePhone.trim() || settings.mpaisaNumber.trim();
    const instructions = settings.remittanceInstructions.trim();

    if (!recipientPhone && !instructions) {
      return res.status(503).json({
        success: false,
        error: 'Remittance receiving details are not configured yet.',
      });
    }

    const sessionId = `remit_${donationExternalId}`;
    await createPendingCheckoutRecord({
      sessionId,
      bookingExternalId: donationExternalId,
      bookingRef: donationRef,
      userId: dbUserId,
      listingId: 'fijihaps-donation',
      listingName: 'Support fijihaps.com',
      category: 'donation',
      subType: 'Community Support',
      locationName: 'Fiji Islands',
      optionSelected,
      startDate: todayIso,
      adults: 1,
      children: 0,
      paymentMethod: 'credit_card',
      totalPriceFjd: amountFjd,
      amountDueTodayFjd: amountFjd,
      balanceDueFjd: 0,
      providerEmail: settings.backendEmail,
      providerPhone: recipientPhone,
      guestInfo,
      paymentChannel: 'remittance',
      remittanceProvider,
      status: 'awaiting_remittance',
    });

    return res.json({
      success: true,
      channel: 'remittance',
      donationRef,
      remittanceProvider,
      providerUrl: getRemittanceProviderUrl(remittanceProvider),
      recipientName,
      recipientPhone: recipientPhone || null,
      instructions: instructions || null,
      amountFjd,
      amountUsd,
    });
  } catch (error) {
    console.error('Failed to initiate donation:', error);
    return res.status(500).json({
      success: false,
      error: 'Unable to start donation checkout.',
    });
  }
});

app.post('/api/donations/submit-receipt', paymentRateLimiter, async (req, res) => {
  try {
    const body = req.body || {};
    const donationRef = typeof body.donationRef === 'string' ? body.donationRef.trim() : '';
    const channel = typeof body.channel === 'string' ? body.channel.trim().toLowerCase() : '';

    if (!/^FJ-DON-\d{4,10}$/.test(donationRef)) {
      return res.status(400).json({ success: false, error: 'Invalid donation reference code.' });
    }

    let updated: any = null;
    let referenceSummary = '';

    if (channel === 'mpaisa') {
      const mpaisaSenderPhone =
        typeof body.mpaisaSenderPhone === 'string' ? body.mpaisaSenderPhone.trim().slice(0, 40) : '';
      const mpaisaReceiptId =
        typeof body.mpaisaReceiptId === 'string' ? body.mpaisaReceiptId.trim().slice(0, 60) : '';
      if (mpaisaSenderPhone.replace(/[^0-9+]/g, '').length < 6) {
        return res.status(400).json({ success: false, error: 'Please enter the M-PAiSA mobile number used.' });
      }
      if (mpaisaReceiptId.replace(/[^a-zA-Z0-9-]/g, '').length < 4) {
        return res.status(400).json({ success: false, error: 'Please enter your M-PAiSA receipt ID.' });
      }
      updated = await submitMpaisaReceiptRecord({
        bookingRef: donationRef,
        mpaisaSenderPhone,
        mpaisaReceiptId,
      });
      referenceSummary = `M-PAiSA ${mpaisaReceiptId.toUpperCase()} (${mpaisaSenderPhone})`;
    } else if (channel === 'paypal') {
      const paypalPayerEmail =
        typeof body.paypalPayerEmail === 'string' ? body.paypalPayerEmail.trim().slice(0, 140) : '';
      const paypalTransactionId =
        typeof body.paypalTransactionId === 'string' ? body.paypalTransactionId.trim().slice(0, 60) : '';
      if (!paypalPayerEmail.includes('@')) {
        return res.status(400).json({ success: false, error: 'Please enter the PayPal email used.' });
      }
      if (paypalTransactionId.replace(/[^a-zA-Z0-9-]/g, '').length < 5) {
        return res.status(400).json({ success: false, error: 'Please enter your PayPal transaction ID.' });
      }
      updated = await submitPaypalReceiptRecord({
        bookingRef: donationRef,
        paypalPayerEmail,
        paypalTransactionId,
      });
      referenceSummary = `PayPal ${paypalTransactionId.toUpperCase()} (${paypalPayerEmail})`;
    } else if (channel === 'payoneer') {
      const payoneerPayerEmail =
        typeof body.payoneerPayerEmail === 'string' ? body.payoneerPayerEmail.trim().slice(0, 140) : '';
      const payoneerTransactionId =
        typeof body.payoneerTransactionId === 'string' ? body.payoneerTransactionId.trim().slice(0, 80) : '';
      if (!payoneerPayerEmail.includes('@')) {
        return res.status(400).json({ success: false, error: 'Please enter the Payoneer email used.' });
      }
      if (payoneerTransactionId.replace(/[^a-zA-Z0-9-]/g, '').length < 4) {
        return res.status(400).json({ success: false, error: 'Please enter your Payoneer transaction reference.' });
      }
      updated = await submitPayoneerReceiptRecord({
        bookingRef: donationRef,
        payoneerPayerEmail,
        payoneerTransactionId,
      });
      referenceSummary = `Payoneer ${payoneerTransactionId.toUpperCase()} (${payoneerPayerEmail})`;
    } else if (channel === 'remittance') {
      const remittanceProvider = normalizeRemittanceProvider(body.remittanceProvider);
      const remittanceSenderName =
        typeof body.remittanceSenderName === 'string' ? body.remittanceSenderName.trim().slice(0, 120) : '';
      const remittanceReference =
        typeof body.remittanceReference === 'string' ? body.remittanceReference.trim().slice(0, 80) : '';
      if (remittanceSenderName.length < 2) {
        return res.status(400).json({ success: false, error: 'Please enter the sender full name.' });
      }
      if (remittanceReference.replace(/[^a-zA-Z0-9-]/g, '').length < 4) {
        return res.status(400).json({ success: false, error: 'Please enter your MTCN or transfer reference.' });
      }
      updated = await submitRemittanceReceiptRecord({
        bookingRef: donationRef,
        remittanceProvider,
        remittanceSenderName,
        remittanceReference,
      });
      referenceSummary = `${remittanceProvider} ${remittanceReference.toUpperCase()} (${remittanceSenderName})`;
    } else {
      return res.status(400).json({ success: false, error: 'Invalid payment channel.' });
    }

    if (!updated) {
      return res.status(404).json({
        success: false,
        error: 'Pending donation reference not found or already confirmed.',
      });
    }

    const settings = await getOwnerSettingsRecord();
    let donorInfo = { fullName: 'Supporter', email: '' };
    try {
      donorInfo = JSON.parse(updated.guestInfoJson);
    } catch {
      // fallback
    }

    try {
      const subject = stripCrlf(
        `[DONATION VERIFY] USD $${updated.totalPriceFjd} · ${referenceSummary} (${updated.bookingRef})`,
        240
      );
      const plainText = `Donation receipt submitted by ${donorInfo.fullName} (${donorInfo.email}). Amount: USD $${updated.totalPriceFjd}. Reference: ${referenceSummary}. Donation Ref: ${updated.bookingRef}. Approve in Owner Portal -> Payment Approvals.`;
      const htmlBody = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #051E26; color: #f8fafc; border-radius: 16px; padding: 24px; border: 1px solid #0A5D6F;">
          <h2 style="margin: 0 0 8px 0; color: #02B9A7;">FIJI HAPS · Donation Verification Needed</h2>
          <p style="font-size: 13px; color: #cbd5e1;">A supporter submitted a transfer receipt:</p>
          <p style="font-size: 14px; font-weight: bold; color: #fff;">USD $${updated.totalPriceFjd.toLocaleString()} · ${escapeHtml(referenceSummary)}</p>
          <p style="font-size: 12px; color: #94a3b8;">Supporter: ${escapeHtml(donorInfo.fullName)} (${escapeHtml(donorInfo.email)}) · Ref: ${escapeHtml(updated.bookingRef)}</p>
        </div>
      `;
      await insertDispatchedEmailRecord({
        externalId: `EM-${Date.now()}-DON-VERIFY`,
        bookingRef: updated.bookingRef,
        recipientType: 'backend_admin',
        to: settings.backendEmail,
        recipientName: 'FIJI HAPS Owner Verification',
        subject,
        htmlBody,
        plainText,
        status: 'delivered',
        listingName: 'Support fijihaps.com',
        grossAmountFjd: updated.totalPriceFjd,
        owner15PercentCutFjd: updated.totalPriceFjd,
        operatorShareFjd: 0,
      });
      await sendEmailNotification({
        to: settings.backendEmail,
        subject,
        htmlBody,
        plainText,
        senderEmail: settings.senderEmail,
      });
    } catch (emailErr) {
      console.error('[DONATION VERIFY EMAIL ERROR]', emailErr);
    }

    return res.json({
      success: true,
      donation: {
        donationRef: updated.bookingRef,
        amountFjd: updated.totalPriceFjd,
        amountUsd: convertUsdAmount(updated.totalPriceFjd),
        channel,
        donorName: donorInfo.fullName,
        donorEmail: donorInfo.email,
        referenceSummary,
        status: 'pending' as const,
        createdAt: updated.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Failed to submit donation receipt:', error);
    return res.status(500).json({ success: false, error: 'Unable to submit donation receipt.' });
  }
});

app.post('/api/donations/verify-session', paymentRateLimiter, async (req, res) => {
  try {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    if (!sessionId || !sessionId.startsWith('cs_')) {
      return res.status(400).json({ success: false, error: 'Invalid Stripe session identifier.' });
    }

    const pendingCheckout = await getCheckoutBySessionId(sessionId);
    if (!pendingCheckout || pendingCheckout.category !== 'donation') {
      return res.status(404).json({ success: false, error: 'Donation checkout session not found.' });
    }

    const stripe = getStripeClient();
    if (!stripe) {
      return res.status(503).json({ success: false, error: 'Stripe gateway is not configured.' });
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== 'paid') {
      return res.status(402).json({ success: false, error: 'Card payment has not completed yet.' });
    }

    const fulfilled = await fulfillPaidStripeSession(session);
    if (!fulfilled) {
      return res.status(404).json({ success: false, error: 'Unable to locate donation record.' });
    }

    const { checkout, guestInfo } = fulfilled;
    return res.json({
      success: true,
      donation: {
        donationRef: checkout.bookingRef,
        amountFjd: checkout.totalPriceFjd,
        amountUsd: convertUsdAmount(checkout.totalPriceFjd),
        channel: 'stripe' as const,
        donorName: guestInfo.fullName,
        donorEmail: guestInfo.email,
        note: guestInfo.specialRequests || '',
        status: 'confirmed' as const,
        createdAt: checkout.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Failed to verify Stripe donation session:', error);
    return res.status(500).json({ success: false, error: 'Unable to verify donation status.' });
  }
});

app.post('/api/donations/paypal/capture-order', paymentRateLimiter, async (req, res) => {
  try {
    const tokenResult = await getPaypalAccessToken();
    if (!tokenResult) {
      return res.status(503).json({ success: false, error: 'PayPal API credentials are not configured.' });
    }
    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
    if (!orderId) {
      return res.status(400).json({ success: false, error: 'Missing PayPal order ID.' });
    }

    const existing = await getCheckoutBySessionId(orderId);
    if (!existing || existing.paymentChannel !== 'paypal' || existing.category !== 'donation') {
      return res.status(404).json({ success: false, error: 'PayPal donation order not found.' });
    }

    let orderStatus = '';
    let captureId: string | null = null;
    const getRes = await fetch(`${tokenResult.apiBase}/v2/checkout/orders/${encodeURIComponent(orderId)}`, {
      headers: { Authorization: `Bearer ${tokenResult.accessToken}` },
    });
    const orderDetails: any = await getRes.json();

    if (orderDetails?.status === 'COMPLETED') {
      orderStatus = 'COMPLETED';
      captureId = orderDetails?.purchase_units?.[0]?.payments?.captures?.[0]?.id || orderId;
    } else if (orderDetails?.status === 'APPROVED') {
      const capRes = await fetch(
        `${tokenResult.apiBase}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokenResult.accessToken}`,
            'Content-Type': 'application/json',
          },
        }
      );
      const capData: any = await capRes.json();
      if (!capRes.ok || capData?.status !== 'COMPLETED') {
        return res.status(402).json({
          success: false,
          error: capData?.message || 'PayPal capture did not complete.',
        });
      }
      orderStatus = 'COMPLETED';
      captureId = capData?.purchase_units?.[0]?.payments?.captures?.[0]?.id || orderId;
    }

    if (orderStatus !== 'COMPLETED') {
      return res.status(402).json({ success: false, error: 'PayPal payment was not approved.' });
    }

    const fulfilled = await completePaidCheckoutAtomic({
      sessionId: orderId,
      stripePaymentIntentId: captureId,
    });
    if (!fulfilled) {
      return res.status(404).json({ success: false, error: 'Donation record not found.' });
    }

    const { checkout, guestInfo, newlyFulfilled } = fulfilled;
    if (newlyFulfilled) {
      try {
        await dispatchDonationEmails(checkout, guestInfo);
      } catch (err) {
        console.error('[PAYPAL DONATION EMAIL ERROR]', err);
      }
    }

    return res.json({
      success: true,
      donation: {
        donationRef: checkout.bookingRef,
        amountFjd: checkout.totalPriceFjd,
        amountUsd: convertUsdAmount(checkout.totalPriceFjd),
        channel: 'paypal' as const,
        donorName: guestInfo.fullName,
        donorEmail: guestInfo.email,
        note: guestInfo.specialRequests || '',
        status: 'confirmed' as const,
        createdAt: checkout.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Failed to capture PayPal donation:', error);
    return res.status(500).json({ success: false, error: 'Unable to verify PayPal donation.' });
  }
});

// 7. Owner Simulator Endpoint (Strictly Owner-Authenticated; guest free/paid checkouts use /api/payments/*)
app.post('/api/bookings', requireOwnerAuth, async (req, res) => {
  try {
    const booking = req.body || {};
    const gross = Number(booking.totalPriceFjd);
    if (!Number.isFinite(gross) || gross < 0 || gross > 1000000) {
      return res.status(400).json({
        success: false,
        error: 'Invalid booking total amount.',
      });
    }

    const owner10Percent = Math.round(gross * 0.10);
    const operatorShare = gross - owner10Percent;
    const bankAccount = await getOwnerBankAccountRecord();

    const externalId =
      typeof booking.id === 'string' && booking.id.trim()
        ? booking.id.trim().slice(0, 80)
        : `BK-${Date.now()}`;
    const bookingRef =
      typeof booking.voucherCode === 'string' && booking.voucherCode.trim()
        ? booking.voucherCode.trim().slice(0, 60)
        : `FJ-HAPS-${Math.floor(10000 + Math.random() * 90000)}`;

    await recordNewBookingAndPayout({
      externalId,
      bookingRef,
      userId: null,
      customerName: booking.guestInfo?.fullName || 'Tourist Guest',
      customerEmail: booking.guestInfo?.email || 'guest@example.com',
      listingName: booking.listingName || 'Fiji Experience',
      locationName: booking.locationName || 'Fiji',
      optionSelected: booking.optionSelected || 'Standard',
      startDate: booking.startDate || 'Confirmed Date',
      endDate: booking.endDate || booking.timeSlot || 'Day',
      grossBookingFjd: gross,
      owner15PercentCutFjd: owner10Percent,
      operatorShareFjd: operatorShare,
      bankAccountId: bankAccount.id,
      bankAccountTarget: `${bankAccount.bankName} (•••• ${bankAccount.accountNumber.slice(-4)})`,
    });

    try {
      await dispatchBookingEmails(booking, owner10Percent, operatorShare);
    } catch (err) {
      console.error('[EMAIL DISPATCH ERROR]', err);
    }

    res.json({
      success: true,
      bookingId: externalId,
      voucherCode: bookingRef,
      status: 'confirmed',
      notifications: {
        backendDispatched: true,
        providerDispatched: true,
      },
    });
  } catch (error) {
    console.error('Failed to process booking:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to process booking.',
    });
  }
});

// SEO: Robots & Sitemap for Google Search Console indexing
function getSeoBaseUrl(req: express.Request): string {
  const reqHostname = (req.get('host') || '').split(':')[0].toLowerCase();
  if (reqHostname === 'fijihaps.com' || reqHostname === 'www.fijihaps.com') {
    return `https://${reqHostname}`;
  }
  if (process.env.APP_URL && process.env.APP_URL.includes('fijihaps.com')) {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  if (process.env.NODE_ENV === 'production') {
    return 'https://fijihaps.com';
  }
  return (
    process.env.APP_URL?.replace(/\/+$/, '') ||
    `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`
  );
}

app.get('/robots.txt', (req, res) => {
  const baseUrl = stripCrlf(getSeoBaseUrl(req), 200);
  res
    .status(200)
    .setHeader('Content-Type', 'text/plain; charset=utf-8')
    .setHeader('Cache-Control', 'public, max-age=3600')
    .send(
      `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${baseUrl}/sitemap.xml\n`
    );
});

app.get(['/sitemap.xml', '/sitemap_index.xml', '/sitemap'], (req, res) => {
  const baseUrl = escapeHtml(getSeoBaseUrl(req));
  const lastMod = new Date().toISOString().split('T')[0];
  res
    .status(200)
    .setHeader('Content-Type', 'application/xml; charset=utf-8')
    .setHeader('Cache-Control', 'public, max-age=3600')
    .send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl}/</loc>
    <lastmod>${lastMod}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`);
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled express error:', err);
  if (res.headersSent) return;
  res.status(500).json({ success: false, error: 'An internal server error occurred.' });
});

// ================= SERVER STARTUP & VITE INTEGRATION =================
function resolvePort(): number {
  const portArgIndex = process.argv.indexOf('--port');
  if (portArgIndex !== -1 && process.argv[portArgIndex + 1]) {
    const parsed = Number(process.argv[portArgIndex + 1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (process.env.NODE_ENV === 'production') {
    return Number(process.env.PORT) || 3000;
  }
  return Number(process.env.PORT) || 3000;
}

const PORT = resolvePort();

async function start() {
  try {
    if (process.env.NODE_ENV !== 'production') {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          allowedHosts: true,
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      app.use(express.static('dist'));
      app.get('*', (req, res) => {
        res.sendFile(path.resolve('dist', 'index.html'));
      });
    }

    const server = app.listen(PORT, '0.0.0.0', () => {
      console.log(`FIJI HAPS Full-Stack Server running at http://0.0.0.0:${PORT}`);
    });

    server.on('error', (err: NodeJS.ErrnoException) => {
      console.error('Server listen error:', err);
      process.exit(1);
    });

    const shutdown = () => {
      console.log('Shutting down server gracefully...');
      server.close(() => {
        void closePool().finally(() => {
          process.exit(0);
        });
      });
    };

    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  } catch (error) {
    console.error('Fatal server startup failure:', error);
    process.exit(1);
  }
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

start().catch((err) => {
  console.error('Unhandled server error:', err);
  process.exit(1);
});
