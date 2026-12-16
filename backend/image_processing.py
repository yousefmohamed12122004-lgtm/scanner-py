import base64
import io
from dataclasses import dataclass

import cv2
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB
MODEL_INPUT_SIZE = (640, 640)


class ImageValidationError(ValueError):
    """Raised when an uploaded file is not a valid supported image."""


@dataclass
class ProcessedXRay:
    model_input_image: Image.Image
    enhanced_image_b64: str
    edge_image_b64: str
    histogram: list[int]
    metrics: dict[str, float | int]
    processing_steps: list[str]


def _encode_jpeg_base64(image_array: np.ndarray) -> str:
    """Encode a grayscale or BGR/RGB OpenCV array to a base64 JPEG data URL without EXIF."""
    ok, buffer = cv2.imencode(".jpg", image_array, [int(cv2.IMWRITE_JPEG_QUALITY), 90])
    if not ok:
        raise ImageValidationError("Failed to encode processed image.")
    encoded = base64.b64encode(buffer.tobytes()).decode("ascii")
    return f"data:image/jpeg;base64,{encoded}"


def process_xray_image(image_bytes: bytes) -> ProcessedXRay:
    """Validate and preprocess an X-ray image in memory using Pillow and OpenCV."""
    if not image_bytes:
        raise ImageValidationError("Uploaded file is empty.")

    if len(image_bytes) > MAX_FILE_SIZE_BYTES:
        raise ImageValidationError("Image exceeds the 10 MB maximum file size.")

    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            if img.format not in ALLOWED_FORMATS:
                raise ImageValidationError(
                    "Unsupported image format. Please upload JPG, JPEG, PNG, or WEBP."
                )
            # Load full pixel data to catch truncated or corrupted files early
            img.load()
            # 2. Correct EXIF orientation (and drop EXIF metadata by converting to RGB array)
            transposed = ImageOps.exif_transpose(img)
            # 3. Convert to RGB
            rgb_pil = transposed.convert("RGB")
    except ImageValidationError:
        raise
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise ImageValidationError("Invalid or corrupted image file.") from exc

    rgb_array = np.array(rgb_pil, dtype=np.uint8)
    height, width = rgb_array.shape[:2]
    if width == 0 or height == 0:
        raise ImageValidationError("Image dimensions are invalid.")

    # 4 & 5. Resize minimally processed RGB image to 640x640 for the AI model
    model_rgb_array = cv2.resize(
        rgb_array, MODEL_INPUT_SIZE, interpolation=cv2.INTER_AREA
    )
    model_input_image = Image.fromarray(model_rgb_array)

    # 6. Grayscale + CLAHE contrast enhancement for display
    gray = cv2.cvtColor(rgb_array, cv2.COLOR_RGB2GRAY)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    enhanced_gray = clahe.apply(gray)

    # 7. Canny edge detection for display
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(blurred, threshold1=50, threshold2=150)

    # 8. Histogram data (256 intensity bins)
    hist = cv2.calcHist([gray], [0], None, [256], [0, 256]).flatten().astype(int).tolist()

    # 9. Image metrics
    mean_brightness = round(float(np.mean(gray)), 2)
    std_deviation = round(float(np.std(gray)), 2)
    contrast = round(min(1.0, float(std_deviation / 127.5)), 2)

    metrics: dict[str, float | int] = {
        "width": int(width),
        "height": int(height),
        "mean_brightness": mean_brightness,
        "std_deviation": std_deviation,
        "contrast": contrast,
    }

    processing_steps = [
        "Image validation",
        "EXIF orientation correction",
        "RGB conversion",
        "Resize to 640x640",
        "CLAHE contrast enhancement",
        "Canny edge detection",
        "Roboflow AI classification",
    ]

    return ProcessedXRay(
        model_input_image=model_input_image,
        enhanced_image_b64=_encode_jpeg_base64(enhanced_gray),
        edge_image_b64=_encode_jpeg_base64(edges),
        histogram=hist,
        metrics=metrics,
        processing_steps=processing_steps,
    )
