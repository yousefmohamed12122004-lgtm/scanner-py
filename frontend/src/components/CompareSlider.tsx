import { useState } from 'react';

interface CompareSliderProps {
  originalUrl: string;
  enhancedUrl: string;
}

export function CompareSlider({ originalUrl, enhancedUrl }: CompareSliderProps) {
  const [position, setPosition] = useState<number>(50);

  return (
    <div className="space-y-3">
      <div
        dir="ltr"
        className="relative aspect-square w-full overflow-hidden rounded-xl border border-slate-700/80 bg-[#060D18] select-none"
      >
        <img
          src={enhancedUrl}
          alt="الصورة المحسنة بتقنية CLAHE"
          className="h-full w-full object-contain"
        />

        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          <img
            src={originalUrl}
            alt="صورة الأشعة الأصلية"
            className="h-full w-full object-contain"
          />
        </div>

        <div
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.9)]"
          style={{ left: `${position}%` }}
        >
          <div className="absolute top-1/2 left-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-cyan-300 bg-slate-900/95 text-xs font-bold text-white shadow-lg">
            ↔
          </div>
        </div>

        <span className="pointer-events-none absolute top-3 left-3 rounded-md bg-slate-900/85 px-2.5 py-1 text-[11px] font-semibold text-slate-100 ring-1 ring-white/15 backdrop-blur-xs">
          Original
        </span>
        <span className="pointer-events-none absolute top-3 right-3 rounded-md bg-teal-600/90 px-2.5 py-1 text-[11px] font-semibold text-white ring-1 ring-teal-300/30 backdrop-blur-xs">
          CLAHE
        </span>
      </div>

      <div className="flex items-center gap-3 rounded-lg bg-slate-900/80 px-3 py-2 ring-1 ring-slate-800">
        <span className="text-xs font-semibold text-teal-300">CLAHE</span>
        <input
          type="range"
          min={0}
          max={100}
          value={position}
          onChange={(e) => setPosition(Number(e.target.value))}
          aria-label="شريط المقارنة بين الصورة الأصلية والصورة المحسنة بتقنية CLAHE"
          className="h-2.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-700 accent-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        />
        <span className="text-xs font-semibold text-slate-300">الأصلية</span>
      </div>
    </div>
  );
}
