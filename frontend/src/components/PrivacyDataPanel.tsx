import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import styled from 'styled-components';
import {
  Brain,
  Download,
  Edit3,
  KeyRound,
  Loader2,
  ShieldCheck,
  Trash2,
  UserX,
  X,
} from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import { SelectMenu } from './FormControls';

const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 1500;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.48);
  backdrop-filter: blur(5px);
`;

const Panel = styled(motion.section)`
  width: min(760px, 100%);
  max-height: min(820px, calc(100vh - 40px));
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--border-default);
  border-radius: 18px;
  background: var(--bg-panel);
  color: var(--text-primary);
  box-shadow: 0 28px 80px rgba(15, 23, 42, 0.3);
`;

const Header = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 24px;
  border-bottom: 1px solid var(--border-default);
`;

const Identity = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
`;

const HeaderIcon = styled.div`
  width: 40px;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  color: var(--accent-primary);
  background: var(--accent-soft);
`;

const Title = styled.h2`
  margin: 0;
  font-size: 17px;
  font-weight: 720;
`;

const Subtitle = styled.div`
  margin-top: 3px;
  color: var(--text-secondary);
  font-size: 12px;
`;

const CloseButton = styled.button`
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;

  &:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }
`;

const Content = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: 22px 24px 28px;
`;

const Section = styled.section`
  margin-bottom: 24px;
`;

const SectionHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 11px;
`;

const SectionTitle = styled.h3`
  margin: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
`;

const Hint = styled.p`
  margin: 0 0 12px;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.65;
`;

const ActionButton = styled.button`
  min-height: 34px;
  padding: 0 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 1px solid var(--border-default);
  border-radius: 8px;
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: var(--text-primary);
    border-color: var(--text-tertiary);
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  ${({ $danger }) =>
    $danger &&
    `
      color: var(--danger);
      border-color: rgba(220, 38, 38, 0.24);
      background: rgba(220, 38, 38, 0.055);
    `}
`;

const ConsentRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px;
  border: 1px solid var(--border-default);
  border-radius: 12px;
  background: var(--bg-subtle);
`;

const ConsentCopy = styled.div`
  min-width: 0;
`;

const ConsentTitle = styled.div`
  font-size: 13px;
  font-weight: 650;
`;

const ConsentDescription = styled.div`
  margin-top: 4px;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.55;
`;

const Switch = styled.button`
  flex: 0 0 auto;
  width: 42px;
  height: 24px;
  padding: 3px;
  border: 0;
  border-radius: 999px;
  background: ${({ $enabled }) =>
    $enabled ? 'var(--accent-primary)' : 'var(--border-default)'};
  cursor: pointer;

  span {
    display: block;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.22);
    transform: translateX(${({ $enabled }) => ($enabled ? '18px' : '0')});
    transition: transform 0.18s ease;
  }
`;

const MemoryList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const MemoryCard = styled.div`
  padding: 12px 13px;
  border: 1px solid var(--border-default);
  border-radius: 11px;
  background: var(--bg-panel);
`;

const MemoryContent = styled.div`
  color: var(--text-primary);
  font-size: 13px;
  line-height: 1.65;
  overflow-wrap: anywhere;
`;

const MemoryMeta = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
  color: var(--text-tertiary);
  font-size: 11px;
`;

const MemoryActions = styled.div`
  display: flex;
  gap: 7px;
`;

const PolicyGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  padding: 13px;
  border: 1px solid var(--border-default);
  border-radius: 12px;
  background: var(--bg-subtle);

  label {
    display: grid;
    gap: 6px;
    color: var(--text-secondary);
    font-size: 11px;
    font-weight: 650;
  }

  input {
    width: 100%;
    height: 36px;
    padding: 0 10px;
    color: var(--text-primary);
    background: var(--bg-panel);
    border: 1px solid var(--border-default);
    border-radius: 8px;
    font: inherit;
  }

  @media (max-width: 620px) {
    grid-template-columns: 1fr;
  }
`;

const EditArea = styled.textarea`
  width: 100%;
  min-height: 96px;
  padding: 10px 11px;
  border: 1px solid var(--accent-primary);
  border-radius: 9px;
  background: var(--bg-subtle);
  color: var(--text-primary);
  font: inherit;
  font-size: 13px;
  line-height: 1.6;
  resize: vertical;
  outline: none;
  box-shadow: 0 0 0 3px var(--accent-soft);
`;

const EmptyState = styled.div`
  padding: 24px;
  border: 1px dashed var(--border-default);
  border-radius: 11px;
  color: var(--text-tertiary);
  font-size: 12px;
  text-align: center;
`;

