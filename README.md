# Chest X-Ray Pneumonia Screening System

نظام فحص أولي لأشعة الصدر — مشروع وسائط متعددة جامعي يجمع بين معالجة الصور الرقمية بـ **Python / OpenCV** وواجهة ذكاء اصطناعي جاهزة عبر **Roboflow Serverless API** لتقديم فحص مبدئي (`NORMAL` أو `PNEUMONIA`) مع نسبة الثقة.

> **تنبيه طبي مهم:** هذا النظام أداة تعليمية وبحثية للفحص المبدئي فقط، ولا يُعد تشخيصًا طبيًا نهائيًا. يجب دائمًا مراجعة النتيجة من قِبل طبيب مختص أو أخصائي أشعة.

## Overview

يقوم المستخدم برفع صورة أشعة صدر، ثم يعالجها الـ Backend باستخدام Python وOpenCV، ويرسل النسخة المجهزة إلى نموذج تصنيف جاهز على Roboflow. تعرض الواجهة نتيجة الفحص ونسبة الثقة، بالإضافة إلى الصورة المحسنة وحواف الصورة والـ Histogram وبعض المقاييس الإحصائية.

## Features

- واجهة عربية RTL مبنية بـ React وTypeScript.
- رفع الصور بالسحب والإفلات أو اختيار ملف.
- دعم صيغ `JPG` و`JPEG` و`PNG` و`WEBP` حتى `10 MB`.
- معالجة الصور في الذاكرة دون حفظها على القرص أو في قاعدة بيانات.
- تصحيح اتجاه الصورة وإزالة بيانات EXIF.
- تحسين التباين باستخدام CLAHE.
- استخراج الحواف باستخدام Canny Edge Detection.
- عرض Histogram مكوّن من 256 مستوى شدة.
- حساب مقاييس مثل متوسط السطوع والانحراف المعياري والتباين.
- تصنيف الصورة إلى `NORMAL` أو `PNEUMONIA` باستخدام نموذج Roboflow جاهز.
- وضع تجريبي اختياري `MOCK_AI` لاختبار الواجهة دون استدعاء Roboflow.
- إخفاء مفتاح Roboflow داخل الـ Backend وعدم تعريضه في الـ Frontend.

## Architecture

```text
React + TypeScript Frontend (Vercel)
                |
                | Upload chest X-ray
                v
FastAPI Backend (Railway)
                |
                | Python + OpenCV preprocessing
                v
Roboflow Serverless API
                |
                | NORMAL / PNEUMONIA + confidence
                v
React displays the result and image-processing outputs
```

## Project Structure

```text
chest-xray-pneumonia-screening/
├── backend/
│   ├── main.py                # FastAPI app, CORS, /health and /analyze endpoints
│   ├── image_processing.py    # Pillow and OpenCV preprocessing
│   ├── roboflow_client.py     # Roboflow client and MOCK_AI mode
│   ├── requirements.txt       # Python dependencies
│   ├── .env.example           # Backend environment template
│   └── tests/
│       └── test_api.py        # Pytest suite with a mocked Roboflow client
├── frontend/
│   ├── src/
│   │   ├── App.tsx            # Arabic RTL UI, upload, pipeline and results
│   │   ├── components/
│   │   │   ├── CompareSlider.tsx
│   │   │   └── HistogramChart.tsx
│   │   ├── types.ts           # TypeScript API types
│   │   └── index.css          # Tailwind CSS and print styles
│   ├── .env.example           # Frontend environment template
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts         # Vite configured on port 3001
├── .gitignore
└── README.md
```

## Tech Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Lucide Icons
- **Backend:** Python, FastAPI, Uvicorn
- **Image Processing:** OpenCV Headless, NumPy, Pillow
- **AI Inference:** Roboflow Inference SDK
- **Model:** `chest-x-rays-qjmia/3`
- **Frontend Hosting:** Vercel
- **Backend Hosting:** Railway

## Image Processing Pipeline

1. **Validation:** التحقق من صيغة الصورة وحجمها وقابليتها لفك الترميز.
2. **EXIF Correction:** تصحيح اتجاه الصورة وإزالة بيانات EXIF.
3. **RGB Conversion:** تحويل الصورة إلى RGB.
4. **Resize:** تجهيز نسخة `640×640` للنموذج مع أقل قدر ممكن من المعالجة.
5. **CLAHE:** إنشاء نسخة محسنة التباين للعرض والمقارنة.
6. **Canny:** استخراج حواف الصورة لأغراض تعليمية وعرضية.
7. **Histogram and Metrics:** حساب Histogram ومقاييس السطوع والتباين والانحراف المعياري.

لا يتم إرسال صورة Canny أو أي صورة معالجة بشدة إلى نموذج الذكاء الاصطناعي؛ يتم إرسال النسخة المجهزة بصورة بسيطة حتى تظل قريبة من الصورة الأصلية.

