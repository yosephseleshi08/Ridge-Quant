import { useCallback, useEffect, useRef, useState } from 'react';
import { Candle, ConnectionMode, SymbolCode, Timeframe } from '../types/market';
import {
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
const REQUEST_TIMEOUT_MS = 6500;

export type MarketUpdateBatch =
  | {
      kind: 'clear';
      symbol: SymbolCode;
      timeframe: Timeframe;
      mode: ConnectionMode;
      version: number;
    }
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
      kind: 'prepend';
      addedCount: number;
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

function mergeWithOlderHistory(olderPrefix: Candle[], latestWindow: Candle[]): Candle[] {
  if (olderPrefix.length === 0) return latestWindow;
  if (latestWindow.length === 0) return olderPrefix;

  const firstLiveTime = latestWindow[0].time;
  const keptOlder = olderPrefix.filter((c) => c.time < firstLiveTime);
  if (keptOlder.length === 0) return latestWindow;
  return [...keptOlder, ...latestWindow];
}

export function useMarketFeed(
  symbol: SymbolCode,
  timeframe: Timeframe,
  useSimulatedPreview: boolean,
  reconnectVersion: number = 0
) {
  const [mode, setMode] = useState<ConnectionMode>(useSimulatedPreview ? 'SIMULATED' : 'CONNECTING');
  const [isChecking, setIsChecking] = useState<boolean>(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState<boolean>(false);
  const [hasMoreOlder, setHasMoreOlder] = useState<boolean>(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [latestCandle, setLatestCandle] = useState<Candle | null>(null);
  const [storedBarsReturned, setStoredBarsReturned] = useState<number>(0);
  const [hasRealData, setHasRealData] = useState<boolean>(false);
  const [droppedBarCount, setDroppedBarCount] = useState<number>(0);
  const [batch, setBatch] = useState<MarketUpdateBatch | null>(null);

  const candlesRef = useRef<Candle[]>([]);
  const modeRef = useRef<ConnectionMode>(useSimulatedPreview ? 'SIMULATED' : 'CONNECTING');
  const versionRef = useRef<number>(0);
  const hasRealDataRef = useRef<boolean>(false);
  const loadingOlderRef = useRef<boolean>(false);
  const hasMoreOlderRef = useRef<boolean>(true);
  const activeKeyRef = useRef<string>(`${symbol}:${timeframe}:${useSimulatedPreview ? 'sim' : 'live'}`);
  const olderAbortRef = useRef<AbortController | null>(null);

  const loadOlderHistory = useCallback(async () => {
    if (
      useSimulatedPreview ||
      modeRef.current !== 'LIVE' ||
      loadingOlderRef.current ||
      !hasMoreOlderRef.current ||
      candlesRef.current.length === 0
    ) {
      return;
    }

    const requestKey = activeKeyRef.current;
    const oldestTime = candlesRef.current[0].time;
    loadingOlderRef.current = true;
    setIsLoadingOlder(true);

    const controller = new AbortController();
    olderAbortRef.current = controller;

    try {
      const response = await fetchOlderHistory(symbol, timeframe, oldestTime, controller.signal);

      // Discard stale responses if user changed symbol/timeframe/mode mid-flight
      if (activeKeyRef.current !== requestKey || controller.signal.aborted) {
        return;
      }

      if (response.candles.length === 0) {
        hasMoreOlderRef.current = false;
        setHasMoreOlder(false);
        return;
      }

      const existing = candlesRef.current;
      const existingTimes = new Set(existing.map((c) => c.time));
      const strictlyOlder = response.candles.filter(
        (c) => c.time < oldestTime && !existingTimes.has(c.time)
      );

      if (strictlyOlder.length === 0) {
        hasMoreOlderRef.current = false;
        setHasMoreOlder(false);
        return;
      }

      const merged = [...strictlyOlder, ...existing];
      candlesRef.current = merged;
      versionRef.current += 1;
      setStoredBarsReturned((prev) => Math.max(prev, merged.length));
      setDroppedBarCount((prev) => prev + response.droppedCount);
      setBatch({
        kind: 'prepend',
        addedCount: strictlyOlder.length,
        candles: merged,
        symbol,
        timeframe,
        mode: modeRef.current,
        version: versionRef.current,
      });
    } catch {
      // Stop tight retry loops on older history failure until next symbol/timeframe/reconnect
      if (activeKeyRef.current === requestKey) {
        hasMoreOlderRef.current = false;
        setHasMoreOlder(false);
      }
    } finally {
      loadingOlderRef.current = false;
      if (olderAbortRef.current === controller) {
        olderAbortRef.current = null;
      }
      if (activeKeyRef.current === requestKey) {
        setIsLoadingOlder(false);
      }
    }
  }, [symbol, timeframe, useSimulatedPreview]);

  useEffect(() => {
    const currentKey = `${symbol}:${timeframe}:${useSimulatedPreview ? 'sim' : 'live'}`;
    activeKeyRef.current = currentKey;

    if (olderAbortRef.current) {
      olderAbortRef.current.abort();
      olderAbortRef.current = null;
    }
    loadingOlderRef.current = false;
    hasMoreOlderRef.current = !useSimulatedPreview;
    setIsLoadingOlder(false);
    setHasMoreOlder(!useSimulatedPreview);
    setDroppedBarCount(0);

    // Explicit opt-in simulation mode ONLY (never activated automatically)
    if (useSimulatedPreview) {
      const initialSimulated = generateSimulatedHistory(symbol, timeframe);
      candlesRef.current = initialSimulated;
      modeRef.current = 'SIMULATED';
      hasRealDataRef.current = false;
      versionRef.current += 1;

      setMode('SIMULATED');
      setHasRealData(false);
      setIsChecking(false);
      setConnectionError(null);
      setLastUpdatedAt(Date.now());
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

      const simInterval = window.setInterval(() => {
        const next = advanceSimulatedCandle(candlesRef.current, symbol, timeframe);
        const prevLast = candlesRef.current[candlesRef.current.length - 1];
        const nextLast = next[next.length - 1];
        const updates =
          nextLast.time > prevLast.time
            ? [next[next.length - 2], nextLast]
            : [nextLast];

        candlesRef.current = next;
        versionRef.current += 1;
        setLastUpdatedAt(Date.now());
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
      }, POLL_INTERVAL_MS);

      return () => {
        window.clearInterval(simInterval);
      };
    }

    // Real MT5 mode via server-side proxy
    let cancelled = false;
    let activeController: AbortController | null = null;
    let inFlight = false;

    // Never show stale symbol/timeframe candles or simulated bars while connecting
    candlesRef.current = [];
    modeRef.current = 'CONNECTING';
    hasRealDataRef.current = false;
    versionRef.current += 1;

    setMode('CONNECTING');
    setHasRealData(false);
    setIsChecking(true);
    setConnectionError(null);
    setLastUpdatedAt(null);
    setLatestCandle(null);
    setStoredBarsReturned(0);
    setBatch({
      kind: 'clear',
      symbol,
      timeframe,
      mode: 'CONNECTING',
      version: versionRef.current,
    });

    const applyLiveCandles = (incoming: Candle[], storedBars: number, dropped: number) => {
      const prev = candlesRef.current;
      const wasLive = modeRef.current === 'LIVE';
      const hadRealData = hasRealDataRef.current;

      const merged = mergeWithOlderHistory(prev, incoming);

      modeRef.current = 'LIVE';
      hasRealDataRef.current = true;
      setMode('LIVE');
      setHasRealData(true);
      setConnectionError(null);
      setLastUpdatedAt(Date.now());
      setLatestCandle(merged[merged.length - 1] ?? null);
      setStoredBarsReturned(Math.max(storedBars, merged.length));
      setDroppedBarCount(dropped);

      if (!hadRealData || prev.length === 0) {
        candlesRef.current = merged;
        versionRef.current += 1;
        setBatch({
          kind: 'reset',
          preserveView: false,
          candles: merged,
          symbol,
          timeframe,
          mode: 'LIVE',
          version: versionRef.current,
        });
        return;
      }

      const prevLast = prev[prev.length - 1];
      const nextLast = merged[merged.length - 1];
      // Patch starting from the second-to-last bar so bar-close final ticks are never missed on rollover
      const patchFromIndex = Math.max(0, prev.length - 2);
      const patchFromTime = prev[patchFromIndex].time;
      const canPatch =
        wasLive &&
        merged.length >= prev.length - 1 &&
        incoming[0].time <= prevLast.time &&
        nextLast.time >= prevLast.time;

      if (canPatch) {
        const tailUpdates = merged.filter((c) => c.time >= patchFromTime);
        const prevTail = prev.slice(patchFromIndex);
        const changed =
          tailUpdates.length !== prevTail.length ||
          tailUpdates.some((bar, idx) => !prevTail[idx] || !areCandlesEqual(bar, prevTail[idx]));

        candlesRef.current = merged;
        if (changed) {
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

      candlesRef.current = merged;
      versionRef.current += 1;
      setBatch({
        kind: 'reset',
        preserveView: true,
        candles: merged,
        symbol,
        timeframe,
        mode: 'LIVE',
        version: versionRef.current,
      });
    };

    const poll = async (isInitialProbe: boolean) => {
      if (cancelled || inFlight) return;
      inFlight = true;

      const controller = new AbortController();
      activeController = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

      try {
        // Require BOTH /api/health (MT5 healthy) and /api/market (validated real candles) before reporting LIVE
        const [, marketResult] = await Promise.all([
          fetchHealth(controller.signal),
          fetchMarket(symbol, timeframe, controller.signal, DEFAULT_MARKET_LIMIT),
        ]);

        // Guard against backend returning mismatched symbol/timeframe data
        if (marketResult.symbol && marketResult.symbol.toUpperCase() !== symbol) {
          throw new Error(`Backend returned ${marketResult.symbol} instead of ${symbol}`);
        }
        if (marketResult.timeframe && marketResult.timeframe.toUpperCase() !== timeframe) {
          throw new Error(`Backend returned ${marketResult.timeframe} instead of ${timeframe}`);
        }

        if (!cancelled) {
          applyLiveCandles(
            marketResult.candles,
            marketResult.storedBarsReturned,
            marketResult.droppedCount
          );
        }
      } catch (err) {
        if (!cancelled) {
          const reason = classifyRequestError(err);
          // Never fabricate simulated data when real MT5 data fails; preserve last real bars frozen if any
          modeRef.current = 'DISCONNECTED';
          setMode('DISCONNECTED');
          setConnectionError(reason);
        }
      } finally {
        window.clearTimeout(timeoutId);
        inFlight = false;
        if (activeController === controller) {
          activeController = null;
        }
        if (!cancelled && isInitialProbe) {
          setIsChecking(false);
        }
      }
    };

    void poll(true);

    const intervalId = window.setInterval(() => {
      void poll(false);
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      if (activeController) {
        activeController.abort();
      }
    };
  }, [symbol, timeframe, useSimulatedPreview, reconnectVersion]);

  return {
    mode,
    isChecking,
    isLoadingOlder,
    hasMoreOlder,
    hasRealData,
    connectionError,
    lastUpdatedAt,
    droppedBarCount,
    latestCandle,
    storedBarsReturned,
    batch,
    loadOlderHistory,
  };
}
