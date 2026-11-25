import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import styled from 'styled-components';
import {
  HeartHandshake,
  Phone,
  ShieldCheck,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';

const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 3900;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.58);
  backdrop-filter: blur(5px);
`;

const Panel = styled(motion.section)`
  width: min(560px, 100%);
  max-height: min(760px, calc(100vh - 40px));
  overflow-y: auto;
  border: 1px solid var(--border-default);
  border-radius: 18px;
  background: var(--bg-panel);
  color: var(--text-primary);
  box-shadow: 0 28px 80px rgba(15, 23, 42, 0.34);
`;

const Header = styled.div`
  display: grid;
  grid-template-columns: 46px minmax(0, 1fr) 32px;
  gap: 14px;
  align-items: start;
  padding: 24px 24px 18px;
  border-bottom: 1px solid var(--border-default);
`;

const AlertIcon = styled.div`
  width: 46px;
  height: 46px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 13px;
  color: var(--danger);
  background: rgba(220, 38, 38, 0.09);
`;

const Title = styled.h2`
  margin: 0 0 5px;
  color: var(--text-primary);
  font-size: 18px;
  font-weight: 750;
  letter-spacing: -0.2px;
`;

const Subtitle = styled.p`
  margin: 0;
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.65;
`;

const CloseButton = styled.button`
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;

  &:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
`;

const Body = styled.div`
  padding: 20px 24px 24px;
`;

const SafetyNotice = styled.div`
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 13px 14px;
  margin-bottom: 16px;
  border: 1px solid rgba(220, 38, 38, 0.18);
  border-radius: 12px;
  background: rgba(220, 38, 38, 0.055);
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.65;

  svg {
    flex: 0 0 auto;
    margin-top: 2px;
    color: var(--danger);
  }
`;

const SectionTitle = styled.h3`
  margin: 18px 0 10px;
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 700;
`;

const ResourceGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;

  @media (max-width: 540px) {
    grid-template-columns: 1fr;
  }
`;

const ResourceLink = styled.a`
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 11px 12px;
  border: 1px solid var(--border-default);
  border-radius: 11px;
  background: var(--bg-subtle);
  color: var(--text-primary);
  text-decoration: none;
  transition: border-color 0.15s ease, transform 0.15s ease;

  &:hover {
    border-color: var(--danger);
    transform: translateY(-1px);
  }
`;

const ResourceIcon = styled.span`
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 9px;
  color: var(--danger);
  background: rgba(220, 38, 38, 0.08);
`;

const ResourceName = styled.div`
  font-size: 12px;
  font-weight: 650;
`;

const ResourceNumber = styled.div`
  margin-top: 2px;
  color: var(--text-secondary);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
`;

const Checklist = styled.ul`
  margin: 0;
  padding-left: 20px;
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.8;
`;

const SupportTimeline = styled.ol`
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    position: relative;
    min-height: 42px;
    padding: 0 0 12px 28px;
    color: var(--text-secondary);
    font-size: 12px;
  }

  li::before {
    position: absolute;
    top: 1px;
    left: 2px;
    width: 14px;
    height: 14px;
    display: grid;
    place-items: center;
    content: '✓';
    color: #fff;
    background: ${(props) =>
      props.$complete ? 'var(--accent-primary)' : 'var(--border-default)'};
    border-radius: 50%;
    font-size: 9px;
    font-weight: 800;
  }

  li::after {
    position: absolute;
    top: 16px;
    bottom: 0;
    left: 8px;
    width: 1px;
    content: '';
    background: var(--border-default);
  }

  li:last-child::after {
    display: none;
  }
`;

const CorrectionCard = styled.div`
  padding: 13px 14px;
  margin-top: 16px;
  border: 1px solid var(--border-default);
  border-radius: 12px;
  background: var(--bg-subtle);

  strong {
    display: block;
    color: var(--text-primary);
    font-size: 12px;
  }

  p {
    margin: 5px 0 10px;
    color: var(--text-tertiary);
    font-size: 11px;
    line-height: 1.55;
  }
`;

const CorrectionActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 7px;

  button {
    min-height: 32px;
    padding: 0 10px;
    color: var(--text-secondary);
    background: var(--bg-panel);
    border: 1px solid var(--border-default);
    border-radius: 8px;
    cursor: pointer;
    font: inherit;
    font-size: 10px;
    font-weight: 650;
  }

  button:disabled {
    cursor: wait;
    opacity: 0.55;
  }
`;

const Footer = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
  padding: 14px 24px;
  border-top: 1px solid var(--border-default);
  background: var(--bg-subtle);
`;

const ActionButton = styled.button`
  min-height: 39px;
  padding: 0 15px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  border: 1px solid var(--border-default);
  border-radius: 9px;
  background: var(--bg-panel);
  color: var(--text-secondary);
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: var(--text-primary);
    border-color: var(--text-tertiary);
  }

  &:disabled {
    opacity: 0.55;
    cursor: wait;
  }

  ${({ $primary }) =>
    $primary &&
    `
      border-color: var(--danger);
      background: var(--danger);
      color: #fff;

      &:hover:not(:disabled) {
        color: #fff;
        filter: brightness(0.94);
      }
    `}
`;

