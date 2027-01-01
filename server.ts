import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number.parseInt(process.env.PORT ?? '3000', 10) || 3000;
const HEALTH_TIMEOUT_MS = 5000;
const MARKET_TIMEOUT_MS = 6000;
const HISTORY_TIMEOUT_MS = 10000;

const ALLOWED_SYMBOLS = new Set([
  'EURUSD',
  'GBPUSD',
  'USDJPY',
  'XAUUSD',
  'AUDUSD',
  'USDCAD',
  'GBPJPY',
]);

const ALLOWED_TIMEFRAMES = new Set([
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
]);

interface ProxyConfig {
  backendBaseUrl: string;
  apiKey: string;
}

function resolveProxyConfig(): { config: ProxyConfig } | { error: string; status: number } {
  const rawBackendUrl = (process.env.RIDGE_QUANT_BACKEND_URL ?? '').trim();
  const apiKey = (process.env.RIDGE_QUANT_API_KEY ?? '').trim();

  if (!rawBackendUrl) {
    return {
      status: 503,
      error: 'Proxy not configured: set RIDGE_QUANT_BACKEND_URL on the server.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawBackendUrl);
  } catch {
    return {
      status: 500,
      error: 'Invalid RIDGE_QUANT_BACKEND_URL configuration on the server.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      status: 500,
      error: 'RIDGE_QUANT_BACKEND_URL must use http:// or https://.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      status: 500,
      error: 'RIDGE_QUANT_BACKEND_URL must not contain embedded credentials.',
    };
  }

  if (!apiKey) {
    return {
      status: 503,
      error: 'Proxy not configured: set RIDGE_QUANT_API_KEY on the server.',
    };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return {
    config: {
      backendBaseUrl: `${parsed.origin}${cleanPath}`,
      apiKey,
    },
  };
}

function extractSafeErrorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    const candidate = record.detail ?? record.error ?? record.message;
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim().slice(0, 180);
    }
  }
  return fallback;
}

function parsePositiveInt(
  raw: unknown,
  defaultValue: number,
  min: number,
  max: number
): number | null {
  if (raw === undefined || raw === null || raw === '') {
    return defaultValue;
  }
  const str = String(raw).trim();
  if (!/^\d+$/.test(str)) {
    return null;
  }
  const num = Number.parseInt(str, 10);
  if (!Number.isSafeInteger(num) || num < min || num > max) {
    return null;
  }
  return num;
}

