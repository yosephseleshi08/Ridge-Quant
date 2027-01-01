import { FormEvent, useEffect, useRef, useState } from 'react';
import { ChevronDown, Loader2, Search, X } from 'lucide-react';
import {
  SYMBOLS,
  SymbolCode,
  TIMEFRAMES,
  Timeframe,
} from '../types/market';
import { fetchExactCandle } from '../utils/apiClient';
import {
  CandleDirection,
  CandleFoundResponse,
  CandleSearchResult,
  formatBrokerTimestamp,
  getDefaultBrokerDate,
  parseBrokerDateTimeToUnix,
} from '../utils/candleFinder';
import { formatPrice } from '../utils/marketSimulator';

interface CandleFinderModalProps {
  isOpen: boolean;
  defaultSymbol: SymbolCode;
  defaultTimeframe: Timeframe;
  onClose: () => void;
  onCandleFound: (result: CandleFoundResponse, shouldJump: boolean) => void;
}

const DIRECTION_STYLES: Record<CandleDirection, string> = {
  BULLISH: 'text-[#10b981]',
  BEARISH: 'text-[#ef4444]',
  DOJI: 'text-slate-300',
};

export function CandleFinderModal({
  isOpen,
  defaultSymbol,
  defaultTimeframe,
  onClose,
  onCandleFound,
}: CandleFinderModalProps) {
  const [symbol, setSymbol] = useState<SymbolCode>(defaultSymbol);
  const [timeframe, setTimeframe] = useState<Timeframe>(defaultTimeframe);
  const [dateValue, setDateValue] = useState<string>(() => getDefaultBrokerDate());
  const [timeValue, setTimeValue] = useState<string>('00:00');
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<CandleSearchResult | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);

  // Sync defaults cleanly whenever modal opens
  useEffect(() => {
    if (!isOpen) {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      setIsSearching(false);
      return;
    }

    setSymbol(defaultSymbol);
    setTimeframe(defaultTimeframe);
    setErrorMessage(null);
    setResult(null);

    const focusTimer = window.setTimeout(() => {
      dateInputRef.current?.focus();
    }, 30);

    return () => {
      window.clearTimeout(focusTimer);
    };
  }, [isOpen, defaultSymbol, defaultTimeframe]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setResult(null);

    const parsed = parseBrokerDateTimeToUnix(dateValue, timeValue);
    if ('error' in parsed) {
      setErrorMessage(parsed.error);
      return;
    }

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setIsSearching(true);

    try {
      const searchResult = await fetchExactCandle(
        symbol,
        timeframe,
        parsed.timestamp,
        controller.signal
      );

      if (controller.signal.aborted) return;

      setResult(searchResult);

      if (
        searchResult.found &&
        searchResult.symbol === defaultSymbol &&
        searchResult.timeframe === defaultTimeframe
      ) {
        // Highlight and navigate right away when searching the active chart symbol/timeframe
        onCandleFound(searchResult, true);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      const msg =
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Unable to search historical candle data.';
      setErrorMessage(msg);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (!controller.signal.aborted) {
        setIsSearching(false);
      }
    }
  };

  const handleShowOnChart = () => {
    if (result && result.found) {
      onCandleFound(result, true);
      onClose();
    }
  };

  const formattedResultTime =
    result && result.found
      ? formatBrokerTimestamp(result.candle.time)
      : result
        ? formatBrokerTimestamp(result.timestamp)
        : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#080c14]/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="candle-finder-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md bg-[#0f172a] border border-slate-700/80 rounded-lg shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-slate-400" aria-hidden="true" />
            <h2 id="candle-finder-title" className="text-sm font-semibold tracking-tight">
              Candle Finder
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Candle Finder"
            className="p-1 text-slate-400 hover:text-slate-100 rounded transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Search Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {/* Symbol */}
            <div className="space-y-1.5">
              <label
                htmlFor="cf-symbol"
                className="block text-[11px] font-medium text-slate-400"
              >
                Symbol / Pair
              </label>
              <div className="relative">
                <select
                  id="cf-symbol"
                  value={symbol}
                  onChange={(event) => {
                    setSymbol(event.target.value as SymbolCode);
                    setResult(null);
                    setErrorMessage(null);
                  }}
                  className="w-full appearance-none bg-[#080c14] border border-slate-700/80 rounded-md pl-3 pr-8 py-2 text-xs font-mono text-slate-100 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70"
                >
                  {SYMBOLS.map((pair) => (
                    <option key={pair} value={pair}>
                      {pair}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
                  aria-hidden="true"
                />
              </div>
            </div>

            {/* Timeframe */}
            <div className="space-y-1.5">
              <label
                htmlFor="cf-timeframe"
                className="block text-[11px] font-medium text-slate-400"
              >
                Timeframe
              </label>
              <div className="relative">
                <select
                  id="cf-timeframe"
                  value={timeframe}
                  onChange={(event) => {
                    setTimeframe(event.target.value as Timeframe);
                    setResult(null);
                    setErrorMessage(null);
                  }}
                  className="w-full appearance-none bg-[#080c14] border border-slate-700/80 rounded-md pl-3 pr-8 py-2 text-xs font-mono text-slate-100 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70"
                >
                  {TIMEFRAMES.map((tf) => (
                    <option key={tf} value={tf}>
                      {tf}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
                  aria-hidden="true"
                />
              </div>
            </div>

            {/* Date */}
            <div className="space-y-1.5">
              <label
                htmlFor="cf-date"
                className="block text-[11px] font-medium text-slate-400"
              >
                Date
              </label>
              <input
                ref={dateInputRef}
                id="cf-date"
                type="date"
                value={dateValue}
                onChange={(event) => {
                  setDateValue(event.target.value);
                  setResult(null);
                  setErrorMessage(null);
                }}
                required
                className="w-full bg-[#080c14] border border-slate-700/80 rounded-md px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70"
              />
            </div>

            {/* Opening Time */}
            <div className="space-y-1.5">
              <label
                htmlFor="cf-time"
                className="block text-[11px] font-medium text-slate-400"
              >
                Opening Time
              </label>
              <input
                id="cf-time"
                type="time"
                step="1"
                value={timeValue}
                onChange={(event) => {
                  setTimeValue(event.target.value);
                  setResult(null);
                  setErrorMessage(null);
                }}
                required
                className="w-full bg-[#080c14] border border-slate-700/80 rounded-md px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70"
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-400">
            Uses MT5 broker/server time directly without converting to your local timezone.
          </p>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium rounded-md text-slate-300 hover:text-slate-100 hover:bg-slate-800 border border-slate-700/70 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSearching}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#10b981] hover:bg-emerald-500 disabled:opacity-60 text-slate-950 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              {isSearching ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Searching…
                </>
              ) : (
                <>
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  Search
                </>
              )}
            </button>
          </div>
        </form>

        {/* Loading Feedback */}
        {isSearching && (
          <div className="px-5 py-4 border-t border-slate-800 bg-[#080c14]/50 flex items-center gap-2.5 text-xs font-mono text-slate-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400 shrink-0" aria-hidden="true" />
            <span>Searching authenticated MT5 history…</span>
          </div>
        )}

        {/* Validation / API Error */}
        {!isSearching && errorMessage && (
          <div
            role="alert"
            className="px-5 py-4 border-t border-red-500/25 bg-red-500/10 space-y-1"
          >
            <p className="text-[11px] font-mono font-semibold text-[#ef4444]">
              SEARCH ERROR
            </p>
            <p className="text-xs leading-relaxed text-red-200">{errorMessage}</p>
          </div>
        )}

        {/* Not Found Result */}
        {!isSearching && result && !result.found && (
          <div
            role="status"
            className="px-5 py-4 border-t border-slate-800 bg-[#080c14]/60 space-y-1.5"
          >
            <p className="text-xs font-mono font-semibold tracking-wide text-amber-400">
              CANDLE NOT FOUND
            </p>
            <p className="text-xs leading-relaxed text-slate-300">
              {result.message}
            </p>
            {formattedResultTime && (
              <p className="text-[11px] font-mono text-slate-500 pt-0.5 tabular-nums">
                Queried: {result.symbol} · {result.timeframe} · {formattedResultTime.date}{' '}
                {formattedResultTime.time} ({result.timestamp})
              </p>
            )}
          </div>
        )}

        {/* Found Candle Result */}
        {!isSearching && result && result.found && formattedResultTime && (
          <div className="px-5 py-4 border-t border-slate-800 bg-[#080c14]/60 space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs font-mono text-slate-200 flex items-center gap-2">
                <span className="font-semibold">{result.symbol}</span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-slate-300">{result.timeframe}</span>
              </div>
              <span
                className={`text-xs font-mono font-semibold tracking-wide ${
                  DIRECTION_STYLES[result.direction]
                }`}
              >
                {result.direction}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] font-mono tabular-nums border-b border-slate-800 pb-3">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Date</span>
                <span className="text-slate-200">{formattedResultTime.date}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Open Time</span>
                <span className="text-slate-200">{formattedResultTime.time}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs font-mono tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Open</span>
                <span className="text-slate-100 font-medium">
                  {formatPrice(result.candle.open, result.symbol)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">High</span>
                <span className="text-[#10b981] font-medium">
                  {formatPrice(result.candle.high, result.symbol)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Low</span>
                <span className="text-[#ef4444] font-medium">
                  {formatPrice(result.candle.low, result.symbol)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Close</span>
                <span className={`font-medium ${DIRECTION_STYLES[result.direction]}`}>
                  {formatPrice(result.candle.close, result.symbol)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                {result.source ? `Source: /api/${result.source}` : `ts: ${result.candle.time}`}
              </span>
              <button
                type="button"
                onClick={handleShowOnChart}
                className="px-3 py-1.5 text-[11px] font-medium rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700/80 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70"
              >
                Show on Chart
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
