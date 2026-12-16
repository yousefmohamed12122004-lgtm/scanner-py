import base64
import io
from dataclasses import dataclass

import cv2
import numpy as np
import torch
import torchxrayvision as xrv
from PIL import Image, ImageOps, UnidentifiedImageError

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB

# Conservative deterministic OpenCV gate thresholds
MIN_DIMENSION_PX = 128
MIN_ASPECT_RATIO = 0.45
MAX_ASPECT_RATIO = 2.20
MAX_MEAN_SATURATION = 45.0       # HSV S channel [0..255]
MAX_COLORFUL_PIXEL_RATIO = 0.25  # Pixels with max(R,G,B)-min(R,G,B) > 30
MIN_GRAYSCALE_PIXEL_RATIO = 0.65 # Pixels with max(R,G,B)-min(R,G,B) <= 25
MIN_STD_DEVIATION = 12.0
MIN_DYNAMIC_RANGE_P5_P95 = 25.0


class ImageValidationError(ValueError):
    """Raised when an uploaded file is not a valid supported image."""


class ImageGateRejection(ValueError):
    """Raised when deterministic OpenCV checks reject a non-X-ray image."""


@dataclass
class ProcessedXRay:
    pathology_tensor: torch.Tensor
    segmentation_tensor: torch.Tensor
    clean_preview_b64: str
    enhanced_image_b64: str
    edge_image_b64: str
    histogram: list[int]
    metrics: dict[str, float | int]


def _encode_jpeg_base64(image_array: np.ndarray) -> str:
    """Encode a grayscale or BGR OpenCV array to a base64 JPEG data URL without EXIF."""
    ok, buffer = cv2.imencode(".jpg", image_array, [int(cv2.IMWRITE_JPEG_QUALITY), 90])
    if not ok:
        raise ImageValidationError("فشل ترميز الصورة المعالجة.")
    encoded = base64.b64encode(buffer.tobytes()).decode("ascii")
    return f"data:image/jpeg;base64,{encoded}"


def _run_deterministic_opencv_gate(rgb_array: np.ndarray, gray: np.ndarray) -> dict[str, float | int]:
    """Run conservative OpenCV/NumPy checks to reject obvious non-X-ray uploads."""
    height, width = gray.shape[:2]

    if width < MIN_DIMENSION_PX or height < MIN_DIMENSION_PX:
        raise ImageGateRejection(
            f"أبعاد الصورة صغيرة جداً ({width}×{height}). الحد الأدنى المطلوب هو {MIN_DIMENSION_PX}×{MIN_DIMENSION_PX} بكسل."
        )

    aspect_ratio = width / float(height)
    if aspect_ratio < MIN_ASPECT_RATIO or aspect_ratio > MAX_ASPECT_RATIO:
        raise ImageGateRejection(
            "نسبة أبعاد الصورة غير متوافقة مع صورة أشعة سينية للصدر (الصورة عريضة جداً أو طويلة جداً)."
        )

    # Colorfulness / saturation & grayscale-ratio checks
    hsv = cv2.cvtColor(rgb_array, cv2.COLOR_RGB2HSV)
    mean_saturation = float(np.mean(hsv[:, :, 1]))

    channel_spread = np.max(rgb_array, axis=2).astype(np.int16) - np.min(rgb_array, axis=2).astype(np.int16)
    colorful_ratio = float(np.mean(channel_spread > 30))
    grayscale_ratio = float(np.mean(channel_spread <= 25))

    if (
        mean_saturation > MAX_MEAN_SATURATION
        or colorful_ratio > MAX_COLORFUL_PIXEL_RATIO
        or grayscale_ratio < MIN_GRAYSCALE_PIXEL_RATIO
    ):
        raise ImageGateRejection(
            "الصورة تحتوي على ألوان مرتفعة ولا تبدو كصورة أشعة سينية رمادية للصدر (مثل لقطات الشاشة أو الصور الفوتوغرافية الملونة)."
        )

    # Blank / near-uniform check
    std_deviation = round(float(np.std(gray)), 2)
    p5, p95 = np.percentile(gray, [5, 95])
    if std_deviation < MIN_STD_DEVIATION or float(p95 - p5) < MIN_DYNAMIC_RANGE_P5_P95:
        raise ImageGateRejection(
            "الصورة شبه فارغة أو ذات تباين منخفض جداً ولا تحتوي على تفاصيل أشعة سينية واضحة."
        )

    mean_brightness = round(float(np.mean(gray)), 2)
    contrast = round(min(1.0, float(std_deviation / 127.5)), 2)

    return {
        "width": int(width),
        "height": int(height),
        "mean_brightness": mean_brightness,
        "std_deviation": std_deviation,
        "contrast": contrast,
    }


