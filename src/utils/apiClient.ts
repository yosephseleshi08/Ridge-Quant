import { SymbolCode, Timeframe } from '../types/market';
import {
  NormalizedHealthResponse,
  NormalizedMarketResponse,
  normalizeHealthResponse,
  normalizeMarketResponse,
} from './marketSimulator';

export const DEFAULT_MARKET_LIMIT = 3000;
export const DEFAULT_OLDER_HISTORY_LIMIT = 500;

export function buildHealthUrl(): string {
  return '/api/health';
}

export function buildMarketUrl(
  symbol: SymbolCode,
  timeframe: Timeframe,
  limit: number = DEFAULT_MARKET_LIMIT
): string {
  return `/api/market?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}&limit=${encodeURIComponent(String(limit))}`;
}

export function buildOlderHistoryUrl(
  symbol: SymbolCode,
  timeframe: Timeframe,
  beforeUnixSeconds: number,
  limit: number = DEFAULT_OLDER_HISTORY_LIMIT
): string {
  return `/api/history/older?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}&before=${encodeURIComponent(String(Math.floor(beforeUnixSeconds)))}&limit=${encodeURIComponent(String(limit))}`;
}

async function readErrorMessage(response: Response, prefix: string): Promise<string> {
  try {
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const payload = (await response.json()) as Record<string, unknown>;
      const candidate = payload.error ?? payload.detail ?? payload.message;
      if (typeof candidate === 'string' && candidate.trim()) {
        return candidate.trim().slice(0, 180);
      }
    }
  } catch {
    // Fall through to generic status message
  }
  return `${prefix} HTTP ${response.status}`;
}

export function classifyRequestError(error: unknown): string {
  if (error instanceof DOMException && error.name === 'AbortError') {
    return 'Request timed out waiting for server proxy';
  }
  if (error instanceof Error) {
    if (error.name === 'TypeError') {
      return 'Unable to reach Ridge Quant server proxy';
    }
    if (error.message.trim()) {
      return error.message.trim();
    }
  }
  return 'Connection failed';
}

export async function fetchHealth(signal: AbortSignal): Promise<NormalizedHealthResponse> {
  const response = await fetch(buildHealthUrl(), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Health'));
  }

  const payload: unknown = await response.json();
  const normalized = normalizeHealthResponse(payload);
  if (!normalized.ok) {
    throw new Error(normalized.reason ?? 'Backend health check failed');
  }
  return normalized;
}

export async function fetchMarket(
  symbol: SymbolCode,
  timeframe: Timeframe,
  signal: AbortSignal,
  limit: number = DEFAULT_MARKET_LIMIT
): Promise<NormalizedMarketResponse> {
  const response = await fetch(buildMarketUrl(symbol, timeframe, limit), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Market'));
  }

  const payload: unknown = await response.json();
  const normalized = normalizeMarketResponse(payload);
  if (!normalized) {
    throw new Error('No valid MT5 candles returned for this pair/timeframe');
  }

  return normalized;
}

export async function fetchOlderHistory(
  symbol: SymbolCode,
  timeframe: Timeframe,
  beforeUnixSeconds: number,
  signal?: AbortSignal,
  limit: number = DEFAULT_OLDER_HISTORY_LIMIT
): Promise<NormalizedMarketResponse> {
  const response = await fetch(
    buildOlderHistoryUrl(symbol, timeframe, beforeUnixSeconds, limit),
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
      cache: 'no-store',
    }
  );

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'History'));
  }

  const payload: unknown = await response.json();
  const normalized = normalizeMarketResponse(payload, { allowEmpty: true });
  if (!normalized) {
    throw new Error('Invalid historical candle response');
  }

  return normalized;
}

export function buildCandleUrl(
  symbol: SymbolCode,
  timeframe: Timeframe,
  timestampUnixSeconds: number
): string {
  return `/api/candle?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}&timestamp=${encodeURIComponent(String(Math.floor(timestampUnixSeconds)))}`;
}

export async function fetchExactCandle(
  symbol: SymbolCode,
  timeframe: Timeframe,
  timestampUnixSeconds: number,
  signal?: AbortSignal
): Promise<import('./candleFinder').CandleSearchResult> {
  const { classifyCandleDirection } = await import('./candleFinder');
  const response = await fetch(buildCandleUrl(symbol, timeframe, timestampUnixSeconds), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
    cache: 'no-store',
  });

  if (response.status === 404) {
    let message =
      'No matching historical candle was found for the selected symbol, timeframe, date, and time.';
    try {
      const payload = (await response.json()) as Record<string, unknown>;
      if (typeof payload.message === 'string' && payload.message.trim()) {
        message = payload.message.trim();
      }
    } catch {
      // Keep default explanation
    }
    return {
      found: false,
      error: 'CANDLE NOT FOUND',
      message,
      symbol,
      timeframe,
      timestamp: Math.floor(timestampUnixSeconds),
    };
  }

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Candle search'));
  }

  const payload = (await response.json()) as Record<string, unknown>;
  if (payload.found === false) {
    return {
      found: false,
      error: 'CANDLE NOT FOUND',
      message:
        typeof payload.message === 'string' && payload.message.trim()
          ? payload.message.trim()
          : 'No matching historical candle was found for the selected symbol, timeframe, date, and time.',
      symbol,
      timeframe,
      timestamp: Math.floor(timestampUnixSeconds),
    };
  }

  const rawCandle = payload.candle as Record<string, unknown> | undefined;
  if (!rawCandle) {
    throw new Error('Backend returned an invalid candle search response');
  }

  const time = Number(rawCandle.time);
  const open = Number(rawCandle.open);
  const high = Number(rawCandle.high);
  const low = Number(rawCandle.low);
  const close = Number(rawCandle.close);
  const eps = 1e-12;

  if (
    !Number.isFinite(time) ||
    time !== Math.floor(timestampUnixSeconds) ||
    !Number.isFinite(open) ||
    !Number.isFinite(high) ||
    !Number.isFinite(low) ||
    !Number.isFinite(close) ||
    open <= 0 ||
    high <= 0 ||
    low <= 0 ||
    close <= 0 ||
    high + eps < low ||
    high + eps < Math.max(open, close) ||
    low - eps > Math.min(open, close)
  ) {
    throw new Error('Backend returned invalid OHLC data for the requested candle');
  }

  const source =
    payload.source === 'history/older' || payload.source === 'market'
      ? payload.source
      : undefined;

  return {
    found: true,
    symbol,
    timeframe,
    timestamp: time,
    source,
    direction: classifyCandleDirection(open, close),
    candle: { time, open, high, low, close },
  };
}
