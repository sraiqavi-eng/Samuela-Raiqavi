import React, { useState, useMemo, useEffect } from 'react';
import { 
  ACCOMMODATIONS, 
  FOOD_ITEMS, 
  TRANSPORT_ITEMS, 
  ATTRACTION_ITEMS, 
  ACTIVITY_ITEMS,
  SHOPPING_ITEMS,
  ISLAND_REGIONS,
  HERO_IMAGE,
  HERO_SCENES,
  CULTURE_IMAGE,
  REEF_IMAGE,
  DINING_IMAGE
} from '../data/fijiData';
import { ListingItem, IslandRegion, SubCategory } from '../types';
import { 
  Search, 
  Bed, 
  Utensils, 
  Bus, 
  MapPin, 
  Activity, 
  ShoppingBag,
  Star, 
  ArrowRight, 
  ChevronLeft,
  ChevronRight,
  Plus, 
  Check, 
  Sparkles,
  Phone,
  Tag,
  Compass,
  Leaf,
  MessageCircle,
  Clock,
  Heart
} from 'lucide-react';
import {
  TRIP_STYLE_OPTIONS,
  FIJI_DEALS,
  REGION_GUIDES,
  SUSTAINABILITY_INITIATIVES,
  type TripStyleId
} from '../data/fijiTravelData';

type ExploreSection = 'directory' | 'deals' | 'regions' | 'sustainability';

interface ExploreViewProps {
  onSelectItem: (item: ListingItem) => void;
  savedIds: string[];
  onToggleSave: (id: string) => void;
  onNavigateToMap: () => void;
  onBookItem: (item: ListingItem) => void;
  onOpenDonate?: () => void;
  onMessageItem?: (item: ListingItem) => void;
}

