import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileImage,
  Info,
  Layers,
  Loader2,
  Printer,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UploadCloud,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { type ChangeEvent, type DragEvent, useEffect, useRef, useState } from 'react';
import { CompareSlider } from './components/CompareSlider';
import { HistogramChart } from './components/HistogramChart';
import type { AnalyzeResponse, HealthResponse, PathologyScoreItem, UiError } from './types';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '');
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

const DEFAULT_PIPELINE_STEPS = [
  'التحقق من الملف والصيغة',
  'معالجة OpenCV وتصحيح EXIF',
  'بوابة الفحص الأولي للصورة (OpenCV Gate)',
  'بوابة التحقق التشريحي (TorchXRayVision PSPNet)',
  'نموذج DenseNet-121 لاستخراج 18 مؤشراً',
  'توليد الشرح العربي الحتمي',
];

function isSupportedFile(file: File): boolean {
  if (ALLOWED_MIME_TYPES.has(file.type)) return true;
  const lowerName = file.name.toLowerCase();
  return ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
}

function bandBadgeClass(band: string): string {
  if (band === 'elevated') return 'bg-amber-100 text-amber-900 ring-1 ring-amber-300';
  if (band === 'moderate') return 'bg-cyan-100 text-cyan-900 ring-1 ring-cyan-300';
  return 'bg-slate-100 text-slate-700 ring-1 ring-slate-200';
}

function bandBarClass(band: string): string {
  if (band === 'elevated') return 'bg-amber-500';
  if (band === 'moderate') return 'bg-cyan-600';
  return 'bg-teal-600';
}

