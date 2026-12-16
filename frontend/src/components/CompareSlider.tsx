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
        className="relative aspect-square w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-950 select-none"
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
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]"
          style={{ left: `${position}%` }}
        >
          <div className="absolute top-1/2 left-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-cyan-400 bg-slate-900/90 text-xs font-bold text-white shadow-md">
            ↔
          </div>
        </div>

        <span className="pointer-events-none absolute top-3 left-3 rounded-md bg-slate-900/80 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-xs">
          Original
        </span>
        <span className="pointer-events-none absolute top-3 right-3 rounded-md bg-teal-700/90 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-xs">
          CLAHE
        </span>
      </div>

      <div className="flex items-center gap-3">
        <span className="text-xs font-medium text-slate-600">CLAHE</span>
        <input
          type="range"
          min={0}
          max={100}
          value={position}
          onChange={(e) => setPosition(Number(e.target.value))}
          aria-label="شريط المقارنة بين الصورة الأصلية والصورة المحسنة بتقنية CLAHE"
          className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-teal-600 focus:outline-none focus:ring-2 focus:ring-cyan-500"
        />
        <span className="text-xs font-medium text-slate-600">الأصلية</span>
      </div>
    </div>
  );
}
