# Chest X-Ray Pneumonia Screening System

نظام فحص الأشعة السينية للصدر — مشروع وسائط متعددة جامعي يجمع بين معالجة الصور الرقمية بـ **Python / OpenCV** ومكتبة **TorchXRayVision** المحلية (بدون أي واجهات ذكاء اصطناعي خارجية أو مفاتيح API) لتقديم درجات فحص أولي (`18` مؤشراً) مع شرح عربي حتمي.

> **تنبيه طبي مهم:** مكتبة **TorchXRayVision** مخصّصة للأبحاث وتطوير البرمجيات فقط. هذا النظام أداة تعليمية للفحص المبدئي وليس جهازاً طبياً أو تشخيصاً نهائياً. يجب دائماً مراجعة النتيجة من قِبل طبيب مختص أو أخصائي أشعة.

---

## Architecture

```text
React frontend on Vercel (Arabic RTL)
        ↓ upload image (multipart/form-data)
FastAPI backend on Railway
        ↓ file validation + OpenCV preprocessing + deterministic gate
TorchXRayVision anatomical segmentation gate (PSPNet)
        ├─ anatomy not plausible → INVALID_IMAGE
        └─ frontal chest anatomy plausible
                ↓
        TorchXRayVision DenseNet-121 (densenet121-res224-all)
                ↓ 18 independent preliminary screening scores
Deterministic Arabic explanation templates in backend
                ↓
React displays scores, processed images, histogram, and limitations
```

No external AI API, LLM, or API key is used.

---

## Project Structure

```text
chest-xray-pneumonia-screening/
├── backend/
│   ├── main.py                # FastAPI app, lifespan model loading, /health and /analyze
│   ├── image_processing.py    # Pillow & OpenCV gate + [-1024, 1024] tensor prep + CLAHE/Canny/Histogram
│   ├── xray_model.py          # Startup-loaded DenseNet-121 & PSPNet, threadpool + semaphore, MOCK_AI
│   ├── arabic_explanations.py # Deterministic Arabic names, descriptions, score bands & limitations
│   ├── requirements.txt       # CPU-only PyTorch wheels + TorchXRayVision + FastAPI/OpenCV
│   ├── .env.example           # Backend environment template (no AI API keys needed)
│   └── tests/
│       └── test_api.py        # Pytest suite with mocked TorchXRayVision models
├── frontend/
│   ├── src/
│   │   ├── App.tsx            # Arabic RTL UI, upload, pipeline, INVALID_IMAGE & COMPLETED views
│   │   ├── components/
│   │   │   ├── CompareSlider.tsx   # Before/After CLAHE comparison slider
│   │   │   └── HistogramChart.tsx  # 256-bin grayscale intensity histogram
│   │   ├── types.ts           # TypeScript API types
│   │   └── index.css          # Tailwind CSS v4 & print styles
│   ├── .env.example           # VITE_API_URL template
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts         # Configured on port 3001
├── .gitignore
└── README.md
```

---

## Image-Type & Anatomy Gate (and Limitations)

Before running pathology scoring, the backend applies a two-stage gate:

1. **Deterministic OpenCV/NumPy Gate (`image_processing.py`):**
   - Supported format (`JPG`, `JPEG`, `PNG`, `WEBP`) and max `10 MB`
   - Minimum dimensions (`128×128`) and reasonable chest X-ray aspect ratio (`0.45`–`2.20`)
   - Colorfulness/saturation & grayscale-ratio checks to reject colorful screenshots and photos
   - Blank / near-uniform image rejection
2. **TorchXRayVision Anatomical Segmentation Gate (`PSPNet`):**
   - Segments `Left Lung`, `Right Lung`, and `Heart` on `512×512` input
   - Rejects uploads (`INVALID_IMAGE`) when required anatomy is absent, too small/large, or implausibly positioned

**Honest limitation:** This two-stage gate significantly reduces invalid uploads (such as website screenshots or ordinary color photos), but it is a heuristic/research filter and cannot guarantee that every non-X-ray image will be rejected.

---

## Railway CPU & Memory Considerations

- `backend/requirements.txt` uses `--extra-index-url https://download.pytorch.org/whl/cpu` with CPU-only `torch` and `torchvision` wheels (no CUDA/NVIDIA packages).
- Both `DenseNet-121` and `PSPNet` are loaded **once at FastAPI startup** (`lifespan`), using `model.eval()` and `torch.inference_mode()`.
- CPU threads are capped via `TORCH_NUM_THREADS` (default `2`), inference runs inside `run_in_threadpool`, and concurrent inference is serialized with a `threading.Semaphore(1)` to prevent memory spikes.
- On low-RAM Railway plans (e.g. `512 MB`), loading both `DenseNet-121` and `PSPNet` plus PyTorch runtime can approach or exceed memory limits; a `1 GB+` RAM plan is recommended, and `TORCHXRAYVISION_CACHE_DIR` can point to a persistent volume so weights are not re-downloaded on every restart.

---

## Environment Variables

### Backend (`backend/.env`)

```env
TORCHXRAYVISION_WEIGHTS=densenet121-res224-all
TORCHXRAYVISION_CACHE_DIR=
FRONTEND_ORIGINS=https://scanner-py.vercel.app,http://localhost:3001
MOCK_AI=false
TORCH_NUM_THREADS=2
```

### Frontend (`frontend/.env`)

```env
VITE_API_URL=http://localhost:8000
```

No AI API key is required for either Vercel or Railway.

---

## Running Locally & Testing

### Backend

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3001`.
