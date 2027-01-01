import {
  Candle,
  SYMBOL_SPECS,
  SymbolCode,
  TIMEFRAME_SECONDS,
  Timeframe,
} from '../types/market';

const HISTORY_BAR_COUNT = 220;

function roundToPrecision(value: number, precision: number): number {
  const factor = Math.pow(10, precision);
  return Math.round(value * factor) / factor;
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createRng(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function boxMuller(rng: () => number): number {
  const u1 = Math.max(rng(), 1e-7);
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function alignTimestamp(unixSeconds: number, timeframe: Timeframe): number {
  const step = TIMEFRAME_SECONDS[timeframe];
  return Math.floor(unixSeconds / step) * step;
}

/**
 * Generates a realistic series of OHLC candles aligned to the timeframe grid.
 */
export function generateSimulatedHistory(
  symbol: SymbolCode,
  timeframe: Timeframe,
  nowUnixSeconds: number = Math.floor(Date.now() / 1000)
): Candle[] {
  const spec = SYMBOL_SPECS[symbol];
  const step = TIMEFRAME_SECONDS[timeframe];
  const tfScale = Math.min(Math.sqrt(step / TIMEFRAME_SECONDS.M5), 14);
  const vol = spec.baseVolatility * tfScale;
  const rng = createRng(hashSeed(`${symbol}:${timeframe}:${Math.floor(nowUnixSeconds / 3600)}`));

  const currentBucket = alignTimestamp(nowUnixSeconds, timeframe);
  // Keep yearly simulated timestamps valid and realistic in JS/lightweight-charts
  const maxBars = timeframe === 'Y1' ? 50 : timeframe === 'MN6' ? 80 : timeframe === 'MN3' ? 120 : HISTORY_BAR_COUNT;
  const startBucket = Math.max(0, currentBucket - (maxBars - 1) * step);

  const candles: Candle[] = [];
  let price = spec.basePrice * (1 + (rng() - 0.5) * 0.008);
  let regimeDrift = 0;

  for (let i = 0; i < maxBars; i += 1) {
    // Gently shift market trend regime every ~18-30 bars
    if (i % 20 === 0) {
      regimeDrift = (rng() - 0.5) * vol * 0.45;
    }

    // Mild mean reversion toward base price so simulated pairs stay realistic
    const pullStrength = tfScale > 8 ? 0.025 : 0.008;
    const pull = (spec.basePrice - price) * pullStrength;
    const volatilityCluster = 0.65 + rng() * 0.9;
    const open = roundToPrecision(price, spec.precision);
    const bodyMove = boxMuller(rng) * vol * volatilityCluster + regimeDrift + pull;
    const rawClose = Math.max(spec.minMove * 10, open + bodyMove);
    const close = roundToPrecision(rawClose, spec.precision);

    const upperWick = Math.abs(boxMuller(rng)) * vol * 0.45 * volatilityCluster;
    const lowerWick = Math.abs(boxMuller(rng)) * vol * 0.45 * volatilityCluster;

    const high = roundToPrecision(Math.max(open, close) + upperWick, spec.precision);
    const low = roundToPrecision(
      Math.max(spec.minMove * 10, Math.min(open, close) - lowerWick),
      spec.precision
    );

    candles.push({
      time: startBucket + i * step,
      open,
      high,
      low,
      close,
    });

    price = close;
  }

  return candles;
}

/**
 * Advances the simulated candlestick series by one 1-second tick.
 * Updates the active candle in place or opens a new candle when the bucket rolls over.
 */
export function advanceSimulatedCandle(
  previousCandles: Candle[],
  symbol: SymbolCode,
  timeframe: Timeframe,
  nowUnixSeconds: number = Math.floor(Date.now() / 1000)
): Candle[] {
  if (previousCandles.length === 0) {
    return generateSimulatedHistory(symbol, timeframe, nowUnixSeconds);
  }

  const spec = SYMBOL_SPECS[symbol];
  const step = TIMEFRAME_SECONDS[timeframe];
  const currentBucket = alignTimestamp(nowUnixSeconds, timeframe);
  const last = previousCandles[previousCandles.length - 1];
  const tickVol = spec.baseVolatility * 0.14;

  // Mild random tick with slight reversion toward base price
  const pull = (spec.basePrice - last.close) * 0.0012;
  const delta = (Math.random() - 0.5) * 2 * tickVol + pull;
  const nextClose = roundToPrecision(
    Math.max(spec.minMove * 10, last.close + delta),
    spec.precision
  );

  if (currentBucket > last.time) {
    const newBar: Candle = {
      time: currentBucket,
      open: last.close,
      high: Math.max(last.close, nextClose),
      low: Math.min(last.close, nextClose),
      close: nextClose,
    };
    const next = [...previousCandles, newBar];
    return next.length > HISTORY_BAR_COUNT + 60 ? next.slice(next.length - (HISTORY_BAR_COUNT + 60)) : next;
  }

  const updatedBar: Candle = {
    time: last.time,
    open: last.open,
    high: roundToPrecision(Math.max(last.high, nextClose), spec.precision),
    low: roundToPrecision(Math.min(last.low, nextClose), spec.precision),
    close: nextClose,
  };

  return [...previousCandles.slice(0, -1), updatedBar];
}

export interface NormalizedMarketResponse {
  candles: Candle[];
  storedBarsReturned: number;
}

/**
 * Validates, sorts ascending by timestamp, and deduplicates candle payloads from the live API.
 */
export function normalizeMarketResponse(raw: unknown): NormalizedMarketResponse | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const candidateList = Array.isArray((raw as { candles?: unknown }).candles)
    ? (raw as { candles: unknown[] }).candles
    : Array.isArray(raw)
      ? raw
      : null;

  if (!candidateList || candidateList.length === 0) {
    return null;
  }

  const byTime = new Map<number, Candle>();

  for (const item of candidateList) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const rawTime = Number(record.time);
    const open = Number(record.open);
    const high = Number(record.high);
    const low = Number(record.low);
    const close = Number(record.close);

    if (
      !Number.isFinite(rawTime) ||
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close)
    ) {
      continue;
    }

    // Accept unix seconds directly (and normalize milliseconds defensively)
    const time = rawTime > 1e12 ? Math.floor(rawTime / 1000) : Math.floor(rawTime);

    byTime.set(time, {
      time,
      open,
      high: Math.max(high, open, close),
      low: Math.min(low, open, close),
      close,
    });
  }

  if (byTime.size === 0) {
    return null;
  }

  const candles = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
  const rawStored = (raw as { stored_bars_returned?: unknown }).stored_bars_returned;
  const parsedStored = Number(rawStored);
  const storedBarsReturned =
    Number.isFinite(parsedStored) && parsedStored >= 0
      ? Math.floor(parsedStored)
      : candles.length;

  return { candles, storedBarsReturned };
}

export function formatPrice(price: number, symbol: SymbolCode): string {
  return price.toFixed(SYMBOL_SPECS[symbol].precision);
}
