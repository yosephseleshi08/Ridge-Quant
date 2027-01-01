import { SymbolCode, Timeframe } from '../types/market';
import { NormalizedMarketResponse, normalizeMarketResponse } from './marketSimulator';

export const DEFAULT_API_BASE_URL = 'http://localhost:8000';
export const API_BASE_URL_STORAGE_KEY = 'ridge_quant_api_base_url';
export const DEFAULT_MARKET_LIMIT = 3000;
export const DEFAULT_OLDER_HISTORY_LIMIT = 500;

export interface NormalizeUrlResult {
  baseUrl: string;
  normalizedInput: string;
  isDefault: boolean;
  error?: string;
}

/**
 * Normalizes a user-supplied backend API base URL:
 * - trims whitespace
 * - strips trailing slashes
 * - allows empty string (falls back to DEFAULT_API_BASE_URL)
 * - requires http:// or https:// for non-empty values
 */
export function normalizeApiBaseUrl(raw: string): NormalizeUrlResult {
  const trimmed = raw.trim().replace(/\/+$/, '');

  if (!trimmed) {
    return {
      baseUrl: DEFAULT_API_BASE_URL,
      normalizedInput: '',
      isDefault: true,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      baseUrl: DEFAULT_API_BASE_URL,
      normalizedInput: trimmed,
      isDefault: true,
      error: 'Enter a valid http(s) URL',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      baseUrl: DEFAULT_API_BASE_URL,
      normalizedInput: trimmed,
      isDefault: true,
      error: 'URL must start with https:// or http://',
    };
  }

  // Strip trailing slashes from origin + pathname (dropping accidental query/hash)
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const normalized = `${parsed.origin}${cleanPath}`;

  return {
    baseUrl: normalized,
    normalizedInput: normalized,
    isDefault: normalized === DEFAULT_API_BASE_URL,
  };
}

export function loadStoredApiBaseUrl(): string {
  try {
    const raw = window.localStorage.getItem(API_BASE_URL_STORAGE_KEY) ?? '';
    const result = normalizeApiBaseUrl(raw);
    if (result.error) {
      return '';
    }
    return result.normalizedInput;
  } catch {
    return '';
  }
}

export function saveStoredApiBaseUrl(raw: string): NormalizeUrlResult {
  const result = normalizeApiBaseUrl(raw);
  if (result.error) {
    return result;
  }

  try {
    if (!result.normalizedInput) {
      window.localStorage.removeItem(API_BASE_URL_STORAGE_KEY);
    } else {
      window.localStorage.setItem(API_BASE_URL_STORAGE_KEY, result.normalizedInput);
    }
  } catch {
    // Ignore storage quota/privacy restrictions
  }

  return result;
}

export function buildHealthUrl(baseUrl: string): string {
  const clean = baseUrl.replace(/\/+$/, '');
  return `${clean}/api/health`;
}

export function buildMarketUrl(
  baseUrl: string,
  symbol: SymbolCode,
  timeframe: Timeframe,
  limit: number = DEFAULT_MARKET_LIMIT
): string {
  const clean = baseUrl.replace(/\/+$/, '');
  return `${clean}/api/market?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}&limit=${encodeURIComponent(String(limit))}`;
}

export function buildOlderHistoryUrl(
  baseUrl: string,
  symbol: SymbolCode,
  timeframe: Timeframe,
  beforeUnixSeconds: number,
  limit: number = DEFAULT_OLDER_HISTORY_LIMIT
): string {
  const clean = baseUrl.replace(/\/+$/, '');
  return `${clean}/api/history/older?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}&before=${encodeURIComponent(String(Math.floor(beforeUnixSeconds)))}&limit=${encodeURIComponent(String(limit))}`;
}

function isLocalhostHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

export function classifyRequestError(error: unknown, baseUrl: string): string {
  if (error instanceof DOMException && error.name === 'AbortError') {
    return 'Request timeout';
  }
  if (error instanceof Error) {
    if (error.message.startsWith('HTTP ') || error.message.startsWith('Health ') || error.message.startsWith('Market ')) {
      return error.message;
    }
    if (error.message === 'Invalid candle payload') {
      return 'Empty or invalid candles';
    }
    if (error.name === 'TypeError') {
      try {
        const target = new URL(baseUrl);
        if (
          typeof window !== 'undefined' &&
          window.location.protocol === 'https:' &&
          target.protocol === 'http:' &&
          !isLocalhostHost(target.hostname)
        ) {
          return 'Blocked (HTTP on HTTPS page)';
        }
      } catch {
        // Fall through
      }
      return 'Unreachable or CORS blocked';
    }
    return error.message;
  }
  return 'Connection failed';
}

export async function fetchHealth(baseUrl: string, signal: AbortSignal): Promise<void> {
  const response = await fetch(buildHealthUrl(baseUrl), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Health HTTP ${response.status}`);
  }
}

export async function fetchMarket(
  baseUrl: string,
  symbol: SymbolCode,
  timeframe: Timeframe,
  signal: AbortSignal,
  limit: number = DEFAULT_MARKET_LIMIT
): Promise<NormalizedMarketResponse> {
  const response = await fetch(buildMarketUrl(baseUrl, symbol, timeframe, limit), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Market HTTP ${response.status}`);
  }

  const payload: unknown = await response.json();
  const normalized = normalizeMarketResponse(payload);
  if (!normalized) {
    throw new Error('Invalid candle payload');
  }

  return normalized;
}

export async function fetchOlderHistory(
  baseUrl: string,
  symbol: SymbolCode,
  timeframe: Timeframe,
  beforeUnixSeconds: number,
  signal?: AbortSignal,
  limit: number = DEFAULT_OLDER_HISTORY_LIMIT
): Promise<NormalizedMarketResponse> {
  const response = await fetch(
    buildOlderHistoryUrl(baseUrl, symbol, timeframe, beforeUnixSeconds, limit),
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
      cache: 'no-store',
    }
  );

  if (!response.ok) {
    throw new Error(`History HTTP ${response.status}`);
  }

  const payload: unknown = await response.json();
  const normalized = normalizeMarketResponse(payload);
  if (!normalized) {
    throw new Error('Invalid candle payload');
  }

  return normalized;
}
