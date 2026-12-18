import React, { useEffect, useMemo, useState } from 'react';
import {
  ACCOMMODATIONS,
  ACTIVITY_ITEMS,
  EVENTS_DATA,
  FOOD_ITEMS,
  SHOPPING_ITEMS,
  TRANSPORT_ITEMS,
  VILLAGES_DIRECTORY,
} from '../data/fijiData';
import { getAccessToken, getCurrentUser, googleSignIn } from '../services/googleAuth';
import { sendGmailEmail } from '../services/googleWorkspace';
import { toSafeHttpUrl } from '../utils/safeUrl';
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Handshake,
  Mail,
  Phone,
  Search,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';

type DealStatus = 'not_contacted' | 'emailed' | 'deal_secured' | 'follow_up';

interface VendorRow {
  id: string;
  name: string;
  categoryLabel: string;
  subType: string;
  locationName: string;
  defaultEmail: string;
  phone?: string;
  website?: string;
}

interface VendorDealRecord {
  status: DealStatus;
  lastEmailedAt?: string;
  gmailMessageId?: string;
}

interface VendorOutreachTabProps {
  ownerEmail: string;
}

const VENDOR_EMAILS_STORAGE_KEY = 'fiji_owner_vendor_emails_v1';
const VENDOR_DEALS_STORAGE_KEY = 'fiji_owner_vendor_deals_v1';

const DEFAULT_SUBJECT =
  'Partnership & Direct Booking Agreement — {{vendorName}} × FIJI HAPS (fijihaps.com)';

const DEFAULT_BODY = `Bula {{vendorName}} Team,

I am reaching out as the Founder of FIJI HAPS (https://www.fijihaps.com/), Fiji's curated travel discovery and direct-booking platform connecting international travelers with authentic resorts, dining, island tours, transport, and village experiences across Fiji.

We currently feature {{vendorName}} ({{location}}) under {{category}} on www.fijihaps.com and would like to formalize our official commercial partnership so we can route confirmed guest reservations directly to your reservations desk.

Proposed Partnership Terms:
• Revenue Split: 90% direct operator share to {{vendorName}} / 10% platform booking commission to FIJI HAPS.
• Flexible Guest Payment: Guests can pay 100% upfront or place a 30% confirmed deposit online with the remaining 70% paid directly to you upon arrival/check-in.
• Instant Dual Confirmation: Every confirmed booking automatically dispatches a reservation voucher with full guest details, dates, and flight/arrival notes directly to your chosen bookings email.

To activate and finalize your partner listing, please reply with:
1. Your preferred email address for receiving confirmed booking vouchers.
2. Confirmation of your current seasonal rates and availability rules.
3. Your preferred settlement contact/bank details for direct payouts.

Vinaka vakalevu, and we look forward to sending guests your way.

Warm regards,
FIJI HAPS Management
https://www.fijihaps.com/`;

function buildVendorCatalog(): VendorRow[] {
  const groups: Array<{ label: string; items: Array<any> }> = [
    { label: 'Accommodation', items: ACCOMMODATIONS },
    { label: 'Dining & Bars', items: FOOD_ITEMS },
    { label: 'Activities & Tours', items: ACTIVITY_ITEMS },
    { label: 'Shopping & Souvenirs', items: SHOPPING_ITEMS },
    { label: 'Transport', items: TRANSPORT_ITEMS },
    { label: 'Villages', items: VILLAGES_DIRECTORY },
    { label: 'Events', items: EVENTS_DATA },
  ];

  const rows: VendorRow[] = [];
  for (const group of groups) {
    for (const item of group.items) {
      rows.push({
        id: item.id,
        name: item.name,
        categoryLabel: group.label,
        subType: item.subType,
        locationName: item.locationName,
        defaultEmail: item.contact?.email || '',
        phone: item.contact?.phone,
        website: item.contact?.website,
      });
    }
  }
  return rows;
}

function personalizeTemplate(template: string, vendor: VendorRow): string {
  return template
    .replace(/\{\{vendorName\}\}/g, vendor.name)
    .replace(/\{\{location\}\}/g, vendor.locationName)
    .replace(/\{\{category\}\}/g, `${vendor.categoryLabel} (${vendor.subType})`);
}