## API Endpoints

### `GET /health`

يتحقق من حالة الـ Backend وإعدادات Roboflow ووضع Mock.

### `POST /analyze`

يستقبل صورة أشعة صدر في حقل `file` باستخدام `multipart/form-data`، ثم يعيد:

- نتيجة التصنيف.
- نسبة الثقة.
- احتمالات الفئات المتاحة من النموذج.
- مصدر النتيجة: Roboflow أو Mock.
- الصورة المحسنة بـ CLAHE.
- صورة الحواف.
- الـ Histogram.
- مقاييس الصورة وخطوات المعالجة.

## Environment Variables

### Backend

انسخ `backend/.env.example` إلى `backend/.env`، ثم أضف مفتاح Roboflow الخاص بك:

```env
ROBOFLOW_API_KEY=your_private_roboflow_api_key_here
FRONTEND_ORIGINS=http://localhost:3001
MOCK_AI=false
```

> لا ترفع ملف `.env` إلى GitHub، ولا تضع مفتاح Roboflow في الـ Frontend أو تضيف له البادئة `VITE_`.

### Frontend

انسخ `frontend/.env.example` إلى `frontend/.env`:

```env
VITE_API_URL=http://127.0.0.1:8000
```

## Running Locally

### 1. Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

بعد تشغيله، افتح:

```text
http://127.0.0.1:8000/health
```

### 2. Frontend

افتح Terminal آخر:

```powershell
cd frontend
npm install
copy .env.example .env
npm run dev
```

ثم افتح:

```text
http://localhost:3001
```

## Mock / Demo Mode

لاختبار الواجهة وخطوات معالجة الصور دون استدعاء Roboflow، عيّن القيمة التالية في `backend/.env`:

```env
MOCK_AI=true
```

ثم أعد تشغيل الـ Backend. ستظهر النتيجة بمصدر `mock` وسيعرض الـ Frontend تحذيرًا واضحًا بأن النتيجة تجريبية.

لاستخدام النموذج الحقيقي:

```env
MOCK_AI=false
```

مع إضافة `ROBOFLOW_API_KEY` صحيح في الـ Backend.

## Running Backend Tests

تستخدم الاختبارات Mock لخدمة Roboflow، لذلك لا تحتاج إلى مفتاح API أو اتصال بالإنترنت:

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

## Deployment

### 1. Backend on Railway

أنشئ مشروعًا جديدًا في Railway واختر **Deploy from GitHub Repo**، ثم اختر هذا المستودع واضبط الخدمة كالتالي:

```text
Root Directory: backend
Start Command: uvicorn main:app --host 0.0.0.0 --port $PORT
Healthcheck Path: /health
```

أضف متغيرات البيئة التالية في Railway:

```env
ROBOFLOW_API_KEY=<your private Roboflow key>
FRONTEND_ORIGINS=http://localhost:3001
MOCK_AI=false
```

بعد نجاح النشر، افتح **Settings → Networking** واضغط **Generate Domain** للحصول على رابط الـ Backend، ثم تحقق من:

```text
https://<your-railway-domain>/health
```

### 2. Frontend on Vercel

أنشئ مشروعًا جديدًا في Vercel من المستودع نفسه واضبطه كالتالي:

```text
Root Directory: frontend
Build Command: npm run build
Output Directory: dist
```

أضف متغير البيئة التالي:

```env
VITE_API_URL=https://<your-railway-domain>
```

لا تضف `/` في نهاية رابط Railway.

### 3. Update Backend CORS

بعد نشر الـ Frontend والحصول على رابط Vercel، حدّث متغير `FRONTEND_ORIGINS` في Railway:

```env
FRONTEND_ORIGINS=https://<your-vercel-domain>,http://localhost:3001
```

لا تضف `/` في نهاية رابط Vercel، ثم أعد نشر خدمة الـ Backend إذا لم يتم ذلك تلقائيًا.

## Security Notes

- مفتاح Roboflow موجود في الـ Backend فقط.
- لا يتم حفظ صور المستخدمين على القرص أو في قاعدة بيانات.
- تتم إزالة بيانات EXIF من الصور المعروضة.
- ملفات `.env` مستبعدة من Git عبر `.gitignore`.
- لا تشارك مفتاح API في الصور أو الرسائل أو المستودع.

## Limitations

- النظام مخصص للتعليم والعرض الجامعي فقط.
- النتيجة فحص مبدئي وليست تشخيصًا طبيًا.
- دقة النتيجة تعتمد على النموذج الجاهز وبيانات تدريبه وجودة الصورة المدخلة.
- قد يحتاج الـ Backend إلى وقت قصير للاستيقاظ بعد فترة من عدم الاستخدام حسب خطة الاستضافة.
