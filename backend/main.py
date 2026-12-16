import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from arabic_explanations import build_arabic_explanation, build_pathology_items
from image_processing import MAX_FILE_SIZE_BYTES, ImageValidationError, process_xray_image
from xray_model import (
    AnatomyGateRejection,
    ModelUnavailableError,
    get_weights_name,
    is_mock_mode,
    model_manager,
)

# Load backend/.env before reading any environment variables
load_dotenv(Path(__file__).resolve().parent / ".env")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def _get_cors_origins() -> list[str]:
    raw = os.getenv("FRONTEND_ORIGINS", "https://scanner-py.vercel.app,http://localhost:3001")
    origins = [origin.strip() for origin in raw.split(",") if origin.strip()]
    return origins or ["http://localhost:3001"]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if not is_mock_mode():
        model_manager.start_background_load()
    yield


app = FastAPI(
    title="Chest X-Ray Pneumonia Screening API",
    description="Educational preliminary chest X-ray screening using OpenCV and TorchXRayVision.",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_get_cors_origins(),
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check() -> dict[str, object]:
    return {
        "status": "ok",
        "ai_provider": "torchxrayvision",
        "pathology_model": get_weights_name(),
        "pathology_model_loaded": model_manager.pathology_loaded,
        "segmentation_model_loaded": model_manager.segmentation_loaded,
        "models_loading": model_manager.models_loading,
        "model_load_error": model_manager.model_load_error,
        "mock_mode": is_mock_mode(),
    }


@app.post("/analyze")
async def analyze_xray(file: UploadFile = File(...)) -> dict[str, object]:
    if not is_mock_mode():
        try:
            model_manager.ensure_models_ready()
        except ModelUnavailableError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

    filename = (file.filename or "").lower()
    if filename and not any(filename.endswith(ext) for ext in ALLOWED_EXTENSIONS):
        raise HTTPException(
            status_code=400,
            detail="صيغة الملف غير مدعومة. الصيغ المسموحة: JPG, JPEG, PNG, WEBP.",
        )

    image_bytes = await file.read()
    if len(image_bytes) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail="حجم الملف كبير جداً. الحد الأقصى المسموح به هو 10 ميجابايت.",
        )

    try:
        processed, invalid_gate, display_bundle = process_xray_image(image_bytes)
    except ImageValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    base_steps = [
        "التحقق من الملف والصيغة",
        "معالجة OpenCV وتصحيح EXIF",
        "بوابة الفحص الأولي للصورة (OpenCV Gate)",
    ]

    if invalid_gate is not None or processed is None:
        return {
            "status": "INVALID_IMAGE",
            "rejection_reason": invalid_gate["reason"] if invalid_gate else "الصورة غير صالحة.",
            "pathology_scores": [],
            "pneumonia_related_scores": [],
            "summary": None,
            "limitations": None,
            "recommendation": None,
            **(display_bundle or {}),
            "processing_steps": base_steps,
            "model_info": {
                "ai_provider": "torchxrayvision",
                "pathology_model": get_weights_name(),
                "source": "mock" if is_mock_mode() else "torchxrayvision",
                "mock": is_mock_mode(),
            },
        }

    try:
        raw_scores, source = await model_manager.predict(
            processed.pathology_tensor,
            processed.segmentation_tensor,
            mean_brightness=float(processed.metrics["mean_brightness"]),
        )
    except AnatomyGateRejection as exc:
        return {
            "status": "INVALID_IMAGE",
            "rejection_reason": str(exc),
            "pathology_scores": [],
            "pneumonia_related_scores": [],
            "summary": None,
            "limitations": None,
            "recommendation": None,
            **(display_bundle or {}),
            "processing_steps": [
                *base_steps,
                "بوابة التحقق التشريحي (TorchXRayVision PSPNet)",
            ],
            "model_info": {
                "ai_provider": "torchxrayvision",
                "pathology_model": get_weights_name(),
                "source": "torchxrayvision",
                "mock": False,
            },
        }
    except ModelUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"فشل تحليل الصورة: {exc}") from exc

    pathology_items = build_pathology_items(raw_scores)
    explanation = build_arabic_explanation(pathology_items)

    return {
        "status": "COMPLETED",
        "rejection_reason": None,
        "pathology_scores": pathology_items,
        "pneumonia_related_scores": explanation["pneumonia_related_scores"],
        "summary": explanation["summary"],
        "limitations": explanation["limitations"],
        "recommendation": explanation["recommendation"],
        **(display_bundle or {}),
        "processing_steps": [
            *base_steps,
            "بوابة التحقق التشريحي (TorchXRayVision PSPNet)",
            "نموذج DenseNet-121 لاستخراج 18 مؤشراً",
            "توليد الشرح العربي الحتمي",
        ],
        "model_info": {
            "ai_provider": "torchxrayvision",
            "pathology_model": get_weights_name(),
            "source": source,
            "mock": source == "mock",
        },
    }