function PathologyCard({ item }: { item: PathologyScoreItem }) {
  const pct = Math.round(item.score * 100);
  return (
    <div
      className={`rounded-xl border p-4 transition ${
        item.pneumonia_related
          ? 'border-cyan-200 bg-cyan-50/40'
          : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h5 className="text-sm font-bold text-slate-900">{item.arabic_name}</h5>
            {item.pneumonia_related && (
              <span className="rounded-md bg-cyan-100 px-2 py-0.5 text-[11px] font-bold text-cyan-900">
                مؤشر مرتبط بالالتهاب الرئوي
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {item.arabic_description}
          </p>
        </div>

        <div className="text-left">
          <span className="block text-[11px] font-medium text-slate-500">درجة فحص أولي</span>
          <span className="font-mono-tech text-lg font-extrabold text-slate-900">{pct}%</span>
        </div>
      </div>

      <div className="mt-3 space-y-1.5">
        <div
          className="h-2 w-full overflow-hidden rounded-full bg-slate-200"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${item.arabic_name}: درجة فحص أولي ${pct}%`}
        >
          <div
            className={`h-full rounded-full transition-all duration-500 ${bandBarClass(item.band)}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className={`rounded-full px-2.5 py-0.5 font-semibold ${bandBadgeClass(item.band)}`}>
            {item.band_label}
          </span>
          <span className="font-mono-tech text-slate-400">{item.key}</span>
        </div>
      </div>
    </div>
  );
}

export function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSlowBackend, setIsSlowBackend] = useState(false);
  const [error, setError] = useState<UiError | null>(null);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [showAllPathologies, setShowAllPathologies] = useState(false);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthOffline, setHealthOffline] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`${API_URL}/health`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Health check failed');
        return (await res.json()) as HealthResponse;
      })
      .then((data) => {
        if (active) {
          setHealth(data);
          setHealthOffline(false);
        }
      })
      .catch(() => {
        if (active) {
          setHealth(null);
          setHealthOffline(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleFileSelection = (file: File | undefined) => {
    if (!file) return;

    if (!isSupportedFile(file)) {
      setError({
        kind: 'invalid_file',
        message: 'صيغة الملف غير مدعومة. يرجى اختيار صورة بصيغة JPG أو JPEG أو PNG أو WEBP فقط.',
      });
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setError({
        kind: 'invalid_file',
        message: 'حجم الصورة يتجاوز الحد الأقصى المسموح به (10 ميجابايت).',
      });
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    const nextUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl(nextUrl);
    setResult(null);
    setError(null);
    setShowAllPathologies(false);
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    handleFileSelection(event.target.files?.[0]);
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    handleFileSelection(event.dataTransfer.files?.[0]);
  };

  const handleRemoveFile = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    setResult(null);
    setError(null);
    setShowAllPathologies(false);
  };

  const handleAnalyze = async () => {
    if (!selectedFile) {
      setError({
        kind: 'invalid_file',
        message: 'يرجى اختيار صورة أشعة سينية للصدر أولاً قبل بدء التحليل.',
      });
      return;
    }

    setIsAnalyzing(true);
    setIsSlowBackend(false);
    setError(null);

    const slowTimer = window.setTimeout(() => {
      setIsSlowBackend(true);
    }, 4000);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      const response = await fetch(`${API_URL}/analyze`, {
        method: 'POST',
        body: formData,
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        const detail =
          payload && typeof payload.detail === 'string'
            ? payload.detail
            : 'تعذر تحليل الصورة على الخادم.';

        if (response.status === 503) {
          setError({
            kind: 'model_unavailable',
            message: `نماذج TorchXRayVision غير جاهزة على الخادم حالياً: ${detail}`,
          });
        } else if (response.status === 400 || response.status === 413) {
          setError({
            kind: 'invalid_file',
            message: detail,
          });
        } else {
          setError({
            kind: 'server_error',
            message: detail,
          });
        }
        return;
      }

      setResult(payload as AnalyzeResponse);
      setHealthOffline(false);
    } catch {
      setHealthOffline(true);
      setError({
        kind: 'backend_unavailable',
        message:
          'تعذر الاتصال بالخادم الخلفي (Backend). تأكد من تشغيل FastAPI على المنفذ الصحيح أو انتظر انتهاء الإقلاع البارد.',
      });
    } finally {
      window.clearTimeout(slowTimer);
      setIsAnalyzing(false);
      setIsSlowBackend(false);
    }
  };

  const modelsReady = Boolean(
    health?.pathology_model_loaded && health?.segmentation_model_loaded
  );
  const topScores = result?.pathology_scores.slice(0, 5) ?? [];
  const remainingScores = result?.pathology_scores.slice(5) ?? [];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200/80 bg-[#0B192C]/95 text-white backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400 ring-1 ring-cyan-400/30">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight sm:text-lg">
                نظام فحص الأشعة السينية للصدر
              </h1>
              <p className="font-mono-tech text-xs text-slate-300">
                Chest X-Ray Screening • TorchXRayVision + OpenCV
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            {healthOffline ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-3 py-1 font-medium text-rose-200 ring-1 ring-rose-400/30">
                <WifiOff className="h-3.5 w-3.5" />
                الخادم غير متصل
              </span>
            ) : health ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-500/15 px-3 py-1 font-medium text-teal-200 ring-1 ring-teal-400/30">
                  <span className="h-2 w-2 rounded-full bg-teal-400" />
                  FastAPI متصل
                </span>
                {health.mock_mode ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-3 py-1 font-semibold text-amber-200 ring-1 ring-amber-400/40">
                    وضع التجربة (Mock Mode)
                  </span>
                ) : health.models_loading ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/20 px-3 py-1 font-medium text-cyan-200 ring-1 ring-cyan-400/40">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    جاري تحميل النماذج...
                  </span>
                ) : modelsReady ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/20 px-3 py-1 font-medium text-cyan-200 ring-1 ring-cyan-400/40">
                    TorchXRayVision جاهز
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-3 py-1 font-medium text-rose-200 ring-1 ring-rose-400/40">
                    النماذج غير محملة
                  </span>
                )}
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-700/60 px-3 py-1 text-slate-300">
                جاري فحص الخادم...
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
        {/* Hero Section */}
        <section className="no-print relative overflow-hidden rounded-2xl bg-[#0B192C] p-6 text-white shadow-lg sm:p-10">
          <div className="absolute -top-24 -left-24 h-64 w-64 rounded-full bg-cyan-500/10 blur-3xl" />
          <div className="relative max-w-3xl space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full bg-cyan-500/15 px-3.5 py-1 text-xs font-semibold text-cyan-300 ring-1 ring-cyan-400/30">
              <Sparkles className="h-3.5 w-3.5" />
              مشروع وسائط متعددة تعليمي • OpenCV + TorchXRayVision (محلي على الخادم بدون مفاتيح API)
            </div>
            <h2 className="text-2xl font-extrabold leading-snug sm:text-4xl">
              فحص مبدئي لأشعة الصدر السينية بالرؤية الحاسوبية ومكتبة TorchXRayVision
            </h2>
            <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
              ارفع صورة أشعة سينية للصدر ليقوم الخادم بمعالجتها في الذاكرة عبر{' '}
              <span className="font-mono-tech text-cyan-300">Python &amp; OpenCV</span>، ثم التحقق من البنية التشريحية للصدر عبر{' '}
              <span className="font-mono-tech text-cyan-300">PSPNet</span>، واستخراج 18 درجة فحص أولي باستخدام{' '}
              <span className="font-mono-tech text-cyan-300">DenseNet-121</span> مع شرح عربي حتمي واضح.
            </p>
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5 text-xs text-amber-100 sm:text-sm">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <p>
                <strong>تنبيه طبي مهم:</strong> مكتبة <span className="font-mono-tech">TorchXRayVision</span> مخصّصة للأبحاث وتطوير البرمجيات فقط. هذا النظام أداة تعليمية للفحص المبدئي وليس جهازاً طبياً أو تشخيصاً نهائياً، ويجب دائماً مراجعة النتيجة من قِبل طبيب أو أخصائي أشعة.
              </p>
            </div>
          </div>
        </section>

        {/* Upload & Pipeline Section */}
        <section className="no-print grid gap-6 lg:grid-cols-12">
          {/* Upload Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">1. رفع صورة الأشعة السينية</h3>
                <p className="text-xs text-slate-500">
                  الصيغ المدعومة: JPG, JPEG, PNG, WEBP — الحد الأقصى 10 ميجابايت
                </p>
              </div>
              {selectedFile && (
                <span className="font-mono-tech rounded-md bg-slate-100 px-2.5 py-1 text-xs text-slate-700">
                  {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                </span>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={handleInputChange}
              className="hidden"
              aria-label="اختيار صورة أشعة سينية"
            />

            {!previewUrl ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors focus:outline-none focus:ring-2 focus:ring-cyan-500 ${
                  isDragging
                    ? 'border-cyan-500 bg-cyan-50/70'
                    : 'border-slate-300 bg-slate-50/60 hover:border-teal-500 hover:bg-teal-50/30'
                }`}
              >
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-teal-50 text-teal-600">
                  <UploadCloud className="h-7 w-7" />
                </div>
                <p className="text-sm font-bold text-slate-800">
                  اسحب صورة الأشعة وأفلتها هنا، أو انقر للاختيار من جهازك
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  تتم المعالجة في الذاكرة فقط ولا يتم حفظ الصور على الخادم أو في المتصفح
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
                  <img
                    src={previewUrl}
                    alt="معاينة صورة الأشعة المرفوعة"
                    className="mx-auto max-h-80 w-full object-contain"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <FileImage className="h-4 w-4 text-teal-600" />
                    <span className="font-mono-tech max-w-[200px] truncate">{selectedFile?.name}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isAnalyzing}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      تبديل الصورة
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveFile}
                      disabled={isAnalyzing}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 focus:outline-none focus:ring-2 focus:ring-rose-500 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      إزالة
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Error Alert */}
            {error && (
              <div
                role="alert"
                className="mt-4 flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                  <div className="space-y-1">
                    <p className="font-bold">
                      {error.kind === 'model_unavailable'
                        ? 'النماذج غير جاهزة على الخادم'
                        : error.kind === 'backend_unavailable'
                          ? 'الخادم الخلفي غير متاح'
                          : error.kind === 'invalid_file'
                            ? 'ملف غير صالح'
                            : 'حدث خطأ أثناء التحليل'}
                    </p>
                    <p className="text-xs leading-relaxed text-rose-800">{error.message}</p>
                  </div>
                </div>
                {selectedFile && error.kind !== 'invalid_file' && (
                  <div>
                    <button
                      type="button"
                      onClick={handleAnalyze}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      إعادة المحاولة
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Analyze Button */}
            <div className="mt-5">
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={isAnalyzing || !selectedFile}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-6 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-teal-700 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    جاري فحص الصورة وتحليلها محلياً...
                  </>
                ) : (
                  <>
                    <Activity className="h-5 w-5" />
                    بدء التحليل المبدئي للصورة
                  </>
                )}
              </button>

              {isAnalyzing && isSlowBackend && (
                <p className="mt-2.5 text-center text-xs text-amber-700">
                  يستغرق الخادم وقتاً أطول من المعتاد (تشغيل المعالج CPU أو الإقلاع البارد على Railway). يرجى الانتظار...
                </p>
              )}
            </div>
          </div>

          {/* Processing Pipeline Visualization */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5">
            <div className="mb-4 flex items-center gap-2">
              <Layers className="h-5 w-5 text-teal-600" />
              <h3 className="text-lg font-bold text-slate-900">2. مسار المعالجة (Pipeline)</h3>
            </div>
            <p className="mb-4 text-xs text-slate-500">
              يتم فحص الصورة بوابةً بعد بوابة على الخادم قبل استخراج درجات الفحص الأولي:
            </p>

            <ol className="space-y-2.5">
              {(result?.processing_steps || DEFAULT_PIPELINE_STEPS).map((step, index) => {
                const isDone = Boolean(result);
                return (
                  <li
                    key={step}
                    className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs transition ${
                      isDone
                        ? 'border-teal-200 bg-teal-50/60 text-slate-900'
                        : isAnalyzing
                          ? 'border-cyan-200 bg-cyan-50/40 text-slate-800'
                          : 'border-slate-200 bg-slate-50/50 text-slate-600'
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono-tech text-[11px] font-bold ${
                        isDone
                          ? 'bg-teal-600 text-white'
                          : isAnalyzing
                            ? 'bg-cyan-600 text-white'
                            : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {isDone ? '✓' : index + 1}
                    </span>
                    <span className="font-semibold">{step}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* Results Section */}
        {result && (
          <section className="space-y-6" aria-live="polite">
            {/* Mock Warning Banner */}
            {result.model_info?.mock && (
              <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-xs">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div className="text-sm">
                  <p className="font-bold">تنبيه: هذه النتيجة تجريبية (Mock / Demo Mode)</p>
                  <p className="text-xs text-amber-800">
                    تم توليد الدرجات لأغراض اختبار الواجهة فقط لأن <span className="font-mono-tech">MOCK_AI=true</span>. لتفعيل التحليل الحقيقي عبر TorchXRayVision، اضبط <span className="font-mono-tech">MOCK_AI=false</span>.
                  </p>
                </div>
              </div>
            )}

            {/* INVALID_IMAGE State */}
            {result.status === 'INVALID_IMAGE' ? (
              <div className="rounded-2xl border border-rose-300 bg-rose-50 p-6 shadow-xs">
                <div className="flex items-start gap-3">
                  <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-rose-600" />
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tech rounded-full bg-rose-200 px-3 py-0.5 text-xs font-bold text-rose-900">
                        INVALID_IMAGE
                      </span>
                      <h3 className="text-lg font-extrabold text-rose-950">
                        تم رفض الصورة قبل استخراج درجات الفحص
                      </h3>
                    </div>
                    <p className="text-sm leading-relaxed text-rose-900">
                      {result.rejection_reason ||
                        'لم تتطابق الصورة مع مواصفات صورة الأشعة السينية الأمامية للصدر.'}
                    </p>
                    <p className="text-xs text-rose-800">
                      ملاحظة: تساعد بوابة التحقق الحتمية والتشريحية على تقليل رفع الصور غير المناسبة، لكنها أداة مساعدة ولا تضمن رفض كل صورة غير طبية بنسبة 100%.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              /* COMPLETED State */
              <div className="space-y-6">
                <div className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-100 px-3.5 py-1 text-xs font-bold text-teal-900 ring-1 ring-teal-300">
                          <CheckCircle2 className="h-4 w-4 text-teal-700" />
                          <span className="font-mono-tech">COMPLETED</span>
                        </span>
                        <span className="font-mono-tech rounded-md bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
                          {result.model_info.pathology_model} ({result.model_info.source})
                        </span>
                      </div>

                      <h3 className="text-xl font-extrabold text-slate-900">
                        نتائج الفحص الأولي (18 مؤشراً من TorchXRayVision)
                      </h3>
                      {result.summary && (
                        <p className="max-w-3xl text-sm leading-relaxed text-slate-700">
                          {result.summary}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="no-print inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                    >
                      <Printer className="h-4 w-4" />
                      طباعة / تحميل التقرير
                    </button>
                  </div>

                  {/* Pneumonia-Related Highlighted Signals */}
                  {result.pneumonia_related_scores.length > 0 && (
                    <div className="mt-5 rounded-xl border border-cyan-200 bg-cyan-50/50 p-4">
                      <h4 className="mb-3 text-sm font-bold text-slate-900">
                        المؤشرات المرتبطة بالالتهاب الرئوي (لا تعني تأكيد الإصابة)
                      </h4>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {result.pneumonia_related_scores.map((item) => (
                          <div
                            key={item.key}
                            className="rounded-lg border border-cyan-200/80 bg-white p-3"
                          >
                            <span className="block text-xs font-bold text-slate-900">
                              {item.arabic_name}
                            </span>
                            <span className="mt-1 block text-[11px] text-slate-500">
                              درجة فحص أولي
                            </span>
                            <span className="font-mono-tech text-lg font-extrabold text-teal-700">
                              {Math.round(item.score * 100)}%
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Top 5 Scores */}
                  <div className="mt-6 space-y-3">
                    <h4 className="text-sm font-bold text-slate-900">
                      أعلى المؤشرات المسجلة (درجات فحص أولي مستقلة)
                    </h4>
                    <div className="grid gap-3 md:grid-cols-2">
                      {topScores.map((item) => (
                        <PathologyCard key={item.key} item={item} />
                      ))}
                    </div>
                  </div>

                  {/* Remaining Scores Toggle */}
                  {remainingScores.length > 0 && (
                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={() => setShowAllPathologies((prev) => !prev)}
                        className="no-print inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                      >
                        {showAllPathologies ? (
                          <>
                            <ChevronUp className="h-4 w-4" />
                            إخفاء بقية المؤشرات ({remainingScores.length})
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-4 w-4" />
                            عرض جميع المؤشرات الـ 18 ({remainingScores.length} إضافية)
                          </>
                        )}
                      </button>

                      {showAllPathologies && (
                        <div className="mt-3 grid gap-3 md:grid-cols-2">
                          {remainingScores.map((item) => (
                            <PathologyCard key={item.key} item={item} />
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Limitations & Radiologist Recommendation */}
                  <div className="mt-6 grid gap-3 md:grid-cols-2">
                    {result.limitations && (
                      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-slate-800">
                        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                        <p>
                          <strong>حدود النظام:</strong> {result.limitations}
                        </p>
                      </div>
                    )}
                    {result.recommendation && (
                      <div className="flex items-start gap-2.5 rounded-xl border border-cyan-200 bg-cyan-50/70 p-3.5 text-xs text-slate-800">
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-700" />
                        <p>
                          <strong>التوصية الطبية:</strong> {result.recommendation}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Visual Outputs: Slider + Images (shown for both COMPLETED and INVALID_IMAGE when available) */}
            {result.original_image && result.enhanced_image && result.edge_image && (
              <div className="grid gap-6 lg:grid-cols-3">
                <div className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                  <div className="mb-3 flex items-center gap-2">
                    <SlidersHorizontal className="h-4 w-4 text-teal-600" />
                    <h4 className="text-sm font-bold text-slate-900">
                      مقارنة قبل وبعد التحسين (CLAHE)
                    </h4>
                  </div>
                  <CompareSlider
                    originalUrl={result.original_image}
                    enhancedUrl={result.enhanced_image}
                  />
                </div>

                <div className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                  <h4 className="mb-3 text-sm font-bold text-slate-900">
                    الصورة المحسنة بتقنية CLAHE
                  </h4>
                  <div className="aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
                    <img
                      src={result.enhanced_image}
                      alt="صورة الأشعة بعد تحسين التباين CLAHE"
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <p className="mt-2.5 text-xs text-slate-500">
                    تُعرض هذه الصورة لتوضيح التباين المحلي فقط ولا تُرسل إلى نموذج DenseNet.
                  </p>
                </div>

                <div className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                  <h4 className="mb-3 text-sm font-bold text-slate-900">
                    كشف الحواف (Canny Edge Detection)
                  </h4>
                  <div className="aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
                    <img
                      src={result.edge_image}
                      alt="حواف صورة الأشعة باستخدام Canny"
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <p className="mt-2.5 text-xs text-slate-500">
                    عرض تعليمي للحدود البنيوية فقط ولا يُرسل إلى نموذج الذكاء الاصطناعي.
                  </p>
                </div>
              </div>
            )}

            {/* Histogram & Metrics */}
            {result.histogram?.length > 0 && result.metrics && (
              <div className="print-break-inside-avoid grid gap-6 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <HistogramChart bins={result.histogram} />
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-5">
                  <h4 className="mb-3 text-sm font-bold text-slate-900">
                    مقاييس الصورة الرقمية (Image Metrics)
                  </h4>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg bg-slate-50 p-3">
                      <span className="block text-xs text-slate-500">الأبعاد (Width × Height)</span>
                      <span className="font-mono-tech mt-1 block text-base font-bold text-slate-900">
                        {result.metrics.width} × {result.metrics.height}
                      </span>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3">
                      <span className="block text-xs text-slate-500">متوسط السطوع (Mean)</span>
                      <span className="font-mono-tech mt-1 block text-base font-bold text-slate-900">
                        {result.metrics.mean_brightness}
                      </span>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3">
                      <span className="block text-xs text-slate-500">الانحراف المعياري (Std Dev)</span>
                      <span className="font-mono-tech mt-1 block text-base font-bold text-slate-900">
                        {result.metrics.std_deviation}
                      </span>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3">
                      <span className="block text-xs text-slate-500">معامل التباين (Contrast)</span>
                      <span className="font-mono-tech mt-1 block text-base font-bold text-slate-900">
                        {result.metrics.contrast}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Educational Section */}
        <section className="no-print rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="mb-6 flex items-center gap-2.5">
            <Cpu className="h-5 w-5 text-teal-600" />
            <h3 className="text-lg font-bold text-slate-900">
              كيف يعمل النظام؟ (الجانب التعليمي للوسائط المتعددة)
            </h3>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
              <h4 className="font-mono-tech text-sm font-bold text-[#0B192C]">OpenCV Gate</h4>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                فحص حتمي أولي للأبعاد، نسبة العرض إلى الارتفاع، التشبع اللوني، ونسبة التدرج الرمادي لرفض لقطات الشاشة والصور الملونة والصور الفارغة.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
              <h4 className="font-mono-tech text-sm font-bold text-[#0B192C]">
                PSPNet Anatomy Gate
              </h4>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                نموذج تجزئة تشريحية من <span className="font-mono-tech">TorchXRayVision</span> يتحقق من وجود الرئة اليمنى والرئة اليسرى والقلب بموضع ومساحة منطقيين قبل التشغيل.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
              <h4 className="font-mono-tech text-sm font-bold text-[#0B192C]">
                DenseNet-121 (res224-all)
              </h4>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                نموذج بحثي مدرب مسبقاً يعمل محلياً على المعالج (<span className="font-mono-tech">CPU</span>) بعد تطبيع الصورة إلى <span className="font-mono-tech">[-1024, 1024]</span> وإخراج 18 درجة فحص أولي.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
              <h4 className="font-mono-tech text-sm font-bold text-[#0B192C]">CLAHE &amp; Canny</h4>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                معالجات وسائط متعددة للعرض التعليمي وإبراز التفاصيل والحواف، دون إدخالها إلى نموذج التصنيف الطبي.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 sm:col-span-2">
              <h4 className="font-mono-tech text-sm font-bold text-[#0B192C]">
                Deterministic Arabic Templates
              </h4>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                يتم توليد جميع التسميات والملخصات العربية حتمياً داخل الخادم الخلفي بناءً على الدرجات الرقمية الصادرة عن <span className="font-mono-tech">TorchXRayVision</span> فقط، بدون أي نماذج لغوية خارجية أو مفاتيح API.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="mt-12 border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
        <div className="mx-auto max-w-6xl px-4">
          <p className="font-semibold text-slate-700">
            مشروع جامعي لمادة الوسائط المتعددة — نظام فحص الأشعة السينية للصدر (TorchXRayVision)
          </p>
          <p className="mt-1">
            هذا النظام مخصص للأغراض التعليمية والبحثية فقط ولا يمثل جهازاً طبياً أو تشخيصاً نهائياً. استشر الطبيب أو أخصائي الأشعة دائماً.
          </p>
        </div>
      </footer>
    </div>
  );
}

export default App;
