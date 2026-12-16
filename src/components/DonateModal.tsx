import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Globe,
  Heart,
  Lock,
  Smartphone,
  X,
} from 'lucide-react';
import { toSafeHttpUrl } from '../utils/safeUrl';

export interface VerifiedDonationReceipt {
  donationRef: string;
  amountFjd: number;
  amountUsd?: number;
  channel: 'stripe' | 'paypal' | 'mpaisa' | 'payoneer' | 'remittance';
  donorName: string;
  donorEmail: string;
  note?: string;
  referenceSummary?: string;
  status: 'confirmed' | 'pending';
  createdAt: string;
}

interface DonateModalProps {
  isOpen: boolean;
  initialReceipt?: VerifiedDonationReceipt | null;
  onClose: () => void;
}

type PaymentChannel = 'stripe' | 'paypal' | 'mpaisa' | 'payoneer' | 'remittance';

const PRESET_AMOUNTS = [10, 25, 50, 100, 250];

export const DonateModal: React.FC<DonateModalProps> = ({
  isOpen,
  initialReceipt = null,
  onClose,
}) => {
  const [step, setStep] = useState<'form' | 'verify' | 'receipt'>('form');
  const [amountFjd, setAmountFjd] = useState<number>(25);
  const [donorName, setDonorName] = useState<string>('');
  const [donorEmail, setDonorEmail] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [channel, setChannel] = useState<PaymentChannel>('stripe');
  const [remittanceProvider, setRemittanceProvider] = useState<'Western Union' | 'WorldRemit' | 'Remitly'>('Western Union');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [gatewayConfig, setGatewayConfig] = useState<{
    loaded: boolean;
    stripeConfigured: boolean;
    mpaisaEnabled: boolean;
    mpaisaNumber: string | null;
    mpaisaBusinessName: string;
    paypalEnabled: boolean;
    paypalApiConfigured: boolean;
    paypalAccount: string | null;
    paypalMeHandle: string | null;
    payoneerEnabled: boolean;
    payoneerEmail: string | null;
    payoneerPayDetails: string | null;
    remittanceEnabled: boolean;
    remittanceRecipientName: string;
    remittancePhone: string | null;
    remittanceInstructions: string | null;
    usdToFjdRate: number;
  }>({
    loaded: false,
    stripeConfigured: false,
    mpaisaEnabled: false,
    mpaisaNumber: null,
    mpaisaBusinessName: 'FIJI HAPS',
    paypalEnabled: false,
    paypalApiConfigured: false,
    paypalAccount: null,
    paypalMeHandle: null,
    payoneerEnabled: false,
    payoneerEmail: null,
    payoneerPayDetails: null,
    remittanceEnabled: false,
    remittanceRecipientName: 'FIJI HAPS',
    remittancePhone: null,
    remittanceInstructions: null,
    usdToFjdRate: 2.22,
  });

  // Pending manual verification payload from /api/donations/initiate
  const [pendingDetails, setPendingDetails] = useState<{
    donationRef: string;
    channel: PaymentChannel;
    amountFjd: number;
    amountUsd: number;
    mpaisaNumber?: string;
    mpaisaBusinessName?: string;
    paypalAccount?: string | null;
    paypalMeHandle?: string | null;
    paypalPayUrl?: string | null;
    payoneerEmail?: string | null;
    payoneerPayDetails?: string | null;
    payoneerPayUrl?: string | null;
    remittanceProvider?: 'Western Union' | 'WorldRemit' | 'Remitly';
    providerUrl?: string;
    recipientName?: string;
    recipientPhone?: string | null;
    instructions?: string | null;
  } | null>(null);

  // Manual receipt input states
  const [mpaisaSenderPhone, setMpaisaSenderPhone] = useState<string>('');
  const [mpaisaReceiptId, setMpaisaReceiptId] = useState<string>('');
  const [paypalPayerEmail, setPaypalPayerEmail] = useState<string>('');
  const [paypalTransactionId, setPaypalTransactionId] = useState<string>('');
  const [payoneerPayerEmail, setPayoneerPayerEmail] = useState<string>('');
  const [payoneerTransactionId, setPayoneerTransactionId] = useState<string>('');
  const [remittanceSenderName, setRemittanceSenderName] = useState<string>('');
  const [remittanceReference, setRemittanceReference] = useState<string>('');
  const [externalRedirectUrl, setExternalRedirectUrl] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<VerifiedDonationReceipt | null>(null);

  // Sync live payment configuration when modal opens
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    fetch('/api/payments/config')
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const cfg = {
          loaded: true,
          stripeConfigured: Boolean(data.stripeConfigured),
          mpaisaEnabled: Boolean(data.mpaisaEnabled),
          mpaisaNumber: data.mpaisaNumber || null,
          mpaisaBusinessName: data.mpaisaBusinessName || 'FIJI HAPS',
          paypalEnabled: Boolean(data.paypalEnabled),
          paypalApiConfigured: Boolean(data.paypalApiConfigured),
          paypalAccount: data.paypalAccount || null,
          paypalMeHandle: data.paypalMeHandle || null,
          payoneerEnabled: Boolean(data.payoneerEnabled),
          payoneerEmail: data.payoneerEmail || null,
          payoneerPayDetails: data.payoneerPayDetails || null,
          remittanceEnabled: Boolean(data.remittanceEnabled),
          remittanceRecipientName: data.remittanceRecipientName || 'FIJI HAPS',
          remittancePhone: data.remittancePhone || null,
          remittanceInstructions: data.remittanceInstructions || null,
          usdToFjdRate: typeof data.usdToFjdRate === 'number' ? data.usdToFjdRate : 2.22,
        };
        setGatewayConfig(cfg);

        // Select the first active channel automatically
        if (cfg.stripeConfigured) setChannel('stripe');
        else if (cfg.paypalEnabled) setChannel('paypal');
        else if (cfg.mpaisaEnabled) setChannel('mpaisa');
        else if (cfg.payoneerEnabled) setChannel('payoneer');
        else if (cfg.remittanceEnabled) setChannel('remittance');
      })
      .catch(() => {
        if (!cancelled) {
          setGatewayConfig((prev) => ({ ...prev, loaded: true }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // Reset or jump to verified receipt
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setExternalRedirectUrl(null);
    if (initialReceipt) {
      setReceipt(initialReceipt);
      setStep('receipt');
    } else {
      setReceipt(null);
      setPendingDetails(null);
      setStep('form');
    }
  }, [isOpen, initialReceipt]);

  if (!isOpen) return null;

  const hasAnyGateway =
    gatewayConfig.stripeConfigured ||
    gatewayConfig.paypalEnabled ||
    gatewayConfig.mpaisaEnabled ||
    gatewayConfig.payoneerEnabled ||
    gatewayConfig.remittanceEnabled;

  const estimatedFjd = Math.max(1, Math.round(amountFjd * gatewayConfig.usdToFjdRate));

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleInitiateDonation = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanAmount = Math.round(Number(amountFjd) || 0);
    if (cleanAmount < 5 || cleanAmount > 50000) {
      setErrorMsg('Please select or enter a contribution between USD $5 and USD $50,000.');
      return;
    }
    if (donorName.trim().length < 2 || !donorEmail.trim().includes('@')) {
      setErrorMsg('Please enter your name and a valid email address so we can send a receipt.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/donations/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountFjd: cleanAmount,
          paymentChannel: channel,
          remittanceProvider: channel === 'remittance' ? remittanceProvider : undefined,
          donorName: donorName.trim(),
          donorEmail: donorEmail.trim(),
          note: note.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Unable to start donation checkout.');
        setIsSubmitting(false);
        return;
      }

      if (data.channel === 'stripe' && data.checkoutUrl) {
        const safeUrl = toSafeHttpUrl(data.checkoutUrl);
        if (safeUrl) {
          setExternalRedirectUrl(safeUrl);
          window.location.assign(safeUrl);
          return;
        }
      }

      if (data.channel === 'paypal' && data.mode === 'api' && data.approveUrl) {
        const safeUrl = toSafeHttpUrl(data.approveUrl);
        if (safeUrl) {
          setExternalRedirectUrl(safeUrl);
          window.location.assign(safeUrl);
          return;
        }
      }

      // Direct / manual transfer verification step (M-PAiSA, Direct PayPal, Payoneer, Remittance)
      setPendingDetails({
        donationRef: data.donationRef,
        channel: data.channel,
        amountFjd: data.amountFjd,
        amountUsd: data.amountUsd || cleanAmount,
        mpaisaNumber: data.mpaisaNumber,
        mpaisaBusinessName: data.mpaisaBusinessName,
        paypalAccount: data.paypalAccount,
        paypalMeHandle: data.paypalMeHandle,
        paypalPayUrl: data.paypalPayUrl,
        payoneerEmail: data.payoneerEmail,
        payoneerPayDetails: data.payoneerPayDetails,
        payoneerPayUrl: data.payoneerPayUrl,
        remittanceProvider: data.remittanceProvider,
        providerUrl: data.providerUrl,
        recipientName: data.recipientName,
        recipientPhone: data.recipientPhone,
        instructions: data.instructions,
      });
      setPaypalPayerEmail(donorEmail.trim());
      setPayoneerPayerEmail(donorEmail.trim());
      setRemittanceSenderName(donorName.trim());
      setStep('verify');
    } catch {
      setErrorMsg('Network error starting contribution. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitManualReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingDetails) return;
    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/donations/submit-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          donationRef: pendingDetails.donationRef,
          channel: pendingDetails.channel,
          mpaisaSenderPhone,
          mpaisaReceiptId,
          paypalPayerEmail,
          paypalTransactionId,
          payoneerPayerEmail,
          payoneerTransactionId,
          remittanceProvider: pendingDetails.remittanceProvider || remittanceProvider,
          remittanceSenderName,
          remittanceReference,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.donation) {
        setErrorMsg(data.error || 'Unable to submit payment reference.');
        setIsSubmitting(false);
        return;
      }

      setReceipt({
        ...data.donation,
        note: note.trim(),
      });
      setStep('receipt');
    } catch {
      setErrorMsg('Network error submitting your reference. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-3xl shadow-2xl border border-slate-200">
        {/* Top Lagoon Accent Header */}
        <div className="bg-gradient-to-r from-[#0A5D6F] via-[#05758C] to-[#02B9A7] px-6 py-5 text-white flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Heart className="w-5 h-5 text-white fill-white/25" />
            </div>
            <div>
              <h2 className="font-heading font-extrabold text-lg sm:text-xl leading-tight">
                Donate Now
              </h2>
              <p className="text-xs sm:text-sm text-[#E6FAF8] mt-1 leading-relaxed">
                Support rehabilitation, recovery programmes, and essential community assistance.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close donation dialog"
            className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed bg-[#E6FAF8]/60 border border-[#02B9A7]/25 rounded-2xl p-4">
            Your support plays an important role in helping individuals access rehabilitation, recovery programmes and essential assistance. Through your generosity, we can create opportunities for people facing difficult circumstances to regain their confidence, rebuild their lives and become active members of their communities. Every donation brings us one step closer to making a lasting difference.
          </p>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {externalRedirectUrl && (
            <div className="p-4 rounded-2xl bg-[#E6FAF8] border border-[#02B9A7]/30 text-center space-y-3">
              <p className="text-xs font-semibold text-[#051E26]">
                Redirecting you to secure checkout…
              </p>
              <a
                href={externalRedirectUrl}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-fiji-gradient text-white text-xs font-bold shadow-sm"
              >
                <span>Open Secure Payment Page</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}

          {step === 'form' && (
            <form onSubmit={handleInitiateDonation} className="space-y-4">
              {/* Amount Selection */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-slate-700">
                    Choose Contribution (USD)
                  </label>
                  <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                    ≈ FJD ${estimatedFjd.toLocaleString()}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5 sm:gap-2 mb-2.5">
                  {PRESET_AMOUNTS.map((amt) => {
                    const active = amountFjd === amt;
                    return (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setAmountFjd(amt)}
                        className={`py-2 rounded-xl text-xs font-extrabold transition-all tabular-nums cursor-pointer border ${
                          active
                            ? 'bg-[#0A5D6F] text-white border-[#0A5D6F] shadow-sm'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#05758C] hover:bg-[#E6FAF8]/60'
                        }`}
                      >
                        ${amt}
                      </button>
                    );
                  })}
                </div>
                <div className="relative">
                  <span className="absolute left-3.5 top-2.5 text-xs font-bold text-slate-400">
                    USD $
                  </span>
                  <input
                    type="number"
                    min={5}
                    max={50000}
                    step={1}
                    value={amountFjd || ''}
                    onChange={(e) => setAmountFjd(Math.max(0, Math.round(Number(e.target.value) || 0)))}
                    placeholder="Enter custom USD amount"
                    className="w-full bg-slate-50 pl-14 pr-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-900 text-sm focus:outline-none focus:border-[#05758C] tabular-nums"
                  />
                </div>
              </div>

              {/* Supporter Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Your Name
                  </label>
                  <input
                    type="text"
                    required
                    value={donorName}
                    onChange={(e) => setDonorName(e.target.value)}
                    placeholder="Full name"
                    className="w-full bg-slate-50 px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#05758C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Receipt Email
                  </label>
                  <input
                    type="email"
                    required
                    value={donorEmail}
                    onChange={(e) => setDonorEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full bg-slate-50 px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#05758C]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Message (Optional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Vinaka! Share an encouraging note..."
                  className="w-full bg-slate-50 px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#05758C]"
                />
              </div>

              {/* Payment Method */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  Payment Method
                </label>

                {!gatewayConfig.loaded ? (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                    Checking available payment methods…
                  </div>
                ) : !hasAnyGateway ? (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                    Direct payment channels are not configured yet. Please link Stripe, PayPal, M-PAiSA, Payoneer, or Remittance inside the Owner Portal to accept live contributions.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {gatewayConfig.stripeConfigured && (
                      <button
                        type="button"
                        onClick={() => setChannel('stripe')}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          channel === 'stripe'
                            ? 'bg-[#E6FAF8] border-[#05758C] text-[#051E26] shadow-xs'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <CreditCard className="w-4 h-4 text-[#0A5D6F] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">Card (Visa / Mastercard)</div>
                          <div className="text-[11px] text-slate-500 truncate">Instant via Stripe</div>
                        </div>
                      </button>
                    )}

                    {gatewayConfig.paypalEnabled && (
                      <button
                        type="button"
                        onClick={() => setChannel('paypal')}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          channel === 'paypal'
                            ? 'bg-[#E6FAF8] border-[#05758C] text-[#051E26] shadow-xs'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <Globe className="w-4 h-4 text-[#05758C] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">PayPal</div>
                          <div className="text-[11px] text-slate-500 truncate">International USD</div>
                        </div>
                      </button>
                    )}

                    {gatewayConfig.mpaisaEnabled && (
                      <button
                        type="button"
                        onClick={() => setChannel('mpaisa')}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          channel === 'mpaisa'
                            ? 'bg-[#E6FAF8] border-[#05758C] text-[#051E26] shadow-xs'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <Smartphone className="w-4 h-4 text-[#02B9A7] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">M-PAiSA (Fiji)</div>
                          <div className="text-[11px] text-slate-500 truncate">Vodafone mobile money</div>
                        </div>
                      </button>
                    )}

                    {gatewayConfig.payoneerEnabled && (
                      <button
                        type="button"
                        onClick={() => setChannel('payoneer')}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          channel === 'payoneer'
                            ? 'bg-[#E6FAF8] border-[#05758C] text-[#051E26] shadow-xs'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <Globe className="w-4 h-4 text-[#0A5D6F] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">Payoneer</div>
                          <div className="text-[11px] text-slate-500 truncate">Direct transfer</div>
                        </div>
                      </button>
                    )}

                    {gatewayConfig.remittanceEnabled && (
                      <button
                        type="button"
                        onClick={() => setChannel('remittance')}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer sm:col-span-2 ${
                          channel === 'remittance'
                            ? 'bg-[#E6FAF8] border-[#05758C] text-[#051E26] shadow-xs'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <Globe className="w-4 h-4 text-[#05758C] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">
                            Western Union / WorldRemit / Remitly
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            Overseas transfer to Fiji
                          </div>
                        </div>
                      </button>
                    )}
                  </div>
                )}

                {channel === 'remittance' && gatewayConfig.remittanceEnabled && (
                  <div className="grid grid-cols-3 gap-2 mt-2">
                    {(['Western Union', 'WorldRemit', 'Remitly'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setRemittanceProvider(p)}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          remittanceProvider === p
                            ? 'bg-[#0A5D6F] text-white border-[#0A5D6F]'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting || !hasAnyGateway}
                className="w-full py-3 bg-fiji-gradient bg-fiji-gradient-hover text-white font-bold text-sm rounded-xl shadow-md shadow-[#0A5D6F]/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>
                  {isSubmitting
                    ? 'Preparing Contribution…'
                    : `Continue · USD $${(amountFjd || 0).toLocaleString()}`}
                </span>
                {!isSubmitting && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
          )}

          {step === 'verify' && pendingDetails && (
            <form onSubmit={handleSubmitManualReceipt} className="space-y-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setStep('form');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A5D6F] hover:underline cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Change amount or method</span>
                </button>
                <span className="text-xs font-mono font-bold text-slate-500">
                  {pendingDetails.donationRef}
                </span>
              </div>

              {/* Channel-Specific Instructions */}
              {pendingDetails.channel === 'mpaisa' && (
                <div className="p-4 rounded-2xl bg-[#E6FAF8] border border-[#02B9A7]/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0A5D6F]">
                      Send via M-PAiSA to:
                    </span>
                    <span className="text-sm font-extrabold text-[#051E26] tabular-nums">
                      USD ${pendingDetails.amountFjd.toLocaleString()} (≈ FJD ${Math.round(pendingDetails.amountFjd * gatewayConfig.usdToFjdRate).toLocaleString()})
                    </span>
                  </div>
                  <div className="flex items-center justify-between bg-white px-3.5 py-2.5 rounded-xl border border-[#02B9A7]/25">
                    <div>
                      <div className="text-sm font-extrabold font-mono text-slate-900">
                        {pendingDetails.mpaisaNumber}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {pendingDetails.mpaisaBusinessName}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy('mpaisa', pendingDetails.mpaisaNumber || '')
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      {copiedKey === 'mpaisa' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Your M-PAiSA Mobile
                      </label>
                      <input
                        type="text"
                        required
                        value={mpaisaSenderPhone}
                        onChange={(e) => setMpaisaSenderPhone(e.target.value)}
                        placeholder="+679 9xx xxxx"
                        className="w-full bg-white px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-[#05758C]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Vodafone Receipt ID
                      </label>
                      <input
                        type="text"
                        required
                        value={mpaisaReceiptId}
                        onChange={(e) => setMpaisaReceiptId(e.target.value)}
                        placeholder="e.g. MP2604..."
                        className="w-full bg-white px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono text-slate-900 focus:outline-none focus:border-[#05758C]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {pendingDetails.channel === 'paypal' && (
                <div className="p-4 rounded-2xl bg-[#E6FAF8] border border-[#02B9A7]/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0A5D6F]">
                      Send via PayPal:
                    </span>
                    <span className="text-sm font-extrabold text-[#051E26] tabular-nums">
                      USD ${pendingDetails.amountUsd.toFixed(2)}
                    </span>
                  </div>

                  {toSafeHttpUrl(pendingDetails.paypalPayUrl) && (
                    <a
                      href={toSafeHttpUrl(pendingDetails.paypalPayUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2.5 px-4 rounded-xl bg-[#0070BA] hover:bg-[#005EA6] text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors"
                    >
                      <span>Pay with PayPal.Me</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}

                  {pendingDetails.paypalAccount && (
                    <div className="flex items-center justify-between bg-white px-3.5 py-2 rounded-xl border border-slate-200 text-xs">
                      <span className="font-mono font-bold text-slate-800 truncate">
                        {pendingDetails.paypalAccount}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy('paypal', pendingDetails.paypalAccount || '')
                        }
                        className="text-[#0A5D6F] font-bold ml-2 shrink-0 cursor-pointer"
                      >
                        {copiedKey === 'paypal' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Your PayPal Email
                      </label>
                      <input
                        type="email"
                        required
                        value={paypalPayerEmail}
                        onChange={(e) => setPaypalPayerEmail(e.target.value)}
                        className="w-full bg-white px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-[#05758C]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        PayPal Transaction ID
                      </label>
                      <input
                        type="text"
                        required
                        value={paypalTransactionId}
                        onChange={(e) => setPaypalTransactionId(e.target.value)}
                        placeholder="e.g. 5TY98..."
                        className="w-full bg-white px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono text-slate-900 focus:outline-none focus:border-[#05758C]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {pendingDetails.channel === 'payoneer' && (
                <div className="p-4 rounded-2xl bg-[#E6FAF8] border border-[#02B9A7]/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0A5D6F]">
                      Send via Payoneer:
                    </span>
                    <span className="text-sm font-extrabold text-[#051E26] tabular-nums">
                      USD ${pendingDetails.amountUsd.toFixed(2)}
                    </span>
                  </div>
                  {toSafeHttpUrl(pendingDetails.payoneerPayUrl) && (
                    <a
                      href={toSafeHttpUrl(pendingDetails.payoneerPayUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2.5 px-4 rounded-xl bg-[#0A5D6F] text-white font-bold text-xs flex items-center justify-center gap-2"
                    >
                      <span>Open Payoneer Payment Link</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {(pendingDetails.payoneerEmail || pendingDetails.payoneerPayDetails) && (
                    <div className="bg-white px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-700 space-y-1">
                      {pendingDetails.payoneerEmail && (
                        <div className="font-mono font-bold">{pendingDetails.payoneerEmail}</div>
                      )}
                      {pendingDetails.payoneerPayDetails && (
                        <div>{pendingDetails.payoneerPayDetails}</div>
                      )}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Your Payoneer Email
                      </label>
                      <input
                        type="email"
                        required
                        value={payoneerPayerEmail}
                        onChange={(e) => setPayoneerPayerEmail(e.target.value)}
                        className="w-full bg-white px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-[#05758C]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Payoneer Reference ID
                      </label>
                      <input
                        type="text"
                        required
                        value={payoneerTransactionId}
                        onChange={(e) => setPayoneerTransactionId(e.target.value)}
                        placeholder="Transaction / Payment ID"
                        className="w-full bg-white px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono text-slate-900 focus:outline-none focus:border-[#05758C]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {pendingDetails.channel === 'remittance' && (
                <div className="p-4 rounded-2xl bg-[#E6FAF8] border border-[#02B9A7]/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0A5D6F]">
                      {pendingDetails.remittanceProvider} Transfer:
                    </span>
                    <span className="text-sm font-extrabold text-[#051E26] tabular-nums">
                      USD ${pendingDetails.amountUsd.toFixed(2)} (≈ FJD ${Math.round(pendingDetails.amountFjd * gatewayConfig.usdToFjdRate).toLocaleString()})
                    </span>
                  </div>
                  <div className="bg-white px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-700 space-y-1">
                    <div><strong>Recipient:</strong> {pendingDetails.recipientName}</div>
                    {pendingDetails.recipientPhone && (
                      <div><strong>Mobile Wallet / M-PAiSA:</strong> {pendingDetails.recipientPhone}</div>
                    )}
                    {pendingDetails.instructions && <div>{pendingDetails.instructions}</div>}
                  </div>
                  {toSafeHttpUrl(pendingDetails.providerUrl) && (
                    <a
                      href={toSafeHttpUrl(pendingDetails.providerUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2 px-4 rounded-xl bg-[#05758C] text-white font-bold text-xs flex items-center justify-center gap-2"
                    >
                      <span>Open {pendingDetails.remittanceProvider}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Sender Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={remittanceSenderName}
                        onChange={(e) => setRemittanceSenderName(e.target.value)}
                        className="w-full bg-white px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-[#05758C]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        MTCN / Reference Number
                      </label>
                      <input
                        type="text"
                        required
                        value={remittanceReference}
                        onChange={(e) => setRemittanceReference(e.target.value)}
                        placeholder="Transfer Ref / MTCN"
                        className="w-full bg-white px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono text-slate-900 focus:outline-none focus:border-[#05758C]"
                      />
                    </div>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 bg-fiji-gradient bg-fiji-gradient-hover text-white font-bold text-sm rounded-xl shadow-md transition-all cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'Submitting Receipt…' : 'Submit Payment Reference'}
              </button>
            </form>
          )}

          {step === 'receipt' && receipt && (
            <div className="space-y-4 text-center py-2">
              <div
                className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center ${
                  receipt.status === 'confirmed'
                    ? 'bg-emerald-50 text-emerald-600'
                    : 'bg-amber-50 text-amber-600'
                }`}
              >
                {receipt.status === 'confirmed' ? (
                  <CheckCircle2 className="w-8 h-8" />
                ) : (
                  <Clock className="w-8 h-8" />
                )}
              </div>

              <div>
                <h3 className="font-heading font-extrabold text-xl text-slate-900">
                  {receipt.status === 'confirmed'
                    ? 'Vinaka Vakalevu!'
                    : 'Contribution Submitted'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                  {receipt.status === 'confirmed'
                    ? 'Your contribution to fijihaps.com is confirmed. A receipt has been dispatched to your email.'
                    : 'Your transfer reference has been received and queued for quick verification.'}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-left space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Reference</span>
                  <span className="font-mono font-bold text-slate-900">{receipt.donationRef}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Amount</span>
                  <span className="font-extrabold text-[#0A5D6F] tabular-nums">
                    USD ${receipt.amountFjd.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Supporter</span>
                  <span className="font-semibold text-slate-900">{receipt.donorName}</span>
                </div>
                {receipt.referenceSummary && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 shrink-0">Transfer Ref</span>
                    <span className="font-mono text-slate-800 text-right truncate">
                      {receipt.referenceSummary}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 bg-fiji-gradient bg-fiji-gradient-hover text-white font-bold text-xs rounded-xl cursor-pointer"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
