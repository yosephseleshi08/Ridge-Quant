import { ChevronDown } from 'lucide-react';
import {
  ConnectionMode,
  SYMBOLS,
  SymbolCode,
  TIMEFRAME_GROUPS,
  Timeframe,
} from '../types/market';

interface TopBarProps {
  symbol: SymbolCode;
  timeframe: Timeframe;
  mode: ConnectionMode;
  onSymbolChange: (symbol: SymbolCode) => void;
  onTimeframeChange: (timeframe: Timeframe) => void;
}

export function TopBar({
  symbol,
  timeframe,
  mode,
  onSymbolChange,
  onTimeframeChange,
}: TopBarProps) {
  const isLive = mode === 'LIVE';

  return (
    <header className="h-12 w-full shrink-0 bg-[#0f172a] border-b border-slate-800/80 px-4 sm:px-5 flex items-center justify-between gap-3 sm:gap-4 select-none">
      {/* Left: Logo + Wordmark + Pair + Scrollable Grouped Timeframes */}
      <div className="flex items-center gap-3 sm:gap-5 min-w-0 flex-1">
        <div className="flex items-center gap-2.5 shrink-0">
          <img
            src="/assets/aistudio/Gemini_Generated_Image_3a284340.jpeg"
            alt="Ridge Quant logo"
            referrerPolicy="no-referrer"
            className="h-8 w-8 rounded-md object-cover border border-slate-700/60 shrink-0"
          />
          <h1 className="text-[15px] sm:text-base leading-none text-slate-100 whitespace-nowrap shrink-0 flex items-baseline gap-1">
            <span className="font-display font-bold tracking-tight">Ridge</span>
            <span className="font-sans font-medium tracking-tight">Quant</span>
          </h1>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          {/* Pair Selector Dropdown */}
          <div className="relative flex items-center shrink-0">
            <label htmlFor="pair-select" className="sr-only">
              Currency Pair
            </label>
            <select
              id="pair-select"
              value={symbol}
              onChange={(event) => onSymbolChange(event.target.value as SymbolCode)}
              className="appearance-none bg-[#080c14] hover:bg-slate-900 border border-slate-700/80 rounded-md pl-3 pr-8 py-1.5 text-xs font-mono font-medium tracking-wide text-slate-100 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70"
            >
              {SYMBOLS.map((pair) => (
                <option key={pair} value={pair}>
                  {pair}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-400"
              aria-hidden="true"
            />
          </div>

          {/* Compact Scrollable Grouped Timeframe Selector (16 Timeframes) */}
          <div
            role="group"
            aria-label="Timeframe"
            className="flex items-center bg-[#080c14] border border-slate-800 rounded-md p-0.5 overflow-x-auto no-scrollbar max-w-full min-w-0"
          >
            {TIMEFRAME_GROUPS.map((group, groupIndex) => (
              <div key={group[0]} className="flex items-center shrink-0">
                {groupIndex > 0 && (
                  <span
                    className="w-px h-3.5 bg-slate-800 mx-1 shrink-0"
                    aria-hidden="true"
                  />
                )}
                {group.map((tf) => {
                  const active = tf === timeframe;
                  return (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => onTimeframeChange(tf)}
                      aria-pressed={active}
                      className={`px-2 py-1 text-[11px] font-mono font-medium rounded-[4px] whitespace-nowrap shrink-0 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 ${
                        active
                          ? 'bg-slate-800 text-slate-100'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tf}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right: Connection Status Dot */}
      <div
        className="flex items-center gap-2 shrink-0"
        aria-live="polite"
        title={isLive ? 'Connected to localhost:8000' : 'Using simulated offline data'}
      >
        <span
          className={`h-2 w-2 rounded-full shrink-0 ${
            isLive ? 'bg-[#10b981]' : 'bg-[#f59e0b]'
          }`}
          aria-hidden="true"
        />
        <span
          className={`text-[11px] font-mono font-medium tracking-wider whitespace-nowrap shrink-0 ${
            isLive ? 'text-[#10b981]' : 'text-[#f59e0b]'
          }`}
        >
          {mode}
        </span>
      </div>
    </header>
  );
}