const CrisisSupportModal = ({ crisis, onClose }) => {
  const { message } = useAppFeedback();
  const [busyAction, setBusyAction] = useState('');
  const [handoffRequested, setHandoffRequested] = useState(false);
  const resources = crisis?.resources || [];

  useEffect(() => {
    setBusyAction('');
    setHandoffRequested(false);
  }, [crisis?.event_id]);

  useEffect(() => {
    if (!crisis) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [crisis, onClose]);

  const requestHandoff = async () => {
    if (!crisis?.event_id || busyAction) return;
    setBusyAction('handoff');
    try {
      await ChatAPI.requestCrisisHandoff(crisis.event_id);
      setHandoffRequested(true);
      message.info('人工支持请求已进入队列。如果危险正在发生，请立即拨打 120 或 110。');
    } catch (error) {
      message.error(error.response?.data?.detail || '人工支持请求提交失败，请直接拨打紧急电话。');
    } finally {
      setBusyAction('');
    }
  };

  const acknowledgeSafety = async (reasonCode = 'safe_now') => {
    if (!crisis?.event_id || busyAction) {
      onClose?.();
      return;
    }
    setBusyAction(reasonCode);
    try {
      await ChatAPI.acknowledgeCrisisSafety(crisis.event_id, reasonCode);
      message.success(
        reasonCode === 'safe_now'
          ? '已记录你现在安全。如果状态发生变化，请随时申请人工支持。'
          : '已记录这次误判。安全判断仍会持续关注后续对话。'
      );
      onClose?.();
    } catch (error) {
      message.error(error.response?.data?.detail || '暂时无法记录状态，请稍后再试。');
    } finally {
      setBusyAction('');
    }
  };

  return (
    <AnimatePresence>
      {crisis && (
        <Overlay
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={onClose}
        >
          <Panel
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="crisis-support-title"
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <Header>
              <AlertIcon>
                <ShieldAlert size={23} />
              </AlertIcon>
              <div>
                <Title id="crisis-support-title">先把安全放在第一位</Title>
                <Subtitle>
                  我很在意你现在的状态。你不需要独自扛着，可以先做下面一件最容易做到的事。
                </Subtitle>
              </div>
              <CloseButton type="button" aria-label="关闭安全支持面板" onClick={onClose}>
                <X size={18} />
              </CloseButton>
            </Header>

            <Body>
              <SafetyNotice>
                <ShieldCheck size={18} />
                <span>
                  如果你可能马上伤害自己，请先远离药物、刀具、高处等危险物品，
                  并联系身边的人陪着你。立即危险请拨打 120 或 110。
                </span>
              </SafetyNotice>

              <SectionTitle>紧急支持</SectionTitle>
              <ResourceGrid>
                {resources.slice(0, 4).map((resource) => (
                  <ResourceLink key={resource.number} href={`tel:${resource.number}`}>
                    <ResourceIcon><Phone size={16} /></ResourceIcon>
                    <div>
                      <ResourceName>{resource.name}</ResourceName>
                      <ResourceNumber>{resource.number}</ResourceNumber>
                    </div>
                  </ResourceLink>
                ))}
              </ResourceGrid>

              <SectionTitle>现在可以做的三步</SectionTitle>
              <Checklist>
                <li>先离开可能造成伤害的物品或环境。</li>
                <li>给一个可信任的人打电话，直接说“我现在需要你陪着我”。</li>
                <li>如果你无法保证安全，请前往急诊或拨打 120。</li>
              </Checklist>
              {handoffRequested && (
                <>
                  <SectionTitle>人工支持进度</SectionTitle>
                  <SupportTimeline $complete>
                    <li>支持请求已提交</li>
                    <li>已进入人工支持队列</li>
                    <li style={{ color: 'var(--text-tertiary)' }}>
                      等待工作人员跟进；如危险升级，请立即拨打 120 或 110
                    </li>
                  </SupportTimeline>
                </>
              )}
              <CorrectionCard>
                <strong>这条安全提示不符合你的情况？</strong>
                <p>
                  可以告诉我们具体原因。这里只记录原因类型，不保存你正在讨论的原文，
                  也不会关闭后续真正的风险识别。
                </p>
                <CorrectionActions>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => acknowledgeSafety('literature')}
                  >
                    我在讨论书、影视或角色
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => acknowledgeSafety('third_party')}
                  >
                    我在说别人，不是我自己
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => acknowledgeSafety('safe_now')}
                  >
                    我确认现在安全
                  </button>
                </CorrectionActions>
              </CorrectionCard>
            </Body>

            <Footer>
              <ActionButton
                type="button"
                disabled={Boolean(busyAction) || handoffRequested}
                onClick={() => acknowledgeSafety('safe_now')}
              >
                <UserCheck size={16} />
                我现在暂时安全
              </ActionButton>
              <ActionButton
                type="button"
                $primary
                disabled={Boolean(busyAction) || handoffRequested}
                onClick={requestHandoff}
              >
                <HeartHandshake size={16} />
                {handoffRequested ? '已请求人工支持' : '请求人工支持'}
              </ActionButton>
            </Footer>
          </Panel>
        </Overlay>
      )}
    </AnimatePresence>
  );
};

export default CrisisSupportModal;
