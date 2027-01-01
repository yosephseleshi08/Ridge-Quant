import { useCallback, useRef, useState } from 'react';
import { CandleFinderModal } from './components/CandleFinderModal';
import {
  CandlestickChart,
  HighlightedCandleTarget,
} from './components/CandlestickChart';
import { TopBar } from './components/TopBar';
import { useMarketFeed } from './hooks/useMarketFeed';
import { SymbolCode, Timeframe } from './types/market';
import { CandleFoundResponse } from './utils/candleFinder';

function formatTimestamp(ms: number | null): string {
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function App() {
  const [symbol, setSymbol] = useState<SymbolCode>('EURUSD');
  const [timeframe, setTimeframe] = useState<Timeframe>('M15');
  const [useSimulatedPreview, setUseSimulatedPreview] = useState<boolean>(false);
  const [reconnectVersion, setReconnectVersion] = useState<number>(0);
  const [isCandleFinderOpen, setIsCandleFinderOpen] = useState<boolean>(false);
  const [highlightedCandle, setHighlightedCandle] = useState<HighlightedCandleTarget | null>(null);
  const highlightNonceRef = useRef<number>(0);

  const {
    mode,
    isChecking,
    isLoadingOlder,
    hasRealData,
    connectionError,
    lastUpdatedAt,
    droppedBarCount,
    latestCandle,
    storedBarsReturned,
    batch,
    loadOlderHistory,
  } = useMarketFeed(symbol, timeframe, useSimulatedPreview, reconnectVersion);

  const handleReconnect = useCallback(() => {
    setUseSimulatedPreview(false);
    setReconnectVersion((prev) => prev + 1);
  }, []);

  const handleEnterSimulated = useCallback(() => {
    setUseSimulatedPreview(true);
  }, []);

  const handleExitSimulated = useCallback(() => {
    setUseSimulatedPreview(false);
    setReconnectVersion((prev) => prev + 1);
  }, []);

  const handleOpenCandleFinder = useCallback(() => {
    setIsCandleFinderOpen(true);
  }, []);

  const handleCloseCandleFinder = useCallback(() => {
    setIsCandleFinderOpen(false);
  }, []);

  const handleCandleFound = useCallback(
    (found: CandleFoundResponse, shouldJump: boolean) => {
      if (!shouldJump) return;
      highlightNonceRef.current += 1;
      if (found.symbol !== symbol) {
        setSymbol(found.symbol);
      }
      if (found.timeframe !== timeframe) {
        setTimeframe(found.timeframe);
      }
      setHighlightedCandle({
        symbol: found.symbol,
        timeframe: found.timeframe,
        candle: found.candle,
        direction: found.direction,
        nonce: highlightNonceRef.current,
      });
    },
    [symbol, timeframe]
  );

  const handleClearHighlight = useCallback(() => {
    setHighlightedCandle(null);
  }, []);

  return (
    <div className="h-dvh w-screen overflow-hidden flex flex-col bg-[#080c14] text-slate-100">
      <TopBar
        symbol={symbol}
        timeframe={timeframe}
        mode={mode}
        isChecking={isChecking}
        connectionError={connectionError}
        onSymbolChange={setSymbol}
        onTimeframeChange={setTimeframe}
        onReconnect={handleReconnect}
        onExitSimulated={handleExitSimulated}
        onOpenCandleFinder={handleOpenCandleFinder}
      />

      {/* Explicit transparency banners so simulated or stale data is never mistaken for live MT5 prices */}
      {mode === 'SIMULATED' && (
        <div
          role="alert"
          className="shrink-0 bg-amber-500/10 border-b border-amber-500/25 px-4 py-1.5 flex items-center justify-between gap-3 text-[11px] font-mono text-amber-300"
        >
          <span>
            SIMULATED PREVIEW — Not real Exness MT5 market data. Do not use for trading decisions.
          </span>
          <button
            type="button"
            onClick={handleExitSimulated}
            className="text-amber-200 underline underline-offset-2 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Reconnect live
          </button>
        </div>
      )}

      {mode === 'DISCONNECTED' && hasRealData && (
        <div
          role="alert"
          className="shrink-0 bg-red-500/10 border-b border-red-500/25 px-4 py-1.5 flex items-center justify-between gap-3 text-[11px] font-mono text-red-300"
        >
          <span className="truncate">
            DISCONNECTED — {connectionError ?? 'Backend unavailable'}. Showing last verified MT5 data
            {lastUpdatedAt ? ` from ${formatTimestamp(lastUpdatedAt)}` : ''}.
          </span>
          <button
            type="button"
            onClick={handleReconnect}
            className="text-red-200 underline underline-offset-2 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Retry now
          </button>
        </div>
      )}

      <div className="relative flex-1 min-h-0 flex flex-col">
        <CandlestickChart
          symbol={symbol}
          timeframe={timeframe}
          mode={mode}
          batch={batch}
          latestCandle={latestCandle}
          barCount={storedBarsReturned}
          isLoadingOlder={isLoadingOlder}
          droppedBarCount={droppedBarCount}
          highlightedCandle={highlightedCandle}
          onClearHighlight={handleClearHighlight}
          onLoadOlderHistory={loadOlderHistory}
        />

        {/* Centered honest overlay when connecting without data */}
        {mode === 'CONNECTING' && !hasRealData && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#080c14]/90 pointer-events-none">
            <div className="text-center space-y-1.5 px-6">
              <p className="text-sm font-medium text-slate-200">
                Connecting to MT5 backend…
              </p>
              <p className="text-xs font-mono text-slate-400">
                Verifying /api/health and /api/market for {symbol} · {timeframe}
              </p>
            </div>
          </div>
        )}

        {/* Centered honest warning when disconnected and no real MT5 candles have been received */}
        {mode === 'DISCONNECTED' && !hasRealData && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#080c14]/95 p-6">
            <div className="max-w-md w-full bg-[#0f172a] border border-slate-800 rounded-lg p-6 space-y-4">
              <div className="space-y-1.5">
                <p className="text-xs font-mono font-medium tracking-wider text-[#ef4444]">
                  MT5 BACKEND DISCONNECTED
                </p>
                <h2 className="text-base font-semibold text-slate-100">
                  Live market data is unavailable
                </h2>
                <p className="text-xs leading-relaxed text-slate-300">
                  {connectionError ?? 'Unable to retrieve validated OHLC candles from your FastAPI / MT5 backend.'}
                </p>
              </div>

              <p className="text-[11px] leading-relaxed font-mono text-slate-400">
                No simulated prices are shown automatically. Configure{' '}
                <span className="text-slate-200">RIDGE_QUANT_BACKEND_URL</span> and{' '}
                <span className="text-slate-200">RIDGE_QUANT_API_KEY</span> on the server,
                ensure <span className="text-slate-200">ridge_quant.py</span> and Exness MT5 are running, then retry.
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleReconnect}
                  disabled={isChecking}
                  className="px-3.5 py-2 text-xs font-medium rounded-md bg-[#10b981] hover:bg-emerald-500 disabled:opacity-60 text-slate-950 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  {isChecking ? 'Checking…' : 'Retry Connection'}
                </button>
                <button
                  type="button"
                  onClick={handleEnterSimulated}
                  className="px-3.5 py-2 text-xs font-medium rounded-md bg-transparent hover:bg-slate-800 text-amber-300 border border-amber-500/40 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                >
                  Preview Simulated Data
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <CandleFinderModal
        isOpen={isCandleFinderOpen}
        defaultSymbol={symbol}
        defaultTimeframe={timeframe}
        onClose={handleCloseCandleFinder}
        onCandleFound={handleCandleFound}
      />
    </div>
  );
}
