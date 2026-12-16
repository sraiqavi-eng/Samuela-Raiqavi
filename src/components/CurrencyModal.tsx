import React, { useState } from 'react';
import { X, Coins, ArrowRightLeft } from 'lucide-react';

interface CurrencyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CurrencyModal: React.FC<CurrencyModalProps> = ({ isOpen, onClose }) => {
  const [usdAmount, setUsdAmount] = useState<number>(100);
  const [targetCurrency, setTargetCurrency] = useState<string>('FJD');

  const exchangeRates: Record<string, { rate: number; symbol: string; name: string }> = {
    FJD: { rate: 2.22, symbol: 'FJ$', name: 'Fijian Dollar' },
    AUD: { rate: 1.52, symbol: 'A$', name: 'Australian Dollar' },
    NZD: { rate: 1.67, symbol: 'NZ$', name: 'New Zealand Dollar' },
    EUR: { rate: 0.92, symbol: '€', name: 'Euro' },
    GBP: { rate: 0.79, symbol: '£', name: 'British Pound' },
    CAD: { rate: 1.37, symbol: 'C$', name: 'Canadian Dollar' },
    JPY: { rate: 154.0, symbol: '¥', name: 'Japanese Yen' },
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="absolute inset-0" onClick={onClose} />
      
      <div className="relative z-10 w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200 p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#0A5D6F]">
            <Coins className="w-5 h-5 text-[#02B9A7]" />
            <h3 className="font-heading font-extrabold text-lg text-slate-900">
              Quick Currency Converter
            </h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-full text-slate-400 hover:text-slate-600 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              US Dollars (USD)
            </label>
            <div className="relative">
              <span className="absolute left-3 top-2.5 font-bold text-slate-400 text-sm">USD $</span>
              <input
                type="number"
                value={usdAmount || ''}
                onChange={(e) => setUsdAmount(Math.max(0, parseFloat(e.target.value) || 0))}
                className="w-full bg-slate-50 pl-16 pr-3 py-2.5 rounded-xl border border-slate-300 font-bold text-slate-900 text-base focus:outline-none focus:border-[#05758C] tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Convert To
            </label>
            <select
              value={targetCurrency}
              onChange={(e) => setTargetCurrency(e.target.value)}
              className="w-full bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-300 font-semibold text-slate-900 text-sm focus:outline-none focus:border-[#05758C]"
            >
              {Object.entries(exchangeRates).map(([code, info]) => (
                <option key={code} value={code}>
                  {code} - {info.name}
                </option>
              ))}
            </select>
          </div>

          <div className="p-4 bg-[#E6FAF8] rounded-2xl border border-[#02B9A7]/30 flex items-center justify-between">
            <div>
              <span className="text-xs font-medium text-[#0A5D6F]">Calculated Value:</span>
              <div className="font-heading font-extrabold text-2xl text-[#051E26] tabular-nums">
                {exchangeRates[targetCurrency].symbol}
                {(usdAmount * exchangeRates[targetCurrency].rate).toFixed(2)}{' '}
                <span className="text-xs font-semibold text-[#0A5D6F]">{targetCurrency}</span>
              </div>
            </div>
            <div className="text-right text-[11px] text-[#0A5D6F] font-mono">
              1 USD ≈ {exchangeRates[targetCurrency].rate} {targetCurrency}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            {[20, 50, 100, 200, 500].map(amt => (
              <button
                key={amt}
                type="button"
                onClick={() => setUsdAmount(amt)}
                className="flex-1 py-1 text-xs font-bold rounded-lg bg-slate-100 hover:bg-[#E6FAF8] hover:text-[#0A5D6F] transition-colors cursor-pointer"
              >
                ${amt}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 bg-fiji-gradient bg-fiji-gradient-hover text-white font-bold text-xs rounded-xl transition-all cursor-pointer"
        >
          Done
        </button>
      </div>
    </div>
  );
};
