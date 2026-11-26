"""Authenticated multimodal upload analysis endpoints."""

import uuid
import asyncio
import os
import threading
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from fastapi.responses import Response
from pydantic.v1 import BaseModel, Field

from backend.auth.access import require_user_scope
from backend.models import ChatRequest, ChatResponse
from backend.routers.chat import chat_service
from backend.services.attachment_parser import attachment_parser


router = APIRouter(prefix="/multimodal", tags=["多模态"])

# 多模态路由会先把上传文件写入 tmp/multimodal，再在 finally 中删除。
# 图像、音频和视频分析属于辅助线索，不能用于身份识别或心理诊断。
# 重型模型缺失时返回稳定 503/422，而不是让整个 API 进程失败。

PROJECT_ROOT = Path(__file__).resolve().parents[2]
MULTIMODAL_DIR = PROJECT_ROOT / "tmp" / "multimodal"
MULTIMODAL_DIR.mkdir(parents=True, exist_ok=True)
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
_WHISPER_MODEL = None
_WHISPER_LOCK = threading.Lock()


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=3000)
    slow: bool = False
    voice: str = Field("default", max_length=50)
    speed: float = Field(1.0, ge=0.5, le=2.0)
    emotion: str = Field("neutral", max_length=30)


async def _store_temp_upload(file: UploadFile, allowed_suffixes: set[str]) -> Path:
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in allowed_suffixes:
        raise HTTPException(status_code=400, detail="不支持的文件类型")
    content = await file.read()
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="文件不能超过 10 MB")
    target = MULTIMODAL_DIR / f"{uuid.uuid4().hex}{suffix}"
    target.write_bytes(content)
    return target


@router.post("/image/analyze")
async def analyze_image(request: Request, image_file: UploadFile = File(...)):
    require_user_scope(request, None)
    target = await _store_temp_upload(
        image_file,
        {".jpg", ".jpeg", ".png", ".gif", ".webp"},
    )
    try:
        result = attachment_parser.extract(target, image_file.content_type)
        return {
            "filename": image_file.filename,
            "ocr_text": result["content"],
            "method": result["method"],
            "warning": result["warning"],
            "metadata": result["metadata"],
        }
    finally:
        target.unlink(missing_ok=True)


@router.post("/image/emotion")
async def analyze_image_emotion(request: Request, image_file: UploadFile = File(...)):
    require_user_scope(request, None)
    target = await _store_temp_upload(
        image_file,
        {".jpg", ".jpeg", ".png", ".gif", ".webp"},
    )
    try:
        result = _visual_emotion_from_image(target)
        ocr = attachment_parser.extract(target, image_file.content_type)
        return {
            "filename": image_file.filename,
            "modality": "image",
            "emotion": result["emotion"],
            "intensity": result["intensity"],
            "confidence": result["confidence"],
            "visual_cues": result["visual_cues"],
            "ocr_text": ocr.get("content", ""),
            "warning": "视觉颜色情绪仅作辅助线索，不能据此判断真实心理状态。",
        }
    finally:
        target.unlink(missing_ok=True)


@router.post("/audio/emotion")
async def analyze_audio_emotion(request: Request, audio_file: UploadFile = File(...)):
    require_user_scope(request, None)
    target = await _store_temp_upload(
        audio_file,
        {".wav"},
    )
    try:
        return _audio_emotion_from_wav(target)
    finally:
        target.unlink(missing_ok=True)


@router.post("/video/analyze")
async def analyze_video_emotion(request: Request, video_file: UploadFile = File(...)):
    require_user_scope(request, None)
    target = await _store_temp_upload(
        video_file,
        {".mp4", ".mov", ".avi", ".webm"},
    )
    try:
        return _video_emotion_summary(target)
    finally:
        target.unlink(missing_ok=True)