def build_xrv_tensors(gray_uint8: np.ndarray) -> tuple[torch.Tensor, torch.Tensor]:
    """
    Preprocess an 8-bit grayscale image for TorchXRayVision:
    - Normalize [0..255] -> [-1024..1024] via xrv.datasets.normalize(img, 255)
    - Center crop via XRayCenterCrop
    - Resize to 224x224 for DenseNet and 512x512 for PSPNet
    """
    normalized = xrv.datasets.normalize(gray_uint8.astype(np.float32), 255)
    img_chw = normalized[None, :, :]  # [1, H, W]

    crop = xrv.datasets.XRayCenterCrop()
    cropped = crop(img_chw)

    resizer_224 = xrv.datasets.XRayResizer(224, engine="cv2")
    resized_224 = resizer_224(cropped)
    pathology_tensor = torch.from_numpy(np.ascontiguousarray(resized_224)).unsqueeze(0).float()

    resizer_512 = xrv.datasets.XRayResizer(512, engine="cv2")
    resized_512 = resizer_512(cropped)
    segmentation_tensor = torch.from_numpy(np.ascontiguousarray(resized_512)).unsqueeze(0).float()

    return pathology_tensor, segmentation_tensor


def process_xray_image(image_bytes: bytes) -> tuple[ProcessedXRay | None, dict[str, str] | None, dict[str, object] | None]:
    """
    Decode, EXIF-correct, run deterministic OpenCV gate, and prepare TorchXRayVision tensors + display images.
    Returns (processed, invalid_payload, display_bundle).
    """
    if not image_bytes:
        raise ImageValidationError("الملف المرفوع فارغ.")

    if len(image_bytes) > MAX_FILE_SIZE_BYTES:
        raise ImageValidationError("حجم الصورة يتجاوز الحد الأقصى المسموح به (10 ميجابايت).")

    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            if img.format not in ALLOWED_FORMATS:
                raise ImageValidationError(
                    "صيغة الصورة غير مدعومة. يرجى رفع صورة بصيغة JPG أو JPEG أو PNG أو WEBP."
                )
            img.load()
            transposed = ImageOps.exif_transpose(img)
            rgb_pil = transposed.convert("RGB")
    except ImageValidationError:
        raise
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise ImageValidationError("ملف الصورة غير صالح أو تالف.") from exc

    rgb_array = np.array(rgb_pil, dtype=np.uint8)
    gray = cv2.cvtColor(rgb_array, cv2.COLOR_RGB2GRAY)

    # Display outputs (always EXIF-stripped)
    bgr_for_preview = cv2.cvtColor(rgb_array, cv2.COLOR_RGB2BGR)
    clean_preview_b64 = _encode_jpeg_base64(bgr_for_preview)

    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    enhanced_gray = clahe.apply(gray)
    enhanced_image_b64 = _encode_jpeg_base64(enhanced_gray)

    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(blurred, threshold1=50, threshold2=150)
    edge_image_b64 = _encode_jpeg_base64(edges)

    histogram = cv2.calcHist([gray], [0], None, [256], [0, 256]).flatten().astype(int).tolist()

    height, width = gray.shape[:2]
    std_dev = round(float(np.std(gray)), 2)
    fallback_metrics: dict[str, float | int] = {
        "width": int(width),
        "height": int(height),
        "mean_brightness": round(float(np.mean(gray)), 2),
        "std_deviation": std_dev,
        "contrast": round(min(1.0, float(std_dev / 127.5)), 2),
    }

    display_bundle: dict[str, object] = {
        "original_image": clean_preview_b64,
        "enhanced_image": enhanced_image_b64,
        "edge_image": edge_image_b64,
        "histogram": histogram,
        "metrics": fallback_metrics,
    }

    try:
        metrics = _run_deterministic_opencv_gate(rgb_array, gray)
        display_bundle["metrics"] = metrics
    except ImageGateRejection as exc:
        return None, {"reason": str(exc)}, display_bundle

    pathology_tensor, segmentation_tensor = build_xrv_tensors(gray)

    processed = ProcessedXRay(
        pathology_tensor=pathology_tensor,
        segmentation_tensor=segmentation_tensor,
        clean_preview_b64=clean_preview_b64,
        enhanced_image_b64=enhanced_image_b64,
        edge_image_b64=edge_image_b64,
        histogram=histogram,
        metrics=metrics,
    )
    return processed, None, display_bundle
