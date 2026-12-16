interface HistogramChartProps {
  bins: number[];
}

export function HistogramChart({ bins }: HistogramChartProps) {
  if (!bins.length) return null;

  const maxVal = Math.max(...bins, 1);
  const width = 512;
  const height = 150;
  const barWidth = width / bins.length;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-slate-900">
            توزيع شدة الإضاءة (Intensity Histogram)
          </h4>
          <p className="text-xs text-slate-500">توزيع مستويات الرمادي من 0 (داكن) إلى 255 (ساطع)</p>
        </div>
        <span className="font-mono-tech rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
          256 Bins
        </span>
      </div>

      <div dir="ltr" className="w-full overflow-hidden rounded-xl bg-[#060D18] p-3 ring-1 ring-slate-800">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-36 w-full sm:h-40"
          role="img"
          aria-label="رسم بياني لتوزيع شدة الإضاءة في صورة الأشعة"
        >
          <defs>
            <linearGradient id="histGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#0d9488" stopOpacity="0.6" />
            </linearGradient>
          </defs>
          {bins.map((count, idx) => {
            const barHeight = (count / maxVal) * (height - 8);
            return (
              <rect
                key={idx}
                x={idx * barWidth}
                y={height - barHeight}
                width={Math.max(barWidth, 1.6)}
                height={barHeight}
                fill="url(#histGrad)"
              />
            );
          })}
        </svg>
        <div className="mt-2 flex justify-between text-[11px] text-slate-400 font-mono-tech">
          <span>0 (Shadow)</span>
          <span>128 (Midtone)</span>
          <span>255 (Highlight)</span>
        </div>
      </div>
    </div>
  );
}
