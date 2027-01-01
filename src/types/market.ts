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

export const TIMEFRAMES = [
  'M3',
  'M5',
  'M10',
  'M15',
  'M30',
  'M45',
  'H1',
  'H2',
  'H3',
  'H4',
  'D1',
  'W1',
  'MN1',
  'MN3',
  'MN6',
  'Y1',
] as const;

export type Timeframe = (typeof TIMEFRAMES)[number];

export const TIMEFRAME_GROUPS: readonly (readonly Timeframe[])[] = [
  ['M3', 'M5', 'M10', 'M15', 'M30', 'M45'],
  ['H1', 'H2', 'H3', 'H4'],
  ['D1', 'W1'],
  ['MN1', 'MN3', 'MN6', 'Y1'],
];

export type ConnectionMode = 'CONNECTING' | 'LIVE' | 'DISCONNECTED' | 'SIMULATED';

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
  M3: 3 * 60,
  M5: 5 * 60,
  M10: 10 * 60,
  M15: 15 * 60,
  M30: 30 * 60,
  M45: 45 * 60,
  H1: 60 * 60,
  H2: 2 * 60 * 60,
  H3: 3 * 60 * 60,
  H4: 4 * 60 * 60,
  D1: 24 * 60 * 60,
  W1: 7 * 24 * 60 * 60,
  MN1: 30 * 24 * 60 * 60,
  MN3: 90 * 24 * 60 * 60,
  MN6: 180 * 24 * 60 * 60,
  Y1: 365 * 24 * 60 * 60,
};
