import { useEffect, useRef, useState } from 'react';
import {
  CandlestickData,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  IChartApi,
  ISeriesApi,
  ISeriesMarkersPluginApi,
  LogicalRange,
  Time,
  UTCTimestamp,
  createChart,
  createSeriesMarkers,
} from 'lightweight-charts';
import { MarketUpdateBatch } from '../hooks/useMarketFeed';
import { Candle, ConnectionMode, SYMBOL_SPECS, SymbolCode, Timeframe } from '../types/market';
import { CandleDirection, formatBrokerTimestamp } from '../utils/candleFinder';
import { formatPrice } from '../utils/marketSimulator';

export interface HighlightedCandleTarget {
  symbol: SymbolCode;
  timeframe: Timeframe;
  candle: Candle;
  direction: CandleDirection;
  nonce: number;
}

const HIGHER_TIMEFRAMES = new Set<Timeframe>(['D1', 'W1', 'MN1', 'MN3', 'MN6', 'Y1']);

interface CandlestickChartProps {
  symbol: SymbolCode;
  timeframe: Timeframe;
  mode: ConnectionMode;
  batch: MarketUpdateBatch | null;
  latestCandle: Candle | null;
  barCount: number;
  isLoadingOlder: boolean;
  droppedBarCount: number;
  highlightedCandle: HighlightedCandleTarget | null;
  onClearHighlight: () => void;
  onLoadOlderHistory: () => void;
}

const INITIAL_VISIBLE_BARS = 95;
const RIGHT_OFFSET_BARS = 8;
const LOAD_OLDER_THRESHOLD_BARS = 20;

function toChartCandle(candle: Candle): CandlestickData<UTCTimestamp> {
  return {
    time: candle.time as UTCTimestamp,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
  };
}

