export const SYMBOLS = [
  'EURUSD',
  'GBPUSD',
  'USDJPY',
  'XAUUSD',
  'AUDUSD',
  'USDCAD',
  'GBPJPY',
] as const;

export type SymbolCode = (typeof SYMBOLS)[number];

export const TIMEFRAMES = ['M5', 'M15', 'H1', 'H4'] as const;

export type Timeframe = (typeof TIMEFRAMES)[number];

export type ConnectionMode = 'LIVE' | 'SIMULATED';

export interface Candle {
  time: number; // unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface SymbolSpec {
  basePrice: number;
  precision: number;
  minMove: number;
  baseVolatility: number; // volatility scale per M5 bar
}

export const SYMBOL_SPECS: Record<SymbolCode, SymbolSpec> = {
  EURUSD: { basePrice: 1.08425, precision: 5, minMove: 0.00001, baseVolatility: 0.00048 },
  GBPUSD: { basePrice: 1.26840, precision: 5, minMove: 0.00001, baseVolatility: 0.00062 },
  USDJPY: { basePrice: 154.682, precision: 3, minMove: 0.001, baseVolatility: 0.072 },
  XAUUSD: { basePrice: 2648.40, precision: 2, minMove: 0.01, baseVolatility: 2.35 },
  AUDUSD: { basePrice: 0.65480, precision: 5, minMove: 0.00001, baseVolatility: 0.00042 },
  USDCAD: { basePrice: 1.39120, precision: 5, minMove: 0.00001, baseVolatility: 0.00045 },
  GBPJPY: { basePrice: 196.185, precision: 3, minMove: 0.001, baseVolatility: 0.115 },
};

export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  M5: 5 * 60,
  M15: 15 * 60,
  H1: 60 * 60,
  H4: 4 * 60 * 60,
};