export const VendorOutreachTab: React.FC<VendorOutreachTabProps> = ({ ownerEmail }) => {
  const allVendors = useMemo(() => buildVendorCatalog(), []);

  const [vendorEmails, setVendorEmails] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem(VENDOR_EMAILS_STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [vendorDeals, setVendorDeals] = useState<Record<string, VendorDealRecord>>(() => {
    try {
      const saved = localStorage.getItem(VENDOR_DEALS_STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    buildVendorCatalog()
      .filter((v) => Boolean(v.defaultEmail))
      .map((v) => v.id)
  );

  const [subjectTemplate, setSubjectTemplate] = useState<string>(DEFAULT_SUBJECT);
  const [bodyTemplate, setBodyTemplate] = useState<string>(DEFAULT_BODY);
  const [replyToEmail, setReplyToEmail] = useState<string>(ownerEmail || 'sraiqavi@gmail.com');

  const [gmailToken, setGmailToken] = useState<string | null>(null);
  const [gmailSenderEmail, setGmailSenderEmail] = useState<string | null>(null);
  const [isConnectingGmail, setIsConnectingGmail] = useState<boolean>(false);

  const [pendingSendVendors, setPendingSendVendors] = useState<VendorRow[] | null>(null);
  const [isSendingBatch, setIsSendingBatch] = useState<boolean>(false);
  const [sendProgress, setSendProgress] = useState<{ current: number; total: number } | null>(null);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedEmails, setCopiedEmails] = useState<boolean>(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const token = await getAccessToken();
      const user = getCurrentUser();
      if (mounted && token) {
        setGmailToken(token);
        setGmailSenderEmail(user?.email || ownerEmail || null);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [ownerEmail]);

  useEffect(() => {
    if (ownerEmail && !replyToEmail) {
      setReplyToEmail(ownerEmail);
    }
  }, [ownerEmail, replyToEmail]);

  useEffect(() => {
    try {
      localStorage.setItem(VENDOR_EMAILS_STORAGE_KEY, JSON.stringify(vendorEmails));
    } catch {
      // Ignore storage errors
    }
  }, [vendorEmails]);

  useEffect(() => {
    try {
      localStorage.setItem(VENDOR_DEALS_STORAGE_KEY, JSON.stringify(vendorDeals));
    } catch {
      // Ignore storage errors
    }
  }, [vendorDeals]);

  const getEffectiveEmail = (vendor: VendorRow): string => {
    if (Object.prototype.hasOwnProperty.call(vendorEmails, vendor.id)) {
      return vendorEmails[vendor.id].trim();
    }
    return vendor.defaultEmail.trim();
  };

  const filteredVendors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allVendors.filter((v) => {
      const matchesCat = categoryFilter === 'All' || v.categoryLabel === categoryFilter;
      const effEmail = getEffectiveEmail(v).toLowerCase();
      const matchesQuery =
        !q ||
        v.name.toLowerCase().includes(q) ||
        v.locationName.toLowerCase().includes(q) ||
        effEmail.includes(q);
      return matchesCat && matchesQuery;
    });
  }, [allVendors, categoryFilter, searchQuery, vendorEmails]);

  const readySelectedVendors = useMemo(() => {
    return allVendors.filter((v) => {
      if (!selectedIds.includes(v.id)) return false;
      const email = getEffectiveEmail(v);
      return Boolean(email && email.includes('@'));
    });
  }, [allVendors, selectedIds, vendorEmails]);

  const readyCount = useMemo(
    () => allVendors.filter((v) => getEffectiveEmail(v).includes('@')).length,
    [allVendors, vendorEmails]
  );

  const securedCount = useMemo(
    () => Object.values(vendorDeals).filter((d) => d.status === 'deal_secured').length,
    [vendorDeals]
  );

  const handleConnectGmail = async () => {
    setIsConnectingGmail(true);
    setStatusBanner(null);
    try {
      const res = await googleSignIn();
      if (res?.accessToken) {
        setGmailToken(res.accessToken);
        setGmailSenderEmail(res.user.email || ownerEmail);
        setStatusBanner({
          type: 'success',
          text: `Gmail connected as ${res.user.email}. Ready to send partnership proposals.`,
        });
      }
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Could not connect Gmail. Please allow popup access and try again.',
      });
    } finally {
      setIsConnectingGmail(false);
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllReady = () => {
    const readyIds = filteredVendors
      .filter((v) => getEffectiveEmail(v).includes('@'))
      .map((v) => v.id);
    setSelectedIds(readyIds);
  };

  const handleClearSelection = () => {
    setSelectedIds([]);
  };

  const handleCopyAllEmails = () => {
    const uniqueEmails = Array.from(
      new Set(
        readySelectedVendors
          .map((v) => getEffectiveEmail(v))
          .filter((e) => e.includes('@'))
      )
    );
    if (uniqueEmails.length === 0) {
      setStatusBanner({
        type: 'error',
        text: 'No valid vendor email addresses are selected to copy.',
      });
      return;
    }
    navigator.clipboard.writeText(uniqueEmails.join(', '));
    setCopiedEmails(true);
    setTimeout(() => setCopiedEmails(false), 3000);
  };

  const handleOpenSendConfirmation = (vendorsToEmail: VendorRow[]) => {
    setStatusBanner(null);
    if (!gmailToken) {
      setStatusBanner({
        type: 'error',
        text: 'Please click "Connect Gmail" first so emails can be sent from your authorized Google account.',
      });
      return;
    }
    const valid = vendorsToEmail.filter((v) => getEffectiveEmail(v).includes('@'));
    if (valid.length === 0) {
      setStatusBanner({
        type: 'error',
        text: 'Select at least one vendor with a valid email address before sending.',
      });
      return;
    }
    setPendingSendVendors(valid);
  };

  const handleConfirmAndSend = async () => {
    if (!pendingSendVendors || pendingSendVendors.length === 0 || !gmailToken) return;

    const recipients = [...pendingSendVendors];
    setPendingSendVendors(null);
    setIsSendingBatch(true);
    setSendProgress({ current: 0, total: recipients.length });
    setStatusBanner(null);

    let sentCount = 0;
    const errors: string[] = [];

    for (let i = 0; i < recipients.length; i++) {
      const vendor = recipients[i];
      const to = getEffectiveEmail(vendor);
      setSendProgress({ current: i + 1, total: recipients.length });

      try {
        const res = await sendGmailEmail(gmailToken, {
          to,
          subject: personalizeTemplate(subjectTemplate, vendor),
          bodyText: personalizeTemplate(bodyTemplate, vendor),
          replyTo: replyToEmail,
        });
        sentCount += 1;
        setVendorDeals((prev) => ({
          ...prev,
          [vendor.id]: {
            status: prev[vendor.id]?.status === 'deal_secured' ? 'deal_secured' : 'emailed',
            lastEmailedAt: new Date().toISOString(),
            gmailMessageId: res.id,
          },
        }));
      } catch (err: any) {
        errors.push(`${vendor.name} (${to}): ${err?.message || 'Failed to send'}`);
      }
    }

    setIsSendingBatch(false);
    setSendProgress(null);

    if (errors.length === 0) {
      setStatusBanner({
        type: 'success',
        text: `Sent ${sentCount} partnership deal email${sentCount === 1 ? '' : 's'} via Gmail (${gmailSenderEmail || ownerEmail}).`,
      });
    } else {
      setStatusBanner({
        type: 'error',
        text: `Sent ${sentCount} of ${recipients.length}. Failed (${errors.length}): ${errors[0]}`,
      });
    }
  };

  const categories = ['All', 'Accommodation', 'Dining & Bars', 'Activities & Tours', 'Transport', 'Villages', 'Events'];

  return (
    <div className="space-y-5">
      {/* Gmail Connection & Summary Header */}
      <div className="bg-slate-950 p-4 sm:p-5 rounded-2xl border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Handshake className="w-5 h-5 text-emerald-400" />
            <h4 className="font-heading font-extrabold text-sm sm:text-base text-white">
              Vendor Partnership & Business Outreach
            </h4>
            <span className="text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full">
              {readyCount} Ready Emails · {securedCount} Deals Secured
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Contact resorts, tour operators, transport companies, and restaurants directly via Gmail to finalize 90% / 10% partnership agreements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {gmailToken ? (
            <div className="px-3 py-2 bg-emerald-950/70 border border-emerald-600/50 rounded-xl text-xs font-bold text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Gmail Connected ({gmailSenderEmail || ownerEmail})</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleConnectGmail}
              disabled={isConnectingGmail}
              className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-900 rounded-xl text-xs font-extrabold flex items-center gap-2 transition-colors shadow-sm cursor-pointer disabled:opacity-50"
            >
              <Mail className="w-4 h-4 text-rose-600" />
              <span>{isConnectingGmail ? 'Connecting Gmail...' : 'Connect Gmail to Send'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Status Alert */}
      {statusBanner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2.5 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-950/80 border-emerald-600 text-emerald-200'
              : 'bg-rose-950/80 border-rose-600 text-rose-200'
          }`}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          )}
          <span>{statusBanner.text}</span>
        </div>
      )}

      {/* Email Template Composer */}
      <div className="bg-slate-950/80 p-4 sm:p-5 rounded-2xl border border-slate-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h5 className="font-heading font-bold text-xs sm:text-sm text-white">
              Business Deal Proposal Template
            </h5>
            <p className="text-[11px] text-slate-400">
              Variables <code className="text-emerald-300">{'{{vendorName}}'}</code>, <code className="text-emerald-300">{'{{location}}'}</code>, and <code className="text-emerald-300">{'{{category}}'}</code> personalize automatically for each vendor.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSubjectTemplate(DEFAULT_SUBJECT);
              setBodyTemplate(DEFAULT_BODY);
            }}
            className="text-[11px] text-slate-400 hover:text-white underline self-start sm:self-auto cursor-pointer"
          >
            Reset Default Pitch
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-300 mb-1">Email Subject</label>
            <input
              type="text"
              value={subjectTemplate}
              onChange={(e) => setSubjectTemplate(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">Reply-To Email</label>
            <input
              type="email"
              value={replyToEmail}
              onChange={(e) => setReplyToEmail(e.target.value)}
              placeholder="sraiqavi@gmail.com"
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-300 mb-1">Proposal Message</label>
          <textarea
            rows={6}
            value={bodyTemplate}
            onChange={(e) => setBodyTemplate(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-slate-100 leading-relaxed focus:outline-none focus:border-emerald-500 font-sans"
          />
        </div>
      </div>

      {/* Vendor Filters & Bulk Actions */}
      <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search vendors or email..."
              className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={handleSelectAllReady}
              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg font-semibold cursor-pointer"
            >
              Select All With Email
            </button>
            <button
              type="button"
              onClick={handleClearSelection}
              className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-slate-400 rounded-lg font-semibold cursor-pointer"
            >
              Clear
            </button>
            <span className="text-slate-400 font-mono text-[11px]">
              {readySelectedVendors.length} selected
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyAllEmails}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {copiedEmails ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedEmails ? 'Copied Emails' : 'Copy Emails'}</span>
            </button>

            <button
              type="button"
              disabled={isSendingBatch || readySelectedVendors.length === 0}
              onClick={() => handleOpenSendConfirmation(readySelectedVendors)}
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-400 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 shadow-md transition-colors cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {isSendingBatch && sendProgress
                  ? `Sending ${sendProgress.current}/${sendProgress.total}...`
                  : `Send Proposal to ${readySelectedVendors.length} Selected`}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Vendors Table */}
      <div className="bg-slate-950 rounded-2xl border border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900/90 text-slate-400 font-bold uppercase text-[10px] tracking-wider border-b border-slate-800">
              <tr>
                <th className="px-3 py-3 w-8">Pick</th>
                <th className="px-3 py-3">Vendor & Contact</th>
                <th className="px-3 py-3">Email Address (Editable)</th>
                <th className="px-3 py-3">Deal Status</th>
                <th className="px-3 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredVendors.map((vendor) => {
                const emailValue = getEffectiveEmail(vendor);
                const hasValidEmail = emailValue.includes('@');
                const isSelected = selectedIds.includes(vendor.id);
                const deal = vendorDeals[vendor.id] || { status: 'not_contacted' as DealStatus };

                return (
                  <tr key={vendor.id} className="hover:bg-slate-900/40 transition-colors">
                    <td className="px-3 py-3 align-top">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={!hasValidEmail}
                        onChange={() => handleToggleSelect(vendor.id)}
                        className="mt-1 accent-emerald-500 cursor-pointer disabled:opacity-40"
                      />
                    </td>
                    <td className="px-3 py-3 align-top">
                      <div className="flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                        <span className="font-bold text-white">{vendor.name}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {vendor.categoryLabel} · {vendor.locationName}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 mt-1 text-[10px] text-slate-500">
                        {vendor.phone && (
                          <span className="flex items-center gap-1 font-mono">
                            <Phone className="w-3 h-3" />
                            {vendor.phone}
                          </span>
                        )}
                        {(() => {
                          const safeWebsiteUrl = toSafeHttpUrl(vendor.website, true);
                          if (!safeWebsiteUrl) return null;
                          return (
                            <a
                              href={safeWebsiteUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1 text-teal-400 hover:underline"
                            >
                              <span>{vendor.website}</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          );
                        })()}
                      </div>
                    </td>
                    <td className="px-3 py-3 align-top min-w-[220px]">
                      <input
                        type="email"
                        value={emailValue}
                        onChange={(e) =>
                          setVendorEmails((prev) => ({ ...prev, [vendor.id]: e.target.value }))
                        }
                        placeholder="Add vendor email..."
                        className={`w-full bg-slate-900 border rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none ${
                          hasValidEmail
                            ? 'border-slate-700 text-emerald-300 focus:border-emerald-500'
                            : 'border-amber-800/60 text-amber-200 placeholder:text-slate-500 focus:border-amber-500'
                        }`}
                      />
                    </td>
                    <td className="px-3 py-3 align-top">
                      <select
                        value={deal.status}
                        onChange={(e) =>
                          setVendorDeals((prev) => ({
                            ...prev,
                            [vendor.id]: {
                              ...prev[vendor.id],
                              status: e.target.value as DealStatus,
                            },
                          }))
                        }
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] font-bold text-slate-200 focus:outline-none focus:border-emerald-500"
                      >
                        <option value="not_contacted">Not Contacted</option>
                        <option value="emailed">Sent via Gmail</option>
                        <option value="follow_up">Needs Follow-Up</option>
                        <option value="deal_secured">Deal Secured</option>
                      </select>
                      {deal.lastEmailedAt && (
                        <span className="block text-[10px] text-slate-500 mt-1">
                          Sent {new Date(deal.lastEmailedAt).toLocaleDateString()}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 align-top text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={!hasValidEmail || isSendingBatch}
                          onClick={() => handleOpenSendConfirmation([vendor])}
                          className="px-2.5 py-1.5 bg-emerald-600/20 hover:bg-emerald-600/40 disabled:opacity-40 border border-emerald-500/40 text-emerald-300 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          title="Send via Gmail"
                        >
                          <Send className="w-3 h-3" />
                          <span>Send</span>
                        </button>
                        {hasValidEmail && (
                          <a
                            href={`mailto:${encodeURIComponent(emailValue)}?subject=${encodeURIComponent(
                              personalizeTemplate(subjectTemplate, vendor)
                            )}&body=${encodeURIComponent(personalizeTemplate(bodyTemplate, vendor))}`}
                            className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-[11px] font-semibold"
                            title="Open in default Mail app"
                          >
                            Mail App
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Explicit Confirmation Modal Before Sending Emails */}
      {pendingSendVendors && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-lg p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-heading font-extrabold text-base text-white">
                    Confirm Sending {pendingSendVendors.length} Gmail Outreach Email
                    {pendingSendVendors.length === 1 ? '' : 's'}
                  </h4>
                  <p className="text-xs text-slate-400">
                    Sending from <span className="font-mono text-slate-200">{gmailSenderEmail || ownerEmail}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingSendVendors(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 max-h-48 overflow-y-auto space-y-1.5">
              {pendingSendVendors.map((v) => (
                <div key={v.id} className="flex items-center justify-between text-xs py-1 border-b border-slate-800/60 last:border-0">
                  <span className="font-semibold text-white truncate pr-2">{v.name}</span>
                  <span className="font-mono text-emerald-300 shrink-0">{getEffectiveEmail(v)}</span>
                </div>
              ))}
            </div>

            <div className="text-[11px] text-slate-400 bg-slate-950/70 p-3 rounded-xl border border-slate-800">
              <strong className="text-slate-200 block mb-0.5">Subject Preview:</strong>
              <span>{personalizeTemplate(subjectTemplate, pendingSendVendors[0])}</span>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingSendVendors(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmAndSend}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-lg"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Confirm & Send via Gmail</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
