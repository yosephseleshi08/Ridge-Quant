import { useCallback, useEffect, useRef, useState } from 'react';
import { Candle, ConnectionMode, SymbolCode, Timeframe } from '../types/market';
import {
  DEFAULT_API_BASE_URL,
  DEFAULT_MARKET_LIMIT,
  classifyRequestError,
  fetchHealth,
  fetchMarket,
  fetchOlderHistory,
} from '../utils/apiClient';
import {
  advanceSimulatedCandle,
  generateSimulatedHistory,
} from '../utils/marketSimulator';

const POLL_INTERVAL_MS = 1000;
const REQUEST_TIMEOUT_MS = 3500;

export type MarketUpdateBatch =
  | {
      kind: 'reset';
      preserveView: boolean;
      candles: Candle[];
      symbol: SymbolCode;
      timeframe: Timeframe;
      mode: ConnectionMode;
      version: number;
    }
  | {
      kind: 'patch';
      updates: Candle[];
      latestCandle: Candle;
      symbol: SymbolCode;
      timeframe: Timeframe;
      mode: ConnectionMode;
      version: number;
    };

function areCandlesEqual(a: Candle, b: Candle): boolean {
  return (
    a.time === b.time &&
    a.open === b.open &&
    a.high === b.high &&
    a.low === b.low &&
    a.close === b.close
  );
}

