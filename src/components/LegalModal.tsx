import React, { useState, useEffect } from 'react';
import { X, ShieldCheck, FileText, Lock, RefreshCw } from 'lucide-react';

export type LegalTab = 'terms' | 'privacy' | 'refund';

interface LegalModalProps {
  isOpen: boolean;
  initialTab?: LegalTab;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({
  isOpen,
  initialTab = 'terms',
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<LegalTab>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-2xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="bg-slate-900 text-white p-4 sm:p-5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-teal-500/20 text-teal-400 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[11px] font-semibold text-teal-400 uppercase tracking-wider block">
                FIJI HAPS · fijihaps.com
              </span>
              <h3 className="font-heading font-extrabold text-base sm:text-lg text-white">
                Guest Policies &amp; Legal Information
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close policies modal"
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Policy Tab Switcher */}
        <div className="bg-slate-100 px-4 sm:px-6 pt-3 flex gap-2 border-b border-slate-200 overflow-x-auto no-scrollbar shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('terms')}
            className={`px-3.5 py-2 text-xs font-bold rounded-t-xl border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'terms'
                ? 'border-teal-600 text-teal-800 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Terms &amp; Conditions</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('privacy')}
            className={`px-3.5 py-2 text-xs font-bold rounded-t-xl border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'privacy'
                ? 'border-teal-600 text-teal-800 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Privacy Policy</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('refund')}
            className={`px-3.5 py-2 text-xs font-bold rounded-t-xl border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'refund'
                ? 'border-teal-600 text-teal-800 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>30% Deposit &amp; Refunds</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs sm:text-sm text-slate-700 leading-relaxed flex-1">
          {activeTab === 'terms' && (
            <div className="space-y-4">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs text-slate-600">
                <strong>Effective Date:</strong> 2026 · Operated by <strong>FIJI HAPS</strong> (https://www.fijihaps.com · support@fijihaps.com)
              </div>

              <section className="space-y-1.5">
                <h4 className="font-heading font-bold text-slate-900">1. Platform Role &amp; Direct Reservations</h4>
                <p>
                  FIJI HAPS connects travelers with verified resorts, island transfers, dining venues, tour operators, and traditional iTaukei villages across Fiji. When you confirm a paid reservation, your booking voucher is dispatched directly to the local operator to hold your dates, seats, or room.
                </p>
              </section>

              <section className="space-y-1.5">
                <h4 className="font-heading font-bold text-slate-900">2. Pricing, Currency &amp; Taxes</h4>
                <p>
                  All online checkout charges are processed in <strong>US Dollars (USD)</strong>. Listed booking totals include applicable Fiji Value Added Tax (VAT) and Tourism Environment &amp; Climate Adaptation Levy (ECAL) where required by local law. Your card issuer handles any currency conversion if paying from a non-USD account.
                </p>
              </section>

              <section className="space-y-1.5">
                <h4 className="font-heading font-bold text-slate-900">3. Guest Details &amp; Arrival Conduct</h4>
                <p>
                  Guests are responsible for entering accurate passport names, contact details, and arrival flight information so transfers and check-ins operate smoothly. When visiting traditional Fijian villages, guests agree to respect local customs, dress modestly (covering shoulders and knees), and observe chief protocols including sevusevu etiquette.
                </p>
              </section>

              <section className="space-y-1.5">
                <h4 className="font-heading font-bold text-slate-900">4. Governing Law &amp; Support</h4>
                <p>
                  These terms are governed by the laws of the Republic of Fiji. For reservation assistance or operator coordination, contact <strong>support@fijihaps.com</strong>.
                </p>
              </section>
            </div>
          )}

          {activeTab === 'privacy' && (
            <div className="space-y-4">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs text-slate-600">
                <strong>Privacy Commitment:</strong> FIJI HAPS collects only the information needed to fulfill your travel reservations and itinerary sync.
              </div>

              <section className="space-y-1.5">
                <h4 className="font-heading font-bold text-slate-900">1. Information We Collect</h4>
                <p>
                  When making a booking, we collect your full name, email address, phone/WhatsApp number, country of residence, optional inbound flight number, and special dietary or accessibility notes. Saved itinerary items are stored locally in your browser unless you choose to sync via Google Workspace.
                </p>
              </section>

              <section className="space-y-1.5">
                <h4 className="font-heading font-bold text-slate-900">2. Payment Card Security</h4>
                <p>
                  Online card payments are processed directly through <strong>Stripe Hosted Checkout</strong> using TLS encryption. FIJI HAPS never collects, views, or stores your credit or debit card number or CVV on our servers.
                </p>
              </section>

              <section className="space-y-1.5">
                <h4 className="font-heading font-bold text-slate-900">3. Sharing with Travel Operators</h4>
                <p>
                  Confirmed guest details and voucher codes are shared exclusively with the specific Fiji resort, ferry, restaurant, or tour provider you booked so they can welcome and verify you on arrival. We never sell guest contact lists to third-party advertisers.
                </p>
              </section>

              <section className="space-y-1.5">
                <h4 className="font-heading font-bold text-slate-900">4. Data Requests</h4>
                <p>
                  You may request access to or deletion of your booking contact records at any time by emailing <strong>support@fijihaps.com</strong> with your voucher code.
                </p>
              </section>
            </div>
          )}

          {activeTab === 'refund' && (
            <div className="space-y-4">
              <div className="bg-emerald-50 p-3.5 rounded-xl border border-emerald-200 text-xs text-emerald-900">
                <strong>Transparent USD Payment Options:</strong> Choose either 100% Full Payment online or lock in your booking with a 30% Deposit and settle the remaining 70% on arrival in Fiji.
              </div>

              <section className="space-y-1.5">
                <h4 className="font-heading font-bold text-slate-900">1. 30% Deposit &amp; 70% Balance on Arrival</h4>
                <p>
                  When selecting the <strong>30% Deposit</strong> schedule, 30% of the total USD booking price is charged online today to guarantee your room, seat, or charter. The remaining 70% balance is payable directly to the resort or operator upon arrival or check-in in Fiji.
                </p>
              </section>

              <section className="space-y-1.5">
                <h4 className="font-heading font-bold text-slate-900">2. Cancellations &amp; Refund Windows</h4>
                <ul className="list-disc pl-5 space-y-1 text-slate-700">
                  <li><strong>7+ days before check-in / departure:</strong> Eligible for a full refund of the amount paid online, or complimentary date change subject to availability.</li>
                  <li><strong>2 to 6 days before check-in / departure:</strong> Eligible for a 50% refund of the online payment or free rescheduling credit with the same operator.</li>
                  <li><strong>Within 48 hours or no-show:</strong> Non-refundable unless approved by the operator due to documented medical or flight emergencies.</li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h4 className="font-heading font-bold text-slate-900">3. Weather &amp; Marine Safety Cancellations</h4>
                <p>
                  If a boat charter, island transfer, dive, or reef excursion is cancelled by the operator due to tropical weather advisories or rough sea conditions, you are entitled to a full refund of your online payment or priority rescheduling at no extra charge.
                </p>
              </section>

              <section className="space-y-1.5">
                <h4 className="font-heading font-bold text-slate-900">4. Refund Timeline</h4>
                <p>
                  Approved refunds are issued back to the original payment card in USD within <strong>5–10 business days</strong>. To request a change or refund, email <strong>support@fijihaps.com</strong> with your booking voucher code.
                </p>
              </section>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <span>Questions? Email support@fijihaps.com</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
