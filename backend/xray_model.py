import gc
import logging
import math
import os
import threading
import time
from typing import Any

import numpy as np
import torch
import torchxrayvision as xrv
from starlette.concurrency import run_in_threadpool

logger = logging.getLogger("xray_model")

DEFAULT_WEIGHTS = "densenet121-res224-all"

# Conservative anatomical segmentation thresholds (on 512x512 PSPNet sigmoid masks)
SEG_MASK_THRESHOLD = 0.5
MIN_LUNG_AREA_RATIO = 0.025  # >= 2.5% of image area per lung
MAX_LUNG_AREA_RATIO = 0.45   # <= 45% of image area per lung
MIN_HEART_AREA_RATIO = 0.015 # >= 1.5% of image area
MAX_HEART_AREA_RATIO = 0.35  # <= 35% of image area
MIN_LUNG_SEPARATION_X = 0.12 # Minimum horizontal centroid separation (fraction of width)


class ModelUnavailableError(RuntimeError):
    """Raised when required TorchXRayVision models are loading or unavailable."""


class AnatomyGateRejection(ValueError):
    """Raised when anatomical segmentation indicates the image is not a plausible frontal chest X-ray."""


def is_mock_mode() -> bool:
    return os.getenv("MOCK_AI", "false").strip().lower() in {"1", "true", "yes", "on"}


def get_weights_name() -> str:
    return os.getenv("TORCHXRAYVISION_WEIGHTS", DEFAULT_WEIGHTS).strip() or DEFAULT_WEIGHTS


def get_cache_dir() -> str | None:
    """Return configured cache directory, or None when empty/whitespace-only."""
    raw = os.getenv("TORCHXRAYVISION_CACHE_DIR", "").strip()
    if not raw:
        return None
    os.makedirs(raw, exist_ok=True)
    return raw


def _configure_torch_runtime(cache_dir: str | None) -> None:
    raw_threads = os.getenv("TORCH_NUM_THREADS", "2").strip()
    try:
        threads = max(1, min(8, int(raw_threads)))
    except ValueError:
        threads = 2
    torch.set_num_threads(threads)

    if cache_dir is not None:
        os.environ["TORCH_HOME"] = cache_dir
        torch.hub.set_dir(cache_dir)


