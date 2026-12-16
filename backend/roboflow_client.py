import os
from typing import Any

from inference_sdk import InferenceConfiguration, InferenceHTTPClient
from PIL import Image
from starlette.concurrency import run_in_threadpool

MODEL_ID = "chest-x-rays-qjmia/3"
API_URL = "https://serverless.roboflow.com"


class RoboflowConfigError(RuntimeError):
    """Raised when Roboflow API key is missing and mock mode is disabled."""


class RoboflowInferenceError(RuntimeError):
    """Raised when Roboflow inference fails or returns an unparseable response."""


def is_mock_mode() -> bool:
    return os.getenv("MOCK_AI", "false").strip().lower() in {"1", "true", "yes", "on"}


def has_api_key() -> bool:
    return bool(os.getenv("ROBOFLOW_API_KEY", "").strip())


def _extract_confidence(value: Any) -> float | None:
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, dict):
        for key in ("confidence", "probability", "score"):
            if key in value and isinstance(value[key], (int, float)):
                return float(value[key])
    return None


def _normalize_label(raw_label: str) -> str:
    cleaned = raw_label.strip().upper()
    if "PNEUMONIA" in cleaned:
        return "PNEUMONIA"
    if "NORMAL" in cleaned:
        return "NORMAL"
    return cleaned or "UNKNOWN"


def normalize_roboflow_response(raw_result: dict[str, Any]) -> dict[str, Any]:
    """Parse Roboflow classification responses defensively without inventing missing classes."""
    if not isinstance(raw_result, dict):
        raise RoboflowInferenceError("Unexpected response format from Roboflow.")

    probabilities: dict[str, float] = {}
    predictions = raw_result.get("predictions")

    if isinstance(predictions, dict):
        for cls_name, val in predictions.items():
            conf = _extract_confidence(val)
            if conf is not None:
                probabilities[_normalize_label(str(cls_name))] = round(conf, 4)
    elif isinstance(predictions, list):
        for item in predictions:
            if not isinstance(item, dict):
                continue
            raw_cls = item.get("class") or item.get("label") or item.get("top")
            conf = _extract_confidence(item)
            if raw_cls and conf is not None:
                probabilities[_normalize_label(str(raw_cls))] = round(conf, 4)

    top_label_raw = (
        raw_result.get("top")
        or raw_result.get("class")
        or raw_result.get("label")
    )
    top_conf = _extract_confidence(raw_result)

    if top_label_raw:
        label = _normalize_label(str(top_label_raw))
    elif probabilities:
        label = max(probabilities, key=probabilities.__getitem__)
    else:
        raise RoboflowInferenceError("Roboflow response did not include a prediction.")

    if label in probabilities:
        confidence = probabilities[label]
    elif top_conf is not None:
        confidence = round(top_conf, 4)
        probabilities[label] = confidence
    else:
        raise RoboflowInferenceError("Roboflow response did not include a confidence score.")

    return {
        "label": label,
        "confidence": confidence,
        "probabilities": probabilities,
        "source": "roboflow",
    }


def _run_roboflow_sync(image: Image.Image, api_key: str) -> dict[str, Any]:
    client = InferenceHTTPClient(
        api_url=API_URL,
        api_key=api_key,
    ).configure(InferenceConfiguration(api_key_transport="header"))

    result = client.infer(image, model_id=MODEL_ID)
    return normalize_roboflow_response(result)


async def classify_xray(image: Image.Image, mean_brightness: float) -> dict[str, Any]:
    """Classify the preprocessed X-ray via Roboflow, or return demo data in mock mode."""
    if is_mock_mode():
        # Deterministic demo result based on image brightness so testing feels responsive
        is_pneumonia = mean_brightness < 115
        if is_pneumonia:
            return {
                "label": "PNEUMONIA",
                "confidence": 0.87,
                "probabilities": {"NORMAL": 0.13, "PNEUMONIA": 0.87},
                "source": "mock",
            }
        return {
            "label": "NORMAL",
            "confidence": 0.91,
            "probabilities": {"NORMAL": 0.91, "PNEUMONIA": 0.09},
            "source": "mock",
        }

    api_key = os.getenv("ROBOFLOW_API_KEY", "").strip()
    if not api_key:
        raise RoboflowConfigError(
            "ROBOFLOW_API_KEY is not configured. Add it to backend/.env or enable MOCK_AI=true for demo testing."
        )

    try:
        return await run_in_threadpool(_run_roboflow_sync, image, api_key)
    except RoboflowInferenceError:
        raise
    except Exception as exc:
        raise RoboflowInferenceError(f"Roboflow inference failed: {exc}") from exc
