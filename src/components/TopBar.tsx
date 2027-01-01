import { ChevronDown, RefreshCw, Search } from 'lucide-react';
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
  isChecking: boolean;
  connectionError: string | null;
  onSymbolChange: (symbol: SymbolCode) => void;
  onTimeframeChange: (timeframe: Timeframe) => void;
  onReconnect: () => void;
  onExitSimulated: () => void;
  onOpenCandleFinder: () => void;
}

const STATUS_STYLES: Record<ConnectionMode, { dot: string; text: string }> = {
  LIVE: { dot: 'bg-[#10b981]', text: 'text-[#10b981]' },
  CONNECTING: { dot: 'bg-sky-400', text: 'text-sky-400' },
  DISCONNECTED: { dot: 'bg-[#ef4444]', text: 'text-[#ef4444]' },
  SIMULATED: { dot: 'bg-[#f59e0b]', text: 'text-[#f59e0b]' },
};

export function TopBar({
  symbol,
  timeframe,
  mode,
  isChecking,
  connectionError,
  onSymbolChange,
  onTimeframeChange,
  onReconnect,
  onExitSimulated,
  onOpenCandleFinder,
}: TopBarProps) {
  const statusStyle = STATUS_STYLES[mode];

  const statusTooltip =
    mode === 'LIVE'
      ? 'Receiving validated real MT5 data via secure server proxy (/api/*)'
      : mode === 'CONNECTING'
        ? 'Checking /api/health and /api/market via server proxy…'
        : mode === 'SIMULATED'
          ? 'Opt-in simulated preview — NOT real Exness MT5 prices'
          : connectionError
            ? `Disconnected — ${connectionError}`
            : 'Disconnected from FastAPI / MT5 backend';

  return (
    <header className="min-h-12 w-full shrink-0 bg-[#0f172a] border-b border-slate-800/80 px-3 sm:px-4 py-1.5 md:py-0 flex flex-wrap md:flex-nowrap items-center justify-between gap-2 sm:gap-3 select-none">
      {/* Left: Logo + Wordmark + Pair + Scrollable Grouped Timeframes */}
      <div className="flex items-center gap-2.5 sm:gap-4 min-w-0 flex-1">
        <div className="flex items-center gap-2 shrink-0">
          <img
            src="/assets/aistudio/Gemini_Generated_Image_3a284340.jpeg"
            alt="Ridge Quant logo"
            referrerPolicy="no-referrer"
            className="h-7 w-7 sm:h-8 sm:w-8 rounded-md object-cover border border-slate-700/60 shrink-0"
          />
          <h1 className="text-[15px] sm:text-base leading-none text-slate-100 whitespace-nowrap shrink-0 flex items-baseline gap-1">
            <span className="font-display font-bold tracking-tight">Ridge</span>
            <span className="font-sans font-medium tracking-tight">Quant</span>
          </h1>
        </div>

        <div className="flex items-center gap-2 min-w-0 flex-1">
          {/* Pair Selector Dropdown */}
          <div className="relative flex items-center shrink-0">
            <label htmlFor="pair-select" className="sr-only">
              Currency Pair
            </label>
            <select
              id="pair-select"
              value={symbol}
              onChange={(event) => onSymbolChange(event.target.value as SymbolCode)}
              className="appearance-none bg-[#080c14] hover:bg-slate-900 border border-slate-700/80 rounded-md pl-2.5 pr-7 py-1 text-xs font-mono font-medium tracking-wide text-slate-100 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70"
            >
              {SYMBOLS.map((pair) => (
                <option key={pair} value={pair}>
                  {pair}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-slate-400"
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
                    className="w-px h-3.5 bg-slate-800 mx-0.5 shrink-0"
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
                      className={`px-1.5 py-1 text-[11px] font-mono font-medium rounded-[4px] whitespace-nowrap shrink-0 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 ${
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

      {/* Right: Find Candle + Reconnect control + Honest 4-state status indicator */}
      <div className="flex items-center gap-2 shrink-0 w-full md:w-auto justify-end">
        <button
          type="button"
          onClick={onOpenCandleFinder}
          title="Search for a specific historical candle by date and opening time"
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700/80 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70"
        >
          <Search className="h-3 w-3 text-slate-300" aria-hidden="true" />
          Find Candle
        </button>

        {mode === 'SIMULATED' ? (
          <button
            type="button"
            onClick={onExitSimulated}
            className="px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 rounded-md bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
          >
            Switch to Live
          </button>
        ) : (
          <button
            type="button"
            onClick={onReconnect}
            disabled={isChecking}
            title="Reconnect to MT5 backend via server proxy"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-100 border border-slate-700/80 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70"
          >
            <RefreshCw
              className={`h-3 w-3 ${isChecking ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {isChecking ? 'Checking…' : 'Reconnect'}
          </button>
        )}

        <div
          className="flex items-center gap-1.5 shrink-0 pl-0.5"
          aria-live="polite"
          title={statusTooltip}
        >
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${statusStyle.dot}`}
            aria-hidden="true"
          />
          <span
            className={`text-[11px] font-mono font-medium tracking-wider whitespace-nowrap shrink-0 ${statusStyle.text}`}
          >
            {mode}
          </span>
        </div>
      </div>
    </header>
  );
}
