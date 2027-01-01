import { FormEvent, useEffect, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import {
  ConnectionMode,
  SYMBOLS,
  SymbolCode,
  TIMEFRAME_GROUPS,
  Timeframe,
} from '../types/market';
import { DEFAULT_API_BASE_URL, normalizeApiBaseUrl } from '../utils/apiClient';

interface TopBarProps {
  symbol: SymbolCode;
  timeframe: Timeframe;
  mode: ConnectionMode;
  apiBaseUrl: string;
  storedInputUrl: string;
  isConnecting: boolean;
  connectionError: string | null;
  onSymbolChange: (symbol: SymbolCode) => void;
  onTimeframeChange: (timeframe: Timeframe) => void;
  onConnect: (rawUrl: string) => { error?: string };
  onResetUrl: () => void;
}

export function TopBar({
  symbol,
  timeframe,
  mode,
  apiBaseUrl,
  storedInputUrl,
  isConnecting,
  connectionError,
  onSymbolChange,
  onTimeframeChange,
  onConnect,
  onResetUrl,
}: TopBarProps) {
  const [draftUrl, setDraftUrl] = useState<string>(storedInputUrl);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Sync draft when stored URL changes (e.g., after normalization or reset)
  useEffect(() => {
    setDraftUrl(storedInputUrl);
    setValidationError(null);
  }, [storedInputUrl]);

  const isLive = mode === 'LIVE';
  const activeError = validationError ?? connectionError;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const preview = normalizeApiBaseUrl(draftUrl);
    if (preview.error) {
      setValidationError(preview.error);
      return;
    }
    setValidationError(null);
    setDraftUrl(preview.normalizedInput);
    const result = onConnect(draftUrl);
    if (result.error) {
      setValidationError(result.error);
    }
  };

  const handleClear = () => {
    setDraftUrl('');
    setValidationError(null);
    onResetUrl();
  };

  const statusTooltip = isLive
    ? `Connected to ${apiBaseUrl}`
    : activeError
      ? `SIMULATED (${apiBaseUrl}) — ${activeError}`
      : `SIMULATED — connecting to ${apiBaseUrl}`;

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

      {/* Right: Compact API URL Input + Connect + Status Dot */}
      <div className="flex items-center gap-2 shrink-0 w-full md:w-auto justify-end">
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-1.5 min-w-0 flex-1 md:flex-initial"
          noValidate
        >
          <div className="relative flex items-center min-w-0 flex-1 md:flex-initial">
            <label htmlFor="api-base-url-input" className="sr-only">
              Backend API URL
            </label>
            <input
              id="api-base-url-input"
              type="url"
              inputMode="url"
              spellCheck={false}
              autoComplete="off"
              value={draftUrl}
              onChange={(event) => {
                setDraftUrl(event.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder={DEFAULT_API_BASE_URL}
              title={`Backend API Base URL (default: ${DEFAULT_API_BASE_URL})`}
              className={`w-full md:w-44 lg:w-52 bg-[#080c14] border rounded-md pl-2.5 py-1 text-[11px] font-mono text-slate-200 placeholder:text-slate-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 ${
                draftUrl ? 'pr-6' : 'pr-2.5'
              } ${
                validationError
                  ? 'border-red-500/80'
                  : 'border-slate-700/80 hover:border-slate-600'
              }`}
            />
            {draftUrl && (
              <button
                type="button"
                onClick={handleClear}
                aria-label="Reset API URL to default"
                title={`Reset to ${DEFAULT_API_BASE_URL}`}
                className="absolute right-1.5 p-0.5 text-slate-500 hover:text-slate-200 transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-emerald-500/70 rounded"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={isConnecting}
            className="px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-100 border border-slate-700/80 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70"
          >
            {isConnecting ? 'Checking…' : isLive ? 'Reconnect' : 'Connect'}
          </button>
        </form>

        {/* Connection Status Dot */}
        <div
          className="flex items-center gap-1.5 shrink-0 pl-1"
          aria-live="polite"
          title={statusTooltip}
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
      </div>
    </header>
  );
}