@router.post("/audio/transcribe")
async def transcribe_audio(request: Request, audio_file: UploadFile = File(...)):
    require_user_scope(request, None)
    target = await _store_temp_upload(
        audio_file,
        {".wav", ".mp3", ".m4a", ".webm", ".ogg"},
    )
    try:
        try:
            import whisper
        except ImportError:
            raise HTTPException(
                status_code=503,
                detail=(
                    "服务端语音识别依赖未安装。当前前端浏览器语音输入仍可直接使用；"
                    "如需上传音频转写，请配置本地 Whisper。"
                ),
            )
        try:
            def _load_model():
                global _WHISPER_MODEL
                with _WHISPER_LOCK:
                    if _WHISPER_MODEL is None:
                        model_name = os.getenv("WHISPER_MODEL", "tiny")
                        download_root = PROJECT_ROOT / "data" / "models" / "whisper"
                        download_root.mkdir(parents=True, exist_ok=True)
                        _WHISPER_MODEL = whisper.load_model(
                            model_name,
                            download_root=str(download_root),
                            device="cpu",
                        )
                return _WHISPER_MODEL

            model = await asyncio.to_thread(_load_model)
            if target.suffix.lower() == ".wav":
                import wave
                import numpy as np

                with wave.open(str(target), "rb") as audio:
                    channels = audio.getnchannels()
                    sample_width = audio.getsampwidth()
                    frame_rate = audio.getframerate()
                    frames = audio.readframes(audio.getnframes())
                if sample_width != 2:
                    raise ValueError("WAV 必须使用 16-bit PCM")
                samples = np.frombuffer(frames, dtype=np.int16).astype(np.float32)
                samples /= 32768.0
                if channels > 1:
                    samples = samples.reshape(-1, channels).mean(axis=1)
                if frame_rate != 16000:
                    raise ValueError("WAV 采样率必须为 16kHz")
                result = await asyncio.to_thread(
                    model.transcribe,
                    samples,
                    language="zh",
                    fp16=False,
                    condition_on_previous_text=False,
                )
            else:
                result = await asyncio.to_thread(
                    model.transcribe,
                    str(target),
                    language="zh",
                    fp16=False,
                )
            return {
                "text": str(result.get("text", "")).strip(),
                "language": result.get("language", "zh"),
                "engine": "local_whisper",
                "success": True,
            }
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"语音识别失败: {exc}")
    finally:
        target.unlink(missing_ok=True)


@router.post("/tts")
async def synthesize_speech(payload: TTSRequest, request: Request):
    require_user_scope(request, None)
    try:
        from gtts import gTTS
        from io import BytesIO

        def _synthesize():
            buffer = BytesIO()
            gTTS(
                text=payload.text,
                lang="zh",
                slow=payload.slow or payload.speed < 0.9,
            ).write_to_fp(buffer)
            return buffer.getvalue()

        audio_data = await asyncio.wait_for(
            asyncio.to_thread(_synthesize),
            timeout=15,
        )
        return Response(
            content=audio_data,
            media_type="audio/mpeg",
            headers={
                "Content-Disposition": 'inline; filename="xinyu-tts.mp3"',
                "X-TTS-Voice": payload.voice,
                "X-TTS-Speed": str(payload.speed),
                "X-TTS-Emotion": payload.emotion,
            },
        )
    except asyncio.TimeoutError as exc:
        raise HTTPException(
            status_code=504,
            detail="服务端语音合成超时，请使用浏览器语音播报。",
        ) from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"语音合成暂时不可用: {exc}")


@router.post("/chat", response_model=ChatResponse)
async def multimodal_chat(payload: ChatRequest, request: Request):
    payload.user_id = require_user_scope(request, payload.user_id)
    return await chat_service.chat(payload, use_memory_system=True)


