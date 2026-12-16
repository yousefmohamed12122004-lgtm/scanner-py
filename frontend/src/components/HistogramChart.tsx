interface HistogramChartProps {
  bins: number[];
}

export function HistogramChart({ bins }: HistogramChartProps) {
  if (!bins.length) return null;

  const maxVal = Math.max(...bins, 1);
  const width = 512;
  const height = 160;
  const barWidth = width / bins.length;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h4 className="text-sm font-bold text-slate-900">
          توزيع شدة الإضاءة (Intensity Histogram)
        </h4>
        <span className="font-mono-tech text-xs text-slate-500">0 — 255</span>
      </div>

      <div dir="ltr" className="w-full overflow-hidden rounded-lg bg-slate-950 p-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-40 w-full"
          role="img"
          aria-label="رسم بياني لتوزيع شدة الإضاءة في صورة الأشعة"
        >
          {bins.map((count, idx) => {
            const barHeight = (count / maxVal) * (height - 8);
            return (
              <rect
                key={idx}
                x={idx * barWidth}
                y={height - barHeight}
                width={Math.max(barWidth, 1.5)}
                height={barHeight}
                fill="#14b8a6"
                opacity={0.88}
              />
            );
          })}
        </svg>
        <div className="mt-1.5 flex justify-between text-[11px] text-slate-400 font-mono-tech">
          <span>0 (داكن)</span>
          <span>128 (متوسط)</span>
          <span>255 (ساطع)</span>
        </div>
      </div>
    </div>
  );
}
