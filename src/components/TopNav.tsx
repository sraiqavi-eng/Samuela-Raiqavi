import React from 'react';
import { CalendarCheck, Coins, Heart, Search } from 'lucide-react';
import { MainTab } from '../types';
import { BrandLogo } from './BrandLogo';

interface TopNavProps {
  currentTab: MainTab;
  onTabChange: (tab: MainTab) => void;
  savedCount: number;
  onOpenSearch: () => void;
  onOpenCurrency: () => void;
  onOpenDonate: () => void;
  onOpenGoogleWorkspace: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  currentTab,
  onTabChange,
  savedCount,
  onOpenSearch,
  onOpenCurrency,
  onOpenDonate,
  onOpenGoogleWorkspace
}) => {
  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-[0_1px_12px_-4px_rgba(11,100,119,0.08)]">
      <div className="max-w-7xl mx-auto px-2 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-1.5 sm:gap-2">
        
        {/* Brand Zone */}
        <button
          type="button"
          onClick={() => onTabChange('explore')}
          aria-label="fijihaps.com Home"
          className="flex items-center cursor-pointer select-none group whitespace-nowrap shrink-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#05758C]"
        >
          <BrandLogo variant="header" className="group-hover:scale-[1.02] transition-transform" />
        </button>

        {/* Quick Action Utilities */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {/* Search Trigger Button */}
          <button
            type="button"
            onClick={onOpenSearch}
            className="flex items-center gap-2 px-2 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-600 bg-slate-100 hover:bg-[#E6FAF8] hover:text-[#0A5D6F] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Search Fiji listings"
          >
            <Search className="w-4 h-4 text-[#0A5D6F]/70" />
            <span className="hidden md:inline">Search Fiji...</span>
          </button>

          {/* Quick Currency Converter Modal Trigger */}
          <button
            type="button"
            onClick={onOpenCurrency}
            className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs sm:text-sm font-semibold text-[#0A5D6F] bg-[#E6FAF8] hover:bg-[#CCF4EF] rounded-lg transition-colors border border-[#02B9A7]/25 whitespace-nowrap shrink-0 cursor-pointer"
            title="US Dollar Currency Converter"
          >
            <Coins className="w-4 h-4 text-[#02B9A7]" />
            <span className="hidden min-[400px]:inline tabular-nums">USD</span>
          </button>

          {/* Donate Now Trigger Button */}
          <button
            type="button"
            onClick={onOpenDonate}
            className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 text-[11px] sm:text-sm font-semibold text-[#051E26] bg-[#E6FAF8] hover:bg-[#CCF4EF] rounded-lg transition-colors border border-[#02B9A7]/35 whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#05758C]"
            title="Donate Now"
          >
            <Heart className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#0A5D6F] fill-[#02B9A7]/25 shrink-0" />
            <span>Donate Now</span>
          </button>

          {/* Google Workspace Integration Button */}
          <button
            type="button"
            onClick={onOpenGoogleWorkspace}
            className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-sky-50 hover:bg-sky-100 border border-[#05758C]/20 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Google Workspace Hub (Drive, Sheets, Calendar, Contacts)"
          >
            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05"/>
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335"/>
            </svg>
            <span className="hidden md:inline text-xs font-bold text-slate-800">Workspace</span>
          </button>

          {/* My Trip / Itinerary Action */}
          <button
            type="button"
            onClick={() => onTabChange('itinerary')}
            className="relative flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-semibold text-white bg-fiji-gradient bg-fiji-gradient-hover rounded-lg shadow-sm shadow-[#0A5D6F]/20 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CalendarCheck className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">My Trip</span>
            {savedCount > 0 && (
              <span className="ml-0.5 bg-white text-[#0A5D6F] font-extrabold text-[10px] rounded-full min-w-[20px] h-5 px-1 flex items-center justify-center tabular-nums shadow-xs">
                {savedCount}
              </span>
            )}
          </button>
        </div>

      </div>
    </header>
  );
};