export const ExploreView: React.FC<ExploreViewProps> = ({
  onSelectItem,
  savedIds,
  onToggleSave,
  onNavigateToMap,
  onBookItem,
  onOpenDonate,
  onMessageItem
}) => {
  const [exploreSection, setExploreSection] = useState<ExploreSection>('directory');
  const [activeCategory, setActiveCategory] = useState<SubCategory>('all');
  const [selectedRegion, setSelectedRegion] = useState<IslandRegion>('all');
  const [selectedTripStyle, setSelectedTripStyle] = useState<TripStyleId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSubFilter, setActiveSubFilter] = useState<string>('all');

  // Primary categories
  const categories: { id: SubCategory; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'all', label: 'All Fiji', icon: Sparkles },
    { id: 'accommodation', label: 'Accommodation', icon: Bed },
    { id: 'transport', label: 'Transport', icon: Bus },
    { id: 'attractions', label: 'Attractions', icon: MapPin },
    { id: 'activities', label: 'Activities', icon: Activity },
    { id: 'shopping', label: 'Shopping', icon: ShoppingBag },
    { id: 'food', label: 'Food & Nightlife', icon: Utensils },
  ];

  // Specific sub-types based on activeCategory
  const subFilterOptions = useMemo(() => {
    switch (activeCategory) {
      case 'accommodation':
        return ['all', 'Resorts', 'Hotels', 'Apartments', 'Hostels', 'Village Stays', 'Holiday Homes'];
      case 'food':
        return ['all', 'Local Food', 'Restaurants', 'Bars', 'Cafes', 'Nightclubs'];
      case 'transport':
        return ['all', 'Airport Transfers', 'Ferries', 'Buses', 'Domestic Flights', 'Taxis'];
      case 'attractions':
        return ['all', 'Beaches', 'Waterfalls', 'Parks', 'Cultural Locations', 'Historical Sites'];
      case 'activities':
        return ['all', 'Diving', 'Surfing', 'Adventure Activities', 'Hiking', 'Sailing'];
      case 'shopping':
        return ['all', 'Local Entrepreneurs', 'Souvenirs'];
      default:
        return ['all'];
    }
  }, [activeCategory]);

  // Aggregate listings
  const allListings = useMemo(() => {
    return [
      ...ACCOMMODATIONS,
      ...TRANSPORT_ITEMS,
      ...ATTRACTION_ITEMS,
      ...ACTIVITY_ITEMS,
      ...SHOPPING_ITEMS,
      ...FOOD_ITEMS
    ];
  }, []);

  // Filter listings
  const filteredListings = useMemo(() => {
    return allListings.filter(item => {
      // Category filter
      if (activeCategory !== 'all' && item.category !== activeCategory) {
        return false;
      }

      // Sub-type filter
      if (activeSubFilter !== 'all' && item.subType !== activeSubFilter) {
        return false;
      }

      // Region filter
      if (selectedRegion !== 'all' && item.islandRegion !== selectedRegion) {
        return false;
      }

      // Trip style filter
      if (selectedTripStyle !== 'all') {
        const styleDef = TRIP_STYLE_OPTIONS.find((opt) => opt.id === selectedTripStyle);
        if (styleDef && !styleDef.listingIds.includes(item.id)) {
          return false;
        }
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return item.name.toLowerCase().includes(q) ||
          item.locationName.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.subType.toLowerCase().includes(q);
      }

      return true;
    });
  }, [allListings, activeCategory, activeSubFilter, selectedRegion, selectedTripStyle, searchQuery]);

  const activeRegionGuide = useMemo(() => {
    if (selectedRegion === 'all') return null;
    return REGION_GUIDES.find((g) => g.regionId === selectedRegion) || null;
  }, [selectedRegion]);

  const [activeAdIndex, setActiveAdIndex] = useState(0);
  const [isAdPaused, setIsAdPaused] = useState(false);
  const [activeHeroSceneIndex, setActiveHeroSceneIndex] = useState(0);

  // 5 Top Featured Advert Banners (links directly to verified listings)
  const featuredAdverts = useMemo(() => {
    const configs = [
      {
        id: 'acc-1',
        kicker: 'Featured Stay · Malolo Island',
        headline: 'Likuliku Overwater Bures',
        rate: 'From USD $851 / night',
      },
      {
        id: 'food-2',
        kicker: 'Featured Dining · Ro Ro Reef',
        headline: 'Cloud 9 Floating Pizzeria',
        rate: 'From USD $28 / person',
      },
      {
        id: 'act-1',
        kicker: 'Featured Dive · Beqa Lagoon',
        headline: 'Shark Reef Marine Reserve',
        rate: 'From USD $198 / dive',
      },
      {
        id: 'act-5',
        kicker: 'Featured Cruise · Mamanucas',
        headline: 'Tivua Island Tall-Ship Sailing',
        rate: 'From USD $118 / adult',
      },
      {
        id: 'trans-2',
        kicker: 'Featured Transfer · Port Denarau',
        headline: 'South Sea Island Catamarans',
        rate: 'From USD $66 one way',
      },
    ];
    return configs
      .map((cfg) => {
        const listing = allListings.find((item) => item.id === cfg.id);
        return listing ? { ...cfg, listing } : null;
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [allListings]);

  // Rotate advert banner every 3 seconds per slide
  useEffect(() => {
    if (featuredAdverts.length <= 1 || isAdPaused) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveAdIndex((prev) => (prev + 1) % featuredAdverts.length);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [featuredAdverts.length, isAdPaused]);

  // Rotate hero Fiji scenery reel every 4 seconds (shore, interior, waterfall, town, smiling locals)
  useEffect(() => {
    if (HERO_SCENES.length <= 1) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveHeroSceneIndex((prev) => (prev + 1) % HERO_SCENES.length);
    }, 4000);
    return () => window.clearInterval(timer);
  }, []);

  const slideOffsetClasses = [
    'translate-x-0',
    '-translate-x-full',
    '-translate-x-[200%]',
    '-translate-x-[300%]',
    '-translate-x-[400%]',
  ];
  const slideOffsetClass = slideOffsetClasses[activeAdIndex] || 'translate-x-0';

  return (
    <div className="bg-slate-50 pb-6 sm:pb-8">

      {/* Top 5 Rotating Advert Banners (~15% viewport height on top, 3s per slide) */}
      {featuredAdverts.length > 0 && (
        <section
          aria-label="Featured Fiji Partner Adverts"
          aria-roledescription="carousel"
          className="bg-[#041820] border-b border-white/10"
          onMouseEnter={() => setIsAdPaused(true)}
          onMouseLeave={() => setIsAdPaused(false)}
          onFocusCapture={() => setIsAdPaused(true)}
          onBlurCapture={() => setIsAdPaused(false)}
        >
          <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 h-[15vh] min-h-[104px] max-h-[144px]">
            <div className="relative h-full w-full rounded-xl overflow-hidden border border-white/15 bg-gradient-to-br from-[#051E26] to-[#0A5D6F]">
              <div
                className={`flex h-full w-full transition-transform duration-500 ease-out ${slideOffsetClass}`}
              >
                {featuredAdverts.map((ad, idx) => (
                  <button
                    key={ad.id}
                    type="button"
                    onClick={() => onSelectItem(ad.listing)}
                    aria-label={`${ad.headline} - ${ad.rate}`}
                    className="group relative w-full shrink-0 h-full text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#38D4E8]"
                  >
                    <img
                      src={ad.listing.image || HERO_IMAGE}
                      alt={ad.headline}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#041820]/95 via-[#051E26]/80 to-[#051E26]/35" />
                    <div className="relative z-10 h-full px-11 sm:px-14 py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] text-[#67E8F9] font-medium truncate">
                          {ad.kicker} · {idx + 1} / {featuredAdverts.length}
                        </div>
                        <div className="font-heading font-bold text-sm sm:text-lg text-white truncate mt-0.5 leading-tight">
                          {ad.headline}
                        </div>
                        <div className="text-[11px] sm:text-xs font-semibold text-amber-300 tabular-nums truncate mt-0.5">
                          {ad.rate}
                        </div>
                      </div>
                      <span className="hidden min-[420px]:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#05AFCC] group-hover:bg-[#1DE4C4] text-[#041820] text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors">
                        <span>Book Direct</span>
                        <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </button>
                ))}
              </div>

              {/* Previous Slide */}
              <button
                type="button"
                aria-label="Previous advert slide"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveAdIndex((prev) => (prev - 1 + featuredAdverts.length) % featuredAdverts.length);
                }}
                className="absolute left-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-lg bg-[#041820]/75 hover:bg-[#041820]/95 text-white border border-white/15 flex items-center justify-center transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38D4E8]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {/* Next Slide */}
              <button
                type="button"
                aria-label="Next advert slide"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveAdIndex((prev) => (prev + 1) % featuredAdverts.length);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-lg bg-[#041820]/75 hover:bg-[#041820]/95 text-white border border-white/15 flex items-center justify-center transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38D4E8]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              {/* Slide Progress Indicators */}
              <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5">
                {featuredAdverts.map((ad, idx) => (
                  <button
                    key={ad.id}
                    type="button"
                    aria-label={`Show advert ${idx + 1}: ${ad.headline}`}
                    aria-current={activeAdIndex === idx ? 'true' : undefined}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveAdIndex(idx);
                    }}
                    className="py-1.5 px-0.5 cursor-pointer focus:outline-none"
                  >
                    <span
                      className={`block h-1 rounded-full transition-all duration-300 ${
                        activeAdIndex === idx
                          ? 'w-8 bg-[#38D4E8]'
                          : 'w-5 bg-white/35 hover:bg-white/60'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}
      
      {/* Hero Banner Section (Rotating Fiji Sceneries Behind Text & Search Box) */}
      <section className="relative overflow-hidden bg-[#041820] text-white min-h-[300px] sm:min-h-[360px] flex items-center">
        <div className="absolute inset-0 z-0">
          {HERO_SCENES.map((scene, idx) => {
            const isActive = idx === activeHeroSceneIndex;
            return (
              <img
                key={scene.id}
                src={scene.image}
                alt={scene.alt}
                referrerPolicy="no-referrer"
                className={`absolute inset-0 w-full h-full object-cover ${scene.objectPosition} transition-all duration-1000 ease-out ${
                  isActive ? 'opacity-100 scale-100' : 'opacity-0 scale-105'
                }`}
              />
            );
          })}
          {/* Lighter gradient scrim (-10% to -15% opacity) so background Fiji scenes stay clearly visible */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#041820]/70 via-[#041820]/35 to-[#041820]/5" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#041820]/60 via-transparent to-[#041820]/15" />
        </div>

        <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-12 sm:pt-12 sm:pb-14">
          <div className="max-w-2xl">
            <div className="text-[11px] sm:text-xs font-semibold text-[#67E8F9] mb-1.5 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]">
              Fiji SMEs on the World Stage
            </div>
            <h1 className="font-heading font-extrabold text-2xl sm:text-4xl lg:text-[42px] text-white tracking-tight leading-tight text-balance drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)]">
              Discover the real{' '}
              <span className="text-fiji-gradient-light">Fijian experience</span>
            </h1>
            <p className="mt-2.5 text-xs sm:text-sm text-white/95 leading-relaxed max-w-xl drop-shadow-[0_1px_6px_rgba(0,0,0,0.75)]">
              From boutique island bures and authentic mountain village homestays to sacred kava rituals, reef diving, and local transport — connecting Fijian operators directly with travellers worldwide.
            </p>

            {/* Quick Hero Search Input */}
            <div className="mt-3.5 flex items-center bg-white/95 rounded-xl p-1 shadow-lg shadow-[#051E26]/30 text-slate-900 max-w-md border border-white/50">
              <Search className="w-4 h-4 text-[#0A5D6F] ml-3 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search resorts, Kokoda dining, ferries, dive spots..."
                className="w-full px-2.5 py-1.5 text-xs sm:text-sm bg-transparent border-none focus:outline-none placeholder-slate-400 text-slate-900"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-2 text-xs text-slate-500 hover:text-[#0A5D6F] font-medium"
                >
                  Clear
                </button>
              )}
            </div>

            {/* Quick Links & Live Info */}
            <div className="mt-2.5 flex flex-wrap items-center gap-2.5 text-xs text-white/95 drop-shadow-[0_1px_4px_rgba(0,0,0,0.75)]">
              <span className="text-[#5EEAD4] font-semibold">Popular:</span>
              <button type="button" onClick={() => { setActiveCategory('accommodation'); setActiveSubFilter('Resorts'); }} className="hover:text-white underline decoration-[#05AFCC]/70 cursor-pointer">Luxury Resorts</button>
              <span>·</span>
              <button type="button" onClick={() => { setActiveCategory('food'); setActiveSubFilter('Local Food'); }} className="hover:text-white underline decoration-[#05AFCC]/70 cursor-pointer">Kokoda &amp; Lovo</button>
              <span>·</span>
              <button type="button" onClick={() => { setActiveCategory('activities'); setActiveSubFilter('Diving'); }} className="hover:text-white underline decoration-[#05AFCC]/70 cursor-pointer">Shark Diving</button>
              <span>·</span>
              <button type="button" onClick={() => { setActiveCategory('shopping'); setActiveSubFilter('all'); }} className="hover:text-white underline decoration-[#05AFCC]/70 cursor-pointer">Local Shops &amp; Souvenirs</button>
              <span>·</span>
              <button type="button" onClick={onNavigateToMap} className="text-[#5EEAD4] hover:text-white font-bold hover:underline flex items-center gap-1 cursor-pointer">
                <MapPin className="w-3.5 h-3.5" />
                <span>Interactive Map</span>
              </button>
            </div>
          </div>

          {/* Scene Label & Selector */}
          <div className="mt-4 sm:mt-0 sm:absolute sm:bottom-3.5 sm:right-6 flex items-center justify-between sm:justify-end gap-2.5">
            <span className="text-[11px] font-medium text-white/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
              {HERO_SCENES[activeHeroSceneIndex]?.label}
            </span>
            <div className="flex items-center gap-1" role="tablist" aria-label="Fiji background scenery">
              {HERO_SCENES.map((scene, idx) => (
                <button
                  key={scene.id}
                  type="button"
                  role="tab"
                  aria-selected={activeHeroSceneIndex === idx}
                  aria-label={`Show ${scene.label}`}
                  onClick={() => setActiveHeroSceneIndex(idx)}
                  className="py-1 px-0.5 cursor-pointer focus:outline-none"
                >
                  <span
                    className={`block h-1.5 rounded-full transition-all duration-300 ${
                      activeHeroSceneIndex === idx
                        ? 'w-6 bg-[#1DE4C4]'
                        : 'w-2 bg-white/50 hover:bg-white/80'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Main Container */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">

        {/* fiji.travel Discovery Mode Bar */}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          {[
            { id: 'directory' as const, label: 'Explore Places', icon: Sparkles },
            { id: 'deals' as const, label: 'Deals & Packages', icon: Tag },
            { id: 'regions' as const, label: 'Island Guides', icon: Compass },
            { id: 'sustainability' as const, label: 'Sustainable Travel', icon: Leaf },
          ].map((sec) => {
            const Icon = sec.icon;
            const active = exploreSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setExploreSection(sec.id)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#051E26] text-[#5EEAD4] shadow-sm'
                    : 'bg-white text-slate-700 hover:bg-[#E6FAF8] hover:text-[#0A5D6F] border border-slate-200/80'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </div>

        {/* DEALS & HOLIDAY PACKAGES SECTION */}
        {exploreSection === 'deals' && (
          <div className="space-y-4 mb-6">
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-heading font-extrabold text-lg sm:text-xl text-slate-900">
                  Fiji Holiday Deals &amp; Island Packages
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Seasonal multi-night resort escapes, family kids-eat-free weeks, and bundled marine passes in USD.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExploreSection('directory')}
                className="text-xs font-bold text-[#0A5D6F] hover:underline cursor-pointer"
              >
                Browse All Listings →
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {FIJI_DEALS.map((deal) => {
                const matched = allListings.find((item) => item.id === deal.listingId);
                return (
                  <div
                    key={deal.id}
                    className="bg-white rounded-2xl overflow-hidden border border-slate-200/80 shadow-xs hover:shadow-md transition-all flex flex-col sm:flex-row"
                  >
                    <div className="relative sm:w-48 h-44 sm:h-auto shrink-0 bg-slate-900">
                      <img
                        src={deal.image}
                        alt={deal.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[#1DE4C4] text-[#051E26] text-[11px] font-extrabold shadow-xs">
                        {deal.savingsBadge}
                      </span>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#0A5D6F] mb-1">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{deal.duration}</span>
                          <span>·</span>
                          <span>{deal.travelWindow}</span>
                        </div>
                        <h3 className="font-heading font-extrabold text-base text-slate-900 leading-snug">
                          {deal.title}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">{deal.subtitle}</p>
                        <ul className="mt-2.5 space-y-1 text-xs text-slate-700">
                          {deal.inclusions.map((inc) => (
                            <li key={inc} className="flex items-start gap-1.5">
                              <Check className="w-3.5 h-3.5 text-[#02B9A7] shrink-0 mt-0.5" />
                              <span>{inc}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <div>
                          <span className="text-[11px] text-slate-400 line-through tabular-nums block">
                            USD ${deal.originalUsd.toLocaleString()}
                          </span>
                          <span className="font-heading font-extrabold text-base text-[#0A5D6F] tabular-nums">
                            USD ${deal.dealUsd.toLocaleString()}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          {matched && (
                            <button
                              type="button"
                              onClick={() => onSelectItem(matched)}
                              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                            >
                              Details
                            </button>
                          )}
                          {matched && (
                            <button
                              type="button"
                              onClick={() => onBookItem(matched)}
                              className="px-3.5 py-1.5 rounded-lg bg-fiji-gradient text-white text-xs font-bold shadow-xs cursor-pointer"
                            >
                              Book Deal
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ISLAND & REGION GUIDES SECTION */}
        {exploreSection === 'regions' && (
          <div className="space-y-4 mb-6">
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-xs">
              <h2 className="font-heading font-extrabold text-lg sm:text-xl text-slate-900">
                Places to Go — Fiji Island &amp; Region Guides
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Compare flight and boat access from Nadi, ideal travel months, and top highlights across Fiji’s 7 island zones.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {REGION_GUIDES.map((guide) => (
                <div
                  key={guide.regionId}
                  className="bg-white rounded-2xl overflow-hidden border border-slate-200/80 shadow-xs flex flex-col justify-between"
                >
                  <div>
                    <div className="relative aspect-[16/9] bg-slate-900 overflow-hidden">
                      <img
                        src={guide.image}
                        alt={guide.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
                      <h3 className="absolute bottom-3 left-3 right-3 font-heading font-extrabold text-base text-white drop-shadow">
                        {guide.name}
                      </h3>
                    </div>

                    <div className="p-4 space-y-2.5 text-xs">
                      <p className="text-slate-700 leading-relaxed font-medium">{guide.tagline}</p>
                      <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200/70 space-y-1.5">
                        <div>
                          <span className="font-bold text-[#0A5D6F]">Getting There: </span>
                          <span className="text-slate-600">{guide.gettingThere}</span>
                        </div>
                        <div>
                          <span className="font-bold text-[#0A5D6F]">Best Season: </span>
                          <span className="text-slate-600">{guide.bestTimeToVisit}</span>
                        </div>
                        <div>
                          <span className="font-bold text-[#0A5D6F]">Ideal For: </span>
                          <span className="text-slate-600">{guide.idealFor}</span>
                        </div>
                      </div>
                      <ul className="space-y-1 text-slate-600">
                        {guide.highlights.map((h) => (
                          <li key={h} className="flex items-center gap-1.5">
                            <MapPin className="w-3 h-3 text-[#02B9A7] shrink-0" />
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="p-4 pt-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedRegion(guide.regionId);
                        setExploreSection('directory');
                      }}
                      className="w-full py-2.5 rounded-xl bg-fiji-gradient text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>Explore {guide.name.split(' ')[0]} Listings</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SUSTAINABLE TRAVEL & LOLOMA HOUR SECTION */}
        {exploreSection === 'sustainability' && (
          <div className="space-y-5 mb-6">
            <div className="bg-gradient-to-r from-[#051E26] via-[#073844] to-[#0A5D6F] text-white rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="max-w-2xl">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#5EEAD4]">
                  Loloma Hour &amp; Eco-Tourism
                </span>
                <h2 className="font-heading font-extrabold text-xl sm:text-2xl text-white mt-1">
                  Sustainable Travel Across Fiji’s 333 Islands
                </h2>
                <p className="text-xs sm:text-sm text-cyan-100/90 mt-1.5 leading-relaxed">
                  Give back an hour to reef restoration, stay in community-owned villages, or support direct local recovery and rehabilitation programs.
                </p>
              </div>
              {onOpenDonate && (
                <button
                  type="button"
                  onClick={onOpenDonate}
                  className="px-4 py-2.5 rounded-xl bg-[#1DE4C4] hover:bg-[#5EEAD4] text-[#051E26] text-xs font-extrabold flex items-center gap-2 shrink-0 cursor-pointer"
                >
                  <Heart className="w-4 h-4 fill-[#051E26]" />
                  <span>Donate Now</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {SUSTAINABILITY_INITIATIVES.map((item) => {
                const target = allListings.find((l) => l.id === item.targetListingId);
                return (
                  <div
                    key={item.id}
                    className="bg-white rounded-2xl overflow-hidden border border-slate-200/80 shadow-xs flex flex-col justify-between"
                  >
                    <div>
                      <div className="relative aspect-[16/10] bg-slate-900">
                        <img
                          src={item.image}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-emerald-900/85 text-[#5EEAD4] text-[11px] font-bold">
                          {item.tag}
                        </span>
                      </div>
                      <div className="p-4 space-y-2">
                        <h3 className="font-heading font-extrabold text-base text-slate-900">
                          {item.title}
                        </h3>
                        <p className="text-xs text-slate-600 leading-relaxed">{item.summary}</p>
                        <div className="p-2.5 bg-emerald-50 border border-emerald-200/80 rounded-xl text-[11px] font-semibold text-emerald-900">
                          {item.impactMetric}
                        </div>
                      </div>
                    </div>
                    {target && (
                      <div className="p-4 pt-0">
                        <button
                          type="button"
                          onClick={() => onSelectItem(target)}
                          className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-[#0A5D6F] text-white text-xs font-bold transition-colors cursor-pointer"
                        >
                          {item.actionLabel}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* DIRECTORY SECTION */}
        {exploreSection === 'directory' && (
          <>
        {/* Sticky Filter Bar */}
        <div className="bg-white rounded-2xl p-2.5 sm:p-3 shadow-sm border border-slate-200/80 mb-4 space-y-2.5">
          {/* Main Category Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pb-2.5 border-b border-slate-100">
            {categories.map((cat) => {
              const Icon = cat.icon;
              const isSelected = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  onClick={() => {
                    setActiveCategory(cat.id);
                    setActiveSubFilter('all');
                  }}
                  className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap min-h-[38px] sm:min-h-[40px] cursor-pointer ${
                    isSelected
                      ? 'bg-fiji-gradient text-white shadow-sm shadow-[#0A5D6F]/20'
                      : 'bg-slate-50 text-slate-600 hover:bg-[#E6FAF8]/70 hover:text-[#0A5D6F] border border-slate-200/60'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          {/* Trip Style / Audience Collection Strip */}
          <div className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-slate-100">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1">
              Trip Style:
            </span>
            {TRIP_STYLE_OPTIONS.map((style) => {
              const active = selectedTripStyle === style.id;
              return (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => setSelectedTripStyle(style.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#051E26] text-[#5EEAD4]'
                      : 'bg-slate-100 text-slate-600 hover:bg-[#E6FAF8] hover:text-[#0A5D6F]'
                  }`}
                >
                  {style.label}
                </button>
              );
            })}
          </div>

          {/* Sub-Filters and Island Region Selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
            {/* Sub-type pills */}
            <div className="flex flex-wrap items-center gap-1.5 py-0.5">
              {subFilterOptions.length > 1 && subFilterOptions.map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setActiveSubFilter(sub)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    activeSubFilter === sub
                      ? 'bg-[#0A5D6F] text-white font-semibold'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {sub === 'all' ? 'All Types' : sub}
                </button>
              ))}
            </div>

            {/* Island Region Dropdown */}
            <div className="flex items-center gap-2 ml-auto">
              <span className="text-xs text-slate-500 font-medium hidden sm:inline">Region:</span>
              <select
                value={selectedRegion}
                onChange={(e) => setSelectedRegion(e.target.value as IslandRegion)}
                aria-label="Filter by Region"
                className="bg-slate-100 text-slate-800 text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-200 focus:outline-none focus:border-[#05758C]"
              >
                {ISLAND_REGIONS.map(reg => (
                  <option key={reg.id} value={reg.id}>{reg.label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Regional Guide Spotlight Card when a specific region is filtered */}
        {activeRegionGuide && (
          <div className="bg-white rounded-2xl p-4 border border-[#02B9A7]/35 shadow-xs mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#0A5D6F]">
                Island Guide · {activeRegionGuide.name}
              </div>
              <p className="text-xs text-slate-700 mt-0.5">{activeRegionGuide.tagline}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 mt-1.5">
                <span><strong className="text-slate-700">Access:</strong> {activeRegionGuide.gettingThere}</span>
                <span><strong className="text-slate-700">Best Season:</strong> {activeRegionGuide.bestTimeToVisit}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setExploreSection('regions')}
              className="px-3 py-1.5 rounded-lg bg-[#E6FAF8] text-[#0A5D6F] text-xs font-bold shrink-0 cursor-pointer self-start sm:self-center"
            >
              All 7 Island Guides
            </button>
          </div>
        )}

        {/* Results Count & Quick View Bar */}
        <div className="flex items-center justify-between mb-4 px-1">
          <div className="text-xs sm:text-sm text-slate-500 font-medium">
            Showing <span className="font-bold text-slate-900 tabular-nums">{filteredListings.length}</span> places &amp; experiences
          </div>
          <button
            type="button"
            onClick={onNavigateToMap}
            className="flex items-center gap-1.5 text-xs font-bold text-[#0A5D6F] hover:text-[#05758C] bg-[#E6FAF8] hover:bg-[#CCF4EF] px-3 py-1.5 rounded-lg transition-colors border border-[#02B9A7]/30 cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5 text-[#05758C]" />
            <span>Show on Fiji Map</span>
          </button>
        </div>

        {/* Cards Grid */}
        {filteredListings.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 max-w-lg mx-auto my-12">
            <div className="w-12 h-12 rounded-2xl bg-[#E6FAF8] text-[#0A5D6F] flex items-center justify-center mx-auto mb-3">
              <Search className="w-6 h-6" />
            </div>
            <h3 className="font-heading font-bold text-lg text-slate-900 mb-1">No matches found</h3>
            <p className="text-xs text-slate-500 mb-4">
              Try adjusting your search query, trip style, sub-filter, or island region to see more of Fiji.
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveCategory('all');
                setActiveSubFilter('all');
                setSelectedRegion('all');
                setSelectedTripStyle('all');
                setSearchQuery('');
              }}
              className="px-4 py-2 text-xs font-bold text-white bg-fiji-gradient hover:opacity-95 rounded-xl transition-all cursor-pointer"
            >
              Reset All Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredListings.map((item) => {
              const isSaved = savedIds.includes(item.id);
              
              // Select default image if not present
              let cardImage = item.image;
              if (!cardImage) {
                if (item.category === 'food') cardImage = DINING_IMAGE;
                else if (item.category === 'activities') cardImage = REEF_IMAGE;
                else if (item.category === 'attractions' || item.category === 'shopping') cardImage = CULTURE_IMAGE;
                else cardImage = HERO_IMAGE;
              }

              return (
                <div
                  key={item.id}
                  onClick={() => onSelectItem(item)}
                  className="group bg-white rounded-2xl overflow-hidden border border-slate-200/80 hover:border-slate-300 hover:shadow-md transition-all cursor-pointer flex flex-col"
                >
                  {/* Card Image Slot */}
                  <div className="relative aspect-[16/10] overflow-hidden bg-slate-100">
                    <img
                      src={cardImage}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />
                    
                    {/* Top Badges */}
                    <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between">
                      <span className="text-[11px] font-bold text-white bg-slate-900/80 backdrop-blur-md px-2.5 py-1 rounded-lg">
                        {item.subType}
                      </span>
                      
                      {/* Save Button */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSave(item.id);
                        }}
                        className={`p-2 rounded-xl backdrop-blur-md transition-colors ${
                          isSaved 
                            ? 'bg-amber-500 text-white' 
                            : 'bg-slate-900/60 text-white hover:bg-slate-900'
                        }`}
                        title={isSaved ? "Saved to My Trip" : "Save to My Trip"}
                      >
                        {isSaved ? <Check className="w-4 h-4 stroke-[2.5]" /> : <Plus className="w-4 h-4" />}
                      </button>
                    </div>

                    {/* Bottom overlay text */}
                    <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between text-white text-xs">
                      <div className="flex items-center gap-1 font-medium truncate drop-shadow">
                        <MapPin className="w-3.5 h-3.5 text-[#5EEAD4] shrink-0" />
                        <span className="truncate">{item.locationName}</span>
                      </div>
                      {item.rating && (
                        <div className="flex items-center gap-1 bg-black/60 backdrop-blur-md px-1.5 py-0.5 rounded text-[11px] font-bold text-amber-300 shrink-0 tabular-nums">
                          <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
                          <span>{item.rating.toFixed(1)}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Content */}
                  <div className="p-4 flex-1 flex flex-col justify-between">
                    <div>
                      {/* Quiet unboxed metadata */}
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-1">
                        <span className="capitalize">{item.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{item.islandRegion.replace(/-/g, ' ')}</span>
                      </div>

                      <h3 className="font-heading font-bold text-base text-slate-900 group-hover:text-[#0A5D6F] transition-colors line-clamp-1">
                        {item.name}
                      </h3>

                      <p className="text-xs text-slate-600 line-clamp-2 mt-1.5 leading-relaxed">
                        {item.description}
                      </p>
                    </div>

                    {/* Price, Features, and CTA Footer */}
                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                      <div className="text-slate-700 font-semibold truncate pr-2">
                        {item.priceEstimate || ('fareEstimate' in item && item.fareEstimate) ? (
                          <span className="text-[#0A5D6F] font-bold">{item.priceEstimate || ('fareEstimate' in item ? item.fareEstimate : '')}</span>
                        ) : item.contact?.phone ? (
                          <span className="text-slate-500 flex items-center gap-1">
                            <Phone className="w-3 h-3" />
                            {item.contact.phone}
                          </span>
                        ) : (
                          <span className="text-slate-400">Fiji Islands</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {onMessageItem && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMessageItem(item);
                            }}
                            title={`Message ${item.name}`}
                            aria-label={`Message ${item.name}`}
                            className="p-1.5 rounded-lg bg-[#E6FAF8] hover:bg-[#CCF4EF] text-[#0A5D6F] border border-[#02B9A7]/30 transition-colors cursor-pointer"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onBookItem(item);
                          }}
                          className="px-3 py-1.5 text-xs font-bold text-white bg-fiji-gradient bg-fiji-gradient-hover rounded-lg shadow-sm shadow-[#0A5D6F]/15 transition-transform active:scale-95 cursor-pointer"
                        >
                          Book Direct
                        </button>
                        <div className="flex items-center gap-0.5 text-slate-500 font-semibold group-hover:text-[#0A5D6F] transition-colors">
                          <span className="hidden sm:inline">Info</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </div>
                      </div>
                    </div>

                  </div>
                </div>
              );
            })}
          </div>
        )}
          </>
        )}

      </div>
    </div>
  );
};
