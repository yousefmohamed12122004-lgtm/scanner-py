import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from image_processing import MAX_FILE_SIZE_BYTES, ImageValidationError, process_xray_image
from roboflow_client import (
    MODEL_ID,
    RoboflowConfigError,
    RoboflowInferenceError,
    classify_xray,
    has_api_key,
    is_mock_mode,
)

# Load backend/.env if present (safe no-op if missing)
load_dotenv(Path(__file__).resolve().parent / ".env")

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def _get_cors_origins() -> list[str]:
    raw = os.getenv("FRONTEND_ORIGINS", "http://localhost:3001")
    origins = [origin.strip() for origin in raw.split(",") if origin.strip()]
    return origins or ["http://localhost:3001"]


app = FastAPI(
    title="Chest X-Ray Pneumonia Screening API",
    description="Educational preliminary chest X-ray screening using OpenCV and Roboflow Serverless AI.",
    version="1.0.0",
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
        "model_id": MODEL_ID,
        "roboflow_configured": has_api_key(),
        "mock_mode": is_mock_mode(),
    }


@app.post("/analyze")
async def analyze_xray(file: UploadFile = File(...)) -> dict[str, object]:
    filename = (file.filename or "").lower()
    if filename and not any(filename.endswith(ext) for ext in ALLOWED_EXTENSIONS):
        raise HTTPException(
            status_code=400,
            detail="Unsupported file extension. Allowed formats: JPG, JPEG, PNG, WEBP.",
        )

    image_bytes = await file.read()
    if len(image_bytes) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail="File too large. Maximum allowed size is 10 MB.",
        )

    try:
        processed = process_xray_image(image_bytes)
    except ImageValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        ai_result = await classify_xray(
            processed.model_input_image,
            mean_brightness=float(processed.metrics["mean_brightness"]),
        )
    except RoboflowConfigError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except RoboflowInferenceError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return {
        **ai_result,
        "enhanced_image": processed.enhanced_image_b64,
        "edge_image": processed.edge_image_b64,
        "histogram": processed.histogram,
        "metrics": processed.metrics,
        "processing_steps": processed.processing_steps,
    }
