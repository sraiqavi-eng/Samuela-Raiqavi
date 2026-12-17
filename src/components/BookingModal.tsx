import React, { useState, useMemo, useEffect } from 'react';
import { ListingItem, BookingRecord } from '../types';
import {
  getBookingOptionsForListing,
  calculateAuthoritativeBookingPricing,
} from '../data/bookingOptions';
import { toSafeHttpUrl } from '../utils/safeUrl';
import {
  X,
  Calendar,
  CreditCard,
  ShieldCheck,
  CheckCircle2,
  Download,
  ArrowRight,
  ArrowLeft,
  QrCode,
  Lock,
  AlertCircle,
  ExternalLink,
  Check,
  Smartphone,
  Clock,
  Copy,
  Globe,
} from 'lucide-react';

interface BookingModalProps {
  item: ListingItem | null;
  isOpen: boolean;
  initialConfirmedBooking?: BookingRecord | null;
  onClose: () => void;
  onBookingConfirmed: (booking: BookingRecord) => void;
  onOpenGoogleWorkspace?: () => void;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  item,
  isOpen,
  initialConfirmedBooking = null,
  onClose,
  onBookingConfirmed,
  onOpenGoogleWorkspace,
}) => {
  // Booking Steps: 1 = Details/Dates, 2 = Guest Info, 3 = Payment Choice, 4 = Confirmation/E-Ticket
  const [step, setStep] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [guestError, setGuestError] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [checkoutRedirectUrl, setCheckoutRedirectUrl] = useState<string | null>(null);
  const [copiedVoucher, setCopiedVoucher] = useState<boolean>(false);
  const [copiedMpaisaTarget, setCopiedMpaisaTarget] = useState<boolean>(false);
  const [copiedPaypalTarget, setCopiedPaypalTarget] = useState<boolean>(false);
  const [copiedPayoneerTarget, setCopiedPayoneerTarget] = useState<boolean>(false);
  const [copiedRemitPhone, setCopiedRemitPhone] = useState<boolean>(false);
  const [paypalApproveUrl, setPaypalApproveUrl] = useState<string | null>(null);
  const [gatewayConfig, setGatewayConfig] = useState<{
    loaded: boolean;
    stripeConfigured: boolean;
    stripeMode: 'live' | 'test' | 'unconfigured';
    mpaisaEnabled: boolean;
    mpaisaNumber: string | null;
    mpaisaBusinessName: string;
    paypalEnabled: boolean;
    paypalApiConfigured: boolean;
    paypalMode: 'live' | 'sandbox' | 'direct';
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
    stripeMode: 'unconfigured',
    mpaisaEnabled: false,
    mpaisaNumber: null,
    mpaisaBusinessName: 'FIJI HAPS',
    paypalEnabled: false,
    paypalApiConfigured: false,
    paypalMode: 'direct',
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

  // Form State
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 4);
    return d.toISOString().split('T')[0];
  });
  const [timeSlot, setTimeSlot] = useState<string>('09:00 AM');
  const [adults, setAdults] = useState<number>(2);
  const [children, setChildren] = useState<number>(0);
  const [selectedOption, setSelectedOption] = useState<string>('');

  // Guest Details
  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [country, setCountry] = useState<string>('Australia');
  const [flightNumber, setFlightNumber] = useState<string>('');
  const [specialRequests, setSpecialRequests] = useState<string>('');

  // Customer Payment Choice: Full Payment (100%) or 30% Deposit, plus payment channel
  const [paymentMethod, setPaymentMethod] = useState<'credit_card' | 'deposit_online_balance_arrival'>('credit_card');
  const [paymentChannel, setPaymentChannel] = useState<'mpaisa' | 'paypal' | 'payoneer' | 'remittance' | 'stripe'>('mpaisa');
  const [mpaisaStepData, setMpaisaStepData] = useState<{
    bookingRef: string;
    mpaisaNumber: string;
    mpaisaBusinessName: string;
    amountDueTodayFjd: number;
  } | null>(null);
  const [mpaisaSenderPhone, setMpaisaSenderPhone] = useState<string>('');
  const [mpaisaReceiptId, setMpaisaReceiptId] = useState<string>('');
  const [paypalStepData, setPaypalStepData] = useState<{
    bookingRef: string;
    paypalAccount: string | null;
    paypalMeHandle: string | null;
    paypalPayUrl: string | null;
    amountDueTodayFjd: number;
    amountDueTodayUsd: number;
  } | null>(null);
  const [paypalPayerEmail, setPaypalPayerEmail] = useState<string>('');
  const [paypalTransactionId, setPaypalTransactionId] = useState<string>('');
  const [payoneerStepData, setPayoneerStepData] = useState<{
    bookingRef: string;
    payoneerEmail: string | null;
    payoneerPayDetails: string | null;
    payoneerPayUrl: string | null;
    amountDueTodayFjd: number;
    amountDueTodayUsd: number;
  } | null>(null);
  const [payoneerPayerEmail, setPayoneerPayerEmail] = useState<string>('');
  const [payoneerTransactionId, setPayoneerTransactionId] = useState<string>('');
  const [remittanceProvider, setRemittanceProvider] = useState<'Western Union' | 'WorldRemit' | 'Remitly'>('Western Union');
  const [remittanceStepData, setRemittanceStepData] = useState<{
    bookingRef: string;
    remittanceProvider: 'Western Union' | 'WorldRemit' | 'Remitly';
    providerUrl: string;
    recipientName: string;
    recipientPhone: string | null;
    instructions: string | null;
    amountDueTodayFjd: number;
    amountDueTodayUsd: number;
  } | null>(null);
  const [remittanceSenderName, setRemittanceSenderName] = useState<string>('');
  const [remittanceReference, setRemittanceReference] = useState<string>('');

  // Confirmed / Held booking record
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);

  // Shared authoritative vendor rates with silent 5% platform markup
  const availableOptions = useMemo(() => {
    if (!item) return [];
    return getBookingOptionsForListing(item.id, item.category);
  }, [item]);

  // Keep selectedOption synchronized with current item options
  useEffect(() => {
    if (availableOptions.length > 0) {
      const stillValid = availableOptions.some((o) => o.name === selectedOption);
      if (!stillValid) {
        setSelectedOption(availableOptions[0].name);
      }
    }
  }, [availableOptions, selectedOption]);

  // Check live M-PAiSA, PayPal, Payoneer & Stripe readiness whenever booking modal opens
  useEffect(() => {
    if (!isOpen) return;
    fetch('/api/payments/config')
      .then((r) => r.json())
      .then((data) => {
        setGatewayConfig({
          loaded: true,
          stripeConfigured: Boolean(data.stripeConfigured),
          stripeMode: data.stripeMode || 'unconfigured',
          mpaisaEnabled: Boolean(data.mpaisaEnabled),
          mpaisaNumber: data.mpaisaNumber || null,
          mpaisaBusinessName: data.mpaisaBusinessName || 'FIJI HAPS',
          paypalEnabled: Boolean(data.paypalEnabled),
          paypalApiConfigured: Boolean(data.paypalApiConfigured),
          paypalMode: data.paypalMode || 'direct',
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
        });
      })
      .catch(() => {
        setGatewayConfig({
          loaded: true,
          stripeConfigured: false,
          stripeMode: 'unconfigured',
          mpaisaEnabled: false,
          mpaisaNumber: null,
          mpaisaBusinessName: 'FIJI HAPS',
          paypalEnabled: false,
          paypalApiConfigured: false,
          paypalMode: 'direct',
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
      });
  }, [isOpen]);

  // Reset modal flow cleanly when opening a new listing OR show verified E-Ticket directly
  useEffect(() => {
    if (!isOpen) return;
    if (initialConfirmedBooking) {
      setConfirmedBooking(initialConfirmedBooking);
      setStep(4);
      setPaymentError(null);
      setGuestError(null);
      setCheckoutRedirectUrl(null);
      setPaypalApproveUrl(null);
      setMpaisaStepData(null);
      setPaypalStepData(null);
      setPayoneerStepData(null);
      setRemittanceStepData(null);
      return;
    }
    if (item) {
      setStep(1);
      setAdults(item.category === 'shopping' ? 1 : 2);
      setChildren(0);
      setConfirmedBooking(null);
      setPaymentMethod('credit_card');
      setPaymentChannel('mpaisa');
      setMpaisaStepData(null);
      setMpaisaReceiptId('');
      setPaypalStepData(null);
      setPaypalTransactionId('');
      setPayoneerStepData(null);
      setPayoneerTransactionId('');
      setRemittanceStepData(null);
      setRemittanceReference('');
      setPaypalApproveUrl(null);
      setPaymentError(null);
      setGuestError(null);
      setCheckoutRedirectUrl(null);
      setCopiedVoucher(false);
      setCopiedMpaisaTarget(false);
      setCopiedPaypalTarget(false);
      setCopiedPayoneerTarget(false);
      setCopiedRemitPhone(false);
    }
  }, [isOpen, item?.id, initialConfirmedBooking]);

  const pricing = useMemo(() => {
    if (!item) {
      return {
        optionSelected: '',
        nights: 1,
        adults: 1,
        children: 0,
        totalPriceFjd: 0,
        amountDueTodayFjd: 0,
        balanceDueFjd: 0,
      };
    }
    return calculateAuthoritativeBookingPricing({
      listingId: item.id,
      category: item.category,
      optionSelected: selectedOption,
      startDate,
      endDate,
      adults,
      children,
      paymentMethod,
    });
  }, [item, selectedOption, startDate, endDate, adults, children, paymentMethod]);

  const nights = pricing.nights;
  const totalPriceFjd = pricing.totalPriceFjd;
  const deposit30Fjd = Math.round(totalPriceFjd * 0.30);
  const amountDueTodayFjd = pricing.amountDueTodayFjd;
  const balanceDueFjd = pricing.balanceDueFjd;
  const amountDueTodayUsd = amountDueTodayFjd;
  const estimatedFjdToday =
    amountDueTodayFjd > 0
      ? Math.max(1, Math.round(amountDueTodayFjd * (gatewayConfig.usdToFjdRate || 2.22)))
      : 0;

  const displayListingName = item?.name || confirmedBooking?.listingName || 'Fiji Reservation';
  const displayCategory = item?.category || confirmedBooking?.category || 'booking';

  if (!isOpen || (!item && !confirmedBooking)) return null;

  // Create real Stripe Checkout session on the server (or confirm $0 free reservation)
  const handleConfirmBooking = async () => {
    if (!item) return;
    setIsSubmitting(true);
    setPaymentError(null);
    setCheckoutRedirectUrl(null);

    const providerEmail =
      item.contact?.email ||
      `reservations@${item.name.toLowerCase().replace(/[^a-z0-9]/g, '')}.com.fj`;
    const providerPhone = item.contact?.phone || '+679 672 2000';

    try {
      const res = await fetch('/api/payments/create-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: item.id,
          listingName: item.name,
          category: item.category,
          subType: item.subType,
          locationName: item.locationName,
          optionSelected: pricing.optionSelected,
          startDate,
          endDate: item.category === 'accommodation' ? endDate : undefined,
          timeSlot: item.category !== 'accommodation' ? timeSlot : undefined,
          adults,
          children,
          paymentMethod,
          providerEmail,
          providerPhone,
          guestInfo: {
            fullName: fullName.trim(),
            email: email.trim(),
            phone: phone.trim(),
            country,
            flightNumber: flightNumber.trim(),
            specialRequests: specialRequests.trim(),
          },
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setPaymentError(
          data.error ||
            'Unable to initiate secure Stripe payment. Please check your details and try again.'
        );
        return;
      }

      // Free ($0) attractions/events confirm immediately without card processing
      if (data.freeBooking && data.booking) {
        const record: BookingRecord = {
          ...data.booking,
          image: item.image,
        };
        setConfirmedBooking(record);
        onBookingConfirmed(record);
        setStep(4);
        return;
      }

      if (data.checkoutUrl) {
        const safeCheckoutUrl = toSafeHttpUrl(data.checkoutUrl);
        if (!safeCheckoutUrl) {
          setPaymentError('Received an invalid Stripe Checkout URL. Please try again.');
          return;
        }
        setCheckoutRedirectUrl(safeCheckoutUrl);
        try {
          if (window.self === window.top) {
            window.location.href = safeCheckoutUrl;
          } else if (window.top) {
            window.top.location.href = safeCheckoutUrl;
          }
        } catch {
          // Cross-origin iframe preview blocks top-level programmatic navigation; show direct top-level link button
        }
        return;
      }

      setPaymentError('Checkout session created without a redirect URL. Please try again.');
    } catch {
      setPaymentError('Network error while connecting to the payment gateway. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Step A for M-PAiSA: Create held checkout & return pay-to till/number
  const handleInitiateMpaisa = async () => {
    if (!item) return;
    setIsSubmitting(true);
    setPaymentError(null);

    const providerEmail =
      item.contact?.email ||
      `reservations@${item.name.toLowerCase().replace(/[^a-z0-9]/g, '')}.com.fj`;
    const providerPhone = item.contact?.phone || '+679 672 2000';

    try {
      const res = await fetch('/api/payments/mpaisa/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: item.id,
          listingName: item.name,
          category: item.category,
          subType: item.subType,
          locationName: item.locationName,
          optionSelected: pricing.optionSelected,
          startDate,
          endDate: item.category === 'accommodation' ? endDate : undefined,
          timeSlot: item.category !== 'accommodation' ? timeSlot : undefined,
          adults,
          children,
          paymentMethod,
          providerEmail,
          providerPhone,
          guestInfo: {
            fullName: fullName.trim(),
            email: email.trim(),
            phone: phone.trim(),
            country,
            flightNumber: flightNumber.trim(),
            specialRequests: specialRequests.trim(),
          },
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setPaymentError(
          data.error ||
            'Unable to start M-PAiSA payment right now. Please try again.'
        );
        return;
      }

      if (data.freeBooking && data.booking) {
        const record: BookingRecord = {
          ...data.booking,
          image: item.image,
        };
        setConfirmedBooking(record);
        onBookingConfirmed(record);
        setStep(4);
        return;
      }

      setMpaisaStepData({
        bookingRef: data.bookingRef,
        mpaisaNumber: data.mpaisaNumber,
        mpaisaBusinessName: data.mpaisaBusinessName || 'FIJI HAPS',
        amountDueTodayFjd: data.amountDueTodayFjd,
      });
      if (!mpaisaSenderPhone.trim() && phone.trim()) {
        setMpaisaSenderPhone(phone.trim());
      }
    } catch {
      setPaymentError('Network error while connecting to FIJI HAPS M-PAiSA checkout.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Step B for M-PAiSA: Customer submits Vodafone M-PAiSA Transaction / Receipt ID
  const handleSubmitMpaisaReceipt = async () => {
    if (!item || !mpaisaStepData) return;
    if (mpaisaSenderPhone.replace(/[^0-9+]/g, '').length < 6) {
      setPaymentError('Please enter the M-PAiSA mobile number you sent the payment from.');
      return;
    }
    if (mpaisaReceiptId.replace(/[^a-zA-Z0-9-]/g, '').length < 4) {
      setPaymentError('Please enter your Vodafone M-PAiSA Receipt / Transaction ID from your SMS.');
      return;
    }

    setIsSubmitting(true);
    setPaymentError(null);
    try {
      const res = await fetch('/api/payments/mpaisa/submit-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingRef: mpaisaStepData.bookingRef,
          mpaisaSenderPhone: mpaisaSenderPhone.trim(),
          mpaisaReceiptId: mpaisaReceiptId.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.booking) {
        setPaymentError(data.error || 'Could not submit M-PAiSA receipt. Please verify your details.');
        return;
      }

      const record: BookingRecord = {
        ...data.booking,
        image: item.image,
      };
      setConfirmedBooking(record);
      onBookingConfirmed(record);
      setStep(4);
    } catch {
      setPaymentError('Network error while submitting your M-PAiSA receipt.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Step A for PayPal: Initiate PayPal API Order OR Direct PayPal.Me / PayPal Email Hold
  const handleInitiatePaypal = async () => {
    if (!item) return;
    setIsSubmitting(true);
    setPaymentError(null);
    setPaypalApproveUrl(null);

    const providerEmail =
      item.contact?.email ||
      `reservations@${item.name.toLowerCase().replace(/[^a-z0-9]/g, '')}.com.fj`;
    const providerPhone = item.contact?.phone || '+679 672 2000';

    try {
      const res = await fetch('/api/payments/paypal/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: item.id,
          listingName: item.name,
          category: item.category,
          subType: item.subType,
          locationName: item.locationName,
          optionSelected: pricing.optionSelected,
          startDate,
          endDate: item.category === 'accommodation' ? endDate : undefined,
          timeSlot: item.category !== 'accommodation' ? timeSlot : undefined,
          adults,
          children,
          paymentMethod,
          providerEmail,
          providerPhone,
          guestInfo: {
            fullName: fullName.trim(),
            email: email.trim(),
            phone: phone.trim(),
            country,
            flightNumber: flightNumber.trim(),
            specialRequests: specialRequests.trim(),
          },
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setPaymentError(
          data.error ||
            'Unable to start PayPal payment right now. Please try again.'
        );
        return;
      }

      if (data.freeBooking && data.booking) {
        const record: BookingRecord = {
          ...data.booking,
          image: item.image,
        };
        setConfirmedBooking(record);
        onBookingConfirmed(record);
        setStep(4);
        return;
      }

      if (data.mode === 'api' && data.approveUrl) {
        const safeApproveUrl = toSafeHttpUrl(data.approveUrl);
        if (!safeApproveUrl) {
          setPaymentError('Received an invalid PayPal approval URL. Please try again.');
          return;
        }
        setPaypalApproveUrl(safeApproveUrl);
        try {
          if (window.self === window.top) {
            window.location.href = safeApproveUrl;
          } else if (window.top) {
            window.top.location.href = safeApproveUrl;
          }
        } catch {
          // Cross-origin iframe preview blocks top-level programmatic navigation; show direct top-level button
        }
        return;
      }

      if (data.mode === 'direct') {
        setPaypalStepData({
          bookingRef: data.bookingRef,
          paypalAccount: data.paypalAccount || null,
          paypalMeHandle: data.paypalMeHandle || null,
          paypalPayUrl: data.paypalPayUrl || null,
          amountDueTodayFjd: data.amountDueTodayFjd,
          amountDueTodayUsd: data.amountDueTodayUsd,
        });
        if (!paypalPayerEmail.trim() && email.trim()) {
          setPaypalPayerEmail(email.trim());
        }
        return;
      }

      setPaymentError('PayPal checkout did not return a payment destination. Please try again.');
    } catch {
      setPaymentError('Network error while connecting to FIJI HAPS PayPal checkout.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Step B for Direct PayPal: Customer submits PayPal Transaction ID & Payer Email
  const handleSubmitPaypalReceipt = async () => {
    if (!item || !paypalStepData) return;
    if (!paypalPayerEmail.trim().includes('@')) {
      setPaymentError('Please enter the PayPal email address you sent the payment from.');
      return;
    }
    if (paypalTransactionId.replace(/[^a-zA-Z0-9-]/g, '').length < 5) {
      setPaymentError('Please enter the PayPal Transaction ID from your PayPal receipt.');
      return;
    }

    setIsSubmitting(true);
    setPaymentError(null);
    try {
      const res = await fetch('/api/payments/paypal/submit-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingRef: paypalStepData.bookingRef,
          paypalPayerEmail: paypalPayerEmail.trim(),
          paypalTransactionId: paypalTransactionId.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.booking) {
        setPaymentError(data.error || 'Could not submit PayPal transaction ID. Please check your details.');
        return;
      }

      const record: BookingRecord = {
        ...data.booking,
        image: item.image,
      };
      setConfirmedBooking(record);
      onBookingConfirmed(record);
      setStep(4);
    } catch {
      setPaymentError('Network error while submitting your PayPal transaction ID.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Step A for Payoneer: Create held checkout & return Payoneer receiving details
  const handleInitiatePayoneer = async () => {
    if (!item) return;
    setIsSubmitting(true);
    setPaymentError(null);

    const providerEmail =
      item.contact?.email ||
      `reservations@${item.name.toLowerCase().replace(/[^a-z0-9]/g, '')}.com.fj`;
    const providerPhone = item.contact?.phone || '+679 672 2000';

    try {
      const res = await fetch('/api/payments/payoneer/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: item.id,
          listingName: item.name,
          category: item.category,
          subType: item.subType,
          locationName: item.locationName,
          optionSelected: pricing.optionSelected,
          startDate,
          endDate: item.category === 'accommodation' ? endDate : undefined,
          timeSlot: item.category !== 'accommodation' ? timeSlot : undefined,
          adults,
          children,
          paymentMethod,
          providerEmail,
          providerPhone,
          guestInfo: {
            fullName: fullName.trim(),
            email: email.trim(),
            phone: phone.trim(),
            country,
            flightNumber: flightNumber.trim(),
            specialRequests: specialRequests.trim(),
          },
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setPaymentError(
          data.error ||
            'Unable to start Payoneer payment right now. Please try again.'
        );
        return;
      }

      if (data.freeBooking && data.booking) {
        const record: BookingRecord = {
          ...data.booking,
          image: item.image,
        };
        setConfirmedBooking(record);
        onBookingConfirmed(record);
        setStep(4);
        return;
      }

      setPayoneerStepData({
        bookingRef: data.bookingRef,
        payoneerEmail: data.payoneerEmail || null,
        payoneerPayDetails: data.payoneerPayDetails || null,
        payoneerPayUrl: data.payoneerPayUrl || null,
        amountDueTodayFjd: data.amountDueTodayFjd,
        amountDueTodayUsd: data.amountDueTodayUsd,
      });
      if (!payoneerPayerEmail.trim() && email.trim()) {
        setPayoneerPayerEmail(email.trim());
      }
    } catch {
      setPaymentError('Network error while connecting to FIJI HAPS Payoneer checkout.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Step B for Payoneer: Customer submits Payoneer Transaction / Reference ID
  const handleSubmitPayoneerReceipt = async () => {
    if (!item || !payoneerStepData) return;
    if (!payoneerPayerEmail.trim().includes('@')) {
      setPaymentError('Please enter the email address used for your Payoneer payment.');
      return;
    }
    if (payoneerTransactionId.replace(/[^a-zA-Z0-9-]/g, '').length < 4) {
      setPaymentError('Please enter your Payoneer Transaction / Reference ID.');
      return;
    }

    setIsSubmitting(true);
    setPaymentError(null);
    try {
      const res = await fetch('/api/payments/payoneer/submit-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingRef: payoneerStepData.bookingRef,
          payoneerPayerEmail: payoneerPayerEmail.trim(),
          payoneerTransactionId: payoneerTransactionId.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.booking) {
        setPaymentError(data.error || 'Could not submit Payoneer reference ID. Please check your details.');
        return;
      }

      const record: BookingRecord = {
        ...data.booking,
        image: item.image,
      };
      setConfirmedBooking(record);
      onBookingConfirmed(record);
      setStep(4);
    } catch {
      setPaymentError('Network error while submitting your Payoneer reference ID.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Step A for Western Union / WorldRemit / Remitly: Create held checkout & show Fiji M-PAiSA / recipient details
  const handleInitiateRemittance = async () => {
    if (!item) return;
    setIsSubmitting(true);
    setPaymentError(null);

    const providerEmail =
      item.contact?.email ||
      `reservations@${item.name.toLowerCase().replace(/[^a-z0-9]/g, '')}.com.fj`;
    const providerPhone = item.contact?.phone || '+679 672 2000';

    try {
      const res = await fetch('/api/payments/remittance/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: item.id,
          listingName: item.name,
          category: item.category,
          subType: item.subType,
          locationName: item.locationName,
          optionSelected: pricing.optionSelected,
          startDate,
          endDate: item.category === 'accommodation' ? endDate : undefined,
          timeSlot: item.category !== 'accommodation' ? timeSlot : undefined,
          adults,
          children,
          paymentMethod,
          remittanceProvider,
          providerEmail,
          providerPhone,
          guestInfo: {
            fullName: fullName.trim(),
            email: email.trim(),
            phone: phone.trim(),
            country,
            flightNumber: flightNumber.trim(),
            specialRequests: specialRequests.trim(),
          },
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setPaymentError(
          data.error ||
            `Unable to start ${remittanceProvider} transfer right now. Please try again.`
        );
        return;
      }

      if (data.freeBooking && data.booking) {
        const record: BookingRecord = {
          ...data.booking,
          image: item.image,
        };
        setConfirmedBooking(record);
        onBookingConfirmed(record);
        setStep(4);
        return;
      }

      setRemittanceStepData({
        bookingRef: data.bookingRef,
        remittanceProvider: data.remittanceProvider || remittanceProvider,
        providerUrl: data.providerUrl || 'https://www.westernunion.com/',
        recipientName: data.recipientName || 'FIJI HAPS',
        recipientPhone: data.recipientPhone || null,
        instructions: data.instructions || null,
        amountDueTodayFjd: data.amountDueTodayFjd,
        amountDueTodayUsd: data.amountDueTodayUsd,
      });
      if (!remittanceSenderName.trim() && fullName.trim()) {
        setRemittanceSenderName(fullName.trim());
      }
    } catch {
      setPaymentError(`Network error while connecting to FIJI HAPS ${remittanceProvider} checkout.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Step B for Remittance: Customer submits MTCN / Transfer Reference ID
  const handleSubmitRemittanceReceipt = async () => {
    if (!item || !remittanceStepData) return;
    if (remittanceSenderName.trim().length < 2) {
      setPaymentError('Please enter the sender full name shown on your transfer receipt.');
      return;
    }
    if (remittanceReference.replace(/[^a-zA-Z0-9-]/g, '').length < 4) {
      setPaymentError('Please enter your MTCN or Transfer Reference Number.');
      return;
    }

    setIsSubmitting(true);
    setPaymentError(null);
    try {
      const res = await fetch('/api/payments/remittance/submit-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingRef: remittanceStepData.bookingRef,
          remittanceProvider,
          remittanceSenderName: remittanceSenderName.trim(),
          remittanceReference: remittanceReference.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.booking) {
        setPaymentError(data.error || 'Could not submit transfer reference. Please check your details.');
        return;
      }

      const record: BookingRecord = {
        ...data.booking,
        image: item.image,
      };
      setConfirmedBooking(record);
      onBookingConfirmed(record);
      setStep(4);
    } catch {
      setPaymentError('Network error while submitting your transfer reference.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setStep(1);
    setConfirmedBooking(null);
    setPaymentError(null);
    setGuestError(null);
    setCheckoutRedirectUrl(null);
    setPaypalApproveUrl(null);
    setMpaisaStepData(null);
    setMpaisaReceiptId('');
    setPaypalStepData(null);
    setPaypalTransactionId('');
    setPayoneerStepData(null);
    setPayoneerTransactionId('');
    setRemittanceStepData(null);
    setRemittanceReference('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="absolute inset-0" onClick={handleClose} />

      <div className="relative z-10 w-full max-w-xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[94vh] flex flex-col">
        
        {/* Modal Header */}
        <div className="bg-slate-900 text-white p-4 sm:p-5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-teal-500/20 text-teal-400 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-teal-400 uppercase tracking-wider">
                <span>Book Direct Through FIJI HAPS</span>
                <span>·</span>
                <span className="text-slate-300 capitalize">{displayCategory}</span>
              </div>
              <h3 className="font-heading font-extrabold text-base sm:text-lg text-white truncate max-w-xs sm:max-w-sm">
                {displayListingName}
              </h3>
            </div>
          </div>

          <button
            onClick={handleClose}
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Progress Bar */}
        {step < 4 && (
          <div className="bg-slate-100 px-5 py-2.5 flex items-center justify-between text-xs font-semibold border-b border-slate-200">
            <div className={`flex items-center gap-1.5 ${step >= 1 ? 'text-teal-700 font-bold' : 'text-slate-400'}`}>
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] ${step >= 1 ? 'bg-teal-600 text-white' : 'bg-slate-300'}`}>1</span>
              <span>Selection</span>
            </div>
            <div className="w-6 h-0.5 bg-slate-300" />
            <div className={`flex items-center gap-1.5 ${step >= 2 ? 'text-teal-700 font-bold' : 'text-slate-400'}`}>
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] ${step >= 2 ? 'bg-teal-600 text-white' : 'bg-slate-300'}`}>2</span>
              <span>Guest Details</span>
            </div>
            <div className="w-6 h-0.5 bg-slate-300" />
            <div className={`flex items-center gap-1.5 ${step >= 3 ? 'text-teal-700 font-bold' : 'text-slate-400'}`}>
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] ${step >= 3 ? 'bg-teal-600 text-white' : 'bg-slate-300'}`}>3</span>
              <span>Payment</span>
            </div>
          </div>
        )}

        {/* Modal Scrollable Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          
          {/* ================= STEP 1: DATES, TIMES, GUESTS & OPTIONS ================= */}
          {step === 1 && item && (
            <div className="space-y-4">
              
              {/* Option / Room / Package Selection */}
              <div>
                <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">
                  Select {item.category === 'accommodation' ? 'Bure or Room Type' : item.category === 'food' ? 'Dining Option' : item.category === 'shopping' ? 'Local Craft / Gift Bundle' : 'Tour Package / Ticket Tier'}
                </label>
                <div className="space-y-2">
                  {availableOptions.map((opt) => {
                    const isChosen = selectedOption === opt.name;
                    return (
                      <div
                        key={opt.name}
                        onClick={() => setSelectedOption(opt.name)}
                        className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
                          isChosen
                            ? 'bg-teal-50/70 border-teal-500 shadow-sm'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <div className="font-heading font-bold text-sm text-slate-900 flex items-center gap-2">
                            <span>{opt.name}</span>
                            {isChosen && <span className="text-[10px] bg-teal-600 text-white font-bold px-2 py-0.5 rounded-full">Selected</span>}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5 leading-tight">{opt.description}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-heading font-extrabold text-sm sm:text-base text-teal-800 tabular-nums">
                            {opt.pricePerUnit === 0 ? 'Free' : `USD $${opt.pricePerUnit.toLocaleString()}`}
                          </div>
                          <span className="text-[10px] text-slate-400">
                            {opt.pricePerUnit === 0 ? '' : item.category === 'accommodation' ? '/ night' : item.category === 'shopping' ? '/ bundle' : '/ person'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Date Pickers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {item.category === 'accommodation' ? 'Check-in Date' : item.category === 'shopping' ? 'Pickup / Shop Visit Date' : 'Travel / Activity Date'}
                  </label>
                  <div className="relative">
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full bg-slate-50 text-xs sm:text-sm font-semibold text-slate-900 px-3 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:border-teal-500"
                    />
                  </div>
                </div>

                {item.category === 'accommodation' ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Check-out Date ({nights} Night{nights > 1 ? 's' : ''})
                    </label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full bg-slate-50 text-xs sm:text-sm font-semibold text-slate-900 px-3 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:border-teal-500"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Time Slot
                    </label>
                    <select
                      value={timeSlot}
                      onChange={(e) => setTimeSlot(e.target.value)}
                      className="w-full bg-slate-50 text-xs sm:text-sm font-semibold text-slate-900 px-3 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:border-teal-500"
                    >
                      {item.category === 'food' ? (
                        <>
                          <option value="12:00 PM">12:00 PM (Lunch)</option>
                          <option value="01:00 PM">01:00 PM (Lunch)</option>
                          <option value="06:00 PM">06:00 PM (Sunset Dinner)</option>
                          <option value="07:00 PM">07:00 PM (Dinner)</option>
                          <option value="08:00 PM">08:00 PM (Dinner)</option>
                        </>
                      ) : (
                        <>
                          <option value="08:30 AM">08:30 AM (Morning Departure)</option>
                          <option value="10:00 AM">10:00 AM (Mid-Morning)</option>
                          <option value="01:30 PM">01:30 PM (Afternoon)</option>
                          <option value="03:30 PM">03:30 PM (Sunset Session)</option>
                        </>
                      )}
                    </select>
                  </div>
                )}
              </div>

              {/* Guest / Bundle Counts */}
              <div className={`grid gap-3 pt-2 ${item.category === 'shopping' ? 'grid-cols-1' : 'grid-cols-2'}`}>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {item.category === 'shopping' ? 'Bundle Quantity' : 'Adults (12+)'}
                  </label>
                  <div className="flex items-center bg-slate-50 rounded-xl border border-slate-300 px-3 py-1.5 justify-between">
                    <button
                      type="button"
                      onClick={() => setAdults(prev => Math.max(1, prev - 1))}
                      className="w-7 h-7 rounded-lg bg-white shadow-sm flex items-center justify-center font-bold text-slate-700 hover:bg-slate-200"
                    >
                      -
                    </button>
                    <span className="font-extrabold text-sm text-slate-900 tabular-nums">{adults}</span>
                    <button
                      type="button"
                      onClick={() => setAdults(prev => prev + 1)}
                      className="w-7 h-7 rounded-lg bg-white shadow-sm flex items-center justify-center font-bold text-slate-700 hover:bg-slate-200"
                    >
                      +
                    </button>
                  </div>
                </div>

                {item.category !== 'shopping' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Children (0-11)
                    </label>
                    <div className="flex items-center bg-slate-50 rounded-xl border border-slate-300 px-3 py-1.5 justify-between">
                      <button
                        type="button"
                        onClick={() => setChildren(prev => Math.max(0, prev - 1))}
                        className="w-7 h-7 rounded-lg bg-white shadow-sm flex items-center justify-center font-bold text-slate-700 hover:bg-slate-200"
                      >
                        -
                      </button>
                      <span className="font-extrabold text-sm text-slate-900 tabular-nums">{children}</span>
                      <button
                        type="button"
                        onClick={() => setChildren(prev => prev + 1)}
                        className="w-7 h-7 rounded-lg bg-white shadow-sm flex items-center justify-center font-bold text-slate-700 hover:bg-slate-200"
                      >
                        +
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Clean Customer Total Display */}
              <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200/80 flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-emerald-800">Total Price:</span>
                  <div className="font-heading font-extrabold text-2xl text-emerald-950 font-mono">
                    USD ${totalPriceFjd.toLocaleString()}
                  </div>
                  <span className="text-[11px] text-emerald-700">
                    Includes all Fiji Tourism VAT & taxes · Best rate guaranteed
                  </span>
                </div>
                <div className="text-right text-xs font-semibold text-emerald-800">
                  {item.category === 'accommodation' ? `${nights} Night Stay` : `${adults + children} Guest(s)`}
                </div>
              </div>

              <button
                onClick={() => setStep(2)}
                className="w-full py-3 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors shadow-md flex items-center justify-center gap-2"
              >
                <span>Continue to Guest Details</span>
                <ArrowRight className="w-4 h-4" />
              </button>

            </div>
          )}

          {/* ================= STEP 2: GUEST DETAILS ================= */}
          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h4 className="font-heading font-bold text-sm text-slate-900 mb-1">
                  Lead Guest Information
                </h4>
                <p className="text-xs text-slate-500">
                  Your official digital voucher and confirmation will be dispatched to this email.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name (as per Passport) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Sarah Jenkins"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full bg-slate-50 text-xs sm:text-sm px-3 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:border-teal-500 text-slate-900"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="sarah.jenkins@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-slate-50 text-xs sm:text-sm px-3 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:border-teal-500 text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Phone / WhatsApp *
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="+61 400 123 456"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full bg-slate-50 text-xs sm:text-sm px-3 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:border-teal-500 text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Country of Residence
                    </label>
                    <select
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full bg-slate-50 text-xs sm:text-sm px-3 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:border-teal-500 text-slate-900"
                    >
                      <option value="Australia">Australia</option>
                      <option value="New Zealand">New Zealand</option>
                      <option value="United States">United States</option>
                      <option value="United Kingdom">United Kingdom</option>
                      <option value="Canada">Canada</option>
                      <option value="Fiji Local">Fiji (Local Resident)</option>
                      <option value="Germany">Germany</option>
                      <option value="Japan">Japan</option>
                      <option value="Other">Other Country</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Inbound Flight Number (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. FJ 910 or QF 101"
                      value={flightNumber}
                      onChange={(e) => setFlightNumber(e.target.value)}
                      className="w-full bg-slate-50 text-xs sm:text-sm px-3 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:border-teal-500 text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Special Requests / Dietary / Pickup Details
                  </label>
                  <textarea
                    rows={2}
                    placeholder="e.g. Dietary requirements, late check-in, ground floor room..."
                    value={specialRequests}
                    onChange={(e) => setSpecialRequests(e.target.value)}
                    className="w-full bg-slate-50 text-xs sm:text-sm px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:border-teal-500 text-slate-900 resize-none"
                  />
                </div>
              </div>

              {guestError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{guestError}</span>
                </div>
              )}

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setGuestError(null);
                    setStep(1);
                  }}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!fullName.trim()) {
                      setGuestError('Please enter your full name as shown on your passport.');
                      return;
                    }
                    if (!email.trim() || !email.includes('@')) {
                      setGuestError('Please enter a valid email address for your e-ticket voucher.');
                      return;
                    }
                    if (!phone.trim()) {
                      setGuestError('Please enter a phone or WhatsApp number for arrival coordination.');
                      return;
                    }
                    setGuestError(null);
                    setPaymentError(null);
                    if (!mpaisaSenderPhone.trim() && phone.trim()) {
                      setMpaisaSenderPhone(phone.trim());
                    }
                    if (!paypalPayerEmail.trim() && email.trim()) {
                      setPaypalPayerEmail(email.trim());
                    }
                    if (!payoneerPayerEmail.trim() && email.trim()) {
                      setPayoneerPayerEmail(email.trim());
                    }
                    if (!remittanceSenderName.trim() && fullName.trim()) {
                      setRemittanceSenderName(fullName.trim());
                    }
                    setStep(3);
                  }}
                  className="flex-1 py-3 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors shadow-md flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Proceed to Payment</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

            </div>
          )}

          {/* ================= STEP 3: FULL PAYMENT OR 30% DEPOSIT ================= */}
          {step === 3 && item && (
            <div className="space-y-4">
              <div>
                <h4 className="font-heading font-bold text-sm text-slate-900 mb-1">
                  {totalPriceFjd === 0 ? 'Confirm Complimentary Reservation' : 'Payment Schedule'}
                </h4>
                <p className="text-xs text-slate-500">
                  {totalPriceFjd === 0
                    ? 'This public attraction or community experience is free to book.'
                    : 'Choose whether to pay the full amount today or secure your booking with a 30% deposit.'}
                </p>
              </div>

              {/* Payment Choice Selector (for paid bookings) */}
              {totalPriceFjd > 0 && (
                <div className="space-y-2.5">
                  {/* 1. Pay in Full Now (100%) */}
                  <div
                    onClick={() => setPaymentMethod('credit_card')}
                    className={`p-4 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 ${
                      paymentMethod === 'credit_card'
                        ? 'bg-teal-50/80 border-teal-500 shadow-sm'
                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center mt-0.5 shrink-0 ${
                      paymentMethod === 'credit_card' ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-300'
                    }`}>
                      {paymentMethod === 'credit_card' && <CheckCircle2 className="w-3.5 h-3.5" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-heading font-extrabold text-sm text-slate-900">
                          Pay in Full Now (100%)
                        </span>
                        <span className="text-xs font-mono font-extrabold text-teal-800 bg-teal-100 px-2.5 py-0.5 rounded shrink-0">
                          USD ${totalPriceFjd.toLocaleString()} today
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        Settle the full reservation today with USD $0 due on arrival.
                      </p>
                    </div>
                  </div>

                  {/* 2. Pay 30% Deposit Now */}
                  <div
                    onClick={() => {
                      if (!mpaisaStepData && !paypalStepData && !payoneerStepData && !remittanceStepData) {
                        setPaymentMethod('deposit_online_balance_arrival');
                      }
                    }}
                    className={`p-4 rounded-2xl border transition-all flex items-start gap-3 ${
                      mpaisaStepData || paypalStepData || payoneerStepData || remittanceStepData ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'
                    } ${
                      paymentMethod === 'deposit_online_balance_arrival'
                        ? 'bg-teal-50/80 border-teal-500 shadow-sm'
                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center mt-0.5 shrink-0 ${
                      paymentMethod === 'deposit_online_balance_arrival' ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-300'
                    }`}>
                      {paymentMethod === 'deposit_online_balance_arrival' && <CheckCircle2 className="w-3.5 h-3.5" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-heading font-extrabold text-sm text-slate-900">
                          Pay 30% Deposit Now
                        </span>
                        <span className="text-xs font-mono font-extrabold text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded shrink-0">
                          USD ${deposit30Fjd.toLocaleString()} today
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        Lock in your reservation today with 30% upfront and pay the remaining 70% balance (USD ${(totalPriceFjd - deposit30Fjd).toLocaleString()}) directly upon arrival in Fiji.
                      </p>
                      <span className="inline-block mt-1.5 text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                        Balance paid at check-in in Fiji
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Payment Channel Selector */}
              {amountDueTodayFjd > 0 && !mpaisaStepData && !paypalStepData && !payoneerStepData && !remittanceStepData && (
                <div className="space-y-2.5">
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Select Payment Method
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentChannel('mpaisa');
                        setPaymentError(null);
                        setPaypalApproveUrl(null);
                      }}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        paymentChannel === 'mpaisa'
                          ? 'bg-rose-50/70 border-rose-500 shadow-sm'
                          : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-heading font-extrabold text-xs sm:text-sm text-slate-900 flex items-center gap-1.5">
                          <Smartphone className="w-4 h-4 text-rose-600" />
                          <span>Vodafone M-PAiSA</span>
                        </span>
                        {paymentChannel === 'mpaisa' && <CheckCircle2 className="w-4 h-4 text-rose-600 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1">
                        Instant Fiji transfer via App or *181# (USD · ~FJD ${estimatedFjdToday.toLocaleString()})
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPaymentChannel('paypal');
                        setPaymentError(null);
                        setCheckoutRedirectUrl(null);
                      }}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        paymentChannel === 'paypal'
                          ? 'bg-sky-50/80 border-sky-500 shadow-sm'
                          : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-heading font-extrabold text-xs sm:text-sm text-slate-900 flex items-center gap-1.5">
                          <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-sky-600 text-white font-black text-[10px] italic">P</span>
                          <span>PayPal</span>
                        </span>
                        {paymentChannel === 'paypal' && <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1">
                        PayPal balance or card (USD ${amountDueTodayUsd.toFixed(2)})
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPaymentChannel('payoneer');
                        setPaymentError(null);
                        setPaypalApproveUrl(null);
                        setCheckoutRedirectUrl(null);
                      }}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        paymentChannel === 'payoneer'
                          ? 'bg-orange-50/80 border-orange-500 shadow-sm'
                          : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-heading font-extrabold text-xs sm:text-sm text-slate-900 flex items-center gap-1.5">
                          <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-gradient-to-tr from-orange-500 to-amber-500 text-white font-black text-[9px]">P</span>
                          <span>Payoneer</span>
                        </span>
                        {paymentChannel === 'payoneer' && <CheckCircle2 className="w-4 h-4 text-orange-600 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1">
                        Global bank / card / Payoneer (USD ${amountDueTodayUsd.toFixed(2)})
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPaymentChannel('stripe');
                        setPaymentError(null);
                        setPaypalApproveUrl(null);
                      }}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        paymentChannel === 'stripe'
                          ? 'bg-teal-50/70 border-teal-500 shadow-sm'
                          : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-heading font-extrabold text-xs sm:text-sm text-slate-900 flex items-center gap-1.5">
                          <CreditCard className="w-4 h-4 text-teal-600" />
                          <span>Card (Stripe)</span>
                        </span>
                        {paymentChannel === 'stripe' && <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1">
                        Visa, MasterCard, Apple Pay (USD)
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPaymentChannel('remittance');
                        setPaymentError(null);
                        setPaypalApproveUrl(null);
                        setCheckoutRedirectUrl(null);
                      }}
                      className={`sm:col-span-2 p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        paymentChannel === 'remittance'
                          ? 'bg-amber-50/80 border-amber-500 shadow-sm'
                          : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-heading font-extrabold text-xs sm:text-sm text-slate-900 flex items-center gap-1.5">
                          <Globe className="w-4 h-4 text-amber-600" />
                          <span>Western Union · WorldRemit · Remitly</span>
                        </span>
                        {paymentChannel === 'remittance' && <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1">
                        Send from AU, NZ, US, UK, or Canada straight to our Fiji M-PAiSA wallet (USD ${amountDueTodayUsd.toFixed(2)} · ~FJD ${estimatedFjdToday.toLocaleString()})
                      </p>
                    </button>
                  </div>
                </div>
              )}

              {/* M-PAiSA Transfer Instructions & Receipt Form */}
              {amountDueTodayFjd > 0 && paymentChannel === 'mpaisa' && (
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-bold text-slate-900">
                      <Smartphone className="w-4 h-4 text-rose-600" />
                      <span>Vodafone Fiji M-PAiSA Transfer (USD)</span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Owner Verified</span>
                    </div>
                  </div>

                  {!mpaisaStepData ? (
                    <>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Click below to generate your FIJI HAPS booking reference and see the M-PAiSA transfer number/till for sending <strong>USD ${amountDueTodayFjd.toLocaleString()}</strong> (~<strong>FJD ${estimatedFjdToday.toLocaleString()}</strong>) from your M-PAiSA app or <code>*181#</code>.
                      </p>
                      {gatewayConfig.loaded && !gatewayConfig.mpaisaEnabled && (
                        <div className="bg-amber-50 border border-amber-200 text-amber-900 p-3 rounded-xl text-xs flex items-start gap-2">
                          <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            <strong>M-PAiSA Setup Pending:</strong> The site owner has not entered their M-PAiSA receiving number in the Owner Portal yet.
                          </span>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="space-y-3">
                      <div className="bg-white border border-rose-200 rounded-2xl p-3.5 space-y-2 text-xs">
                        <div className="font-heading font-extrabold text-slate-900">
                          Step 1 · Send Payment via M-PAiSA App or *181#
                        </div>
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                            <span className="text-[10px] text-slate-500 block uppercase font-bold">Pay To M-PAiSA Number / Till</span>
                            <div className="flex items-center justify-between gap-1 mt-0.5">
                              <span className="font-mono font-extrabold text-sm text-rose-700">
                                {mpaisaStepData.mpaisaNumber}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(mpaisaStepData.mpaisaNumber);
                                  setCopiedMpaisaTarget(true);
                                  setTimeout(() => setCopiedMpaisaTarget(false), 2500);
                                }}
                                className="text-[10px] font-bold text-slate-600 hover:text-slate-900 flex items-center gap-0.5 cursor-pointer"
                              >
                                {copiedMpaisaTarget ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                <span>{copiedMpaisaTarget ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>
                            <span className="text-[10px] text-slate-500 block mt-0.5">{mpaisaStepData.mpaisaBusinessName}</span>
                          </div>
                          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                            <span className="text-[10px] text-slate-500 block uppercase font-bold">Exact Amount & Reference</span>
                            <span className="font-mono font-extrabold text-sm text-emerald-700 block mt-0.5">
                              USD ${mpaisaStepData.amountDueTodayFjd.toLocaleString()}
                              <span className="text-[11px] text-slate-500 font-normal ml-1">
                                (~FJD ${Math.max(1, Math.round(mpaisaStepData.amountDueTodayFjd * (gatewayConfig.usdToFjdRate || 2.22))).toLocaleString()})
                              </span>
                            </span>
                            <span className="text-[10px] font-mono text-slate-600 block mt-0.5">Ref: {mpaisaStepData.bookingRef}</span>
                          </div>
                        </div>
                      </div>

                      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                        <div className="font-heading font-extrabold text-xs text-slate-900">
                          Step 2 · Enter Your M-PAiSA Confirmation SMS Details
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Your M-PAiSA Phone Number *
                            </label>
                            <input
                              type="tel"
                              value={mpaisaSenderPhone}
                              onChange={(e) => setMpaisaSenderPhone(e.target.value)}
                              placeholder="e.g. +679 991 2345"
                              className="w-full bg-slate-50 text-xs px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:border-teal-500 text-slate-900 font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Vodafone Receipt / Txn ID *
                            </label>
                            <input
                              type="text"
                              value={mpaisaReceiptId}
                              onChange={(e) => setMpaisaReceiptId(e.target.value.toUpperCase())}
                              placeholder="e.g. MP260412991"
                              className="w-full bg-slate-50 text-xs px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:border-teal-500 text-slate-900 font-mono uppercase"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* PayPal Checkout Instructions & Transaction Form */}
              {amountDueTodayFjd > 0 && paymentChannel === 'paypal' && (
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-bold text-slate-900">
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-sky-600 text-white font-black text-[11px] italic">P</span>
                      <span>PayPal International Checkout (USD)</span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-sky-700">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{gatewayConfig.paypalApiConfigured ? 'PayPal Orders v2' : 'PayPal Verified'}</span>
                    </div>
                  </div>

                  {!paypalStepData ? (
                    <>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        PayPal settles in USD: <strong>USD ${amountDueTodayUsd.toFixed(2)}</strong> due today.{' '}
                        {gatewayConfig.paypalApiConfigured
                          ? 'Click below to launch PayPal Checkout and receive an instant confirmed e-ticket upon approval.'
                          : 'Click below to generate your FIJI HAPS booking reference and PayPal payment link.'}
                      </p>
                      {gatewayConfig.loaded && !gatewayConfig.paypalEnabled && (
                        <div className="bg-amber-50 border border-amber-200 text-amber-900 p-3 rounded-xl text-xs flex items-start gap-2">
                          <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            <strong>PayPal Setup Pending:</strong> The site owner has not linked their PayPal email or PayPal.Me handle in the Owner Portal yet.
                          </span>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="space-y-3">
                      <div className="bg-white border border-sky-200 rounded-2xl p-3.5 space-y-2.5 text-xs">
                        <div className="font-heading font-extrabold text-slate-900">
                          Step 1 · Send Exact USD Amount via PayPal
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                            <span className="text-[10px] text-slate-500 block uppercase font-bold">Pay To PayPal Account</span>
                            <div className="flex items-center justify-between gap-1 mt-0.5">
                              <span className="font-mono font-extrabold text-xs text-sky-700 truncate">
                                {paypalStepData.paypalAccount || `paypal.me/${paypalStepData.paypalMeHandle}`}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const copyVal =
                                    paypalStepData.paypalAccount ||
                                    `https://www.paypal.com/paypalme/${paypalStepData.paypalMeHandle}`;
                                  navigator.clipboard?.writeText(copyVal);
                                  setCopiedPaypalTarget(true);
                                  setTimeout(() => setCopiedPaypalTarget(false), 2500);
                                }}
                                className="text-[10px] font-bold text-slate-600 hover:text-slate-900 flex items-center gap-0.5 cursor-pointer shrink-0"
                              >
                                {copiedPaypalTarget ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                <span>{copiedPaypalTarget ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>
                          </div>
                          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                            <span className="text-[10px] text-slate-500 block uppercase font-bold">Exact Amount &amp; Note Ref</span>
                            <span className="font-mono font-extrabold text-sm text-emerald-700 block mt-0.5">
                              USD ${paypalStepData.amountDueTodayUsd.toFixed(2)}
                            </span>
                            <span className="text-[10px] font-mono text-slate-600 block mt-0.5">Ref: {paypalStepData.bookingRef}</span>
                          </div>
                        </div>

                        {toSafeHttpUrl(paypalStepData.paypalPayUrl) && (
                          <a
                            href={toSafeHttpUrl(paypalStepData.paypalPayUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full py-2.5 px-4 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-colors shadow-sm"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Open PayPal.Me to Pay USD ${paypalStepData.amountDueTodayUsd.toFixed(2)}</span>
                          </a>
                        )}
                      </div>

                      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                        <div className="font-heading font-extrabold text-xs text-slate-900">
                          Step 2 · Enter Your PayPal Receipt Details
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Your PayPal Email Address *
                            </label>
                            <input
                              type="email"
                              value={paypalPayerEmail}
                              onChange={(e) => setPaypalPayerEmail(e.target.value)}
                              placeholder="you@example.com"
                              className="w-full bg-slate-50 text-xs px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:border-sky-500 text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              PayPal Transaction ID *
                            </label>
                            <input
                              type="text"
                              value={paypalTransactionId}
                              onChange={(e) => setPaypalTransactionId(e.target.value.toUpperCase())}
                              placeholder="e.g. 9XY12345AB678901C"
                              className="w-full bg-slate-50 text-xs px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:border-sky-500 text-slate-900 font-mono uppercase"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Payoneer Checkout Instructions & Transaction Form */}
              {amountDueTodayFjd > 0 && paymentChannel === 'payoneer' && (
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-bold text-slate-900">
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-gradient-to-tr from-orange-500 to-amber-500 text-white font-black text-[11px]">P</span>
                      <span>Payoneer Global Checkout (USD)</span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-orange-700">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Direct Fiji Bank Payout</span>
                    </div>
                  </div>

                  {!payoneerStepData ? (
                    <>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Payoneer settles in USD: <strong>USD ${amountDueTodayUsd.toFixed(2)}</strong> due today. Click below to generate your FIJI HAPS booking reference and see the owner&apos;s Payoneer payment instructions.
                      </p>
                      {gatewayConfig.loaded && !gatewayConfig.payoneerEnabled && (
                        <div className="bg-amber-50 border border-amber-200 text-amber-900 p-3 rounded-xl text-xs flex items-start gap-2">
                          <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            <strong>Payoneer Setup Pending:</strong> The site owner has not linked their Payoneer receiving email or payment details in the Owner Portal yet.
                          </span>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="space-y-3">
                      <div className="bg-white border border-orange-200 rounded-2xl p-3.5 space-y-2.5 text-xs">
                        <div className="font-heading font-extrabold text-slate-900">
                          Step 1 · Send USD Payment via Payoneer
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                            <span className="text-[10px] text-slate-500 block uppercase font-bold">Pay To Payoneer Account</span>
                            <div className="flex items-center justify-between gap-1 mt-0.5">
                              <span className="font-mono font-extrabold text-xs text-orange-700 truncate">
                                {payoneerStepData.payoneerEmail || 'Payoneer Receiving Account'}
                              </span>
                              {payoneerStepData.payoneerEmail && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(payoneerStepData.payoneerEmail || '');
                                    setCopiedPayoneerTarget(true);
                                    setTimeout(() => setCopiedPayoneerTarget(false), 2500);
                                  }}
                                  className="text-[10px] font-bold text-slate-600 hover:text-slate-900 flex items-center gap-0.5 cursor-pointer shrink-0"
                                >
                                  {copiedPayoneerTarget ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                  <span>{copiedPayoneerTarget ? 'Copied' : 'Copy'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                            <span className="text-[10px] text-slate-500 block uppercase font-bold">Exact Amount &amp; Note Ref</span>
                            <span className="font-mono font-extrabold text-sm text-emerald-700 block mt-0.5">
                              USD ${payoneerStepData.amountDueTodayUsd.toFixed(2)}
                            </span>
                            <span className="text-[10px] font-mono text-slate-600 block mt-0.5">Ref: {payoneerStepData.bookingRef}</span>
                          </div>
                        </div>

                        {payoneerStepData.payoneerPayDetails && !payoneerStepData.payoneerPayUrl && (
                          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-[11px] text-slate-700 whitespace-pre-wrap font-mono">
                            {payoneerStepData.payoneerPayDetails}
                          </div>
                        )}

                        {toSafeHttpUrl(payoneerStepData.payoneerPayUrl) && (
                          <a
                            href={toSafeHttpUrl(payoneerStepData.payoneerPayUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full py-2.5 px-4 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-colors shadow-sm"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Open Payoneer Payment Link (USD ${payoneerStepData.amountDueTodayUsd.toFixed(2)})</span>
                          </a>
                        )}
                      </div>

                      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                        <div className="font-heading font-extrabold text-xs text-slate-900">
                          Step 2 · Enter Your Payoneer Transfer Reference
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Your Email Address *
                            </label>
                            <input
                              type="email"
                              value={payoneerPayerEmail}
                              onChange={(e) => setPayoneerPayerEmail(e.target.value)}
                              placeholder="you@example.com"
                              className="w-full bg-slate-50 text-xs px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:border-orange-500 text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Payoneer Transaction / Ref ID *
                            </label>
                            <input
                              type="text"
                              value={payoneerTransactionId}
                              onChange={(e) => setPayoneerTransactionId(e.target.value.toUpperCase())}
                              placeholder="e.g. PYN-8472910"
                              className="w-full bg-slate-50 text-xs px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:border-orange-500 text-slate-900 font-mono uppercase"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Western Union, WorldRemit & Remitly Transfer Panel */}
              {amountDueTodayFjd > 0 && paymentChannel === 'remittance' && (
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-bold text-slate-900">
                      <Globe className="w-4 h-4 text-amber-600" />
                      <span>International Remittance to Fiji M-PAiSA</span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Owner Verified</span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                      Choose Your Transfer App / Service
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['Western Union', 'WorldRemit', 'Remitly'] as const).map((provider) => (
                        <button
                          key={provider}
                          type="button"
                          onClick={() => setRemittanceProvider(provider)}
                          className={`py-2 px-2 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
                            remittanceProvider === provider
                              ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {provider}
                        </button>
                      ))}
                    </div>
                  </div>

                  {!remittanceStepData ? (
                    <>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Send <strong>USD ${amountDueTodayUsd.toFixed(2)}</strong> (~<strong>FJD ${estimatedFjdToday.toLocaleString()}</strong>) from overseas using <strong>{remittanceProvider}</strong> directly to our Fiji <strong>Vodafone M-PAiSA</strong> mobile wallet. Click below to generate your booking reference and recipient details.
                      </p>
                      {gatewayConfig.loaded && !gatewayConfig.remittanceEnabled && (
                        <div className="bg-amber-50 border border-amber-200 text-amber-900 p-3 rounded-xl text-xs flex items-start gap-2">
                          <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            <strong>Remittance Setup Pending:</strong> The site owner has not added their Fiji receiving number in the Owner Portal yet.
                          </span>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="space-y-3">
                      <div className="bg-white border border-amber-200 rounded-2xl p-3.5 space-y-2.5 text-xs">
                        <div className="font-heading font-extrabold text-slate-900">
                          Step 1 · Send via {remittanceProvider} to Fiji Mobile Money (Vodafone M-PAiSA)
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                            <span className="text-[10px] text-slate-500 block uppercase font-bold">Recipient Name &amp; M-PAiSA Phone</span>
                            <div className="font-bold text-slate-900 mt-0.5">{remittanceStepData.recipientName}</div>
                            {remittanceStepData.recipientPhone && (
                              <div className="flex items-center justify-between gap-1 mt-0.5">
                                <span className="font-mono font-extrabold text-xs text-amber-700">
                                  +679 {remittanceStepData.recipientPhone.replace(/^\+?679\s*/, '')}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(remittanceStepData.recipientPhone || '');
                                    setCopiedRemitPhone(true);
                                    setTimeout(() => setCopiedRemitPhone(false), 2500);
                                  }}
                                  className="text-[10px] font-bold text-slate-600 hover:text-slate-900 flex items-center gap-0.5 cursor-pointer shrink-0"
                                >
                                  {copiedRemitPhone ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                  <span>{copiedRemitPhone ? 'Copied' : 'Copy'}</span>
                                </button>
                              </div>
                            )}
                            <span className="text-[10px] text-slate-500 block mt-0.5">Country: Fiji · Wallet: Vodafone M-PAiSA</span>
                          </div>
                          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                            <span className="text-[10px] text-slate-500 block uppercase font-bold">Exact Payout &amp; Booking Ref</span>
                            <span className="font-mono font-extrabold text-sm text-emerald-700 block mt-0.5">
                              USD ${remittanceStepData.amountDueTodayUsd.toFixed(2)}
                              <span className="text-[11px] text-slate-500 font-normal ml-1">
                                (~FJD ${Math.max(1, Math.round(remittanceStepData.amountDueTodayFjd * (gatewayConfig.usdToFjdRate || 2.22))).toLocaleString()})
                              </span>
                            </span>
                            <span className="text-[10px] font-mono text-slate-600 block mt-0.5">Ref: {remittanceStepData.bookingRef}</span>
                          </div>
                        </div>

                        {remittanceStepData.instructions && (
                          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-[11px] text-slate-700 whitespace-pre-wrap">
                            {remittanceStepData.instructions}
                          </div>
                        )}

                        <a
                          href={
                            remittanceProvider === 'WorldRemit'
                              ? 'https://www.worldremit.com/'
                              : remittanceProvider === 'Remitly'
                                ? 'https://www.remitly.com/'
                                : 'https://www.westernunion.com/'
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full py-2.5 px-4 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-colors shadow-sm"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open {remittanceProvider} to Send USD ${remittanceStepData.amountDueTodayUsd.toFixed(2)}</span>
                        </a>
                      </div>

                      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                        <div className="font-heading font-extrabold text-xs text-slate-900">
                          Step 2 · Enter Your {remittanceProvider} Transfer Reference
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Sender Full Name *
                            </label>
                            <input
                              type="text"
                              value={remittanceSenderName}
                              onChange={(e) => setRemittanceSenderName(e.target.value)}
                              placeholder="Name on transfer receipt"
                              className="w-full bg-slate-50 text-xs px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:border-amber-500 text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              MTCN / Reference Number *
                            </label>
                            <input
                              type="text"
                              value={remittanceReference}
                              onChange={(e) => setRemittanceReference(e.target.value.toUpperCase())}
                              placeholder="e.g. 123-456-7890"
                              className="w-full bg-slate-50 text-xs px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:border-amber-500 text-slate-900 font-mono uppercase"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Stripe Hosted Checkout Info Card */}
              {amountDueTodayFjd > 0 && paymentChannel === 'stripe' && (
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2.5 animate-in fade-in">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-bold text-slate-800">
                      <CreditCard className="w-4 h-4 text-teal-600" />
                      <span>Stripe Hosted Checkout (USD)</span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>PCI-DSS Encrypted</span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    You will be redirected to Stripe&apos;s secure checkout page to pay <strong>USD ${amountDueTodayFjd.toLocaleString()}</strong> by Visa, MasterCard, Amex, Apple Pay, or Google Pay. Your card details never touch FIJI HAPS servers.
                  </p>

                  {gatewayConfig.loaded && !gatewayConfig.stripeConfigured && (
                    <div className="bg-amber-50 border border-amber-200 text-amber-900 p-3 rounded-xl text-xs flex items-start gap-2">
                      <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        <strong>Card Checkout Not Active:</strong> Stripe is unavailable because Fiji direct bank payouts aren&apos;t supported. Please switch to <strong>Vodafone M-PAiSA</strong>, <strong>PayPal</strong>, or <strong>Payoneer</strong> to complete payment.
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Clean Order Summary Recap */}
              <div className="bg-slate-100 p-4 rounded-2xl space-y-2 text-xs text-slate-700">
                <div className="flex justify-between">
                  <span>Experience:</span>
                  <span className="font-bold text-slate-900">{item.name}</span>
                </div>
                <div className="flex justify-between">
                  <span>Option:</span>
                  <span className="font-semibold text-slate-800">{pricing.optionSelected}</span>
                </div>
                <div className="flex justify-between">
                  <span>Dates:</span>
                  <span className="font-semibold text-slate-800">
                    {startDate} {item.category === 'accommodation' ? `to ${endDate}` : `(${timeSlot})`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Guests:</span>
                  <span className="font-semibold text-slate-800">{adults} Adults, {children} Children</span>
                </div>

                <div className="pt-2 border-t border-slate-200 flex justify-between items-center text-xs">
                  <span className="font-semibold text-slate-600">Total Booking Price:</span>
                  <span className="font-bold text-slate-900 font-mono">
                    USD ${totalPriceFjd.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="font-extrabold text-slate-900">
                    {paymentMethod === 'deposit_online_balance_arrival' ? '30% Deposit Due Today:' : 'Due Today (Full Payment):'}
                  </span>
                  <span className="font-heading font-extrabold text-teal-800 text-base font-mono">
                    USD ${amountDueTodayFjd.toLocaleString()}
                  </span>
                </div>
                {balanceDueFjd > 0 && (
                  <div className="flex justify-between items-center text-xs text-amber-800 font-semibold">
                    <span>Balance Due on Arrival in Fiji (70%):</span>
                    <span className="font-mono">USD ${balanceDueFjd.toLocaleString()}</span>
                  </div>
                )}
              </div>

              {paymentError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 p-3.5 rounded-xl text-xs font-semibold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                  <span>{paymentError}</span>
                </div>
              )}

              {toSafeHttpUrl(checkoutRedirectUrl) && (
                <div className="bg-teal-50 border border-teal-200 p-4 rounded-2xl text-center space-y-2.5">
                  <p className="text-xs font-semibold text-teal-900">
                    Your secure Stripe Checkout session is ready. Click below to complete payment:
                  </p>
                  <a
                    href={toSafeHttpUrl(checkoutRedirectUrl)}
                    target="_top"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs sm:text-sm font-extrabold shadow-md transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Continue to Stripe Checkout (USD ${amountDueTodayFjd.toLocaleString()})</span>
                  </a>
                </div>
              )}

              {toSafeHttpUrl(paypalApproveUrl) && (
                <div className="bg-sky-50 border border-sky-200 p-4 rounded-2xl text-center space-y-2.5">
                  <p className="text-xs font-semibold text-sky-900">
                    Your PayPal Checkout order is ready. Click below to approve USD ${amountDueTodayUsd.toFixed(2)}:
                  </p>
                  <a
                    href={toSafeHttpUrl(paypalApproveUrl)}
                    target="_top"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs sm:text-sm font-extrabold shadow-md transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Continue to PayPal Checkout (USD ${amountDueTodayUsd.toFixed(2)})</span>
                  </a>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setPaymentError(null);
                    setCheckoutRedirectUrl(null);
                    setPaypalApproveUrl(null);
                    if (mpaisaStepData) {
                      setMpaisaStepData(null);
                    } else if (paypalStepData) {
                      setPaypalStepData(null);
                    } else if (payoneerStepData) {
                      setPayoneerStepData(null);
                    } else if (remittanceStepData) {
                      setRemittanceStepData(null);
                    } else {
                      setStep(2);
                    }
                  }}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    if (amountDueTodayFjd === 0 || paymentChannel === 'stripe') {
                      handleConfirmBooking();
                    } else if (paymentChannel === 'mpaisa') {
                      if (!mpaisaStepData) {
                        handleInitiateMpaisa();
                      } else {
                        handleSubmitMpaisaReceipt();
                      }
                    } else if (paymentChannel === 'paypal') {
                      if (!paypalStepData) {
                        handleInitiatePaypal();
                      } else {
                        handleSubmitPaypalReceipt();
                      }
                    } else if (paymentChannel === 'payoneer') {
                      if (!payoneerStepData) {
                        handleInitiatePayoneer();
                      } else {
                        handleSubmitPayoneerReceipt();
                      }
                    } else if (paymentChannel === 'remittance') {
                      if (!remittanceStepData) {
                        handleInitiateRemittance();
                      } else {
                        handleSubmitRemittanceReceipt();
                      }
                    }
                  }}
                  className={`flex-1 py-3 disabled:bg-slate-400 text-white rounded-xl text-xs sm:text-sm font-extrabold transition-colors shadow-lg flex items-center justify-center gap-2 cursor-pointer ${
                    amountDueTodayFjd > 0 && paymentChannel === 'mpaisa'
                      ? 'bg-rose-600 hover:bg-rose-500'
                      : amountDueTodayFjd > 0 && paymentChannel === 'paypal'
                        ? 'bg-sky-600 hover:bg-sky-500'
                        : amountDueTodayFjd > 0 && paymentChannel === 'payoneer'
                          ? 'bg-orange-600 hover:bg-orange-500'
                          : amountDueTodayFjd > 0 && paymentChannel === 'remittance'
                            ? 'bg-amber-600 hover:bg-amber-500'
                            : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  {amountDueTodayFjd > 0 && paymentChannel === 'mpaisa' ? (
                    <Smartphone className="w-4 h-4" />
                  ) : (
                    <Lock className="w-4 h-4" />
                  )}
                  <span>
                    {isSubmitting
                      ? mpaisaStepData || paypalStepData || payoneerStepData || remittanceStepData
                        ? 'Submitting Verification...'
                        : 'Preparing Checkout...'
                      : amountDueTodayFjd === 0
                        ? 'Confirm Free Reservation'
                        : paymentChannel === 'mpaisa'
                          ? mpaisaStepData
                            ? 'Submit M-PAiSA Receipt for Verification'
                            : paymentMethod === 'deposit_online_balance_arrival'
                              ? `Pay 30% Deposit via M-PAiSA (USD $${amountDueTodayFjd.toLocaleString()})`
                              : `Pay via M-PAiSA (USD $${amountDueTodayFjd.toLocaleString()})`
                          : paymentChannel === 'paypal'
                            ? paypalStepData
                              ? 'Submit PayPal Transaction ID for Verification'
                              : paymentMethod === 'deposit_online_balance_arrival'
                                ? `Pay 30% Deposit via PayPal (USD $${amountDueTodayUsd.toFixed(2)})`
                                : `Pay via PayPal (USD $${amountDueTodayUsd.toFixed(2)})`
                            : paymentChannel === 'payoneer'
                              ? payoneerStepData
                                ? 'Submit Payoneer Reference for Verification'
                                : paymentMethod === 'deposit_online_balance_arrival'
                                  ? `Pay 30% Deposit via Payoneer (USD $${amountDueTodayUsd.toFixed(2)})`
                                  : `Pay via Payoneer (USD $${amountDueTodayUsd.toFixed(2)})`
                              : paymentChannel === 'remittance'
                                ? remittanceStepData
                                  ? `Submit ${remittanceProvider} Reference for Verification`
                                  : `Send via ${remittanceProvider} (USD $${amountDueTodayFjd.toLocaleString()})`
                                : paymentMethod === 'deposit_online_balance_arrival'
                                  ? `Pay 30% Deposit via Stripe (USD $${amountDueTodayFjd.toLocaleString()})`
                                  : `Pay Full Amount via Stripe (USD $${amountDueTodayFjd.toLocaleString()})`}
                  </span>
                </button>
              </div>

            </div>
          )}

          {/* ================= STEP 4: CLEAN DIGITAL E-TICKET / PENDING HOLD ================= */}
          {step === 4 && confirmedBooking && (
            <div className="space-y-5 text-center animate-in zoom-in-95 duration-300">
              
              {/* Status Badge */}
              {confirmedBooking.status === 'pending' ? (
                <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mx-auto shadow-inner">
                  <Clock className="w-10 h-10 stroke-[2.3]" />
                </div>
              ) : (
                <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
                  <CheckCircle2 className="w-10 h-10 stroke-[2.5]" />
                </div>
              )}

              <div>
                {confirmedBooking.status === 'pending' ? (
                  <>
                    <span className="text-xs font-extrabold uppercase tracking-widest text-amber-800 bg-amber-100 px-3 py-1 rounded-full">
                      {confirmedBooking.paymentChannel === 'paypal'
                        ? 'Pending PayPal Verification'
                        : confirmedBooking.paymentChannel === 'payoneer'
                          ? 'Pending Payoneer Verification'
                          : confirmedBooking.paymentChannel === 'remittance'
                            ? `Pending ${confirmedBooking.remittanceProvider || 'Remittance'} Verification`
                            : 'Pending M-PAiSA Verification'}
                    </span>
                    <h3 className="font-heading font-extrabold text-2xl text-slate-900 mt-2">
                      Your Fiji Reservation is Held
                    </h3>
                    {confirmedBooking.paymentChannel === 'paypal' ? (
                      <p className="text-xs text-slate-600 mt-1 max-w-sm mx-auto leading-relaxed">
                        We received PayPal transaction ID <strong className="font-mono">{confirmedBooking.paypalTransactionId}</strong>
                        {confirmedBooking.paypalAmountUsd ? ` (USD $${confirmedBooking.paypalAmountUsd.toFixed(2)})` : ''}. Once the owner verifies the PayPal payment, your booking in <strong>My Trip</strong> flips to <strong>Confirmed</strong> and voucher emails dispatch to <strong>{confirmedBooking.guestInfo.email}</strong> and the resort.
                      </p>
                    ) : confirmedBooking.paymentChannel === 'payoneer' ? (
                      <p className="text-xs text-slate-600 mt-1 max-w-sm mx-auto leading-relaxed">
                        We received Payoneer reference <strong className="font-mono">{confirmedBooking.payoneerTransactionId}</strong>
                        {confirmedBooking.payoneerAmountUsd ? ` (USD $${confirmedBooking.payoneerAmountUsd.toFixed(2)})` : ''}. Once the owner verifies the Payoneer transfer, your booking in <strong>My Trip</strong> flips to <strong>Confirmed</strong> and voucher emails dispatch to <strong>{confirmedBooking.guestInfo.email}</strong> and the resort.
                      </p>
                    ) : confirmedBooking.paymentChannel === 'remittance' ? (
                      <p className="text-xs text-slate-600 mt-1 max-w-sm mx-auto leading-relaxed">
                        We received {confirmedBooking.remittanceProvider || 'remittance'} reference <strong className="font-mono">{confirmedBooking.remittanceReference}</strong>. Once the owner confirms receipt in Fiji M-PAiSA, your booking in <strong>My Trip</strong> flips to <strong>Confirmed</strong> and voucher emails dispatch to <strong>{confirmedBooking.guestInfo.email}</strong> and the resort.
                      </p>
                    ) : (
                      <p className="text-xs text-slate-600 mt-1 max-w-sm mx-auto leading-relaxed">
                        We received M-PAiSA receipt <strong className="font-mono">{confirmedBooking.mpaisaReceiptId}</strong>{confirmedBooking.mpaisaPayToNumber ? ` (sent to ${confirmedBooking.mpaisaPayToNumber})` : ''}. Once the owner verifies the transfer, your booking status in <strong>My Trip</strong> flips to <strong>Confirmed</strong> and voucher emails dispatch to <strong>{confirmedBooking.guestInfo.email}</strong> and the resort.
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <span className="text-xs font-extrabold uppercase tracking-widest text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">
                      Booking Confirmed · Vinaka Vakalevu!
                    </span>
                    <h3 className="font-heading font-extrabold text-2xl text-slate-900 mt-2">
                      Your Fiji Reservation is Guaranteed
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                      A digital voucher and receipt have been dispatched to <strong>{confirmedBooking.guestInfo.email}</strong>.
                    </p>
                    <div className="mt-2.5 inline-flex items-center gap-2 bg-emerald-50 border border-emerald-200/80 px-3 py-1.5 rounded-xl text-xs text-emerald-800">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                      <span>Confirmation emails dispatched to <strong>website backend</strong> & <strong>{confirmedBooking.listingName}</strong> provider!</span>
                    </div>
                  </>
                )}
              </div>

              {/* Digital E-Ticket Boarding Card */}
              <div className="bg-gradient-to-br from-slate-900 to-slate-950 text-white rounded-3xl p-5 sm:p-6 text-left shadow-xl border border-slate-800 relative overflow-hidden">
                
                {/* Decorative cutouts on sides */}
                <div className="absolute -left-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white" />
                <div className="absolute -right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white" />

                <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-3">
                  <div>
                    <span className={`text-[10px] font-extrabold uppercase tracking-widest ${confirmedBooking.status === 'pending' ? 'text-amber-400' : 'text-teal-400'}`}>
                      {confirmedBooking.status === 'pending'
                        ? confirmedBooking.paymentChannel === 'paypal'
                          ? 'FIJI HAPS PAYPAL HOLD VOUCHER'
                          : confirmedBooking.paymentChannel === 'payoneer'
                            ? 'FIJI HAPS PAYONEER HOLD VOUCHER'
                            : confirmedBooking.paymentChannel === 'remittance'
                              ? `FIJI HAPS ${(confirmedBooking.remittanceProvider || 'REMITTANCE').toUpperCase()} HOLD VOUCHER`
                              : 'FIJI HAPS M-PAiSA HOLD VOUCHER'
                        : 'FIJI HAPS OFFICIAL E-TICKET'}
                    </span>
                    <h4 className="font-heading font-extrabold text-lg text-white truncate">{confirmedBooking.listingName}</h4>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 block">Voucher Code</span>
                    <span className="font-mono font-bold text-amber-400 text-xs tracking-wider">{confirmedBooking.voucherCode}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs py-2">
                  <div>
                    <span className="text-slate-400 text-[10px] block">Lead Guest</span>
                    <span className="font-bold text-white">{confirmedBooking.guestInfo.fullName}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[10px] block">Location</span>
                    <span className="font-semibold text-slate-200 truncate block">{confirmedBooking.locationName}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[10px] block">Dates & Times</span>
                    <span className="font-semibold text-slate-200">
                      {confirmedBooking.startDate} {confirmedBooking.endDate ? `to ${confirmedBooking.endDate}` : `(${confirmedBooking.timeSlot})`}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[10px] block">
                      {confirmedBooking.paymentMethod === 'deposit_online_balance_arrival' ? 'Total / Paid Today (30%)' : 'Total Amount'}
                    </span>
                    <span className="font-bold text-emerald-400 font-mono text-sm">
                      USD ${confirmedBooking.totalPriceFjd.toLocaleString()}
                      {confirmedBooking.paymentMethod === 'deposit_online_balance_arrival' && (
                        <span className="text-xs text-amber-300 block">
                          {confirmedBooking.status === 'pending' ? 'Submitted:' : 'Paid:'} USD ${confirmedBooking.depositAmountFjd.toLocaleString()} · Due: USD ${confirmedBooking.balanceDueFjd.toLocaleString()}
                        </span>
                      )}
                    </span>
                  </div>
                </div>

                {/* QR Code Barcode Representation */}
                <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-10 h-10 bg-white p-1 rounded-lg flex items-center justify-center">
                      <QrCode className="w-8 h-8 text-slate-950" />
                    </div>
                    <span className="text-[10px] text-slate-400">
                      {confirmedBooking.mpaisaReceiptId
                        ? `M-PAiSA Receipt: ${confirmedBooking.mpaisaReceiptId}`
                        : confirmedBooking.paypalTransactionId
                          ? `PayPal Txn: ${confirmedBooking.paypalTransactionId}`
                          : confirmedBooking.payoneerTransactionId
                            ? `Payoneer Ref: ${confirmedBooking.payoneerTransactionId}`
                            : confirmedBooking.remittanceReference
                              ? `${confirmedBooking.remittanceProvider || 'Remit'} Ref: ${confirmedBooking.remittanceReference}`
                              : `Scan at check-in: ${confirmedBooking.voucherCode}`}
                    </span>
                  </div>
                  {confirmedBooking.status === 'pending' ? (
                    <span className="text-[11px] font-bold text-amber-300 bg-amber-950/70 border border-amber-800 px-2 py-1 rounded-md">
                      {confirmedBooking.paymentChannel === 'paypal'
                        ? 'Awaiting PayPal Approval'
                        : confirmedBooking.paymentChannel === 'payoneer'
                          ? 'Awaiting Payoneer Approval'
                          : confirmedBooking.paymentChannel === 'remittance'
                            ? 'Awaiting Transfer Approval'
                            : 'Awaiting M-PAiSA Approval'}
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold text-emerald-400 bg-emerald-950/70 border border-emerald-800 px-2 py-1 rounded-md">
                      {confirmedBooking.paymentMethod === 'deposit_online_balance_arrival'
                        ? `30% Deposit Paid · Bal USD $${confirmedBooking.balanceDueFjd.toLocaleString()}`
                        : 'Paid in Full'}
                    </span>
                  )}
                </div>

              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (navigator.clipboard) {
                      navigator.clipboard.writeText(
                        `Fiji Haps Booking: ${confirmedBooking.voucherCode} at ${confirmedBooking.listingName} on ${confirmedBooking.startDate}. Total: USD $${confirmedBooking.totalPriceFjd}`
                      );
                      setCopiedVoucher(true);
                      setTimeout(() => setCopiedVoucher(false), 3000);
                    }
                  }}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedVoucher ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Download className="w-3.5 h-3.5" />}
                  <span>{copiedVoucher ? `Copied ${confirmedBooking.voucherCode}` : 'Save / Copy Voucher'}</span>
                </button>
                <button
                  onClick={handleClose}
                  className="flex-1 py-3 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs sm:text-sm font-extrabold transition-colors shadow-md"
                >
                  View in My Trip Bookings
                </button>
              </div>

              {onOpenGoogleWorkspace && (
                <button
                  onClick={() => {
                    handleClose();
                    onOpenGoogleWorkspace();
                  }}
                  className="w-full py-2.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335"/>
                  </svg>
                  <span>Sync Booking to Google Calendar & Drive Vault</span>
                </button>
              )}

            </div>
          )}

        </div>

      </div>
    </div>
  );
};
