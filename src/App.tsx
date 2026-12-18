/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { MainTab, ListingItem, BookingRecord } from './types';
import {
  ALL_LISTINGS,
  HERO_IMAGE,
  CULTURE_IMAGE,
  REEF_IMAGE,
  VILLAGE_IMAGE,
  DINING_IMAGE,
} from './data/fijiData';
import { TopNav } from './components/TopNav';
import { BottomNav } from './components/BottomNav';
import { ExploreView } from './components/ExploreView';
import { InteractiveMap } from './components/InteractiveMap';
import { EventsView } from './components/EventsView';
import { VillageDirectoryView } from './components/VillageDirectoryView';
import { EssentialInfoView } from './components/EssentialInfoView';
import { ItineraryView } from './components/ItineraryView';
import { ItemDetailModal } from './components/ItemDetailModal';
import { BookingModal } from './components/BookingModal';
import { SearchModal } from './components/SearchModal';
import { CurrencyModal } from './components/CurrencyModal';
import { DonateModal, type VerifiedDonationReceipt } from './components/DonateModal';
import { OwnerBackendModal } from './components/OwnerBackendModal';
import { GoogleWorkspaceModal } from './components/GoogleWorkspaceModal';
import { LegalModal, type LegalTab } from './components/LegalModal';
import { FloatingMessagesWidget } from './components/FloatingMessagesWidget';
import { BrandLogo } from './components/BrandLogo';
import { Landmark, AlertCircle, X } from 'lucide-react';

const SAVED_STORAGE_KEY = 'fiji_haps_saved_items_v3';
const BOOKINGS_STORAGE_KEY = 'fiji_haps_bookings_v3';

