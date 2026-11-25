import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import styled from 'styled-components';
import { Mic, MicOff, PhoneOff, Volume2 } from 'lucide-react';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import ChatAPI from '../services/ChatAPI';

const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 4600;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.72);
  backdrop-filter: blur(9px);
`;

const Panel = styled(motion.section)`
  width: min(520px, 100%);
  min-height: 460px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px;
  color: var(--text-primary);
  text-align: center;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 24px;
  box-shadow: 0 28px 90px rgba(15, 23, 42, 0.4);
`;

const Orb = styled(motion.div)`
  width: 148px;
  height: 148px;
  display: grid;
  place-items: center;
  color: #fff;
  background: linear-gradient(145deg, #60a5fa, #2563eb);
  border-radius: 50%;
  box-shadow: 0 0 0 24px var(--accent-soft);
`;

const Wave = styled.div`
  height: 34px;
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 22px 0 14px;

  span {
    width: 4px;
    height: ${(props) => `${8 + (props.$index % 6) * 4}px`};
    background: var(--accent-primary);
    border-radius: 999px;
    animation: voiceWave 0.9s ease-in-out ${(props) => props.$index * 0.06}s infinite alternate;
  }

  @keyframes voiceWave {
    from { transform: scaleY(0.45); opacity: 0.45; }
    to { transform: scaleY(1.2); opacity: 1; }
  }
`;

const Transcript = styled.p`
  min-height: 58px;
  margin: 0;
  color: var(--text-secondary);
  font-size: 14px;
  line-height: 1.65;
`;

const Controls = styled.div`
  display: flex;
  gap: 14px;
  margin-top: 26px;

  button {
    width: 52px;
    height: 52px;
    display: grid;
    place-items: center;
    color: var(--text-secondary);
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    border-radius: 50%;
    cursor: pointer;
  }

  button.end {
    color: #fff;
    background: var(--danger);
    border-color: var(--danger);
  }
`;

const ManualFallback = styled.form`
  width: 100%;
  display: flex;
  gap: 8px;
  margin-top: 22px;

  input {
    min-width: 0;
    flex: 1;
    height: 38px;
    padding: 0 11px;
    color: var(--text-primary);
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    border-radius: 9px;
    outline: none;
    font: inherit;
    font-size: 12px;
  }

  button {
    min-width: 64px;
    height: 38px;
    color: var(--accent-primary);
    background: var(--accent-soft);
    border: 1px solid transparent;
    border-radius: 9px;
    cursor: pointer;
    font: inherit;
    font-size: 11px;
    font-weight: 700;
  }
`;

const writeAscii = (view, offset, value) => {
  for (let index = 0; index < value.length; index += 1) {
    view.setUint8(offset + index, value.charCodeAt(index));
  }
};

const encodeWav = (audioBuffer) => {
  const targetRate = 16000;
  const sourceLength = audioBuffer.length;
  const outputLength = Math.max(
    1,
    Math.round((sourceLength / audioBuffer.sampleRate) * targetRate)
  );
  const channels = audioBuffer.numberOfChannels;
  const samples = new Float32Array(outputLength);
  for (let outputIndex = 0; outputIndex < outputLength; outputIndex += 1) {
    const sourceIndex = Math.min(
      sourceLength - 1,
      Math.floor((outputIndex / targetRate) * audioBuffer.sampleRate)
    );
    let value = 0;
    for (let channel = 0; channel < channels; channel += 1) {
      value += audioBuffer.getChannelData(channel)[sourceIndex] || 0;
    }
    samples[outputIndex] = value / Math.max(1, channels);
  }
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (const sample of samples) {
    const value = Math.max(-1, Math.min(1, sample));
    view.setInt16(
      offset,
      value < 0 ? value * 0x8000 : value * 0x7fff,
      true
    );
    offset += 2;
  }
  return new Blob([buffer], { type: 'audio/wav' });
};

const VoiceCallMode = ({
  open,
  onClose,
  onSend,
  latestAssistant,
  voiceName,
  voiceRate,
}) => {
  const { message } = useAppFeedback();
  const recognitionRef = useRef(null);
  const fallbackStreamRef = useRef(null);
  const fallbackRecorderRef = useRef(null);
  const fallbackTimerRef = useRef(null);
  const fallbackBusyRef = useRef(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('正在连接麦克风…');
  const [manualText, setManualText] = useState('');
  const [fallbackBusy, setFallbackBusy] = useState(false);
  const lastSpokenRef = useRef(null);

  const transcribeFallback = useCallback(async () => {
    if (fallbackBusyRef.current) return;
    fallbackBusyRef.current = true;
    setFallbackBusy(true);
    setListening(false);
    setTranscript('浏览器语音识别没有响应，正在录音转写…');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      fallbackStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      fallbackRecorderRef.current = recorder;
      const chunks = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        fallbackStreamRef.current = null;
        setTranscript('正在本地转写录音…');
        try {
          const recorded = new Blob(chunks, {
            type: recorder.mimeType || 'audio/webm',
          });
          const arrayBuffer = await recorded.arrayBuffer();
          const audioContext = new AudioContext();
          const decoded = await audioContext.decodeAudioData(arrayBuffer);
          await audioContext.close();
          const wav = encodeWav(decoded);
          const result = await ChatAPI.transcribeAudio(wav);
          const text = String(result?.text || '').trim();
          if (!text) {
            setTranscript('没有识别到清晰语音，请重试或直接输入文字。');
          } else {
            setTranscript(`你说：${text}`);
            await onSend?.(text);
          }
        } catch (error) {
          setTranscript(
            error.response?.data?.detail ||
              '录音转写失败，请重试或直接输入文字。'
          );
        } finally {
          fallbackBusyRef.current = false;
          setFallbackBusy(false);
        }
      };
      recorder.start();
      fallbackTimerRef.current = window.setTimeout(() => {
        if (recorder.state !== 'inactive') recorder.stop();
      }, 6000);
    } catch (error) {
      fallbackBusyRef.current = false;
      setFallbackBusy(false);
      setTranscript(
        error.name === 'NotAllowedError'
          ? '麦克风权限被拒绝，请允许访问后重试。'
          : '无法开始录音，请重试或直接输入文字。'
      );
    }
  }, [onSend]);

  useEffect(() => {
    if (!open) {
      recognitionRef.current?.stop();
      if (fallbackRecorderRef.current?.state !== 'inactive') {
        fallbackRecorderRef.current?.stop();
      }
      fallbackStreamRef.current?.getTracks().forEach((track) => track.stop());
      window.clearTimeout(fallbackTimerRef.current);
      window.speechSynthesis?.cancel();
      setListening(false);
      setTranscript('准备开始');
      return undefined;
    }
    const Recognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      transcribeFallback();
      return undefined;
    }
    const recognition = new Recognition();
    let browserResultReceived = false;
    let fallbackStarted = false;
    const noResultTimer = window.setTimeout(() => {
      if (!browserResultReceived && !fallbackStarted) {
        fallbackStarted = true;
        try {
          recognition.abort();
        } catch {
          // Continue with MediaRecorder fallback.
        }
        transcribeFallback();
      }
    }, 8000);
    recognition.lang = 'zh-CN';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onstart = () => {
      setListening(true);
      setTranscript('请直接说话…');
    };
    recognition.onend = () => {
      setListening(false);
      if (open && recognitionRef.current && !fallbackStarted && !fallbackBusyRef.current) {
        try {
          recognition.start();
        } catch {
          // Ignore browsers that need an explicit user gesture between sessions.
        }
      }
    };
    recognition.onerror = (event) => {
      if (event.error !== 'aborted') {
        setTranscript(`浏览器识别不可用（${event.error}），切换录音转写…`);
        if (!fallbackStarted && !browserResultReceived) {
          fallbackStarted = true;
          transcribeFallback();
        }
      }
    };
    recognition.onresult = (event) => {
      let interim = '';
      let finalText = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const text = event.results[index][0]?.transcript || '';
        if (event.results[index].isFinal) finalText += text;
        else interim += text;
      }
      setTranscript(finalText || interim || '请继续说话…');
      if (finalText || interim) {
        browserResultReceived = true;
        window.clearTimeout(noResultTimer);
      }
      if (finalText.trim()) {
        onSend?.(finalText.trim());
        setTranscript(`你说：${finalText.trim()}`);
      }
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setTranscript('请点击麦克风按钮开始语音通话。');
    }
    return () => {
      window.clearTimeout(noResultTimer);
      window.clearTimeout(fallbackTimerRef.current);
      fallbackStreamRef.current?.getTracks().forEach((track) => track.stop());
      recognitionRef.current = null;
      recognition.abort();
    };
  }, [open, onSend, transcribeFallback]);

  useEffect(() => {
    if (
      !open ||
      !latestAssistant?.content ||
      latestAssistant.id === lastSpokenRef.current
    ) {
      return;
    }
    lastSpokenRef.current = latestAssistant.id;
    const utterance = new SpeechSynthesisUtterance(latestAssistant.content);
    const voice = window.speechSynthesis
      ?.getVoices()
      ?.find((item) => item.name === voiceName);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || 'zh-CN';
    utterance.rate = voiceRate || 1;
    window.speechSynthesis?.cancel();
    window.speechSynthesis?.speak(utterance);
  }, [open, latestAssistant, voiceName, voiceRate]);

  const toggleListening = () => {
    if (fallbackBusy) {
      message.info('正在录音转写，请稍候。');
      return;
    }
    if (!recognitionRef.current) {
      transcribeFallback();
      return;
    }
    if (listening) recognitionRef.current.stop();
    else recognitionRef.current.start();
  };

  return (
    <AnimatePresence>
      {open && (
        <Overlay initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <Panel
            role="dialog"
            aria-modal="true"
            aria-label="实时语音通话"
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
          >
            <Orb
              animate={
                listening
                  ? { scale: [1, 1.06, 1], opacity: [0.9, 1, 0.9] }
                  : { scale: 1 }
              }
              transition={{ duration: 2, repeat: Infinity }}
            >
              <Volume2 size={34} />
            </Orb>
            <h2 style={{ margin: '25px 0 5px' }}>实时语音陪伴</h2>
            <Wave aria-hidden="true">
              {Array.from({ length: 16 }, (_, index) => (
                <span key={index} $index={index} />
              ))}
            </Wave>
            <Transcript aria-live="polite">{transcript}</Transcript>
            <ManualFallback
              onSubmit={(event) => {
                event.preventDefault();
                const text = manualText.trim();
                if (!text) return;
                setTranscript(`你说：${text}`);
                setManualText('');
                onSend?.(text);
              }}
            >
              <input
                value={manualText}
                onChange={(event) => setManualText(event.target.value)}
                placeholder="语音不可用时，可在这里输入"
                aria-label="语音备用文字输入"
              />
              <button type="submit" disabled={!manualText.trim()}>
                发送
              </button>
            </ManualFallback>
            <Controls>
              <button
                type="button"
                onClick={toggleListening}
                aria-label={
                  fallbackBusy
                    ? '正在录音转写'
                    : listening
                      ? '暂停麦克风'
                      : '继续麦克风'
                }
                disabled={fallbackBusy}
              >
                {listening ? <Mic size={20} /> : <MicOff size={20} />}
              </button>
              <button type="button" className="end" onClick={onClose} aria-label="结束语音通话">
                <PhoneOff size={20} />
              </button>
            </Controls>
          </Panel>
        </Overlay>
      )}
    </AnimatePresence>
  );
};

export default VoiceCallMode;