export function CandlestickChart({
  symbol,
  timeframe,
  mode,
  batch,
  latestCandle,
  barCount,
  isLoadingOlder,
  droppedBarCount,
  highlightedCandle,
  onClearHighlight,
  onLoadOlderHistory,
}: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const loadedCandlesRef = useRef<Candle[]>([]);
  const lastNavigatedNonceRef = useRef<number>(-1);
  const hoveredRef = useRef<boolean>(false);
  const modeRef = useRef<ConnectionMode>(mode);
  const onLoadOlderRef = useRef(onLoadOlderHistory);

  const [hoveredCandle, setHoveredCandle] = useState<Candle | null>(null);
  const [highlightNotLoaded, setHighlightNotLoaded] = useState<boolean>(false);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    onLoadOlderRef.current = onLoadOlderHistory;
  }, [onLoadOlderHistory]);

  // Initialize chart instance once and keep it resized cleanly via ResizeObserver
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const spec = SYMBOL_SPECS[symbol];

    const chart = createChart(container, {
      width: container.clientWidth,
      height: container.clientHeight,
      layout: {
        background: { type: ColorType.Solid, color: '#080c14' },
        textColor: '#94a3b8',
        fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: 'rgba(148, 163, 184, 0.06)' },
        horzLines: { color: 'rgba(148, 163, 184, 0.06)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: 'rgba(148, 163, 184, 0.35)',
          width: 1,
          style: 2,
          labelBackgroundColor: '#1e293b',
          labelVisible: true,
        },
        horzLine: {
          color: 'rgba(148, 163, 184, 0.35)',
          width: 1,
          style: 2,
          labelBackgroundColor: '#1e293b',
          labelVisible: true,
        },
      },
      rightPriceScale: {
        borderColor: 'rgba(51, 65, 85, 0.55)',
        scaleMargins: {
          top: 0.1,
          bottom: 0.1,
        },
      },
      timeScale: {
        borderColor: 'rgba(51, 65, 85, 0.55)',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: RIGHT_OFFSET_BARS,
        barSpacing: 8,
        minBarSpacing: 2,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
    });

    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#10b981',
      downColor: '#ef4444',
      borderUpColor: '#10b981',
      borderDownColor: '#ef4444',
      wickUpColor: '#10b981',
      wickDownColor: '#ef4444',
      priceFormat: {
        type: 'price',
        precision: spec.precision,
        minMove: spec.minMove,
      },
    });

    chartRef.current = chart;
    seriesRef.current = series;
    markersRef.current = createSeriesMarkers<Time>(series, []);

    const handleCrosshairMove = (param: Parameters<Parameters<IChartApi['subscribeCrosshairMove']>[0]>[0]) => {
      if (!param.point || !param.time || param.point.x < 0 || param.point.y < 0) {
        if (hoveredRef.current) {
          hoveredRef.current = false;
          setHoveredCandle(null);
        }
        return;
      }

      const data = param.seriesData.get(series) as CandlestickData<UTCTimestamp> | undefined;
      if (data && typeof data.open === 'number') {
        hoveredRef.current = true;
        setHoveredCandle({
          time: Number(data.time),
          open: data.open,
          high: data.high,
          low: data.low,
          close: data.close,
        });
      }
    };

    const handleVisibleLogicalRangeChange = (range: LogicalRange | null) => {
      if (!range || modeRef.current !== 'LIVE') return;
      if (range.from < LOAD_OLDER_THRESHOLD_BARS) {
        onLoadOlderRef.current();
      }
    };

    chart.subscribeCrosshairMove(handleCrosshairMove);
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleVisibleLogicalRangeChange);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.resize(Math.floor(width), Math.floor(height));
        }
      }
    });

    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleVisibleLogicalRangeChange);
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
      markersRef.current?.detach();
      markersRef.current = null;
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
    // Mount chart instance exactly once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update price precision immediately when symbol changes
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    const spec = SYMBOL_SPECS[symbol];
    series.applyOptions({
      priceFormat: {
        type: 'price',
        precision: spec.precision,
        minMove: spec.minMove,
      },
    });
    hoveredRef.current = false;
    setHoveredCandle(null);
  }, [symbol]);

  // Apply candle batches without resetting user zoom or scroll position on updates
  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series || !batch) return;

    const spec = SYMBOL_SPECS[batch.symbol];
    series.applyOptions({
      priceFormat: {
        type: 'price',
        precision: spec.precision,
        minMove: spec.minMove,
      },
    });
    chart.timeScale().applyOptions({
      timeVisible: !HIGHER_TIMEFRAMES.has(batch.timeframe),
    });

    if (batch.kind === 'clear') {
      loadedCandlesRef.current = [];
      series.setData([]);
      hoveredRef.current = false;
      setHoveredCandle(null);
      return;
    }

    if (batch.kind === 'prepend') {
      loadedCandlesRef.current = batch.candles;
      const savedRange = chart.timeScale().getVisibleLogicalRange();
      series.setData(batch.candles.map(toChartCandle));
      if (savedRange) {
        chart.timeScale().setVisibleLogicalRange({
          from: savedRange.from + batch.addedCount,
          to: savedRange.to + batch.addedCount,
        });
      }
      return;
    }

    if (batch.kind === 'reset') {
      loadedCandlesRef.current = batch.candles;
      const savedRange = batch.preserveView
        ? chart.timeScale().getVisibleLogicalRange()
        : null;

      series.setData(batch.candles.map(toChartCandle));

      if (savedRange) {
        chart.timeScale().setVisibleLogicalRange(savedRange);
      } else {
        const total = batch.candles.length;
        const from = Math.max(0, total - INITIAL_VISIBLE_BARS);
        chart.timeScale().setVisibleLogicalRange({
          from,
          to: total - 1 + RIGHT_OFFSET_BARS,
        });
      }
      return;
    }

    // Track tail updates locally so Candle Finder jumps always find newly opened bars
    const existing = loadedCandlesRef.current.slice();
    for (const candle of batch.updates) {
      series.update(toChartCandle(candle));
      const idx = existing.findIndex((c) => c.time === candle.time);
      if (idx >= 0) {
        existing[idx] = candle;
      } else {
        existing.push(candle);
      }
    }
    loadedCandlesRef.current = existing;
  }, [batch]);

  // Apply visual marker and navigate to highlighted Candle Finder target when loaded on the chart
  useEffect(() => {
    const markersPlugin = markersRef.current;
    const chart = chartRef.current;
    if (!markersPlugin || !chart) return;

    if (
      !highlightedCandle ||
      highlightedCandle.symbol !== symbol ||
      highlightedCandle.timeframe !== timeframe
    ) {
      markersPlugin.setMarkers([]);
      setHighlightNotLoaded(false);
      return;
    }

    const targetTime = highlightedCandle.candle.time;
    const targetIndex = loadedCandlesRef.current.findIndex((c) => c.time === targetTime);

    if (targetIndex === -1) {
      markersPlugin.setMarkers([]);
      setHighlightNotLoaded(loadedCandlesRef.current.length > 0);
      return;
    }

    setHighlightNotLoaded(false);
    markersPlugin.setMarkers([
      {
        time: targetTime as UTCTimestamp,
        position: 'aboveBar',
        shape: 'arrowDown',
        color: '#f59e0b',
        text: highlightedCandle.direction,
        size: 1.5,
      },
    ]);

    if (lastNavigatedNonceRef.current !== highlightedCandle.nonce) {
      lastNavigatedNonceRef.current = highlightedCandle.nonce;
      const total = loadedCandlesRef.current.length;
      const halfWindow = 32;
      const from = Math.max(0, targetIndex - halfWindow);
      const to = Math.min(total - 1 + RIGHT_OFFSET_BARS, targetIndex + halfWindow);
      chart.timeScale().setVisibleLogicalRange({ from, to });
    }
  }, [highlightedCandle, symbol, timeframe, batch]);

  const activeCandle = hoveredCandle ?? latestCandle;
  const isBullish = activeCandle ? activeCandle.close >= activeCandle.open : true;

  return (
    <main className="relative flex-1 min-h-0 w-full bg-[#080c14] overflow-hidden">
      {/* Subtle floating OHLC readout inside top-left of chart canvas */}
      {activeCandle && (
        <div
          className="pointer-events-none absolute top-3 left-4 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-400 select-none"
          aria-live="off"
        >
          <span className="text-slate-300 font-medium">{symbol}</span>
          <span>
            O{' '}
            <span className={isBullish ? 'text-[#10b981]' : 'text-[#ef4444]'}>
              {formatPrice(activeCandle.open, symbol)}
            </span>
          </span>
          <span>
            H{' '}
            <span className={isBullish ? 'text-[#10b981]' : 'text-[#ef4444]'}>
              {formatPrice(activeCandle.high, symbol)}
            </span>
          </span>
          <span>
            L{' '}
            <span className={isBullish ? 'text-[#10b981]' : 'text-[#ef4444]'}>
              {formatPrice(activeCandle.low, symbol)}
            </span>
          </span>
          <span>
            C{' '}
            <span className={isBullish ? 'text-[#10b981]' : 'text-[#ef4444]'}>
              {formatPrice(activeCandle.close, symbol)}
            </span>
          </span>
          {barCount > 0 && (
            <>
              <span className="text-slate-700" aria-hidden="true">·</span>
              <span className="text-slate-500">
                {barCount.toLocaleString()} bars
              </span>
            </>
          )}
          {mode === 'SIMULATED' && (
            <>
              <span className="text-slate-700" aria-hidden="true">·</span>
              <span className="text-amber-400">simulated</span>
            </>
          )}
          {droppedBarCount > 0 && mode === 'LIVE' && (
            <>
              <span className="text-slate-700" aria-hidden="true">·</span>
              <span className="text-amber-400/90">
                {droppedBarCount} invalid skipped
              </span>
            </>
          )}
          {isLoadingOlder && (
            <>
              <span className="text-slate-700" aria-hidden="true">·</span>
              <span className="text-slate-400">loading history…</span>
            </>
          )}
        </div>
      )}

      {/* Compact indicator when a Candle Finder result is highlighted */}
      {highlightedCandle &&
        highlightedCandle.symbol === symbol &&
        highlightedCandle.timeframe === timeframe && (
          <div className="absolute top-3 right-16 sm:right-20 z-10 flex items-center gap-2 bg-[#0f172a]/95 border border-amber-500/40 rounded-md px-2.5 py-1 text-[11px] font-mono text-amber-300">
            <span>
              {(() => {
                const ts = formatBrokerTimestamp(highlightedCandle.candle.time);
                return highlightNotLoaded
                  ? `Found ${ts.date} ${ts.time} (scroll left to load)`
                  : `Candle: ${ts.date} ${ts.time} (${highlightedCandle.direction})`;
              })()}
            </span>
            <button
              type="button"
              onClick={onClearHighlight}
              aria-label="Clear highlighted candle"
              className="text-slate-400 hover:text-slate-100 underline underline-offset-2 cursor-pointer"
            >
              Clear
            </button>
          </div>
        )}

      {/* Full-bleed lightweight-charts canvas container */}
      <div ref={containerRef} className="w-full h-full" />
    </main>
  );
}
