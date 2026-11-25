"""Optional local transformer emotion classifier with keyword fallback."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any, Dict, Optional

from config import Config


logger = logging.getLogger(__name__)


class LocalEmotionClassifier:
    """Load a user-provided local text-classification model only."""

    def __init__(self):
        self._pipeline = None
        self._load_attempted = False

    @property
    def available(self) -> bool:
        self._ensure_loaded()
        return self._pipeline is not None

    def _ensure_loaded(self):
        if self._load_attempted:
            return
        self._load_attempted = True
        model_path = (Config.EMOTION_MODEL_PATH or "").strip()
        if not model_path or not Path(model_path).exists():
            return
        try:
            from transformers import pipeline

            self._pipeline = pipeline(
                "text-classification",
                model=model_path,
                tokenizer=model_path,
                top_k=None,
                local_files_only=True,
            )
            logger.info("本地情绪分类模型已加载: %s", model_path)
        except Exception as exc:
            logger.warning("本地情绪模型加载失败，使用关键词降级: %s", exc)

    def analyze(self, text: str) -> Optional[Dict[str, Any]]:
        self._ensure_loaded()
        if self._pipeline is None:
            from backend.services.ml_text_classifiers import offline_classifiers

            emotion, confidence, ranked = offline_classifiers.predict_emotion(text)
            return {
                "emotion": emotion,
                "emotion_intensity": round(
                    min(10.0, max(1.0, confidence * 12 + 2)),
                    1,
                ),
                "confidence": round(confidence, 3),
                "dominant_emotions": [item[0] for item in ranked],
                "emotion_trend": "stable",
                "source": "offline_linear_ml",
            }
        try:
            raw = self._pipeline(text)
            scores = raw[0] if raw and isinstance(raw[0], list) else raw
            if isinstance(scores, dict):
                scores = [scores]
            if not scores:
                return None
            ranked = sorted(
                scores,
                key=lambda item: float(item.get("score", 0)),
                reverse=True,
            )
            top = ranked[0]
            emotion = self._map_label(str(top.get("label", "")))
            confidence = float(top.get("score", 0))
            return {
                "emotion": emotion,
                "emotion_intensity": round(min(10.0, max(1.0, confidence * 10)), 1),
                "confidence": round(confidence, 3),
                "dominant_emotions": [
                    self._map_label(str(item.get("label", "")))
                    for item in ranked[:3]
                ],
                "emotion_trend": "stable",
                "source": "local_transformer",
            }
        except Exception as exc:
            logger.warning("本地情绪分类失败，使用关键词降级: %s", exc)
            return None

    @staticmethod
    def _map_label(label: str) -> str:
        value = label.lower()
        mapping = (
            ("joy", "happy"),
            ("happy", "happy"),
            ("positive", "happy"),
            ("开心", "happy"),
            ("快乐", "happy"),
            ("sad", "sad"),
            ("sadness", "sad"),
            ("negative", "sad"),
            ("难过", "sad"),
            ("悲伤", "sad"),
            ("anger", "angry"),
            ("angry", "angry"),
            ("愤怒", "angry"),
            ("fear", "anxious"),
            ("anxiety", "anxious"),
            ("焦虑", "anxious"),
            ("恐惧", "anxious"),
            ("surprise", "excited"),
            ("excited", "excited"),
            ("love", "grateful"),
            ("gratitude", "grateful"),
            ("neutral", "neutral"),
        )
        for token, emotion in mapping:
            if token in value:
                return emotion
        return "neutral"


local_emotion_classifier = LocalEmotionClassifier()