export default function App() {
  const [currentTab, setCurrentTab] = useState<MainTab>('explore');
  
  // Saved listings state (starts empty for every user)
  const [savedIds, setSavedIds] = useState<string[]>(() => {
    try {
      localStorage.removeItem('fiji_haps_saved_items_v1');
      localStorage.removeItem('fiji_haps_saved_items_v2');
      const stored = localStorage.getItem(SAVED_STORAGE_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  // Tourist Bookings State (starts empty for every user)
  const [bookings, setBookings] = useState<BookingRecord[]>(() => {
    try {
      localStorage.removeItem('fiji_haps_bookings_v1');
      localStorage.removeItem('fiji_haps_bookings_v2');
      const stored = localStorage.getItem(BOOKINGS_STORAGE_KEY);
      if (stored) {
        const parsed: BookingRecord[] = JSON.parse(stored);
        return parsed
          .filter((b) => b.id !== 'BK-SAMPLE-01')
          .map((b) => {
            if (b.image?.includes('fiji_culture_kava')) return { ...b, image: CULTURE_IMAGE };
            if (b.image?.includes('fiji_coral_coast_reef')) return { ...b, image: REEF_IMAGE };
            if (b.image?.includes('fiji_navala_village')) return { ...b, image: VILLAGE_IMAGE };
            if (b.image?.includes('fiji_nightlife_food')) return { ...b, image: DINING_IMAGE };
            if (b.image?.startsWith('/src/assets/')) return { ...b, image: HERO_IMAGE };
            return b;
          });
      }
      return [];
    } catch {
      return [];
    }
  });

  const [selectedItem, setSelectedItem] = useState<ListingItem | null>(null);
  const [bookingModalItem, setBookingModalItem] = useState<ListingItem | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isCurrencyOpen, setIsCurrencyOpen] = useState(false);
  const [isOwnerPortalOpen, setIsOwnerPortalOpen] = useState<boolean>(() => {
    try {
      const path = window.location.pathname.replace(/\/+$/, '');
      const params = new URLSearchParams(window.location.search);
      return path === '/owner' || params.get('owner') === '1';
    } catch {
      return false;
    }
  });
  const [isWorkspaceModalOpen, setIsWorkspaceModalOpen] = useState(false);
  const [isDonateOpen, setIsDonateOpen] = useState(false);
  const [isMessagesOpen, setIsMessagesOpen] = useState(false);
  const [chatTargetListing, setChatTargetListing] = useState<ListingItem | null>(null);
  const [verifiedDonationReceipt, setVerifiedDonationReceipt] = useState<VerifiedDonationReceipt | null>(null);
  const [legalModalTab, setLegalModalTab] = useState<LegalTab | null>(null);
  const [verifiedCheckoutBooking, setVerifiedCheckoutBooking] = useState<BookingRecord | null>(null);
  const [checkoutBanner, setCheckoutBanner] = useState<{ type: 'info' | 'error'; message: string } | null>(null);

  // Sync saved items to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedIds));
    } catch (e) {
      console.error('Failed to save savedIds to localStorage', e);
    }
  }, [savedIds]);

  // Sync dynamic canonical URL & absolute OpenGraph share tags
  useEffect(() => {
    try {
      const hostname = window.location.hostname.toLowerCase();
      const origin =
        hostname === 'fijihaps.com' || hostname === 'www.fijihaps.com'
          ? 'https://www.fijihaps.com'
          : window.location.origin;
      const canonicalUrl = origin + window.location.pathname;
      let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.rel = 'canonical';
        document.head.appendChild(canonical);
      }
      canonical.href = canonicalUrl;

      let ogUrl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
      if (!ogUrl) {
        ogUrl = document.createElement('meta');
        ogUrl.setAttribute('property', 'og:url');
        document.head.appendChild(ogUrl);
      }
      ogUrl.content = canonicalUrl;

      const ogImage = document.querySelector<HTMLMetaElement>('meta[property="og:image"]');
      if (ogImage) ogImage.content = `${origin}/og-cover.jpg`;
      const twImage = document.querySelector<HTMLMetaElement>('meta[name="twitter:image"]');
      if (twImage) twImage.content = `${origin}/og-cover.jpg`;
    } catch {
      // Ignore SSR/non-browser environments
    }
  }, []);

  // Sync bookings to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(BOOKINGS_STORAGE_KEY, JSON.stringify(bookings));
    } catch (e) {
      console.error('Failed to save bookings to localStorage', e);
    }
  }, [bookings]);

  // Verify returning Stripe Checkout sessions (?booking_session_id=... or ?booking_cancelled=1) and PayPal orders (?paypal_return=1&token=...)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const sessionId = params.get('booking_session_id');
      const cancelled = params.get('booking_cancelled');
      const paypalReturn = params.get('paypal_return');
      const donationSessionId = params.get('donation_session_id');
      const donationCancelled = params.get('donation_cancelled');
      const donationPaypalReturn = params.get('donation_paypal_return');
      const paypalToken = params.get('token');

      if (cancelled === '1' || donationCancelled === '1') {
        setCheckoutBanner({
          type: 'info',
          message:
            donationCancelled === '1'
              ? 'Contribution was cancelled before completion. No charge was made.'
              : 'Payment was cancelled before completion. No charge was made.',
        });
        window.history.replaceState({}, '', window.location.pathname || '/');
        return;
      }

      if (donationPaypalReturn === '1' && paypalToken) {
        window.history.replaceState({}, '', window.location.pathname || '/');
        fetch('/api/donations/paypal/capture-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: paypalToken }),
        })
          .then((r) => r.json().then((data) => ({ ok: r.ok, data })))
          .then(({ ok, data }) => {
            if (ok && data.success && data.donation) {
              setVerifiedDonationReceipt(data.donation);
              setIsDonateOpen(true);
            } else {
              setCheckoutBanner({
                type: 'error',
                message: data.error || 'Unable to verify PayPal contribution.',
              });
            }
          })
          .catch(() => {
            setCheckoutBanner({
              type: 'error',
              message: 'Connection error while verifying your PayPal contribution.',
            });
          });
        return;
      }

      if (donationSessionId && donationSessionId.startsWith('cs_')) {
        window.history.replaceState({}, '', window.location.pathname || '/');
        fetch('/api/donations/verify-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: donationSessionId }),
        })
          .then((r) => r.json().then((data) => ({ ok: r.ok, data })))
          .then(({ ok, data }) => {
            if (ok && data.success && data.donation) {
              setVerifiedDonationReceipt(data.donation);
              setIsDonateOpen(true);
            } else {
              setCheckoutBanner({
                type: 'error',
                message: data.error || 'Unable to verify Stripe contribution status.',
              });
            }
          })
          .catch(() => {
            setCheckoutBanner({
              type: 'error',
              message: 'Connection error while verifying your contribution.',
            });
          });
        return;
      }

      if (paypalReturn === '1' && paypalToken) {
        window.history.replaceState({}, '', window.location.pathname || '/');
        fetch('/api/payments/paypal/capture-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: paypalToken }),
        })
          .then((r) => r.json().then((data) => ({ ok: r.ok, data })))
          .then(({ ok, data }) => {
            if (ok && data.success && data.booking) {
              const matchedListing = ALL_LISTINGS.find((l) => l.id === data.booking.listingId);
              const confirmedRecord: BookingRecord = {
                ...data.booking,
                image: matchedListing?.image || HERO_IMAGE,
              };
              setBookings((prev) => {
                if (prev.some((b) => b.id === confirmedRecord.id || b.voucherCode === confirmedRecord.voucherCode)) {
                  return prev;
                }
                return [confirmedRecord, ...prev];
              });
              setVerifiedCheckoutBooking(confirmedRecord);
            } else {
              setCheckoutBanner({
                type: 'error',
                message: data.error || 'Unable to capture PayPal payment.',
              });
            }
          })
          .catch(() => {
            setCheckoutBanner({
              type: 'error',
              message: 'Connection error while verifying your PayPal payment.',
            });
          });
        return;
      }

      if (sessionId && sessionId.startsWith('cs_')) {
        window.history.replaceState({}, '', window.location.pathname || '/');
        fetch('/api/payments/verify-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId }),
        })
          .then((r) => r.json().then((data) => ({ ok: r.ok, data })))
          .then(({ ok, data }) => {
            if (ok && data.success && data.booking) {
              const matchedListing = ALL_LISTINGS.find((l) => l.id === data.booking.listingId);
              const confirmedRecord: BookingRecord = {
                ...data.booking,
                image: matchedListing?.image || HERO_IMAGE,
              };
              setBookings((prev) => {
                if (prev.some((b) => b.id === confirmedRecord.id || b.voucherCode === confirmedRecord.voucherCode)) {
                  return prev;
                }
                return [confirmedRecord, ...prev];
              });
              setVerifiedCheckoutBooking(confirmedRecord);
            } else {
              setCheckoutBanner({
                type: 'error',
                message: data.error || 'Unable to verify Stripe payment status.',
              });
            }
          })
          .catch(() => {
            setCheckoutBanner({
              type: 'error',
              message: 'Connection error while verifying your payment.',
            });
          });
      }
    } catch {
      // Ignore query parsing errors
    }
  }, []);

  // Sync pending M-PAiSA, PayPal & Payoneer booking statuses with server on load, tab switch, or owner portal close
  useEffect(() => {
    const pendingManual = bookings.filter(
      (b) =>
        b.status === 'pending' &&
        (b.paymentChannel === 'mpaisa' ||
          b.paymentChannel === 'paypal' ||
          b.paymentChannel === 'payoneer' ||
          b.paymentChannel === 'remittance') &&
        b.voucherCode
    );
    if (pendingManual.length === 0) return;

    let cancelled = false;
    const syncStatuses = async () => {
      const results = await Promise.all(
        pendingManual.map(async (b) => {
          try {
            const res = await fetch(`/api/payments/mpaisa/status/${encodeURIComponent(b.voucherCode)}`);
            if (!res.ok) return null;
            const data = await res.json();
            if (data?.success && (data.status === 'confirmed' || data.status === 'cancelled')) {
              return { voucherCode: b.voucherCode, status: data.status as 'confirmed' | 'cancelled' };
            }
          } catch {
            // ignore transient network errors
          }
          return null;
        })
      );

      if (cancelled) return;
      const updates = results.filter(
        (r): r is { voucherCode: string; status: 'confirmed' | 'cancelled' } => Boolean(r)
      );
      if (updates.length === 0) return;

      setBookings((prev) =>
        prev.map((booking) => {
          const match = updates.find((u) => u.voucherCode === booking.voucherCode);
          return match ? { ...booking, status: match.status } : booking;
        })
      );
    };

    syncStatuses();
    const interval = currentTab === 'itinerary' ? window.setInterval(syncStatuses, 10000) : null;
    return () => {
      cancelled = true;
      if (interval !== null) window.clearInterval(interval);
    };
  }, [currentTab, isOwnerPortalOpen, bookings.length]);

  const handleToggleSave = (id: string) => {
    setSavedIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleNavigateToMapWithPin = (id: string) => {
    setCurrentTab('map');
  };

  const handleOpenBooking = (item: ListingItem) => {
    setBookingModalItem(item);
  };

  const handleBookingConfirmed = (newBooking: BookingRecord) => {
    setBookings(prev => [newBooking, ...prev]);
  };

  const handleCancelBooking = (id: string) => {
    setBookings(prev => prev.filter(b => b.id !== id));
  };

  const handleLoadTemplateIds = (listingIds: string[]) => {
    setSavedIds(prev => Array.from(new Set([...prev, ...listingIds])));
  };

  const handleOpenMessageForListing = (item: ListingItem) => {
    setChatTargetListing(item);
    setIsMessagesOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-slate-900 font-sans selection:bg-[#05758C] selection:text-white">
      
      {/* Top Application Bar */}
      <TopNav
        currentTab={currentTab}
        onTabChange={setCurrentTab}
        savedCount={savedIds.length + bookings.length}
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenCurrency={() => setIsCurrencyOpen(true)}
        onOpenDonate={() => {
          setVerifiedDonationReceipt(null);
          setIsDonateOpen(true);
        }}
        onOpenGoogleWorkspace={() => setIsWorkspaceModalOpen(true)}
      />

      {/* Returning Stripe Payment Notice Banner */}
      {checkoutBanner && (
        <div className={`px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-3 border-b ${
          checkoutBanner.type === 'error'
            ? 'bg-rose-50 text-rose-800 border-rose-200'
            : 'bg-amber-50 text-amber-900 border-amber-200'
        }`}>
          <div className="max-w-7xl mx-auto flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{checkoutBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setCheckoutBanner(null)}
            aria-label="Dismiss payment notification"
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Screen Content Switcher */}
      <main className="flex-1 w-full">
        {currentTab === 'explore' && (
          <ExploreView
            onSelectItem={setSelectedItem}
            savedIds={savedIds}
            onToggleSave={handleToggleSave}
            onNavigateToMap={() => setCurrentTab('map')}
            onBookItem={handleOpenBooking}
            onOpenDonate={() => {
              setVerifiedDonationReceipt(null);
              setIsDonateOpen(true);
            }}
            onMessageItem={handleOpenMessageForListing}
          />
        )}

        {currentTab === 'map' && (
          <InteractiveMap
            onSelectItem={setSelectedItem}
            savedIds={savedIds}
            onToggleSave={handleToggleSave}
            onBookItem={handleOpenBooking}
          />
        )}

        {currentTab === 'events' && (
          <EventsView
            onSelectItem={setSelectedItem}
            savedIds={savedIds}
            onToggleSave={handleToggleSave}
            onBookItem={handleOpenBooking}
          />
        )}

        {currentTab === 'villages' && (
          <VillageDirectoryView
            onSelectItem={setSelectedItem}
            savedIds={savedIds}
            onToggleSave={handleToggleSave}
            onNavigateToMap={() => setCurrentTab('map')}
            onBookItem={handleOpenBooking}
          />
        )}

        {currentTab === 'essentials' && (
          <EssentialInfoView />
        )}

        {currentTab === 'itinerary' && (
          <ItineraryView
            savedIds={savedIds}
            onToggleSave={handleToggleSave}
            onSelectItem={setSelectedItem}
            onExplore={() => setCurrentTab('explore')}
            onNavigateToMap={() => setCurrentTab('map')}
            bookings={bookings}
            onCancelBooking={handleCancelBooking}
            onOpenGoogleWorkspace={() => setIsWorkspaceModalOpen(true)}
            onLoadTemplateIds={handleLoadTemplateIds}
          />
        )}
      </main>

      {/* Fixed Mobile Bottom Navigation Bar (Thumb Zone) */}
      <BottomNav
        currentTab={currentTab}
        onTabChange={setCurrentTab}
        savedCount={savedIds.length + bookings.length}
      />

      {/* Item Detail Modal / Drawer */}
      <ItemDetailModal
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
        isSaved={selectedItem ? savedIds.includes(selectedItem.id) : false}
        onToggleSave={handleToggleSave}
        onNavigateToMapWithPin={handleNavigateToMapWithPin}
        onBookItem={handleOpenBooking}
        onMessageItem={handleOpenMessageForListing}
      />

      {/* In-App Direct Booking Engine Modal */}
      <BookingModal
        item={bookingModalItem}
        isOpen={Boolean(bookingModalItem || verifiedCheckoutBooking)}
        initialConfirmedBooking={verifiedCheckoutBooking}
        onClose={() => {
          setBookingModalItem(null);
          setVerifiedCheckoutBooking(null);
        }}
        onBookingConfirmed={handleBookingConfirmed}
        onOpenGoogleWorkspace={() => setIsWorkspaceModalOpen(true)}
      />

      {/* Global Quick Search Modal */}
      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onSelectItem={setSelectedItem}
      />

      {/* Quick Currency Modal */}
      <CurrencyModal
        isOpen={isCurrencyOpen}
        onClose={() => setIsCurrencyOpen(false)}
      />

      {/* Platform Donation Modal */}
      <DonateModal
        isOpen={isDonateOpen}
        initialReceipt={verifiedDonationReceipt}
        onClose={() => {
          setIsDonateOpen(false);
          setVerifiedDonationReceipt(null);
        }}
      />

      {/* Owner & Bank Payout Backend Modal */}
      <OwnerBackendModal
        isOpen={isOwnerPortalOpen}
        onClose={() => {
          setIsOwnerPortalOpen(false);
          try {
            if (window.location.pathname.replace(/\/+$/, '') === '/owner' || window.location.search.includes('owner=1')) {
              window.history.replaceState({}, '', '/');
            }
          } catch {
            // Ignore history errors
          }
        }}
      />

      {/* Google Workspace Hub Modal (Drive, Sheets, Calendar, Contacts) */}
      <GoogleWorkspaceModal
        isOpen={isWorkspaceModalOpen}
        onClose={() => setIsWorkspaceModalOpen(false)}
        bookings={bookings}
      />

      {/* Guest Terms, Privacy & Refund Policies Modal */}
      <LegalModal
        isOpen={Boolean(legalModalTab)}
        initialTab={legalModalTab || 'terms'}
        onClose={() => setLegalModalTab(null)}
      />

      {/* Floating Bottom-Right Corner Instant Messaging Launcher & Popup Window */}
      <FloatingMessagesWidget
        isOpen={isMessagesOpen}
        onToggleOpen={() => setIsMessagesOpen((prev) => !prev)}
        onClose={() => {
          setIsMessagesOpen(false);
          setChatTargetListing(null);
        }}
        initialListing={chatTargetListing}
        onClearInitialListing={() => setChatTargetListing(null)}
      />

      {/* Discrete Footer with Brand Logo & Operator Portal Access */}
      <footer className="mt-auto pt-5 pb-20 px-4 bg-gradient-to-r from-[#051E26] via-[#072B36] to-[#051E26] text-slate-300 text-xs border-t border-[#0A5D6F]/40 text-center">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <BrandLogo variant="footer" />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 text-[11px]">
            <button
              type="button"
              onClick={() => setLegalModalTab('terms')}
              className="text-slate-300 hover:text-[#1DE4C4] transition-colors font-semibold cursor-pointer"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => setLegalModalTab('privacy')}
              className="text-slate-300 hover:text-[#1DE4C4] transition-colors font-semibold cursor-pointer"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => setLegalModalTab('refund')}
              className="text-slate-300 hover:text-[#1DE4C4] transition-colors font-semibold cursor-pointer"
            >
              30% Deposit &amp; Refunds
            </button>
            <span className="text-[#0A5D6F]">|</span>
            <button
              type="button"
              onClick={() => setIsWorkspaceModalOpen(true)}
              className="text-slate-300 hover:text-[#38D4E8] flex items-center gap-1.5 transition-colors font-semibold cursor-pointer"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335"/>
              </svg>
              <span>Google Workspace Hub</span>
            </button>
            <span className="text-[#0A5D6F]">|</span>
            <button
              type="button"
              onClick={() => setIsOwnerPortalOpen(true)}
              aria-label="Owner Portal"
              className="text-slate-300 hover:text-[#1DE4C4] flex items-center justify-center p-1 transition-colors cursor-pointer"
            >
              <Landmark className="w-3.5 h-3.5" />
            </button>
            <span className="text-[#0A5D6F]">|</span>
            <span className="text-slate-400">© 2026 www.fijihaps.com</span>
          </div>
        </div>
      </footer>

    </div>
  );
}
