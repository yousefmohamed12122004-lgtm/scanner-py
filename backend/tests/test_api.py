import io
import math
from unittest.mock import MagicMock, patch

import numpy as np
import torch
from fastapi.testclient import TestClient
from PIL import Image

import main
from image_processing import build_xrv_tensors
from xray_model import XRayModelManager, get_cache_dir, model_manager

client = TestClient(main.app)


def _make_grayscale_xray_bytes(
    fmt: str = "PNG",
    size: tuple[int, int] = (320, 320),
    brightness: int = 140,
) -> bytes:
    arr = np.full((size[1], size[0], 3), brightness, dtype=np.uint8)
    arr[:, : size[0] // 2] = max(0, brightness - 50)
    img = Image.fromarray(arr, mode="RGB")
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def _make_colorful_screenshot_bytes(size: tuple[int, int] = (400, 300)) -> bytes:
    arr = np.zeros((size[1], size[0], 3), dtype=np.uint8)
    arr[:, :200] = [255, 40, 40]   # Bright red
    arr[:, 200:] = [40, 140, 255]  # Bright blue
    img = Image.fromarray(arr, mode="RGB")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _make_valid_pspnet_logits() -> torch.Tensor:
    """Create [1, 14, 512, 512] logits with plausible Right Lung, Left Lung, and Heart masks."""
    logits = torch.full((1, 14, 512, 512), -5.0)
    # Right Lung (index 5) on viewer left (x: 60..210)
    logits[0, 5, 100:380, 60:210] = 5.0
    # Left Lung (index 4) on viewer right (x: 300..450)
    logits[0, 4, 100:380, 300:450] = 5.0
    # Heart (index 8) in lower center (x: 210..330)
    logits[0, 8, 220:390, 210:330] = 5.0
    return logits


def _mock_loaded_models(monkeypatch, seg_logits: torch.Tensor, pathology_scores: list[float]):
    targets = [
        "Left Clavicle", "Right Clavicle", "Left Scapula", "Right Scapula",
        "Left Lung", "Right Lung", "Left Hilus Pulmonis", "Right Hilus Pulmonis",
        "Heart", "Aorta", "Facies Diaphragmatica", "Mediastinum", "Weasand", "Spine",
    ]
    pathologies = [
        "Atelectasis", "Consolidation", "Infiltration", "Pneumothorax",
        "Edema", "Emphysema", "Fibrosis", "Effusion",
        "Pneumonia", "Pleural_Thickening", "Cardiomegaly", "Nodule",
        "Mass", "Hernia", "Lung Lesion", "Fracture",
        "Lung Opacity", "Enlarged Cardiomediastinum",
    ]

    seg_mock = MagicMock(return_value=seg_logits)
    seg_mock.targets = targets

    path_tensor_out = torch.tensor([pathology_scores], dtype=torch.float32)
    path_mock = MagicMock(return_value=path_tensor_out)
    path_mock.pathologies = pathologies
    path_mock.op_threshs = torch.ones(len(pathologies))
    path_mock.apply_sigmoid = False

    monkeypatch.setattr(model_manager, "segmentation_model", seg_mock)
    monkeypatch.setattr(model_manager, "segmentation_loaded", True)
    monkeypatch.setattr(model_manager, "pathology_model", path_mock)
    monkeypatch.setattr(model_manager, "pathology_loaded", True)
    return seg_mock, path_mock


def test_health_endpoint_reports_model_loaded_states(monkeypatch):
    monkeypatch.setenv("MOCK_AI", "false")
    monkeypatch.setattr(model_manager, "pathology_loaded", True)
    monkeypatch.setattr(model_manager, "segmentation_loaded", False)
    monkeypatch.setattr(model_manager, "models_loading", True)
    monkeypatch.setattr(model_manager, "model_load_error", None)

    resp = client.get("/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["ai_provider"] == "torchxrayvision"
    assert data["pathology_model"] == "densenet121-res224-all"
    assert data["pathology_model_loaded"] is True
    assert data["segmentation_model_loaded"] is False
    assert data["models_loading"] is True
    assert data["model_load_error"] is None
    assert data["mock_mode"] is False


def test_empty_cache_dir_passes_none_to_models(monkeypatch):
    monkeypatch.setenv("TORCHXRAYVISION_CACHE_DIR", "   ")
    assert get_cache_dir() is None

    mock_densenet = MagicMock()
    mock_pspnet = MagicMock()
    mgr = XRayModelManager()

    with (
        patch("xray_model.xrv.models.DenseNet", return_value=mock_densenet) as dn_cls,
        patch("xray_model.xrv.baseline_models.chestx_det.PSPNet", return_value=mock_pspnet) as psp_cls,
    ):
        mgr.load_models()

    dn_cls.assert_called_once_with(
        weights="densenet121-res224-all",
        cache_dir=None,
        apply_sigmoid=True,
    )
    psp_cls.assert_called_once_with(cache_dir=None)
    assert mgr.pathology_loaded is True
    assert mgr.segmentation_loaded is True
    assert mgr.models_loading is False
    assert mgr.model_load_error is None


def test_start_background_load_is_idempotent(monkeypatch):
    mgr = XRayModelManager()
    started_threads = []

    class FakeThread:
        def __init__(self, target=None, name=None, daemon=None):
            self.target = target
        def start(self):
            started_threads.append(self)

    monkeypatch.setattr("xray_model.threading.Thread", FakeThread)
    assert mgr.start_background_load() is True
    assert mgr.start_background_load() is False
    assert len(started_threads) == 1


def test_analyze_returns_503_while_models_loading(monkeypatch):
    monkeypatch.setenv("MOCK_AI", "false")
    monkeypatch.setattr(model_manager, "pathology_loaded", False)
    monkeypatch.setattr(model_manager, "segmentation_loaded", False)
    monkeypatch.setattr(model_manager, "models_loading", True)
    monkeypatch.setattr(model_manager, "model_load_error", None)

    resp = client.post(
        "/analyze",
        files={"file": ("xray.png", _make_grayscale_xray_bytes(), "image/png")},
    )
    assert resp.status_code == 503
    assert "جاري تحميل نماذج الذكاء الاصطناعي" in resp.json()["detail"]


def test_all_returned_scores_are_finite_and_in_unit_interval(monkeypatch):
    monkeypatch.setenv("MOCK_AI", "false")
    # Simulate raw logits when op_threshs is None and apply_sigmoid is False
    raw_logits = [(-4.0 + i * 0.5) for i in range(18)]
    _seg_mock, path_mock = _mock_loaded_models(monkeypatch, _make_valid_pspnet_logits(), raw_logits)
    path_mock.op_threshs = None
    path_mock.apply_sigmoid = False

    resp = client.post(
        "/analyze",
        files={"file": ("xray.png", _make_grayscale_xray_bytes(), "image/png")},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "COMPLETED"
    assert len(data["pathology_scores"]) == 18
    for item in data["pathology_scores"]:
        assert math.isfinite(item["score"])
        assert 0.0 <= item["score"] <= 1.0


def test_preprocessing_tensor_shape_and_range():
    gray = np.linspace(0, 255, 300 * 300, dtype=np.uint8).reshape(300, 300)
    pathology_tensor, seg_tensor = build_xrv_tensors(gray)

    assert pathology_tensor.shape == (1, 1, 224, 224)
    assert pathology_tensor.dtype == torch.float32
    assert float(pathology_tensor.min()) >= -1024.0
    assert float(pathology_tensor.max()) <= 1024.0

    assert seg_tensor.shape == (1, 1, 512, 512)


def test_colorful_screenshot_rejected_before_pathology_inference(monkeypatch):
    monkeypatch.setenv("MOCK_AI", "false")
    scores = [0.1] * 18
    seg_mock, path_mock = _mock_loaded_models(monkeypatch, _make_valid_pspnet_logits(), scores)

    resp = client.post(
        "/analyze",
        files={"file": ("screenshot.png", _make_colorful_screenshot_bytes(), "image/png")},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "INVALID_IMAGE"
    assert data["rejection_reason"]
    assert data["pathology_scores"] == []
    seg_mock.assert_not_called()
    path_mock.assert_not_called()


def test_segmentation_gate_rejects_when_anatomy_absent(monkeypatch):
    monkeypatch.setenv("MOCK_AI", "false")
    empty_seg_logits = torch.full((1, 14, 512, 512), -6.0)
    scores = [0.1] * 18
    seg_mock, path_mock = _mock_loaded_models(monkeypatch, empty_seg_logits, scores)

    resp = client.post(
        "/analyze",
        files={"file": ("non_xray_gray.png", _make_grayscale_xray_bytes(), "image/png")},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "INVALID_IMAGE"
    assert data["rejection_reason"]
    assert data["pathology_scores"] == []
    seg_mock.assert_called_once()
    path_mock.assert_not_called()


def test_valid_mocked_image_returns_sorted_scores_and_arabic_explanation(monkeypatch):
    monkeypatch.setenv("MOCK_AI", "false")
    scores = [0.10] * 18
    scores[8] = 0.74  # Pneumonia
    scores[1] = 0.61  # Consolidation
    _mock_loaded_models(monkeypatch, _make_valid_pspnet_logits(), scores)

    resp = client.post(
        "/analyze",
        files={"file": ("xray.png", _make_grayscale_xray_bytes(), "image/png")},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "COMPLETED"
    assert len(data["pathology_scores"]) == 18

    # Sorted descending
    returned_scores = [item["score"] for item in data["pathology_scores"]]
    assert returned_scores == sorted(returned_scores, reverse=True)

    top_item = data["pathology_scores"][0]
    assert top_item["key"] == "Pneumonia"
    assert "التهاب رئوي" in top_item["arabic_name"]
    assert top_item["pneumonia_related"] is True

    # Deterministic Arabic explanation without definitive diagnosis
    assert "الالتهاب الرئوي" in data["summary"]
    assert "لا تؤكد" in data["summary"]
    assert "TorchXRayVision" in data["limitations"]
    assert "طبيب" in data["recommendation"]


def test_nan_outputs_handled_safely(monkeypatch):
    monkeypatch.setenv("MOCK_AI", "false")
    scores = [0.2] * 18
    scores[0] = float("nan")
    scores[3] = float("inf")
    _mock_loaded_models(monkeypatch, _make_valid_pspnet_logits(), scores)

    resp = client.post(
        "/analyze",
        files={"file": ("xray.png", _make_grayscale_xray_bytes(), "image/png")},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "COMPLETED"
    assert len(data["pathology_scores"]) == 16
    assert all(0.0 <= item["score"] <= 1.0 for item in data["pathology_scores"])


def test_missing_model_returns_503(monkeypatch):
    monkeypatch.setenv("MOCK_AI", "false")
    monkeypatch.setattr(model_manager, "pathology_loaded", False)
    monkeypatch.setattr(model_manager, "pathology_model", None)

    resp = client.post(
        "/analyze",
        files={"file": ("xray.png", _make_grayscale_xray_bytes(), "image/png")},
    )
    assert resp.status_code == 503


def test_mock_mode_clearly_marked(monkeypatch):
    monkeypatch.setenv("MOCK_AI", "true")

    resp = client.post(
        "/analyze",
        files={"file": ("xray.jpg", _make_grayscale_xray_bytes(fmt="JPEG"), "image/jpeg")},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "COMPLETED"
    assert data["model_info"]["mock"] is True
    assert data["model_info"]["source"] == "mock"
    assert len(data["pathology_scores"]) == 18


def test_rejects_invalid_type_and_oversized_upload(monkeypatch):
    monkeypatch.setenv("MOCK_AI", "true")

    resp_ext = client.post(
        "/analyze",
        files={"file": ("notes.txt", b"not an image", "text/plain")},
    )
    assert resp_ext.status_code == 400

    resp_corrupt = client.post(
        "/analyze",
        files={"file": ("fake.png", b"corrupt bytes", "image/png")},
    )
    assert resp_corrupt.status_code == 400

    big_payload = b"\x00" * (10 * 1024 * 1024 + 1)
    resp_big = client.post(
        "/analyze",
        files={"file": ("huge.jpg", big_payload, "image/jpeg")},
    )
    assert resp_big.status_code == 413