export function useMarketFeed(
  symbol: SymbolCode,
  timeframe: Timeframe,
  apiBaseUrl: string = DEFAULT_API_BASE_URL,
  reconnectVersion: number = 0
) {
  const [mode, setMode] = useState<ConnectionMode>('SIMULATED');
  const [isConnecting, setIsConnecting] = useState<boolean>(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [latestCandle, setLatestCandle] = useState<Candle | null>(null);
  const [storedBarsReturned, setStoredBarsReturned] = useState<number>(0);
  const [batch, setBatch] = useState<MarketUpdateBatch | null>(null);

  const candlesRef = useRef<Candle[]>([]);
  const modeRef = useRef<ConnectionMode>('SIMULATED');
  const versionRef = useRef<number>(0);

  const loadOlderHistory = useCallback(
    async (beforeUnixSeconds: number, signal?: AbortSignal) => {
      return fetchOlderHistory(apiBaseUrl, symbol, timeframe, beforeUnixSeconds, signal);
    },
    [apiBaseUrl, symbol, timeframe]
  );

  useEffect(() => {
    let cancelled = false;
    let activeController: AbortController | null = null;
    let inFlight = false;

    // Seed immediately with realistic simulated history so the chart renders instantly
    const initialSimulated = generateSimulatedHistory(symbol, timeframe);
    candlesRef.current = initialSimulated;
    modeRef.current = 'SIMULATED';
    versionRef.current += 1;

    setMode('SIMULATED');
    setConnectionError(null);
    setIsConnecting(true);
    setLatestCandle(initialSimulated[initialSimulated.length - 1] ?? null);
    setStoredBarsReturned(initialSimulated.length);
    setBatch({
      kind: 'reset',
      preserveView: false,
      candles: initialSimulated,
      symbol,
      timeframe,
      mode: 'SIMULATED',
      version: versionRef.current,
    });

    const emitLiveCandles = (incoming: Candle[], barCount: number) => {
      const prev = candlesRef.current;
      const wasSimulated = modeRef.current !== 'LIVE';

      modeRef.current = 'LIVE';
      setMode('LIVE');
      setConnectionError(null);
      setLatestCandle(incoming[incoming.length - 1] ?? null);
      setStoredBarsReturned(barCount);

      if (wasSimulated || prev.length === 0) {
        candlesRef.current = incoming;
        versionRef.current += 1;
        setBatch({
          kind: 'reset',
          preserveView: prev.length > 0 && !wasSimulated,
          candles: incoming,
          symbol,
          timeframe,
          mode: 'LIVE',
          version: versionRef.current,
        });
        return;
      }

      const prevLast = prev[prev.length - 1];
      const nextFirst = incoming[0];
      const nextLast = incoming[incoming.length - 1];

      // Determine whether we can seamlessly patch via series.update()
      const canPatch =
        nextFirst.time <= prevLast.time &&
        nextLast.time >= prevLast.time &&
        incoming.length >= prev.length - 2;

      if (canPatch) {
        const tailUpdates = incoming.filter((c) => c.time >= prevLast.time);
        const hasNewOrChanged =
          tailUpdates.length > 1 ||
          (tailUpdates.length === 1 && !areCandlesEqual(tailUpdates[0], prevLast));

        candlesRef.current = incoming;
        if (hasNewOrChanged) {
          versionRef.current += 1;
          setBatch({
            kind: 'patch',
            updates: tailUpdates,
            latestCandle: nextLast,
            symbol,
            timeframe,
            mode: 'LIVE',
            version: versionRef.current,
          });
        }
        return;
      }

      // Full history changed: replace while preserving the user's visible logical range
      candlesRef.current = incoming;
      versionRef.current += 1;
      setBatch({
        kind: 'reset',
        preserveView: true,
        candles: incoming,
        symbol,
        timeframe,
        mode: 'LIVE',
        version: versionRef.current,
      });
    };

    const emitSimulatedTick = (errorReason: string) => {
      const wasLive = modeRef.current === 'LIVE';
      modeRef.current = 'SIMULATED';
      setMode('SIMULATED');
      setConnectionError(errorReason);

      if (wasLive || candlesRef.current.length === 0) {
        const fresh = generateSimulatedHistory(symbol, timeframe);
        candlesRef.current = fresh;
        versionRef.current += 1;
        setLatestCandle(fresh[fresh.length - 1] ?? null);
        setStoredBarsReturned(fresh.length);
        setBatch({
          kind: 'reset',
          preserveView: wasLive,
          candles: fresh,
          symbol,
          timeframe,
          mode: 'SIMULATED',
          version: versionRef.current,
        });
        return;
      }

      const next = advanceSimulatedCandle(candlesRef.current, symbol, timeframe);
      const prevLast = candlesRef.current[candlesRef.current.length - 1];
      const nextLast = next[next.length - 1];
      const updates =
        nextLast.time > prevLast.time
          ? [next[next.length - 2], nextLast]
          : [nextLast];

      candlesRef.current = next;
      versionRef.current += 1;
      setLatestCandle(nextLast);
      setStoredBarsReturned(next.length);
      setBatch({
        kind: 'patch',
        updates,
        latestCandle: nextLast,
        symbol,
        timeframe,
        mode: 'SIMULATED',
        version: versionRef.current,
      });
    };

    const poll = async (allowSimulatedTick: boolean, isInitialProbe: boolean) => {
      if (cancelled || inFlight) return;
      inFlight = true;

      const controller = new AbortController();
      activeController = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

      try {
        // Require BOTH /api/health and /api/market to succeed with real candles before reporting LIVE
        const [, marketResult] = await Promise.all([
          fetchHealth(apiBaseUrl, controller.signal),
          fetchMarket(apiBaseUrl, symbol, timeframe, controller.signal, DEFAULT_MARKET_LIMIT),
        ]);

        if (!cancelled) {
          emitLiveCandles(marketResult.candles, marketResult.storedBarsReturned);
        }
      } catch (err) {
        if (!cancelled) {
          const reason = classifyRequestError(err, apiBaseUrl);
          if (allowSimulatedTick) {
            emitSimulatedTick(reason);
          } else {
            modeRef.current = 'SIMULATED';
            setMode('SIMULATED');
            setConnectionError(reason);
          }
        }
      } finally {
        window.clearTimeout(timeoutId);
        inFlight = false;
        if (activeController === controller) {
          activeController = null;
        }
        if (!cancelled && isInitialProbe) {
          setIsConnecting(false);
        }
      }
    };

    // Immediate probe on mount, Connect click, or symbol/timeframe change
    void poll(false, true);

    // Poll every 1 second thereafter
    const intervalId = window.setInterval(() => {
      void poll(true, false);
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      if (activeController) {
        activeController.abort();
      }
    };
  }, [symbol, timeframe, apiBaseUrl, reconnectVersion]);

  return {
    mode,
    isConnecting,
    connectionError,
    latestCandle,
    storedBarsReturned,
    batch,
    loadOlderHistory,
  };
}
