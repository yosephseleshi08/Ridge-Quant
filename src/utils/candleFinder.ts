import { Candle, SymbolCode, Timeframe } from '../types/market';

export type CandleDirection = 'BULLISH' | 'BEARISH' | 'DOJI';

export interface CandleFoundResponse {
  found: true;
  symbol: SymbolCode;
  timeframe: Timeframe;
  timestamp: number;
  source?: 'history/older' | 'market';
  direction: CandleDirection;
  candle: Candle;
}

export interface CandleNotFoundResponse {
  found: false;
  error: string;
  message: string;
  symbol: SymbolCode;
  timeframe: Timeframe;
  timestamp: number;
}

export type CandleSearchResult = CandleFoundResponse | CandleNotFoundResponse;

export function classifyCandleDirection(open: number, close: number): CandleDirection {
  if (close > open) return 'BULLISH';
  if (close < open) return 'BEARISH';
  return 'DOJI';
}

/**
 * Parses a date (YYYY-MM-DD) and opening time (HH:MM or HH:MM:SS) strictly as
 * MT5 broker/server wall-clock time without applying browser local timezone offsets.
 */
export function parseBrokerDateTimeToUnix(
  dateStr: string,
  timeStr: string
): { timestamp: number } | { error: string } {
  const cleanDate = dateStr.trim();
  const cleanTime = timeStr.trim();

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleanDate);
  if (!dateMatch) {
    return { error: 'Enter a valid date (YYYY-MM-DD).' };
  }

  const year = Number.parseInt(dateMatch[1], 10);
  const month = Number.parseInt(dateMatch[2], 10);
  const day = Number.parseInt(dateMatch[3], 10);

  if (year < 1970 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) {
    return { error: 'Date is out of valid range.' };
  }

  const timeMatch = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(cleanTime);
  if (!timeMatch) {
    return { error: 'Enter a valid opening time (HH:MM or HH:MM:SS).' };
  }

  const hour = Number.parseInt(timeMatch[1], 10);
  const minute = Number.parseInt(timeMatch[2], 10);
  const second = timeMatch[3] ? Number.parseInt(timeMatch[3], 10) : 0;

  if (hour > 23 || minute > 59 || second > 59) {
    return { error: 'Opening time must be between 00:00:00 and 23:59:59.' };
  }

  const ms = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(ms);

  // Reject impossible calendar dates such as 2026-02-30
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return { error: 'Invalid calendar date.' };
  }

  const timestamp = Math.floor(ms / 1000);
  if (timestamp <= 0) {
    return { error: 'Timestamp must be after 1970-01-01 00:00:00.' };
  }

  return { timestamp };
}

/**
 * Formats an MT5 broker/server unix epoch (in seconds) back to exact YYYY-MM-DD and HH:MM:SS
 * without browser local timezone conversion.
 */
export function formatBrokerTimestamp(unixSeconds: number): { date: string; time: string } {
  const d = new Date(unixSeconds * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  return { date, time };
}

export function getDefaultBrokerDate(): string {
  return formatBrokerTimestamp(Math.floor(Date.now() / 1000)).date;
}
