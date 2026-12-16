import {
  Activity,
  AlertTriangle,
  CheckCircle2,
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
} from 'lucide-react';
import { type ChangeEvent, type DragEvent, useEffect, useRef, useState } from 'react';
import { CompareSlider } from './components/CompareSlider';
import { HistogramChart } from './components/HistogramChart';
import type { AnalyzeResponse, HealthResponse, UiError } from './types';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '');
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

const PIPELINE_STEPS_AR: Record<string, string> = {
  'Image validation': 'التحقق من صحة الصورة',
  'EXIF orientation correction': 'تصحيح اتجاه EXIF وحذف البيانات الوصفية',
  'RGB conversion': 'التحويل إلى نظام ألوان RGB',
  'Resize to 640x640': 'تغيير الأبعاد إلى 640×640 للنموذج',
  'CLAHE contrast enhancement': 'تحسين التباين بتقنية CLAHE',
  'Canny edge detection': 'استخراج الحواف بخوارزمية Canny',
  'Roboflow AI classification': 'التصنيف المبدئي عبر Roboflow AI',
};

const DEFAULT_PIPELINE_KEYS = Object.keys(PIPELINE_STEPS_AR);

function isSupportedFile(file: File): boolean {
  if (ALLOWED_MIME_TYPES.has(file.type)) return true;
  const lowerName = file.name.toLowerCase();
  return ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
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
            kind: 'missing_key',
            message: `مفتاح Roboflow API غير مضاف في الخادم (backend/.env). التفاصيل: ${detail}`,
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

  const confidencePercent = result ? Math.round(result.confidence * 100) : 0;
  const isPneumonia = result?.label === 'PNEUMONIA';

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
                Chest X-Ray Pneumonia Screening System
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
                  API متصل
                </span>
                {health.mock_mode ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-3 py-1 font-semibold text-amber-200 ring-1 ring-amber-400/40">
                    وضع التجربة (Mock Mode)
                  </span>
                ) : !health.roboflow_configured ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-3 py-1 font-medium text-amber-200 ring-1 ring-amber-400/40">
                    بانتظار مفتاح Roboflow
                  </span>
                ) : null}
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
              مشروع وسائط متعددة تعليمي • OpenCV + FastAPI + Roboflow
            </div>
            <h2 className="text-2xl font-extrabold leading-snug sm:text-4xl">
              فحص مبدئي لأشعة الصدر السينية بالرؤية الحاسوبية والذكاء الاصطناعي
            </h2>
            <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
              ارفع صورة أشعة سينية للصدر ليقوم الخادم بمعالجتها في الذاكرة باستخدام{' '}
              <span className="font-mono-tech text-cyan-300">Python &amp; OpenCV</span>{' '}
              (تصحيح الاتجاه، تحسين التباين <span className="font-mono-tech">CLAHE</span>، واستخراج الحواف{' '}
              <span className="font-mono-tech">Canny</span>)، ثم إرسالها إلى واجهة{' '}
              <span className="font-mono-tech text-cyan-300">Roboflow Serverless AI</span>{' '}
              لإعطاء نتيجة مبدئية (<span className="font-mono-tech">NORMAL</span> أو{' '}
              <span className="font-mono-tech">PNEUMONIA</span>) مع نسبة الثقة.
            </p>
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5 text-xs text-amber-100 sm:text-sm">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <p>
                <strong>تنبيه طبي مهم:</strong> هذا النظام أداة تعليمية للفحص المبدئي فقط ولا يُعد تشخيصاً طبياً نهائياً. يجب مراجعة أي نتيجة من قِبل طبيب مختص أو أخصائي أشعة.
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
                      {error.kind === 'missing_key'
                        ? 'مفتاح الذكاء الاصطناعي غير مضبوط'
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
                    جاري معالجة الصورة وتحليلها...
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
                  يستغرق الخادم وقتاً أطول من المعتاد (قد يكون الخادم في مرحلة الإقلاع البارد على Render). يرجى الانتظار...
                </p>
              )}
            </div>
          </div>

          {/* Processing Pipeline Visualization */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5">
            <div className="mb-4 flex items-center gap-2">
              <Layers className="h-5 w-5 text-teal-600" />
              <h3 className="text-lg font-bold text-slate-900">2. خطوات المعالجة (Pipeline)</h3>
            </div>
            <p className="mb-4 text-xs text-slate-500">
              تُنفَّذ جميع خطوات الرؤية الحاسوبية في الخادم قبل إرسال الصورة إلى النموذج الجاهز:
            </p>

            <ol className="space-y-2.5">
              {(result?.processing_steps || DEFAULT_PIPELINE_KEYS).map((step, index) => {
                const isDone = Boolean(result);
                return (
                  <li
                    key={step}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs transition ${
                      isDone
                        ? 'border-teal-200 bg-teal-50/60 text-slate-900'
                        : isAnalyzing
                          ? 'border-cyan-200 bg-cyan-50/40 text-slate-800'
                          : 'border-slate-200 bg-slate-50/50 text-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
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
                      <span className="font-semibold">
                        {PIPELINE_STEPS_AR[step] || step}
                      </span>
                    </div>
                    <span className="font-mono-tech hidden text-[11px] text-slate-400 sm:inline">
                      {step}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* Results Section */}
        {result && previewUrl && (
          <section className="space-y-6" aria-live="polite">
            {/* Mock Warning Banner */}
            {result.source === 'mock' && (
              <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-xs">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div className="text-sm">
                  <p className="font-bold">تنبيه: هذه النتيجة تجريبية (Mock / Demo Mode)</p>
                  <p className="text-xs text-amber-800">
                    تم توليد التصنيف محلياً لأغراض اختبار الواجهة فقط لأن <span className="font-mono-tech">MOCK_AI=true</span>. لتفعيل التحليل الحقيقي، أضف مفتاح <span className="font-mono-tech">ROBOFLOW_API_KEY</span> في <span className="font-mono-tech">backend/.env</span> واضبط <span className="font-mono-tech">MOCK_AI=false</span>.
                  </p>
                </div>
              </div>
            )}

            {/* Classification Summary Card */}
            <div className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-sm font-bold ${
                        isPneumonia
                          ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300'
                          : 'bg-emerald-100 text-emerald-900 ring-1 ring-emerald-300'
                      }`}
                    >
                      {isPneumonia ? (
                        <AlertTriangle className="h-4 w-4 text-amber-700" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                      )}
                      <span className="font-mono-tech">{result.label}</span>
                    </span>
                    <span className="font-mono-tech rounded-md bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
                      source: {result.source}
                    </span>
                  </div>

                  <h3 className="text-xl font-extrabold text-slate-900">
                    {isPneumonia
                      ? 'نتيجة مبدئية: اشتباه في التهاب رئوي (PNEUMONIA)'
                      : 'نتيجة مبدئية: صورة صدر طبيعية (NORMAL)'}
                  </h3>
                  <p className="max-w-2xl text-sm leading-relaxed text-slate-600">
                    {isPneumonia
                      ? 'أظهر النموذج مؤشرات بصرية قد تتوافق مع وجود التهاب رئوي في صورة الأشعة. هذه النتيجة استرشادية فقط وتستلزم مراجعة طبية عاجلة مع طبيب مختص.'
                      : 'لم يرصد النموذج مؤشرات واضحة للالتهاب الرئوي في هذه الصورة، ومع ذلك تبقى المراجعة السريرية من قِبل الطبيب ضرورية للتأكد التام.'}
                  </p>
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

              {/* Confidence & Probabilities */}
              <div className="mt-5 grid gap-6 md:grid-cols-2">
                <div className="space-y-2 rounded-xl bg-slate-50 p-4">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-bold text-slate-800">نسبة الثقة (Confidence)</span>
                    <span className="font-mono-tech text-lg font-extrabold text-slate-900">
                      {confidencePercent}%
                    </span>
                  </div>
                  <div
                    className="h-3 w-full overflow-hidden rounded-full bg-slate-200"
                    role="progressbar"
                    aria-valuenow={confidencePercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        isPneumonia ? 'bg-amber-500' : 'bg-teal-600'
                      }`}
                      style={{ width: `${confidencePercent}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-2 rounded-xl bg-slate-50 p-4">
                  <span className="block text-sm font-bold text-slate-800">
                    احتمالات الفئات (Class Probabilities)
                  </span>
                  <div className="space-y-2">
                    {Object.entries(result.probabilities).map(([cls, prob]) => (
                      <div key={cls} className="flex items-center justify-between text-xs">
                        <span className="font-mono-tech font-semibold text-slate-700">{cls}</span>
                        <span className="font-mono-tech font-bold text-slate-900">
                          {(prob * 100).toFixed(1)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Medical Disclaimer */}
              <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-cyan-200 bg-cyan-50/70 p-3.5 text-xs text-slate-800">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-700" />
                <p>
                  <strong>إخلاء مسؤولية طبي:</strong> هذه النتيجة صادرة عن نموذج ذكاء اصطناعي لأغراض تعليمية وبحثية فقط، ولا تغني بأي حال عن الفحص السريري ومراجعة طبيب أو أخصائي أشعة معتمد.
                </p>
              </div>
            </div>

            {/* Visual Outputs: Slider + Images */}
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="mb-3 flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-teal-600" />
                  <h4 className="text-sm font-bold text-slate-900">
                    مقارنة قبل وبعد التحسين (CLAHE)
                  </h4>
                </div>
                <CompareSlider originalUrl={previewUrl} enhancedUrl={result.enhanced_image} />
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
                  تبرز تقنية CLAHE تفاصيل أنسجة الرئة دون إتلاف التباين العام للصورة.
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
                  عرض توضيحي للحدود البنيوية للقفص الصدري والرئتين (لا يُرسل للنموذج).
                </p>
              </div>
            </div>

            {/* Histogram & Metrics */}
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
              <h4 className="font-mono-tech text-sm font-bold text-[#0B192C]">FastAPI Backend</h4>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                إطار عمل Python سريع يستقبل الصورة عبر <span className="font-mono-tech">multipart/form-data</span>، يتحقق من نوعها وحجمها، ويعالجها بالكامل في الذاكرة دون تخزينها.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
              <h4 className="font-mono-tech text-sm font-bold text-[#0B192C]">OpenCV &amp; Pillow</h4>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                فك تشفير الصورة بأمان، تصحيح اتجاه <span className="font-mono-tech">EXIF</span>، التحويل إلى <span className="font-mono-tech">RGB</span>، وتجهيز نسخة <span className="font-mono-tech">640×640</span> قريبة من الأصل للنموذج.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
              <h4 className="font-mono-tech text-sm font-bold text-[#0B192C]">CLAHE Enhancement</h4>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                خوارزمية <span className="font-mono-tech">Contrast Limited Adaptive Histogram Equalization</span> لتحسين التباين المحلي للأشعة وإبراز التفاصيل الدقيقة للرئة.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
              <h4 className="font-mono-tech text-sm font-bold text-[#0B192C]">Canny Edge Detection</h4>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                تطبيق تنعيم غاوسي ثم خوارزمية <span className="font-mono-tech">Canny</span> لاستخراج الحواف البنيوية وعرضها تعليمياً دون إرسالها لنموذج الذكاء الاصطناعي.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 sm:col-span-2 lg:col-span-2">
              <h4 className="font-mono-tech text-sm font-bold text-[#0B192C]">
                Roboflow Serverless AI API
              </h4>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                استخدام نموذج تصنيف مدرب مسبقاً (<span className="font-mono-tech">chest-x-rays-qjmia/3</span>) عبر السحابة باستخدام <span className="font-mono-tech">inference-sdk</span> مع إبقاء مفتاح <span className="font-mono-tech">ROBOFLOW_API_KEY</span> آمناً في الخادم الخلفي فقط.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="mt-12 border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
        <div className="mx-auto max-w-6xl px-4">
          <p className="font-semibold text-slate-700">
            مشروع جامعي لمادة الوسائط المتعددة — نظام فحص الأشعة السينية للصدر
          </p>
          <p className="mt-1">
            هذا النظام مخصص للأغراض التعليمية والبحثية فقط ولا يمثل تشخيصاً طبياً. استشر الطبيب أو أخصائي الأشعة دائماً.
          </p>
        </div>
      </footer>
    </div>
  );
}

export default App;