async function forwardToBackend(
  res: Response,
  targetUrl: string,
  apiKey: string,
  timeoutMs: number
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-API-Key': apiKey,
      },
      signal: controller.signal,
    });

    const contentType = upstream.headers.get('content-type') ?? '';
    const isJson = contentType.includes('application/json');
    const bodyText = await upstream.text();

    let parsed: unknown = null;
    if (isJson && bodyText) {
      try {
        parsed = JSON.parse(bodyText);
      } catch {
        res.status(502).json({
          error: 'Backend returned malformed JSON.',
        });
        return;
      }
    }

    if (!upstream.ok) {
      if (upstream.status === 401 || upstream.status === 403) {
        res.status(upstream.status).json({
          error: 'Backend rejected X-API-Key. Verify RIDGE_QUANT_API_KEY matches ridge_quant.py.',
        });
        return;
      }
      const message = extractSafeErrorMessage(
        parsed,
        `Backend returned HTTP ${upstream.status}.`
      );
      res.status(upstream.status).json({ error: message });
      return;
    }

    if (!isJson || parsed === null) {
      res.status(502).json({
        error: 'Backend returned a non-JSON response.',
      });
      return;
    }

    res.status(200).json(parsed);
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      res.status(504).json({
        error: 'Timed out waiting for the FastAPI / MT5 backend.',
      });
      return;
    }

    const cause =
      err instanceof Error && 'cause' in err && err.cause && typeof err.cause === 'object'
        ? (err.cause as { code?: string }).code
        : undefined;

    if (cause === 'ECONNREFUSED') {
      res.status(502).json({
        error: 'Cannot reach FastAPI backend (connection refused). Ensure ridge_quant.py is running.',
      });
      return;
    }

    if (cause === 'ENOTFOUND' || cause === 'EAI_AGAIN') {
      res.status(502).json({
        error: 'Cannot resolve RIDGE_QUANT_BACKEND_URL host.',
      });
      return;
    }

    res.status(502).json({
      error: 'Unable to reach FastAPI / MT5 backend.',
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const resolved = resolveProxyConfig();
    if ('error' in resolved) {
      res.status(resolved.status).json({
        error: resolved.error,
        configured: false,
      });
      return;
    }

    const targetUrl = `${resolved.config.backendBaseUrl}/api/health`;
    await forwardToBackend(res, targetUrl, resolved.config.apiKey, HEALTH_TIMEOUT_MS);
  });

  app.get('/api/market', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const resolved = resolveProxyConfig();
    if ('error' in resolved) {
      res.status(resolved.status).json({
        error: resolved.error,
        configured: false,
      });
      return;
    }

    const symbol = typeof req.query.symbol === 'string' ? req.query.symbol.trim().toUpperCase() : '';
    const timeframe = typeof req.query.timeframe === 'string' ? req.query.timeframe.trim().toUpperCase() : '';
    const limit = parsePositiveInt(req.query.limit, 3000, 1, 5000);

    if (!ALLOWED_SYMBOLS.has(symbol)) {
      res.status(400).json({ error: 'Unsupported symbol.' });
      return;
    }
    if (!ALLOWED_TIMEFRAMES.has(timeframe)) {
      res.status(400).json({ error: 'Unsupported timeframe.' });
      return;
    }
    if (limit === null) {
      res.status(400).json({ error: 'Invalid limit parameter (must be 1..5000).' });
      return;
    }

    const params = new URLSearchParams({
      symbol,
      timeframe,
      limit: String(limit),
    });
    const targetUrl = `${resolved.config.backendBaseUrl}/api/market?${params.toString()}`;
    await forwardToBackend(res, targetUrl, resolved.config.apiKey, MARKET_TIMEOUT_MS);
  });

  app.get('/api/history/older', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const resolved = resolveProxyConfig();
    if ('error' in resolved) {
      res.status(resolved.status).json({
        error: resolved.error,
        configured: false,
      });
      return;
    }

    const symbol = typeof req.query.symbol === 'string' ? req.query.symbol.trim().toUpperCase() : '';
    const timeframe = typeof req.query.timeframe === 'string' ? req.query.timeframe.trim().toUpperCase() : '';
    const before = parsePositiveInt(req.query.before, -1, 1, 4102444800);
    const limit = parsePositiveInt(req.query.limit, 500, 1, 5000);

    if (!ALLOWED_SYMBOLS.has(symbol)) {
      res.status(400).json({ error: 'Unsupported symbol.' });
      return;
    }
    if (!ALLOWED_TIMEFRAMES.has(timeframe)) {
      res.status(400).json({ error: 'Unsupported timeframe.' });
      return;
    }
    if (before === null || before <= 0) {
      res.status(400).json({ error: 'Invalid before timestamp parameter.' });
      return;
    }
    if (limit === null) {
      res.status(400).json({ error: 'Invalid limit parameter (must be 1..5000).' });
      return;
    }

    const params = new URLSearchParams({
      symbol,
      timeframe,
      before: String(before),
      limit: String(limit),
    });
    const targetUrl = `${resolved.config.backendBaseUrl}/api/history/older?${params.toString()}`;
    await forwardToBackend(res, targetUrl, resolved.config.apiKey, HISTORY_TIMEOUT_MS);
  });

  // Never let unknown /api routes fall through to index.html
  app.use('/api', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ error: 'API route not found.' });
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      app.get('*', (_req: Request, res: Response) => {
        res.status(503).send('Application build missing. Run npm run build first.');
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    const hasUrl = Boolean((process.env.RIDGE_QUANT_BACKEND_URL ?? '').trim());
    const hasKey = Boolean((process.env.RIDGE_QUANT_API_KEY ?? '').trim());
    console.log(
      `Ridge Quant server listening on http://localhost:${PORT} (proxy backend URL: ${hasUrl ? 'configured' : 'unset'}, API key: ${hasKey ? 'configured' : 'unset'})`
    );
  });
}

void startServer();
