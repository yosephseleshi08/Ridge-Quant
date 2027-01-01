import { useCallback, useState } from 'react';
import { CandlestickChart } from './components/CandlestickChart';
import { TopBar } from './components/TopBar';
import { useMarketFeed } from './hooks/useMarketFeed';
import { SymbolCode, Timeframe } from './types/market';
import {
  DEFAULT_API_BASE_URL,
  loadStoredApiBaseUrl,
  normalizeApiBaseUrl,
  saveStoredApiBaseUrl,
} from './utils/apiClient';

export default function App() {
  const [symbol, setSymbol] = useState<SymbolCode>('EURUSD');
  const [timeframe, setTimeframe] = useState<Timeframe>('M15');
  const [storedInputUrl, setStoredInputUrl] = useState<string>(() => loadStoredApiBaseUrl());
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(() => {
    const stored = loadStoredApiBaseUrl();
    return normalizeApiBaseUrl(stored).baseUrl;
  });
  const [reconnectVersion, setReconnectVersion] = useState<number>(0);

  const {
    mode,
    isConnecting,
    connectionError,
    latestCandle,
    storedBarsReturned,
    batch,
  } = useMarketFeed(symbol, timeframe, apiBaseUrl, reconnectVersion);

  const handleConnect = useCallback((rawUrl: string) => {
    const result = saveStoredApiBaseUrl(rawUrl);
    if (result.error) {
      return { error: result.error };
    }
    setStoredInputUrl(result.normalizedInput);
    setApiBaseUrl(result.baseUrl);
    setReconnectVersion((prev) => prev + 1);
    return {};
  }, []);

  const handleResetUrl = useCallback(() => {
    saveStoredApiBaseUrl('');
    setStoredInputUrl('');
    setApiBaseUrl(DEFAULT_API_BASE_URL);
    setReconnectVersion((prev) => prev + 1);
  }, []);

  return (
    <div className="h-dvh w-screen overflow-hidden flex flex-col bg-[#080c14] text-slate-100">
      <TopBar
        symbol={symbol}
        timeframe={timeframe}
        mode={mode}
        apiBaseUrl={apiBaseUrl}
        storedInputUrl={storedInputUrl}
        isConnecting={isConnecting}
        connectionError={connectionError}
        onSymbolChange={setSymbol}
        onTimeframeChange={setTimeframe}
        onConnect={handleConnect}
        onResetUrl={handleResetUrl}
      />
      <div className="relative flex-1 min-h-0 flex flex-col">
        {mode === 'SIMULATED' && connectionError && (
          <div
            className="pointer-events-none absolute top-3 right-16 sm:right-20 z-10 text-[11px] font-mono text-amber-400/80 truncate max-w-[260px]"
            aria-live="polite"
            title={`${apiBaseUrl}: ${connectionError}`}
          >
            {connectionError}
          </div>
        )}
        <CandlestickChart
          symbol={symbol}
          batch={batch}
          latestCandle={latestCandle}
          barCount={storedBarsReturned}
        />
      </div>
    </div>
  );
}