class XRayModelManager:
    """Manages background-loaded TorchXRayVision pathology & segmentation models."""

    def __init__(self) -> None:
        self.pathology_model: Any = None
        self.segmentation_model: Any = None
        self.pathology_loaded = False
        self.segmentation_loaded = False
        self.models_loading = False
        self.model_load_error: str | None = None
        self._inference_semaphore = threading.Semaphore(1)
        self._start_lock = threading.Lock()
        self._load_started = False

    def start_background_load(self) -> bool:
        """Start loading models once in a background daemon thread. Returns True if started."""
        with self._start_lock:
            if self._load_started:
                return False
            self._load_started = True
            self.models_loading = True
            self.model_load_error = None
            thread = threading.Thread(
                target=self.load_models,
                name="xrv-model-loader",
                daemon=True,
            )
            thread.start()
            return True

    def load_models(self) -> None:
        """Load TorchXRayVision DenseNet-121 and PSPNet once."""
        t_start = time.perf_counter()
        weights_name = get_weights_name()
        cache_dir = get_cache_dir()
        _configure_torch_runtime(cache_dir)

        logger.info(
            "Starting TorchXRayVision model load (weights=%s, cache_dir=%s)",
            weights_name,
            cache_dir,
        )

        errors: list[str] = []
        try:
            model = xrv.models.DenseNet(
                weights=weights_name,
                cache_dir=cache_dir,
                apply_sigmoid=True,
            )
            model.eval()
            self.pathology_model = model
            self.pathology_loaded = True
        except Exception as exc:
            self.pathology_model = None
            self.pathology_loaded = False
            msg = f"Failed to load pathology model ({weights_name}): {exc}"
            errors.append(msg)
            logger.exception(msg)

        try:
            seg = xrv.baseline_models.chestx_det.PSPNet(cache_dir=cache_dir)
            seg.eval()
            self.segmentation_model = seg
            self.segmentation_loaded = True
        except Exception as exc:
            self.segmentation_model = None
            self.segmentation_loaded = False
            msg = f"Failed to load segmentation model (PSPNet): {exc}"
            errors.append(msg)
            logger.exception(msg)

        self.model_load_error = "; ".join(errors) if errors else None
        self.models_loading = False
        gc.collect()

        elapsed = round(time.perf_counter() - t_start, 2)
        logger.info(
            "Finished TorchXRayVision model load in %.2fs (pathology_loaded=%s, segmentation_loaded=%s, error=%s)",
            elapsed,
            self.pathology_loaded,
            self.segmentation_loaded,
            self.model_load_error,
        )

    def ensure_models_ready(self) -> None:
        if self.pathology_loaded and self.segmentation_loaded:
            return
        if self.models_loading:
            raise ModelUnavailableError(
                "جاري تحميل نماذج الذكاء الاصطناعي حالياً، يرجى إعادة المحاولة بعد قليل."
            )
        if self.model_load_error:
            raise ModelUnavailableError(
                f"تعذر تحميل نماذج TorchXRayVision على الخادم: {self.model_load_error}"
            )
        raise ModelUnavailableError(
            "نماذج TorchXRayVision غير جاهزة بعد، يرجى المحاولة مرة أخرى بعد قليل."
        )

    def _check_anatomy_masks(self, seg_probs: np.ndarray, targets: list[str]) -> None:
        """Validate Left Lung, Right Lung, and Heart masks from PSPNet [14, H, W]."""
        target_idx = {name: idx for idx, name in enumerate(targets)}
        for req in ("Left Lung", "Right Lung", "Heart"):
            if req not in target_idx:
                raise AnatomyGateRejection("تعذر التحقق من البنية التشريحية للصدر في هذه الصورة.")

        h, w = seg_probs.shape[1], seg_probs.shape[2]
        total_pixels = float(h * w)

        left_mask = seg_probs[target_idx["Left Lung"]] > SEG_MASK_THRESHOLD
        right_mask = seg_probs[target_idx["Right Lung"]] > SEG_MASK_THRESHOLD
        heart_mask = seg_probs[target_idx["Heart"]] > SEG_MASK_THRESHOLD

        left_ratio = float(np.sum(left_mask)) / total_pixels
        right_ratio = float(np.sum(right_mask)) / total_pixels
        heart_ratio = float(np.sum(heart_mask)) / total_pixels

        if (
            left_ratio < MIN_LUNG_AREA_RATIO
            or left_ratio > MAX_LUNG_AREA_RATIO
            or right_ratio < MIN_LUNG_AREA_RATIO
            or right_ratio > MAX_LUNG_AREA_RATIO
        ):
            raise AnatomyGateRejection(
                "لم يتم رصد الرئتين بشكل واضح ومناسب لصورة أشعة صدر أمامية. يرجى رفع صورة أشعة صدر أمامية واضحة."
            )

        if heart_ratio < MIN_HEART_AREA_RATIO or heart_ratio > MAX_HEART_AREA_RATIO:
            raise AnatomyGateRejection(
                "لم يتم رصد البنية التشريحية للقلب ضمن النطاق المتوقع لصورة أشعة صدر أمامية."
            )

        _, left_xs = np.where(left_mask)
        _, right_xs = np.where(right_mask)
        left_cx = float(np.mean(left_xs)) / w
        right_cx = float(np.mean(right_xs)) / w

        if (left_cx - right_cx) < MIN_LUNG_SEPARATION_X:
            raise AnatomyGateRejection(
                "توزيع الرئتين غير متوافق مع صورة أشعة صدر أمامية قياسية."
            )

        overlap = float(np.sum(left_mask & right_mask))
        min_lung_pixels = min(float(np.sum(left_mask)), float(np.sum(right_mask)))
        if min_lung_pixels > 0 and (overlap / min_lung_pixels) > 0.25:
            raise AnatomyGateRejection(
                "أقنعة الرئتين غير متماسكة ولا تتوافق مع صورة أشعة صدر أمامية."
            )

    def _run_inference_sync(
        self,
        pathology_tensor: torch.Tensor,
        segmentation_tensor: torch.Tensor,
    ) -> dict[str, float]:
        self.ensure_models_ready()

        with self._inference_semaphore:
            with torch.inference_mode():
                seg_logits = self.segmentation_model(segmentation_tensor)
                seg_probs = torch.sigmoid(seg_logits)[0].cpu().numpy()
                del seg_logits
                targets = list(getattr(self.segmentation_model, "targets", []))
                try:
                    self._check_anatomy_masks(seg_probs, targets)
                finally:
                    del seg_probs

                raw_out = self.pathology_model(pathology_tensor)
                already_prob = (
                    getattr(self.pathology_model, "op_threshs", None) is not None
                    or getattr(self.pathology_model, "apply_sigmoid", False)
                )
                if not already_prob:
                    raw_out = torch.sigmoid(raw_out)

                scores_vec = raw_out[0].detach().cpu().numpy().tolist()
                del raw_out
                labels = list(getattr(self.pathology_model, "pathologies", []))

            gc.collect()

        results: dict[str, float] = {}
        for label, val in zip(labels, scores_vec):
            if not label:
                continue
            num = float(val)
            if math.isnan(num) or math.isinf(num):
                continue
            results[str(label)] = max(0.0, min(1.0, num))

        if not results:
            raise RuntimeError("لم يُرجع النموذج أي درجات صالحة.")

        return results

    async def predict(
        self,
        pathology_tensor: torch.Tensor,
        segmentation_tensor: torch.Tensor,
        mean_brightness: float,
    ) -> tuple[dict[str, float], str]:
        if is_mock_mode():
            base = 0.62 if mean_brightness < 115 else 0.14
            demo_scores = {
                "Pneumonia": base,
                "Consolidation": round(base * 0.85, 4),
                "Infiltration": round(base * 0.78, 4),
                "Lung Opacity": round(base * 0.9, 4),
                "Atelectasis": 0.19,
                "Effusion": 0.15,
                "Cardiomegaly": 0.12,
                "Edema": 0.11,
                "Pneumothorax": 0.05,
                "Emphysema": 0.06,
                "Fibrosis": 0.07,
                "Pleural_Thickening": 0.08,
                "Nodule": 0.09,
                "Mass": 0.04,
                "Hernia": 0.02,
                "Lung Lesion": 0.06,
                "Fracture": 0.03,
                "Enlarged Cardiomediastinum": 0.10,
            }
            return demo_scores, "mock"

        scores = await run_in_threadpool(
            self._run_inference_sync,
            pathology_tensor,
            segmentation_tensor,
        )
        return scores, "torchxrayvision"


model_manager = XRayModelManager()
