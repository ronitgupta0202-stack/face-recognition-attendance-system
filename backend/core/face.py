"""Face recognition service.

The existing project used MTCNN for face detection and DeepFace
(Facenet512) embeddings.  This module keeps that implementation but loads the
models lazily, so the web application can start even on a machine where the
TensorFlow stack is temporarily unavailable.  Recognition endpoints return a
clear 503 error instead of silently marking somebody present.
"""
from __future__ import annotations

import base64
import io
import logging
import os
import sys
import threading
import time

import numpy as np
from PIL import Image

# DeepFace logs emoji status messages. Windows consoles often default to
# cp1252, which would turn a model download into a UnicodeEncodeError.
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass

logger = logging.getLogger(__name__)

# Different photos of the same face produce distances below this value.
# The existing application used 0.6 for live attendance.
DEFAULT_THRESHOLD = float(os.getenv("THRESHOLD", "0.6"))


class FaceServiceError(RuntimeError):
    def __init__(self, message: str, status: int = 503):
        super().__init__(message)
        self.status = status


class ModelManager:
    """Lazy, thread-safe singleton for the face recognition models."""

    _instance = None
    _instance_lock = threading.Lock()

    def __new__(cls):
        if cls._instance is None:
            with cls._instance_lock:
                if cls._instance is None:
                    cls._instance = super().__new__(cls)
                    cls._instance._configure()
        return cls._instance

    def _configure(self):
        self._init_lock = threading.Lock()
        self._inference_lock = threading.Lock()
        self.detector = None
        self.deepface = None
        self.ready = False
        self.error = None
        self.initialized_at = None

    def ensure_ready(self) -> None:
        if self.ready:
            return
        with self._init_lock:
            if self.ready:
                return
            started = time.time()
            logger.info("Initialising face recognition models (MTCNN + Facenet512)...")
            try:
                from mtcnn import MTCNN

                self.detector = MTCNN()

                from deepface import DeepFace

                self.deepface = DeepFace
                for image in (
                    np.zeros((160, 160, 3), dtype=np.uint8),
                    np.ones((224, 224, 3), dtype=np.uint8) * 128,
                ):
                    DeepFace.represent(
                        image,
                        model_name="Facenet512",
                        detector_backend="skip",
                        enforce_detection=False,
                    )
                self.ready = True
                self.error = None
                self.initialized_at = time.time()
                logger.info(
                    "Face models ready in %.1fs", time.time() - started
                )
            except Exception as exc:  # pragma: no cover - environment dependent
                self.error = str(exc)
                self.ready = False
                logger.exception("Face model initialisation failed")
                raise FaceServiceError(
                    "Face recognition models are unavailable. "
                    "Check the server logs / TensorFlow installation.",
                    503,
                ) from exc

    def status(self) -> dict:
        return {
            "ready": self.ready,
            "initializing": self._init_lock.locked(),
            "error": self.error,
            "initializedAt": self.initialized_at,
            "model": "Facenet512",
            "detector": "MTCNN",
        }

    def warm_up_async(self) -> None:
        def run():
            try:
                self.ensure_ready()
            except Exception:
                logger.warning("Background face model warm-up did not complete")

        threading.Thread(target=run, name="face-warmup", daemon=True).start()


model_manager = ModelManager()


def _decode_base64_image(image_b64: str) -> Image.Image:
    if not image_b64:
        raise FaceServiceError("No image supplied", 400)
    if image_b64.startswith("data:"):
        image_b64 = image_b64.split(",", 1)[1]
    try:
        raw = base64.b64decode(image_b64, validate=False)
        return Image.open(io.BytesIO(raw)).convert("RGB")
    except Exception as exc:
        raise FaceServiceError("Invalid image data", 400) from exc


def _detect_faces(rgb: np.ndarray) -> list[dict]:
    if rgb.shape[0] < 50 or rgb.shape[1] < 50:
        return []
    with model_manager._inference_lock:
        detections = model_manager.detector.detect_faces(rgb)
    faces = []
    for detection in detections:
        if detection.get("confidence", 0) < 0.85:
            continue
        x, y, w, h = detection["box"]
        x, y = max(0, x), max(0, y)
        if w <= 40 or h <= 40:
            continue
        faces.append(
            {
                "box": [int(x), int(y), int(w), int(h)],
                "face": rgb[y : y + h, x : x + w],
                "confidence": float(detection.get("confidence", 0)),
            }
        )
    return faces