const DangerZone = styled.div`
  padding: 15px;
  border: 1px solid rgba(220, 38, 38, 0.2);
  border-radius: 12px;
  background: rgba(220, 38, 38, 0.045);
`;

const Field = styled.label`
  display: block;
  margin-top: 10px;

  span {
    display: block;
    margin-bottom: 5px;
    color: var(--text-secondary);
    font-size: 12px;
    font-weight: 600;
  }

  input {
    width: 100%;
    height: 38px;
    padding: 0 11px;
    border: 1px solid var(--border-default);
    border-radius: 8px;
    background: var(--bg-panel);
    color: var(--text-primary);
    font: inherit;
    font-size: 13px;
    outline: none;

    &:focus {
      border-color: var(--danger);
    }
  }
`;

const Loading = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 28px;
  color: var(--text-secondary);
  font-size: 13px;
`;

const PrivacyDataPanel = ({
  isOpen,
  onClose,
  userId,
  username,
  onAccountDeleted,
}) => {
  const { message, confirm } = useAppFeedback();
  const [loading, setLoading] = useState(false);
  const [memories, setMemories] = useState([]);
  const [memoryConflicts, setMemoryConflicts] = useState([]);
  const [semanticConflicts, setSemanticConflicts] = useState([]);
  const [memoryPolicy, setMemoryPolicy] = useState({
    decay_speed: 'standard',
    normal_retention_days: 365,
    sensitive_retention_days: 30,
  });
  const [conflictEvaluation, setConflictEvaluation] = useState(null);
  const [consents, setConsents] = useState([]);
  const [careSettings, setCareSettings] = useState(null);
  const [mfaStatus, setMfaStatus] = useState(null);
  const [mfaSetup, setMfaSetup] = useState(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaPassword, setMfaPassword] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [draftContent, setDraftContent] = useState('');
  const [busy, setBusy] = useState('');
  const [password, setPassword] = useState('');
  const [confirmUsername, setConfirmUsername] = useState('');

  const memoryConsent = consents.find(
    (item) => item.consent_type === 'long_term_memory'
  );
  const memoryEnabled = memoryConsent ? memoryConsent.granted : true;

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        memoryResult,
        consentResult,
        careResult,
        mfaResult,
        conflictResult,
        policyResult,
        evaluationResult,
      ] = await Promise.all([
        ChatAPI.getUserMemories(userId, 100),
        ChatAPI.getPrivacyConsents(),
        ChatAPI.getCareSettings(),
        ChatAPI.getMfaStatus(),
        ChatAPI.getMemoryConflicts(userId),
        ChatAPI.getMemoryPolicy(userId),
        ChatAPI.getSemanticConflictEvaluation(),
      ]);
      setMemories(memoryResult.memories || []);
      setConsents(consentResult.consents || []);
      setCareSettings(careResult);
      setMfaStatus(mfaResult);
      setMemoryConflicts(conflictResult.conflicts || []);
      setSemanticConflicts(conflictResult.semantic_conflicts || []);
      setMemoryPolicy(policyResult);
      setConflictEvaluation(evaluationResult);
    } catch (error) {
      message.error(error.response?.data?.detail || '加载隐私数据失败，请稍后重试。');
    } finally {
      setLoading(false);
    }
  }, [message, userId]);

  useEffect(() => {
    if (isOpen) {
      loadData();
      setEditingId(null);
      setPassword('');
      setConfirmUsername('');
      setMfaSetup(null);
      setMfaCode('');
      setMfaPassword('');
      setRecoveryCodes([]);
    }
  }, [isOpen, loadData]);

  const updateMemoryConsent = async (enabled) => {
    setBusy('consent');
    try {
      await ChatAPI.recordPrivacyConsent({
        consent_type: 'long_term_memory',
        version: '2026-11-20',
        granted: enabled,
        metadata: { source: 'privacy_panel' },
      });
      setConsents((current) => [
        {
          consent_type: 'long_term_memory',
          version: '2026-11-20',
          granted: enabled,
        },
        ...current.filter((item) => item.consent_type !== 'long_term_memory'),
      ]);
      message.success(enabled ? '已开启长期记忆。' : '已关闭长期记忆，后续对话不会新增长期记忆。');
    } catch (error) {
      message.error(error.response?.data?.detail || '更新记忆设置失败。');
    } finally {
      setBusy('');
    }
  };

  const updateCareSettings = async (updates) => {
    setBusy('care');
    try {
      const next = await ChatAPI.updateCareSettings(updates);
      setCareSettings(next);
      message.success('主动关怀设置已更新。');
    } catch (error) {
      message.error(error.response?.data?.detail || '更新主动关怀设置失败。');
    } finally {
      setBusy('');
    }
  };

  const saveMemoryPolicy = async () => {
    setBusy('memory-policy');
    try {
      const next = await ChatAPI.updateMemoryPolicy(userId, {
        decay_speed: memoryPolicy.decay_speed,
        normal_retention_days: Number(memoryPolicy.normal_retention_days),
        sensitive_retention_days: Number(memoryPolicy.sensitive_retention_days),
      });
      setMemoryPolicy(next);
      message.success('记忆衰减与保留策略已更新。');
    } catch (error) {
      message.error(error.response?.data?.detail || '更新记忆策略失败。');
    } finally {
      setBusy('');
    }
  };

  const startMfaSetup = async () => {
    setBusy('mfa-setup');
    try {
      setMfaSetup(await ChatAPI.setupMfa());
      setMfaCode('');
      message.info('请把密钥添加到身份验证器，然后输入 6 位验证码。');
    } catch (error) {
      message.error(error.response?.data?.detail || '无法开始 MFA 设置。');
    } finally {
      setBusy('');
    }
  };

  const enableMfa = async () => {
    setBusy('mfa-enable');
    try {
      const result = await ChatAPI.enableMfa(mfaCode);
      setRecoveryCodes(result.recovery_codes || []);
      setMfaSetup(null);
      setMfaCode('');
      setMfaStatus(await ChatAPI.getMfaStatus());
      message.success('MFA 已启用，请保存恢复码。');
    } catch (error) {
      message.error(error.response?.data?.detail || '动态验证码不正确。');
    } finally {
      setBusy('');
    }
  };

  const disableMfa = async () => {
    setBusy('mfa-disable');
    try {
      await ChatAPI.disableMfa(mfaPassword, mfaCode);
      setMfaPassword('');
      setMfaCode('');
      setMfaStatus(await ChatAPI.getMfaStatus());
      message.success('MFA 已关闭。');
    } catch (error) {
      message.error(error.response?.data?.detail || '关闭 MFA 失败。');
    } finally {
      setBusy('');
    }
  };

  const saveMemory = async (memory) => {
    if (!draftContent.trim()) {
      message.warning('记忆内容不能为空。');
      return;
    }
    setBusy(memory.id);
    try {
      await ChatAPI.updateMemory(userId, memory.id, draftContent.trim(), memory.summary);
      setMemories((current) =>
        current.map((item) =>
          item.id === memory.id ? { ...item, content: draftContent.trim() } : item
        )
      );
      setEditingId(null);
      message.success('记忆内容已更新。');
    } catch (error) {
      message.error(error.response?.data?.detail || '更新记忆失败。');
    } finally {
      setBusy('');
    }
  };

  const confirmMemory = async (memory, confirmed) => {
    setBusy(`confirm-${memory.id}`);
    try {
      await ChatAPI.confirmMemory(userId, memory.id, confirmed);
      setMemories((current) =>
        current.map((item) =>
          item.id === memory.id ? { ...item, user_confirmed: confirmed } : item
        )
      );
      message.success(confirmed ? '已确认使用这条敏感记忆。' : '已取消确认。');
    } catch (error) {
      message.error(error.response?.data?.detail || '更新记忆确认状态失败。');
    } finally {
      setBusy('');
    }
  };

  const extendMemory = async (memory) => {
    setBusy(`retain-${memory.id}`);
    try {
      const expiresAt = new Date(Date.now() + 365 * 86400000).toISOString();
      await ChatAPI.updateMemoryRetention(
        userId,
        memory.id,
        memory.sensitivity || 'normal',
        expiresAt
      );
      setMemories((current) =>
        current.map((item) =>
          item.id === memory.id ? { ...item, expires_at: expiresAt, is_expired: false } : item
        )
      );
      message.success('记忆保留期已延长一年。');
    } catch (error) {
      message.error(error.response?.data?.detail || '更新记忆保留期失败。');
    } finally {
      setBusy('');
    }
  };

  const deleteMemory = async (memory) => {
    const accepted = await confirm({
      title: '删除这条长期记忆？',
      content: '删除后，心屿之后不会再使用这条记忆。',
      okText: '删除记忆',
      cancelText: '取消',
      danger: true,
    });
    if (!accepted) return;
    setBusy(memory.id);
    try {
      await ChatAPI.deleteMemory(userId, memory.id);
      setMemories((current) => current.filter((item) => item.id !== memory.id));
      message.success('记忆已删除。');
    } catch (error) {
      message.error(error.response?.data?.detail || '删除记忆失败。');
    } finally {
      setBusy('');
    }
  };

  const clearAllMemories = async () => {
    const accepted = await confirm({
      title: '清空全部长期记忆？',
      content: '此操作无法撤销，但不会删除你的聊天记录。',
      okText: '全部清空',
      cancelText: '取消',
      danger: true,
    });
    if (!accepted) return;
    setBusy('clear-memories');
    try {
      await ChatAPI.deleteAllMemories(userId);
      setMemories([]);
      setMemoryConflicts([]);
      message.success('长期记忆已清空。');
    } catch (error) {
      message.error(error.response?.data?.detail || '清空长期记忆失败。');
    } finally {
      setBusy('');
    }
  };

  const resolveConflict = async (conflict, strategy) => {
    const keep = strategy === 'newer' ? conflict.newer : conflict.older;
    const remove = strategy === 'newer' ? conflict.older : conflict.newer;
    const accepted = await confirm({
      title: '合并并移除一条冲突记忆？',
      content: '系统会保留你选择的一条记忆，并移除另一条冲突记忆；该操作无法恢复。',
      okText: '确认合并',
      danger: true,
    });
    if (!accepted) return;
    setBusy(`conflict-${conflict.newer.id}`);
    try {
      await ChatAPI.batchReviewMemories(userId, {
        merge_pairs: [{ keep_id: keep.id, remove_id: remove.id }],
      });
      setMemoryConflicts((current) =>
        current.filter(
          (item) =>
            item.newer.id !== conflict.newer.id ||
            item.older.id !== conflict.older.id
        )
      );
      await loadData();
      message.success('冲突记忆已合并。');
    } catch (error) {
      message.error(error.response?.data?.detail || '合并冲突记忆失败。');
    } finally {
      setBusy('');
    }
  };

  const detectSemanticConflicts = async () => {
    setBusy('semantic-detect');
    try {
      const result = await ChatAPI.detectSemanticMemoryConflicts(userId);
      await loadData();
      message.success(
        result.conflicts_detected
          ? `发现 ${result.conflicts_detected} 条新的语义矛盾。`
          : '没有发现新的语义矛盾。'
      );
    } catch (error) {
      message.error(error.response?.data?.detail || '语义冲突检测失败。');
    } finally {
      setBusy('');
    }
  };

  const resolveSemanticConflict = async (conflict, resolution) => {
    setBusy(`semantic-${conflict.conflict_id}`);
    try {
      await ChatAPI.resolveSemanticMemoryConflict(
        userId,
        conflict.conflict_id,
        resolution
      );
      await loadData();
      message.success('语义冲突已处理。');
    } catch (error) {
      message.error(error.response?.data?.detail || '处理语义冲突失败。');
    } finally {
      setBusy('');
    }
  };

  const exportData = async () => {
    setBusy('export');
    try {
      const response = await ChatAPI.exportUserData();
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `xinyu-data-${username}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      message.success('数据导出已开始下载。');
    } catch (error) {
      message.error(error.response?.data?.detail || '数据导出失败。');
    } finally {
      setBusy('');
    }
  };

  const deleteAccount = async () => {
    const accepted = await confirm({
      title: '永久注销账号？',
      content: '账号、会话、记忆、反馈、评估及附件都会删除，无法恢复。',
      okText: '永久注销',
      cancelText: '保留账号',
      danger: true,
    });
    if (!accepted) return;
    setBusy('delete-account');
    try {
      await ChatAPI.deleteAccount(password, confirmUsername);
      message.success('账号及关联数据已删除。');
      onAccountDeleted?.();
      onClose?.();
    } catch (error) {
      message.error(error.response?.data?.detail || '账号注销失败，请检查密码和用户名。');
    } finally {
      setBusy('');
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <Overlay
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={onClose}
        >
          <Panel
            role="dialog"
            aria-modal="true"
            aria-labelledby="privacy-title"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <Header>
              <Identity>
                <HeaderIcon><ShieldCheck size={20} /></HeaderIcon>
                <div>
                  <Title id="privacy-title">隐私与数据</Title>
                  <Subtitle>{username} · 管理长期记忆、导出和注销</Subtitle>
                </div>
              </Identity>
              <CloseButton type="button" aria-label="关闭隐私与数据面板" onClick={onClose}>
                <X size={18} />
              </CloseButton>
            </Header>

            <Content>
              {loading ? (
                <Loading><Loader2 className="spinner" size={18} /> 正在读取你的数据…</Loading>
              ) : (
                <>
                  <Section>
                    <SectionHeader>
                      <SectionTitle><Download size={16} /> 数据导出</SectionTitle>
                      <ActionButton
                        type="button"
                        disabled={busy === 'export'}
                        onClick={exportData}
                      >
                        <Download size={14} />
                        导出 JSON
                      </ActionButton>
                    </SectionHeader>
                    <Hint>
                      导出包含账号资料、会话、消息、情绪记录、反馈、评估、个性化、记忆和附件元数据。
                    </Hint>
                  </Section>

                  <Section>
                    <SectionTitle><ShieldCheck size={16} /> 我的数据地图</SectionTitle>
                    <Hint>
                      下面是当前账号在应用中的主要数据概览。注销或清空操作前可先核对影响范围。
                    </Hint>
                    <PolicyGrid>
                      <MemoryCard>
                        <ConsentTitle>{memories.length} 条长期记忆</ConsentTitle>
                        <ConsentDescription>
                          其中敏感记忆{' '}
                          {memories.filter((item) => item.sensitivity === 'sensitive').length}{' '}
                          条。
                        </ConsentDescription>
                      </MemoryCard>
                      <MemoryCard>
                        <ConsentTitle>
                          {memories.filter((item) => item.expires_at).length} 条设置到期时间
                        </ConsentTitle>
                        <ConsentDescription>
                          到期记忆和向量会被后台维护任务清理。
                        </ConsentDescription>
                      </MemoryCard>
                      <MemoryCard>
                        <ConsentTitle>
                          {consents.filter((item) => item.granted).length} 项有效授权
                        </ConsentTitle>
                        <ConsentDescription>
                          关闭长期记忆后不会继续生成新的跨会话记忆。
                        </ConsentDescription>
                      </MemoryCard>
                    </PolicyGrid>
                  </Section>

                  <Section>
                    <SectionTitle><Brain size={16} /> 长期记忆</SectionTitle>
                    <Hint>你可以关闭长期记忆、修改错误内容或逐条忘记。</Hint>
                    <ConsentRow>
                      <ConsentCopy>
                        <ConsentTitle>允许生成长期记忆</ConsentTitle>
                        <ConsentDescription>
                          关闭后，新对话仍会保存会话历史，但不会提取新的跨会话长期记忆。
                        </ConsentDescription>
                      </ConsentCopy>
                      <Switch
                        type="button"
                        $enabled={memoryEnabled}
                        aria-label={memoryEnabled ? '关闭长期记忆' : '开启长期记忆'}
                        disabled={busy === 'consent'}
                        onClick={() => updateMemoryConsent(!memoryEnabled)}
                      >
                        <span />
                      </Switch>
                    </ConsentRow>

                    <div style={{ marginTop: 12 }}>
                      <SectionHeader>
                        <ConsentTitle>记忆衰减与保留策略</ConsentTitle>
                        <ActionButton
                          type="button"
                          disabled={busy === 'memory-policy'}
                          onClick={saveMemoryPolicy}
                        >
                          {busy === 'memory-policy' ? '保存中…' : '保存策略'}
                        </ActionButton>
                      </SectionHeader>
                      <Hint>
                        衰减会联合参考近期性、访问频率、情绪强度、确认状态和反馈；
                        保留期用于新提取的记忆，逐条手动延期仍然优先。
                      </Hint>
                      <PolicyGrid>
                        <label>
                          衰减速度
                          <SelectMenu
                            value={memoryPolicy.decay_speed}
                            onChange={(value) =>
                              setMemoryPolicy((current) => ({
                                ...current,
                                decay_speed: value,
                              }))
                            }
                            options={[
                              { value: 'slow', label: '慢速' },
                              { value: 'standard', label: '标准' },
                              { value: 'fast', label: '快速' },
                            ]}
                          />
                        </label>
                        <label>
                          普通记忆保留（天）
                          <input
                            type="number"
                            min="7"
                            max="3650"
                            value={memoryPolicy.normal_retention_days}
                            onChange={(event) =>
                              setMemoryPolicy((current) => ({
                                ...current,
                                normal_retention_days: Number(event.target.value),
                              }))
                            }
                          />
                        </label>
                        <label>
                          敏感记忆保留（天）
                          <input
                            type="number"
                            min="1"
                            max="365"
                            value={memoryPolicy.sensitive_retention_days}
                            onChange={(event) =>
                              setMemoryPolicy((current) => ({
                                ...current,
                                sensitive_retention_days: Number(event.target.value),
                              }))
                            }
                          />
                        </label>
                      </PolicyGrid>
                    </div>

                    <MemoryList style={{ marginTop: 10 }}>
                      {memories.length === 0 ? (
                        <EmptyState>目前没有长期记忆。</EmptyState>
                      ) : (
                        memories.map((memory) => (
                          <MemoryCard key={memory.id}>
                            {editingId === memory.id ? (
                              <>
                                <EditArea
                                  value={draftContent}
                                  onChange={(event) => setDraftContent(event.target.value)}
                                />
                                <MemoryMeta>
                                  <span>修改后会同步更新语义记忆索引</span>
                                  <MemoryActions>
                                    <ActionButton
                                      type="button"
                                      onClick={() => setEditingId(null)}
                                    >
                                      取消
                                    </ActionButton>
                                    <ActionButton
                                      type="button"
                                      disabled={busy === memory.id}
                                      onClick={() => saveMemory(memory)}
                                    >
                                      保存
                                    </ActionButton>
                                  </MemoryActions>
                                </MemoryMeta>
                              </>
                            ) : (
                              <>
                                <MemoryContent>
                                  {memory.summary || memory.content || '无内容'}
                                </MemoryContent>
                                <MemoryMeta>
                                  <span>
                                    {memory.type || '其他'} · 重要度{' '}
                                    {Math.round(Number(memory.importance || 0) * 100)}%
                                  </span>
                                  <MemoryActions>
                                    {memory.sensitivity === 'sensitive' && (
                                      <ActionButton
                                        type="button"
                                        disabled={busy === `confirm-${memory.id}`}
                                        onClick={() =>
                                          confirmMemory(memory, !memory.user_confirmed)
                                        }
                                      >
                                        <ShieldCheck size={13} />
                                        {memory.user_confirmed ? '取消确认' : '确认使用'}
                                      </ActionButton>
                                    )}
                                    <ActionButton
                                      type="button"
                                      onClick={() => {
                                        setEditingId(memory.id);
                                        setDraftContent(memory.content || memory.summary || '');
                                      }}
                                    >
                                      <Edit3 size={13} /> 修改
                                    </ActionButton>
                                    <ActionButton
                                      type="button"
                                      $danger
                                      disabled={busy === memory.id}
                                      onClick={() => deleteMemory(memory)}
                                    >
                                      <Trash2 size={13} /> 遗忘
                                    </ActionButton>
                                  </MemoryActions>
                                </MemoryMeta>
                                <MemoryMeta>
                                  <span>
                                    {memory.sensitivity === 'sensitive' ? '敏感记忆' : '普通记忆'}
                                    {memory.source_message_id
                                      ? ` · 来源消息 #${memory.source_message_id}`
                                      : ''}
                                  </span>
                                  <ActionButton
                                    type="button"
                                    disabled={busy === `retain-${memory.id}`}
                                    onClick={() => extendMemory(memory)}
                                  >
                                    保留一年
                                  </ActionButton>
                                </MemoryMeta>
                                <MemoryMeta>
                                  <span>
                                    {memory.is_expired
                                      ? '已过期，不再参与检索'
                                      : memory.expires_at
                                        ? `到期 ${new Date(memory.expires_at).toLocaleDateString()}`
                                        : '长期保留'}
                                  </span>
                                </MemoryMeta>
                              </>
                            )}
                          </MemoryCard>
                        ))
                      )}
                    </MemoryList>
                    {memories.length > 0 && (
                      <ActionButton
                        type="button"
                        $danger
                        style={{ marginTop: 10 }}
                        disabled={busy === 'clear-memories'}
                        onClick={clearAllMemories}
                      >
                        <Trash2 size={14} /> 清空全部记忆
                      </ActionButton>
                    )}
                    {memoryConflicts.length > 0 && (
                      <div style={{ marginTop: 16 }}>
                        <ConsentTitle>待审核的记忆冲突</ConsentTitle>
                        <Hint>
                          系统不会自动覆盖敏感记忆。请选择保留较新或较旧的版本。
                        </Hint>
                        {memoryConflicts.slice(0, 5).map((conflict) => (
                          <MemoryCard key={`${conflict.newer.id}-${conflict.older.id}`}>
                            <MemoryContent>
                              <strong>较新：</strong>
                              {conflict.newer.summary}
                            </MemoryContent>
                            <MemoryContent style={{ marginTop: 6 }}>
                              <strong>较旧：</strong>
                              {conflict.older.summary}
                            </MemoryContent>
                            <MemoryMeta>
                              <span>相似度 {Math.round(conflict.similarity * 100)}%</span>
                              <MemoryActions>
                                <ActionButton
                                  type="button"
                                  disabled={busy === `conflict-${conflict.newer.id}`}
                                  onClick={() => resolveConflict(conflict, 'newer')}
                                >
                                  保留较新
                                </ActionButton>
                                <ActionButton
                                  type="button"
                                  disabled={busy === `conflict-${conflict.newer.id}`}
                                  onClick={() => resolveConflict(conflict, 'older')}
                                >
                                  保留较旧
                                </ActionButton>
                              </MemoryActions>
                            </MemoryMeta>
                          </MemoryCard>
                        ))}
                      </div>
                    )}
                    <div style={{ marginTop: 16 }}>
                      <SectionHeader>
                        <ConsentTitle>语义矛盾审核</ConsentTitle>
                        <ActionButton
                          type="button"
                          disabled={busy === 'semantic-detect'}
                          onClick={detectSemanticConflicts}
                        >
                          {busy === 'semantic-detect' ? '检测中…' : '检测语义冲突'}
                        </ActionButton>
                      </SectionHeader>
                      <Hint>
                        使用 NLI 判断两条记忆是否在事实层面互相矛盾。系统不会自动删除敏感记忆。
                      </Hint>
                      {conflictEvaluation?.metrics && (
                        <MemoryCard style={{ marginBottom: 10 }}>
                          <MemoryMeta style={{ marginTop: 0 }}>
                            <span>人工评估集</span>
                            <span>
                              {conflictEvaluation.metrics.support} 条 · 准确率{' '}
                              {Math.round(
                                (conflictEvaluation.metrics.accuracy || 0) * 100
                              )}
                              %
                            </span>
                          </MemoryMeta>
                          <MemoryMeta>
                            <span>
                              精确率{' '}
                              {Math.round(
                                (conflictEvaluation.metrics.precision || 0) * 100
                              )}
                              %
                            </span>
                            <span>
                              召回率{' '}
                              {Math.round(
                                (conflictEvaluation.metrics.recall || 0) * 100
                              )}
                              % · F1{' '}
                              {Math.round(
                                (conflictEvaluation.metrics.f1 || 0) * 100
                              )}
                              %
                            </span>
                          </MemoryMeta>
                        </MemoryCard>
                      )}
                      {semanticConflicts.length === 0 ? (
                        <EmptyState>当前没有待审核的语义矛盾。</EmptyState>
                      ) : (
                        semanticConflicts.slice(0, 8).map((conflict) => (
                          <MemoryCard key={conflict.conflict_id}>
                            <MemoryMeta>
                              <span>
                                矛盾置信度 {Math.round(conflict.confidence * 100)}%
                              </span>
                              <span>{conflict.detected_by}</span>
                            </MemoryMeta>
                            <MemoryContent>{conflict.left.summary}</MemoryContent>
                            <MemoryContent style={{ marginTop: 6 }}>
                              {conflict.right.summary}
                            </MemoryContent>
                            <Hint>{conflict.rationale}</Hint>
                            <MemoryActions style={{ marginTop: 9 }}>
                              <ActionButton
                                type="button"
                                disabled={busy === `semantic-${conflict.conflict_id}`}
                                onClick={() =>
                                  resolveSemanticConflict(conflict, 'keep_left')
                                }
                              >
                                保留第一条
                              </ActionButton>
                              <ActionButton
                                type="button"
                                disabled={busy === `semantic-${conflict.conflict_id}`}
                                onClick={() =>
                                  resolveSemanticConflict(conflict, 'keep_right')
                                }
                              >
                                保留第二条
                              </ActionButton>
                              <ActionButton
                                type="button"
                                disabled={busy === `semantic-${conflict.conflict_id}`}
                                onClick={() =>
                                  resolveSemanticConflict(conflict, 'keep_both')
                                }
                              >
                                都保留
                              </ActionButton>
                            </MemoryActions>
                          </MemoryCard>
                        ))
                      )}
                    </div>
                  </Section>

                  <Section>
                    <SectionTitle><KeyRound size={16} /> 多因素认证</SectionTitle>
                    <Hint>
                      启用后登录需要身份验证器生成的动态验证码。恢复码只显示一次，每个只能使用一次。
                    </Hint>
                    {!mfaStatus?.enabled && !mfaSetup && (
                      <ActionButton
                        type="button"
                        disabled={busy === 'mfa-setup'}
                        onClick={startMfaSetup}
                      >
                        <KeyRound size={14} /> 启用 MFA
                      </ActionButton>
                    )}
                    {mfaSetup && (
                      <MemoryCard>
                        <MemoryContent style={{ fontFamily: 'monospace' }}>
                          {mfaSetup.secret}
                        </MemoryContent>
                        <Hint style={{ marginTop: 8 }}>{mfaSetup.otpauth_uri}</Hint>
                        <Field style={{ marginTop: 12 }}>
                          <span>6 位动态验证码</span>
                          <input
                            value={mfaCode}
                            onChange={(event) => setMfaCode(event.target.value)}
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                          />
                        </Field>
                        <ActionButton
                          type="button"
                          disabled={!mfaCode || busy === 'mfa-enable'}
                          onClick={enableMfa}
                        >
                          验证并启用
                        </ActionButton>
                      </MemoryCard>
                    )}
                    {mfaStatus?.enabled && (
                      <>
                        <ConsentRow>
                          <ConsentCopy>
                            <ConsentTitle>MFA 已启用</ConsentTitle>
                            <ConsentDescription>
                              剩余恢复码 {mfaStatus.recovery_codes_remaining || 0} 个。
                            </ConsentDescription>
                          </ConsentCopy>
                        </ConsentRow>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 10 }}>
                          <Field>
                            <span>当前密码</span>
                            <input
                              type="password"
                              value={mfaPassword}
                              onChange={(event) => setMfaPassword(event.target.value)}
                              autoComplete="current-password"
                            />
                          </Field>
                          <Field>
                            <span>动态验证码或恢复码</span>
                            <input
                              value={mfaCode}
                              onChange={(event) => setMfaCode(event.target.value)}
                              autoComplete="one-time-code"
                              maxLength={32}
                            />
                          </Field>
                        </div>
                        <ActionButton
                          type="button"
                          $danger
                          disabled={!mfaPassword || !mfaCode || busy === 'mfa-disable'}
                          onClick={disableMfa}
                        >
                          关闭 MFA
                        </ActionButton>
                      </>
                    )}
                    {recoveryCodes.length > 0 && (
                      <MemoryCard>
                        <ConsentTitle>MFA 恢复码（仅显示一次）</ConsentTitle>
                        <MemoryContent style={{ fontFamily: 'monospace', lineHeight: 1.9 }}>
                          {recoveryCodes.join('  ·  ')}
                        </MemoryContent>
                      </MemoryCard>
                    )}
                  </Section>

                  <Section>
                    <SectionTitle><ShieldCheck size={16} /> 主动关怀</SectionTitle>
                    <Hint>
                      主动关怀遵守免打扰时段和每日上限。外部渠道只使用已绑定并验证的联系方式。
                    </Hint>
                    <ConsentRow>
                      <ConsentCopy>
                        <ConsentTitle>允许主动关怀</ConsentTitle>
                        <ConsentDescription>
                          情绪持续低落时，心屿可以在稍后温和地问候一次。
                        </ConsentDescription>
                      </ConsentCopy>
                      <Switch
                        type="button"
                        $enabled={Boolean(careSettings?.enabled)}
                        disabled={busy === 'care'}
                        aria-label={
                          careSettings?.enabled ? '关闭主动关怀' : '开启主动关怀'
                        }
                        onClick={() =>
                          updateCareSettings({ enabled: !careSettings?.enabled })
                        }
                      >
                        <span />
                      </Switch>
                    </ConsentRow>
                    {careSettings?.enabled && (
                      <>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        <Field>
                          <span>免打扰开始</span>
                          <input
                            type="time"
                            value={careSettings.quiet_start || '22:00'}
                            onChange={(event) =>
                              updateCareSettings({ quiet_start: event.target.value })
                            }
                          />
                        </Field>
                        <Field>
                          <span>免打扰结束</span>
                          <input
                            type="time"
                            value={careSettings.quiet_end || '08:00'}
                            onChange={(event) =>
                              updateCareSettings({ quiet_end: event.target.value })
                            }
                          />
                        </Field>
                      </div>
                      <Field style={{ marginTop: 10 }}>
                        <span>通知渠道</span>
                        <SelectMenu
                          value={careSettings.channel || 'in_app'}
                          onChange={(value) => updateCareSettings({ channel: value })}
                          options={[
                            { value: 'in_app', label: '应用内通知' },
                            { value: 'email', label: '已验证邮箱' },
                            { value: 'sms', label: '已验证手机号' },
                          ]}
                        />
                      </Field>
                      </>
                    )}
                  </Section>

                  <Section style={{ marginBottom: 0 }}>
                    <SectionTitle><UserX size={16} /> 注销账号</SectionTitle>
                    <DangerZone>
                      <Hint>
                        注销会永久删除账号和关联数据，无法恢复。请输入密码和用户名确认。
                      </Hint>
                      <Field>
                        <span>当前用户名</span>
                        <input
                          value={confirmUsername}
                          onChange={(event) => setConfirmUsername(event.target.value)}
                          autoComplete="username"
                        />
                      </Field>
                      <Field>
                        <span>当前密码</span>
                        <input
                          type="password"
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                          autoComplete="current-password"
                        />
                      </Field>
                      <ActionButton
                        type="button"
                        $danger
                        style={{ marginTop: 12 }}
                        disabled={
                          busy === 'delete-account' ||
                          !password ||
                          confirmUsername.trim().toLowerCase() !==
                            String(username).toLowerCase()
                        }
                        onClick={deleteAccount}
                      >
                        <KeyRound size={14} /> 永久注销账号
                      </ActionButton>
                    </DangerZone>
                  </Section>
                </>
              )}
            </Content>
          </Panel>
        </Overlay>
      )}
    </AnimatePresence>
  );
};

export default PrivacyDataPanel;
