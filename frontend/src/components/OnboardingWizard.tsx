import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import styled from 'styled-components';
import { ArrowLeft, ArrowRight, Check, Heart, X } from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import { SwitchControl } from './FormControls';

const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 5000;
  display: grid;
  place-items: center;
  padding: 18px;
  background: rgba(15, 23, 42, 0.55);
  backdrop-filter: blur(7px);
`;

const Card = styled(motion.section)`
  width: min(760px, calc(100vw - 28px));
  max-height: min(88vh, 760px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--text-primary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 20px;
  box-shadow: 0 30px 90px rgba(15, 23, 42, 0.3);
`;

const Header = styled.header`
  padding: 20px 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  background:
    linear-gradient(
      120deg,
      color-mix(in srgb, var(--accent-soft) 78%, var(--bg-panel)),
      var(--bg-panel) 66%
    );
  border-bottom: 1px solid var(--border-default);

  .mark {
    width: 46px;
    height: 46px;
    flex: 0 0 46px;
    display: grid;
    place-items: center;
    color: #fff;
    background:
      linear-gradient(145deg, color-mix(in srgb, var(--accent-primary) 82%, #fff), var(--accent-primary));
    border-radius: 14px;
    box-shadow: 0 8px 20px color-mix(in srgb, var(--accent-primary) 20%, transparent);
  }

  h2 {
    margin: 0;
    font-size: 21px;
  }

  p {
    margin: 5px 0 0;
    color: var(--text-secondary);
    font-size: 11px;
    line-height: 1.5;
  }
`;

const HeaderMain = styled.div`
  display: flex;
  gap: 13px;
  align-items: center;
`;

const Close = styled.button`
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  color: var(--text-tertiary);
  background: color-mix(in srgb, var(--bg-panel) 82%, transparent);
  border: 1px solid var(--border-default);
  border-radius: 10px;
  cursor: pointer;

  &:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }
`;

const Progress = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  padding: 11px 24px;
  background: var(--bg-subtle);
  border-bottom: 1px solid var(--border-default);

  span {
    height: 4px;
    background: var(--border-default);
    border-radius: 999px;
  }

  span.active {
    background: var(--accent-primary);
  }
`;

const Body = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 22px 24px;
`;

const StepTitle = styled.h3`
  margin: 0 0 6px;
  font-size: 18px;
`;

const Hint = styled.p`
  margin: 0 0 18px;
  color: var(--text-secondary);
  font-size: 11px;
  line-height: 1.6;
`;

const Field = styled.label`
  display: grid;
  gap: 7px;
  margin-top: 14px;
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 650;

  input,
  select,
  textarea {
    width: 100%;
    padding: 9px 10px;
    color: var(--text-primary);
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    border-radius: 9px;
    font: inherit;
    font-size: 12px;
    font-weight: 400;
  }

  textarea {
    min-height: 86px;
    resize: vertical;
    line-height: 1.55;
  }
`;

const ChoiceGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-top: 14px;

  @media (max-width: 620px) {
    grid-template-columns: repeat(2, 1fr);
  }
`;

const Choice = styled.button`
  min-height: 74px;
  padding: 10px;
  color: ${({ $active }) =>
    $active ? 'var(--accent-primary)' : 'var(--text-secondary)'};
  background: ${({ $active }) =>
    $active ? 'var(--accent-soft)' : 'var(--bg-subtle)'};
  border: 1px solid
    ${({ $active }) =>
      $active ? 'var(--accent-primary)' : 'var(--border-default)'};
  border-radius: 11px;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 650;
`;

const LengthGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 7px;

  @media (max-width: 520px) {
    grid-template-columns: 1fr;
  }
`;

const LengthChoice = styled.button`
  min-height: 42px;
  padding: 0 10px;
  color: ${({ $active }) =>
    $active ? 'var(--accent-primary)' : 'var(--text-secondary)'};
  background: ${({ $active }) =>
    $active ? 'var(--accent-soft)' : 'var(--bg-subtle)'};
  border: 1px solid
    ${({ $active }) =>
      $active ? 'var(--accent-primary)' : 'var(--border-default)'};
  border-radius: 9px;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 650;
`;

const ToggleRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 13px;
  margin-top: 12px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 11px;

  strong {
    display: block;
    font-size: 12px;
  }

  span {
    display: block;
    margin-top: 4px;
    color: var(--text-tertiary);
    font-size: 10px;
    line-height: 1.45;
  }
`;

const Footer = styled.footer`
  padding: 14px 24px 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  border-top: 1px solid var(--border-default);

  button {
    min-height: 36px;
    padding: 0 14px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    color: var(--text-secondary);
    background: var(--bg-panel);
    border: 1px solid var(--border-default);
    border-radius: 9px;
    cursor: pointer;
    font: inherit;
    font-size: 11px;
    font-weight: 650;
  }

  .primary {
    color: #fff;
    background: var(--accent-primary);
    border-color: var(--accent-primary);
  }
`;

const OnboardingWizard = ({ open, userId, onClose, onComplete }) => {
  const { message } = useAppFeedback();
  const bodyRef = useRef(null);
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState(null);
  const [nickname, setNickname] = useState('');
  const [tone, setTone] = useState('温和');
  const [responseLength, setResponseLength] = useState('medium');
  const [boundaryNotes, setBoundaryNotes] = useState('');
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [careEnabled, setCareEnabled] = useState(false);
  const [quietStart, setQuietStart] = useState('22:00');
  const [quietEnd, setQuietEnd] = useState('08:00');

  useEffect(() => {
    if (!open) return;
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [open, step]);

  useEffect(() => {
    if (!open || !userId) return;
    let active = true;
    setLoading(true);
    Promise.all([
      ChatAPI.getPersonalizationConfig(userId),
      ChatAPI.getCareSettings(),
    ])
      .then(([configResult, care]) => {
        if (!active) return;
        const current = configResult.config || {};
        const preferences = current.communication_preferences || {};
        setConfig(current);
        setNickname(preferences.user_nickname || '');
        setTone(current.tone || '温和');
        setResponseLength(current.response_length || 'medium');
        setBoundaryNotes(preferences.boundary_notes || '');
        setMemoryEnabled(preferences.long_term_memory_policy !== 'disabled');
        setCareEnabled(Boolean(care.enabled));
        setQuietStart(care.quiet_start || '22:00');
        setQuietEnd(care.quiet_end || '08:00');
      })
      .catch((error) => {
        message.error(error.response?.data?.detail || '加载首次设置失败。');
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [message, open, userId]);

  const saveConfiguration = async (skipped = false) => {
    setSaving(true);
    try {
      const currentPreferences =
        config?.communication_preferences &&
        typeof config.communication_preferences === 'object'
          ? config.communication_preferences
          : {};
      await ChatAPI.updatePersonalizationConfig(userId, {
        tone,
        response_length: responseLength,
        communication_preferences: {
          ...currentPreferences,
          user_nickname: nickname.trim() || currentPreferences.user_nickname || '',
          boundary_notes: boundaryNotes.trim(),
          long_term_memory_policy: memoryEnabled ? 'enabled' : 'disabled',
          onboarding_completed: true,
          onboarding_skipped: skipped,
        },
      });
      await ChatAPI.recordPrivacyConsent({
        consent_type: 'long_term_memory',
        version: '2026-11-23',
        granted: memoryEnabled,
        metadata: { source: 'onboarding' },
      });
      await ChatAPI.updateCareSettings({
        enabled: careEnabled,
        quiet_start: quietStart,
        quiet_end: quietEnd,
      });
      message.success(skipped ? '可以稍后在工具与设置中继续配置。' : '首次设置已保存。');
      onComplete?.({
        userNickname: nickname.trim(),
        memoryEnabled,
        careEnabled,
      });
      onClose();
    } catch (error) {
      message.error(error.response?.data?.detail || '保存首次设置失败。');
    } finally {
      setSaving(false);
    }
  };

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      <Overlay
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        <Card
          role="dialog"
          aria-modal="true"
          aria-label="首次使用设置"
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8 }}
        >
          <Header>
            <HeaderMain>
              <div className="mark"><Heart size={20} /></div>
              <div>
                <h2>先认识一下你</h2>
                <p>一次完成称呼、语气、边界、记忆和通知设置。</p>
              </div>
            </HeaderMain>
            <Close type="button" aria-label="稍后设置" onClick={() => saveConfiguration(true)}>
              <X size={18} />
            </Close>
          </Header>
          <Progress aria-label={`设置进度 ${step + 1}/3`}>
            {[0, 1, 2].map((index) => (
              <span key={index} className={index <= step ? 'active' : ''} />
            ))}
          </Progress>
          <Body ref={bodyRef}>
            {loading ? (
              <Hint>正在读取已有设置…</Hint>
            ) : step === 0 ? (
              <>
                <StepTitle>怎么称呼你？希望我用什么语气？</StepTitle>
                <Hint>称呼和语气会用于后续对话，随时可以修改。</Hint>
                <Field>
                  希望心屿怎么称呼你
                  <input
                    value={nickname}
                    onChange={(event) => setNickname(event.target.value)}
                    maxLength={40}
                    placeholder="例如：小林、阿南，也可以留空"
                  />
                </Field>
                <ChoiceGrid>
                  {[
                    ['温和', '温和'],
                    ['活泼', '活泼'],
                    ['直接', '直接'],
                    ['沉稳', '沉稳'],
                  ].map(([value, label]) => (
                    <Choice
                      key={value}
                      type="button"
                      $active={tone === value}
                      onClick={() => setTone(value)}
                    >
                      {label}
                    </Choice>
                  ))}
                </ChoiceGrid>
                <Field as="div">
                  回复长度
                  <LengthGrid role="group" aria-label="回复长度">
                    {[
                      ['short', '尽量简短'],
                      ['medium', '适中'],
                      ['long', '更充分'],
                    ].map(([value, label]) => (
                      <LengthChoice
                        key={value}
                        type="button"
                        $active={responseLength === value}
                        aria-pressed={responseLength === value}
                        onClick={() => setResponseLength(value)}
                      >
                        {label}
                      </LengthChoice>
                    ))}
                  </LengthGrid>
                </Field>
              </>
            ) : step === 1 ? (
              <>
                <StepTitle>你的边界和记忆权限</StepTitle>
                <Hint>这些内容只用于改善陪伴方式，不会作为诊断标签。</Hint>
                <Field>
                  不想被主动谈论或建议的内容
                  <textarea
                    value={boundaryNotes}
                    onChange={(event) => setBoundaryNotes(event.target.value)}
                    maxLength={600}
                    placeholder="例如：不要连续追问、不要主动谈工作、少用鼓励口号…"
                  />
                </Field>
                <ToggleRow>
                  <div>
                    <strong>使用长期记忆</strong>
                    <span>允许心屿记住你明确确认的重要信息，并跨会话提供连续性。</span>
                  </div>
                  <SwitchControl
                    checked={memoryEnabled}
                    onChange={setMemoryEnabled}
                    ariaLabel="使用长期记忆"
                  />
                </ToggleRow>
              </>
            ) : (
              <>
                <StepTitle>什么时候可以联系你？</StepTitle>
                <Hint>通知始终受免打扰时段和每日上限限制。</Hint>
                <ToggleRow>
                  <div>
                    <strong>开启主动关怀</strong>
                    <span>允许情绪波动后的低打扰回访和成长提醒。</span>
                  </div>
                  <SwitchControl
                    checked={careEnabled}
                    onChange={setCareEnabled}
                    ariaLabel="开启主动关怀"
                  />
                </ToggleRow>
                <Field>
                  免打扰开始
                  <input
                    type="time"
                    value={quietStart}
                    onChange={(event) => setQuietStart(event.target.value)}
                  />
                </Field>
                <Field>
                  免打扰结束
                  <input
                    type="time"
                    value={quietEnd}
                    onChange={(event) => setQuietEnd(event.target.value)}
                  />
                </Field>
              </>
            )}
          </Body>
          <Footer>
            <button
              type="button"
              onClick={() => (step === 0 ? saveConfiguration(true) : setStep(step - 1))}
              disabled={saving}
            >
              {step === 0 ? '稍后设置' : <><ArrowLeft size={13} /> 上一步</>}
            </button>
            <button
              type="button"
              className="primary"
              onClick={() =>
                step < 2 ? setStep(step + 1) : saveConfiguration(false)
              }
              disabled={loading || saving}
            >
              {saving ? '保存中…' : step < 2 ? '下一步' : <><Check size={13} /> 完成</>}
              {step < 2 && !saving && <ArrowRight size={13} />}
            </button>
          </Footer>
        </Card>
      </Overlay>
    </AnimatePresence>,
    document.body
  );
};

export default OnboardingWizard;