def _extract_embedding(face_rgb: np.ndarray) -> np.ndarray | None:
    try:
        if face_rgb.shape[0] < 40 or face_rgb.shape[1] < 40:
            return None
        face = Image.fromarray(face_rgb.astype("uint8")).resize((160, 160))
        array = np.array(face)
        with model_manager._inference_lock:
            rep = model_manager.deepface.represent(
                array,
                model_name="Facenet512",
                detector_backend="skip",
                enforce_detection=False,
            )
        return np.asarray(rep[0]["embedding"], dtype=np.float32)
    except Exception:
        logger.exception("Embedding extraction failed")
        return None


def _average_embedding(student: dict) -> np.ndarray | None:
    embeddings = student.get("embeddings") or student.get("embedding")
    if not embeddings:
        return None
    try:
        if isinstance(embeddings, np.ndarray):
            return embeddings.astype(np.float32)
        if embeddings and isinstance(embeddings[0], (list, tuple, np.ndarray)):
            return np.mean(np.asarray(embeddings, dtype=np.float32), axis=0)
        return np.asarray(embeddings, dtype=np.float32)
    except Exception:
        return None


def extract_embeddings_from_images(
    images: list[str], allow_precropped: bool = False
) -> tuple[list[list[float]], list[str]]:
    """Register a face from browser images.

    Returns (embeddings, errors).  By default every image must contain exactly
    one detectable face.  ``allow_precropped`` additionally accepts curated
    face-crop files (used only by the demo importer), where MTCNN may reject an
    image because the face fills the whole frame.
    """
    model_manager.ensure_ready()
    embeddings: list[list[float]] = []
    errors: list[str] = []
    for index, image_b64 in enumerate(images):
        try:
            rgb = np.array(_decode_base64_image(image_b64))
        except FaceServiceError as exc:
            errors.append(f"Image {index + 1}: {exc}")
            continue
        faces = _detect_faces(rgb)
        if len(faces) == 1:
            embedding = _extract_embedding(faces[0]["face"])
        elif allow_precropped:
            embedding = _extract_embedding(rgb)
        else:
            errors.append(
                f"Image {index + 1}: exactly one clear face is required "
                f"(detected {len(faces)})"
            )
            continue
        if embedding is None:
            errors.append(f"Image {index + 1}: could not extract face features")
            continue
        embeddings.append(embedding.tolist())
    return embeddings, errors


def recognize_students(
    image_b64: str, students: list[dict], threshold: float = DEFAULT_THRESHOLD
) -> list[dict]:
    """Detect faces in an image and match them against the supplied roster.

    Only students explicitly passed by the caller (the session roster) are
    considered.  Faces that are not a confident match are returned with
    ``match: None`` and are never treated as present by the caller.
    """
    model_manager.ensure_ready()
    rgb = np.array(_decode_base64_image(image_b64))
    faces = _detect_faces(rgb)
    if not faces:
        return []

    candidates = []
    for student in students:
        emb = _average_embedding(student)
        if emb is not None:
            candidates.append((student, emb))

    from scipy.spatial.distance import cosine

    results = []
    for face in faces:
        embedding = _extract_embedding(face["face"])
        if embedding is None:
            results.append(
                {
                    "box": face["box"],
                    "match": None,
                    "distance": None,
                    "confidence": None,
                    "status": "error",
                    "message": "Could not extract face features",
                }
            )
            continue

        best_student = None
        best_distance = float("inf")
        for student, stored in candidates:
            try:
                distance = float(cosine(embedding, stored))
            except Exception:
                continue
            if distance < best_distance:
                best_distance = distance
                best_student = student

        if best_student is not None and best_distance < threshold:
            results.append(
                {
                    "box": face["box"],
                    "match": {
                        "studentRecordId": str(best_student["_id"]),
                        "rollNo": best_student.get("studentId"),
                        "name": best_student.get("studentName"),
                    },
                    "distance": round(best_distance, 4),
                    "confidence": round((1 - best_distance) * 100, 1),
                    "detectionConfidence": round(face["confidence"] * 100, 1),
                    "status": "recognized",
                    "message": "Face recognised",
                }
            )
        else:
            results.append(
                {
                    "box": face["box"],
                    "match": None,
                    "distance": (
                        round(best_distance, 4)
                        if best_distance != float("inf")
                        else None
                    ),
                    "confidence": None,
                    "detectionConfidence": round(face["confidence"] * 100, 1),
                    "status": "no_match",
                    "message": "Face not recognised in this class roster",
                }
            )
    return results