def _visual_emotion_from_image(path: Path):
    try:
        import cv2
        import numpy as np
    except ImportError as exc:
        raise HTTPException(status_code=503, detail="图像情绪分析依赖未安装") from exc
    image = cv2.imread(str(path))
    if image is None:
        raise HTTPException(status_code=422, detail="无法读取图片")
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    hue = float(np.mean(hsv[:, :, 0]))
    saturation = float(np.mean(hsv[:, :, 1]))
    brightness = float(np.mean(hsv[:, :, 2]))
    if brightness < 65:
        emotion, confidence = "sadness", 0.45
    elif saturation > 145 and (hue < 12 or hue > 165):
        emotion, confidence = "anger", 0.48
    elif 70 <= hue <= 160 and brightness >= 90:
        emotion, confidence = "calm", 0.52
    else:
        emotion, confidence = "joy", 0.42
    intensity = round(
        max(1.0, min(10.0, 2.5 + saturation / 35 + abs(brightness - 128) / 35)),
        1,
    )
    return {
        "emotion": emotion,
        "intensity": intensity,
        "confidence": confidence,
        "visual_cues": {
            "average_hue": round(hue, 1),
            "average_saturation": round(saturation, 1),
            "average_brightness": round(brightness, 1),
        },
    }


def _audio_emotion_from_wav(path: Path):
    try:
        import numpy as np
        import wave

        with wave.open(str(path), "rb") as audio:
            channels = audio.getnchannels()
            sample_width = audio.getsampwidth()
            frame_rate = audio.getframerate()
            frames = audio.readframes(audio.getnframes())
        dtype = np.int16 if sample_width == 2 else np.uint8
        samples = np.frombuffer(frames, dtype=dtype).astype(np.float32)
        if channels > 1:
            samples = samples.reshape(-1, channels).mean(axis=1)
        samples = samples / (32768.0 if sample_width == 2 else 128.0)
        if samples.size == 0:
            raise ValueError("empty audio")
        rms = float(np.sqrt(np.mean(samples**2)))
        zero_crossing = float(np.mean(np.abs(np.diff(np.sign(samples))) > 0))
        if rms > 0.18 and zero_crossing > 0.12:
            emotion = "anxious"
        elif rms < 0.025 and zero_crossing < 0.05:
            emotion = "calm"
        elif zero_crossing > 0.18:
            emotion = "tense"
        else:
            emotion = "neutral"
        return {
            "modality": "audio",
            "emotion": emotion,
            "intensity": round(min(10.0, max(1.0, rms * 40)), 1),
            "confidence": 0.45,
            "features": {
                "rms": round(rms, 5),
                "zero_crossing_rate": round(zero_crossing, 5),
                "frame_rate": frame_rate,
            },
            "warning": "音频声学情绪只反映语速、能量和音高线索，不等同于真实情绪判断。",
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"WAV 音频分析失败: {exc}")


def _video_emotion_summary(path: Path):
    try:
        import cv2
        import numpy as np
    except ImportError as exc:
        raise HTTPException(status_code=503, detail="视频情绪分析依赖未安装") from exc
    capture = cv2.VideoCapture(str(path))
    if not capture.isOpened():
        raise HTTPException(status_code=422, detail="无法读取视频")
    frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    fps = float(capture.get(cv2.CAP_PROP_FPS) or 0)
    sample_indexes = set(
        np.linspace(0, max(0, frame_count - 1), num=min(12, max(1, frame_count)), dtype=int)
    ) if frame_count else {0}
    timeline = []
    for index in sorted(sample_indexes):
        capture.set(cv2.CAP_PROP_POS_FRAMES, int(index))
        ok, frame = capture.read()
        if not ok:
            continue
        hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
        brightness = float(np.mean(hsv[:, :, 2]))
        saturation = float(np.mean(hsv[:, :, 1]))
        timeline.append(
            {
                "second": round(index / fps, 2) if fps else index,
                "emotion": "calm" if brightness >= 90 else "sadness",
                "brightness": round(brightness, 1),
                "saturation": round(saturation, 1),
            }
        )
    capture.release()
    calm_count = sum(1 for item in timeline if item["emotion"] == "calm")
    return {
        "modality": "video",
        "emotion": "calm" if calm_count >= len(timeline) / 2 else "sadness",
        "duration_seconds": round(frame_count / fps, 2) if fps else None,
        "sampled_frames": len(timeline),
        "timeline": timeline,
        "warning": "视频视觉线索只做趋势参考，不做面部身份识别或心理诊断。",
    }
