"""Privacy redaction and local classifier helper tests."""

from backend.services.local_emotion_classifier import LocalEmotionClassifier
from backend.services.ml_text_classifiers import offline_classifiers
from backend.services.field_encryption import (
    decrypt_sensitive_field,
    encrypt_sensitive_field,
)
from backend.utils.privacy import redact_sensitive_text
from config import Config


def test_common_identifiers_are_redacted():
    text = (
        "手机 13800138000，邮箱 alice@example.com，"
        "身份证 11010519491231002X，卡号 6222 0212 3456 7890"
    )

    redacted = redact_sensitive_text(text)

    assert "13800138000" not in redacted
    assert "alice@example.com" not in redacted
    assert "11010519491231002X" not in redacted
    assert "6222 0212 3456 7890" not in redacted
    assert "[REDACTED_PHONE]" in redacted
    assert "[REDACTED_EMAIL]" in redacted


def test_emotion_label_mapping_supports_chinese_and_english():
    assert LocalEmotionClassifier._map_label("sadness") == "sad"
    assert LocalEmotionClassifier._map_label("joy") == "happy"
    assert LocalEmotionClassifier._map_label("焦虑") == "anxious"
    assert LocalEmotionClassifier._map_label("neutral") == "neutral"


def test_offline_emotion_classifier_predicts_anxiety():
    emotion, confidence, _ranked = offline_classifiers.predict_emotion(
        "我最近一直担心，心里很焦虑，晚上也睡不好"
    )

    assert emotion == "anxious"
    assert 0 < confidence <= 1


def test_offline_intent_classifier_predicts_advice_request():
    intent, confidence, _ranked = offline_classifiers.predict_intent(
        "你能告诉我怎么缓解压力吗"
    )

    assert intent == "advice"
    assert 0 < confidence <= 1


def test_optional_field_encryption_round_trip(monkeypatch):
    monkeypatch.setattr(Config, "DATA_ENCRYPTION_KEY", "test-encryption-secret")
    plaintext = '{"contact":"trusted-person"}'

    encrypted = encrypt_sensitive_field(plaintext)

    assert encrypted.startswith("enc:v1:")
    assert plaintext not in encrypted
    assert decrypt_sensitive_field(encrypted) == plaintext
