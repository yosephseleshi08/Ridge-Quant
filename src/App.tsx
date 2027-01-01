import { useState } from 'react';
import { CandlestickChart } from './components/CandlestickChart';
import { TopBar } from './components/TopBar';
import { useMarketFeed } from './hooks/useMarketFeed';
import { SymbolCode, Timeframe } from './types/market';

export default function App() {
  const [symbol, setSymbol] = useState<SymbolCode>('EURUSD');
  const [timeframe, setTimeframe] = useState<Timeframe>('M15');
  const { mode, latestCandle, storedBarsReturned, batch } = useMarketFeed(symbol, timeframe);

  return (
    <div className="h-dvh w-screen overflow-hidden flex flex-col bg-[#080c14] text-slate-100">
      <TopBar
        symbol={symbol}
        timeframe={timeframe}
        mode={mode}
        onSymbolChange={setSymbol}
        onTimeframeChange={setTimeframe}
      />
      <CandlestickChart
        symbol={symbol}
        batch={batch}
        latestCandle={latestCandle}
        barCount={storedBarsReturned}
      />
    </div>
  );
}
