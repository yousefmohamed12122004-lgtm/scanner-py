import io
from unittest.mock import MagicMock, patch

import numpy as np
from fastapi.testclient import TestClient
from PIL import Image

import main

client = TestClient(main.app)


def _make_test_image_bytes(
    fmt: str = "PNG",
    size: tuple[int, int] = (320, 240),
    brightness: int = 140,
) -> bytes:
    arr = np.full((size[1], size[0], 3), brightness, dtype=np.uint8)
    # Add a simple gradient so CLAHE and Canny produce meaningful output
    arr[:, : size[0] // 2] = max(0, brightness - 40)
    img = Image.fromarray(arr, mode="RGB")
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def test_health_endpoint(monkeypatch):
    monkeypatch.delenv("ROBOFLOW_API_KEY", raising=False)
    monkeypatch.setenv("MOCK_AI", "false")

    resp = client.get("/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["model_id"] == "chest-x-rays-qjmia/3"
    assert data["roboflow_configured"] is False
    assert data["mock_mode"] is False


def test_analyze_mock_mode(monkeypatch):
    monkeypatch.delenv("ROBOFLOW_API_KEY", raising=False)
    monkeypatch.setenv("MOCK_AI", "true")

    img_bytes = _make_test_image_bytes(fmt="JPEG", size=(400, 300), brightness=150)
    resp = client.post(
        "/analyze",
        files={"file": ("xray.jpg", img_bytes, "image/jpeg")},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["label"] == "NORMAL"
    assert data["source"] == "mock"
    assert 0 <= data["confidence"] <= 1
    assert data["enhanced_image"].startswith("data:image/jpeg;base64,")
    assert data["edge_image"].startswith("data:image/jpeg;base64,")
    assert len(data["histogram"]) == 256
    assert data["metrics"]["width"] == 400
    assert data["metrics"]["height"] == 300
    assert len(data["processing_steps"]) == 7


def test_analyze_missing_api_key_returns_503(monkeypatch):
    monkeypatch.delenv("ROBOFLOW_API_KEY", raising=False)
    monkeypatch.setenv("MOCK_AI", "false")

    img_bytes = _make_test_image_bytes()
    resp = client.post(
        "/analyze",
        files={"file": ("xray.png", img_bytes, "image/png")},
    )
    assert resp.status_code == 503
    assert "ROBOFLOW_API_KEY" in resp.json()["detail"]


def test_analyze_roboflow_dict_predictions_mocked(monkeypatch):
    monkeypatch.setenv("ROBOFLOW_API_KEY", "test-fake-key")
    monkeypatch.setenv("MOCK_AI", "false")

    mock_client = MagicMock()
    mock_client.configure.return_value = mock_client
    mock_client.infer.return_value = {
        "top": "PNEUMONIA",
        "confidence": 0.88,
        "predictions": {
            "PNEUMONIA": {"confidence": 0.88},
            "NORMAL": {"confidence": 0.12},
        },
    }

    with patch("roboflow_client.InferenceHTTPClient", return_value=mock_client):
        img_bytes = _make_test_image_bytes(fmt="WEBP")
        resp = client.post(
            "/analyze",
            files={"file": ("xray.webp", img_bytes, "image/webp")},
        )

    assert resp.status_code == 200
    data = resp.json()
    assert data["label"] == "PNEUMONIA"
    assert data["confidence"] == 0.88
    assert data["probabilities"] == {"PNEUMONIA": 0.88, "NORMAL": 0.12}
    assert data["source"] == "roboflow"

    # Verify the model received a 640x640 RGB image
    called_image = mock_client.infer.call_args.args[0]
    assert called_image.size == (640, 640)
    assert called_image.mode == "RGB"


def test_analyze_roboflow_single_class_list_does_not_invent_other_class(monkeypatch):
    monkeypatch.setenv("ROBOFLOW_API_KEY", "test-fake-key")
    monkeypatch.setenv("MOCK_AI", "false")

    mock_client = MagicMock()
    mock_client.configure.return_value = mock_client
    mock_client.infer.return_value = {
        "predictions": [
            {"class": "NORMAL", "confidence": 0.93},
        ]
    }

    with patch("roboflow_client.InferenceHTTPClient", return_value=mock_client):
        img_bytes = _make_test_image_bytes()
        resp = client.post(
            "/analyze",
            files={"file": ("xray.png", img_bytes, "image/png")},
        )

    assert resp.status_code == 200
    data = resp.json()
    assert data["label"] == "NORMAL"
    assert data["confidence"] == 0.93
    assert data["probabilities"] == {"NORMAL": 0.93}


def test_analyze_rejects_invalid_and_oversized_files(monkeypatch):
    monkeypatch.setenv("MOCK_AI", "true")

    # 1. Invalid extension
    resp_ext = client.post(
        "/analyze",
        files={"file": ("notes.txt", b"not an image", "text/plain")},
    )
    assert resp_ext.status_code == 400

    # 2. Fake PNG bytes
    resp_corrupt = client.post(
        "/analyze",
        files={"file": ("fake.png", b"not really a png", "image/png")},
    )
    assert resp_corrupt.status_code == 400

    # 3. Oversized file (> 10 MB)
    big_payload = b"\x00" * (10 * 1024 * 1024 + 1)
    resp_big = client.post(
        "/analyze",
        files={"file": ("huge.jpg", big_payload, "image/jpeg")},
    )
    assert resp_big.status_code == 413
