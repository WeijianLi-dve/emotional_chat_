import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import styled from 'styled-components';
import {
  Contact,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lock,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import AuthAPI from '../services/AuthAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';

const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 3650;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.5);
  backdrop-filter: blur(6px);
`;

const Panel = styled(motion.section)`
  width: min(900px, 100%);
  max-height: min(86vh, 820px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--text-primary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 18px;
  box-shadow: 0 28px 80px rgba(15, 23, 42, 0.28);
`;

const Header = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 11px;
  padding: 18px 22px;
  border-bottom: 1px solid var(--border-default);

  h2 {
    margin: 0;
    font-size: 19px;
  }

  p {
    margin: 4px 0 0;
    color: var(--text-secondary);
    font-size: 11px;
  }
`;

const HeaderMain = styled.div`
  display: flex;
  align-items: center;
  gap: 11px;

  .mark {
    width: 40px;
    height: 40px;
    flex: 0 0 40px;
    display: grid;
    place-items: center;
    color: var(--accent-primary);
    background: var(--accent-soft);
    border: 1px solid
      color-mix(in srgb, var(--accent-primary) 18%, var(--border-default));
    border-radius: 12px;
  }
`;

const Close = styled.button`
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  color: var(--text-tertiary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 10px;
  cursor: pointer;

  &:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }
`;

const Tabs = styled.div`
  height: 56px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 16px;
  overflow-x: auto;
  overflow-y: hidden;
  background: var(--bg-subtle);
  border-bottom: 1px solid var(--border-default);
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  -ms-overflow-style: none;

  &::-webkit-scrollbar {
    display: none;
    width: 0;
    height: 0;
  }

  button {
    flex: 0 0 auto;
    height: 36px;
    padding: 0 12px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--text-secondary);
    background: transparent;
    border: 1px solid transparent;
    border-radius: 9px;
    cursor: pointer;
    font: inherit;
    font-size: 11px;
    font-weight: 650;
    white-space: nowrap;
  }

  button.active {
    color: var(--text-primary);
    background: var(--bg-panel);
    border-color: var(--border-default);
    box-shadow: 0 1px 5px rgba(15, 23, 42, 0.08);

    svg {
      color: var(--accent-primary);
    }
  }
`;

const Body = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 18px 20px 24px;
  background:
    linear-gradient(180deg, var(--bg-subtle), transparent 260px),
    var(--bg-panel);
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;

  @media (max-width: 620px) {
    grid-template-columns: 1fr;
  }
`;

const Field = styled.label`
  display: grid;
  gap: 6px;
  color: var(--text-secondary);
  font-size: 10px;
  font-weight: 650;

  input,
  textarea {
    width: 100%;
    padding: 8px 10px;
    color: var(--text-primary);
    background: var(--bg-panel);
    border: 1px solid var(--border-default);
    border-radius: 9px;
    font: inherit;
    font-size: 11px;
    line-height: 1.55;
    resize: vertical;
    outline: none;
  }

  input {
    height: 39px;
  }

  textarea {
    min-height: 104px;
  }

  input:focus,
  textarea:focus {
    border-color: var(--accent-primary);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }
`;

const Action = styled.button`
  min-height: 36px;
  padding: 0 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: ${(props) =>
    props.$danger
      ? 'var(--danger)'
      : props.$primary
        ? '#fff'
        : 'var(--text-secondary)'};
  background: ${(props) =>
    props.$primary ? 'var(--accent-primary)' : 'var(--bg-panel)'};
  border: 1px solid
    ${(props) =>
      props.$primary ? 'var(--accent-primary)' : 'var(--border-default)'};
  border-radius: 9px;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  font-weight: 700;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
`;

const FormActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding-top: 14px;
  margin-top: 14px;
  border-top: 1px solid var(--border-default);
`;

const StatusPill = styled.span`
  margin-left: auto;
  padding: 4px 9px;
  color: ${(props) =>
    props.$active ? 'var(--accent-primary)' : 'var(--text-tertiary)'};
  background: ${(props) =>
    props.$active ? 'var(--accent-soft)' : 'var(--bg-subtle)'};
  border-radius: 999px;
  font-size: 9px;
  font-weight: 750;
  white-space: nowrap;
`;

const InfoNote = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 11px;
  margin-bottom: 14px;
  color: var(--text-secondary);
  background: color-mix(in srgb, var(--accent-soft) 55%, var(--bg-subtle));
  border: 1px solid
    color-mix(in srgb, var(--accent-primary) 14%, var(--border-default));
  border-radius: 10px;
  font-size: 10px;
  line-height: 1.55;

  svg {
    flex: 0 0 auto;
    margin-top: 1px;
    color: var(--accent-primary);
  }
`;

const ToggleRow = styled.div`
  min-height: 39px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 10px;
  color: var(--text-secondary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 9px;
  font-size: 10px;

  div {
    min-width: 0;
    flex: 1;
  }

  strong {
    display: block;
    color: var(--text-primary);
    font-size: 10px;
  }

  small {
    display: block;
    margin-top: 2px;
    color: var(--text-tertiary);
    font-size: 9px;
  }
`;

const ToggleSwitch = styled.button`
  position: relative;
  width: 38px;
  height: 22px;
  flex: 0 0 38px;
  padding: 0;
  background: ${(props) =>
    props.$active ? 'var(--accent-primary)' : 'var(--border-default)'};
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  transition: background 0.18s ease;

  &::after {
    position: absolute;
    top: 3px;
    left: ${(props) => (props.$active ? '19px' : '3px')};
    width: 16px;
    height: 16px;
    content: '';
    background: #fff;
    border-radius: 50%;
    box-shadow: 0 1px 4px rgba(15, 23, 42, 0.2);
    transition: left 0.18s ease;
  }
`;

const ConsentBox = styled.label`
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 11px;
  margin-top: 12px;
  color: var(--text-secondary);
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 9px;
  font-size: 10px;
  font-weight: 500;
  line-height: 1.55;

  input {
    margin-top: 2px;
    accent-color: var(--accent-primary);
  }
`;

const BackupIntro = styled.section`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 15px;
  margin-bottom: 12px;
  background:
    linear-gradient(135deg, var(--accent-soft), transparent 72%),
    var(--bg-subtle);
  border: 1px solid
    color-mix(in srgb, var(--accent-primary) 22%, var(--border-default));
  border-radius: 14px;

  .mark {
    width: 38px;
    height: 38px;
    display: grid;
    flex: 0 0 38px;
    place-items: center;
    color: var(--accent-primary);
    background: var(--bg-panel);
    border: 1px solid
      color-mix(in srgb, var(--accent-primary) 18%, var(--border-default));
    border-radius: 11px;
  }

  strong {
    display: block;
    font-size: 13px;
  }

  p {
    margin: 3px 0 0;
    color: var(--text-secondary);
    font-size: 10px;
    line-height: 1.55;
  }

  @media (max-width: 560px) {
    align-items: flex-start;
  }
`;

const EncryptionBadge = styled.span`
  margin-left: auto;
  padding: 5px 9px;
  color: var(--accent-primary);
  background: var(--bg-panel);
  border: 1px solid
    color-mix(in srgb, var(--accent-primary) 18%, var(--border-default));
  border-radius: 999px;
  font-size: 9px;
  font-weight: 750;
  white-space: nowrap;

  @media (max-width: 560px) {
    display: none;
  }
`;

const BackupGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;

  @media (max-width: 760px) {
    grid-template-columns: 1fr;
  }
`;

const SettingsCard = styled.section`
  min-width: 0;
  padding: 16px;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 15px;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.035);
`;

const SectionHeader = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-bottom: 14px;

  .mark {
    width: 32px;
    height: 32px;
    display: grid;
    flex: 0 0 32px;
    place-items: center;
    color: var(--accent-primary);
    background: var(--accent-soft);
    border-radius: 9px;
  }

  h3 {
    margin: 0;
    font-size: 13px;
  }

  p {
    margin: 3px 0 0;
    color: var(--text-tertiary);
    font-size: 10px;
    line-height: 1.5;
  }
`;

const PasswordField = styled.label`
  display: grid;
  gap: 6px;
  color: var(--text-secondary);
  font-size: 10px;
  font-weight: 650;
`;

const PasswordInput = styled.div`
  position: relative;

  input {
    width: 100%;
    height: 40px;
    padding: 0 40px 0 11px;
    color: var(--text-primary);
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    border-radius: 9px;
    outline: none;
    font: inherit;
    font-size: 11px;

    &:focus {
      border-color: var(--accent-primary);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }
  }

  button {
    position: absolute;
    top: 50%;
    right: 5px;
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    color: var(--text-tertiary);
    background: transparent;
    border: 0;
    border-radius: 7px;
    cursor: pointer;
    transform: translateY(-50%);
  }
`;

const PrimaryAction = styled.button`
  width: 100%;
  min-height: 38px;
  margin-top: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  color: #fff;
  background: var(--accent-primary);
  border: 1px solid var(--accent-primary);
  border-radius: 9px;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 700;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.48;
  }
`;

const FileDrop = styled.label`
  min-height: 92px;
  display: grid;
  place-items: center;
  gap: 4px;
  padding: 12px;
  color: var(--text-secondary);
  text-align: center;
  background:
    repeating-linear-gradient(
      -45deg,
      transparent,
      transparent 7px,
      color-mix(in srgb, var(--bg-subtle) 60%, transparent) 7px,
      color-mix(in srgb, var(--bg-subtle) 60%, transparent) 14px
    ),
    var(--bg-subtle);
  border: 1px dashed var(--border-default);
  border-radius: 11px;
  cursor: pointer;

  input {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    opacity: 0;
  }

  svg {
    color: var(--accent-primary);
  }

  strong {
    max-width: 100%;
    overflow: hidden;
    color: var(--text-primary);
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 11px;
  }

  span {
    color: var(--text-tertiary);
    font-size: 9px;
  }

  &:hover {
    border-color: var(--accent-primary);
  }
`;

const BackupHint = styled.p`
  margin: 9px 0 0;
  color: var(--text-tertiary);
  font-size: 9px;
  line-height: 1.5;
`;

const ContactRow = styled.div`
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 11px;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 11px;

  > div:nth-child(2) {
    min-width: 0;
  }

  strong {
    display: block;
    color: var(--text-primary);
    font-size: 11px;
  }

  span {
    display: block;
    margin-top: 2px;
    color: var(--text-tertiary);
    font-size: 9px;
  }

  @media (max-width: 620px) {
    grid-template-columns: 34px minmax(0, 1fr);

    > div:last-child {
      grid-column: 2;
    }
  }
`;

const ContactAvatar = styled.span`
  width: 34px;
  height: 34px;
  display: grid !important;
  place-items: center;
  margin: 0 !important;
  color: var(--accent-primary) !important;
  background: var(--accent-soft);
  border-radius: 10px;
  font-size: 12px !important;
  font-weight: 750;
`;

const ContactActions = styled.div`
  display: flex;
  gap: 6px;
`;

const ContactsList = styled.div`
  display: grid;
  gap: 8px;
  margin-top: 12px;
`;

const PersonalSecurityPanel = ({ open, onClose }) => {
  const { message, confirm } = useAppFeedback();
  const bodyRef = useRef(null);
  const [tab, setTab] = useState('lock');
  const [lockStatus, setLockStatus] = useState(null);
  const [pin, setPin] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [biometric, setBiometric] = useState(false);
  const [autoLock, setAutoLock] = useState(5);
  const [warningText, setWarningText] = useState('');
  const [copingText, setCopingText] = useState('');
  const [safeEnvironment, setSafeEnvironment] = useState('');
  const [professionalText, setProfessionalText] = useState('');
  const [contacts, setContacts] = useState([]);
  const [editingContactId, setEditingContactId] = useState(null);
  const [contactDraft, setContactDraft] = useState({
    name: '',
    relationship: '',
    email: '',
    phone: '',
    consent_confirmed: true,
    enabled: true,
  });
  const [backupPassword, setBackupPassword] = useState('');
  const [restoreFile, setRestoreFile] = useState(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [showBackupPassword, setShowBackupPassword] = useState(false);
  const [showRestorePassword, setShowRestorePassword] = useState(false);
  const [backupBusy, setBackupBusy] = useState('');
  const [currentAccountPassword, setCurrentAccountPassword] = useState('');
  const [newAccountPassword, setNewAccountPassword] = useState('');
  const [confirmAccountPassword, setConfirmAccountPassword] = useState('');
  const [passwordChanging, setPasswordChanging] = useState(false);

  useEffect(() => {
    if (open && bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [open, tab]);

  const load = useCallback(async () => {
    if (!open) return;
    const [lock, plan, contactResult] = await Promise.all([
      ChatAPI.getAppLockStatus(),
      ChatAPI.getPersonalSafetyPlan(),
      ChatAPI.getTrustedContacts(),
    ]);
    setLockStatus(lock);
    setBiometric(lock.biometric_enabled);
    setAutoLock(lock.auto_lock_minutes);
    setWarningText((plan.warning_signs || []).join('\n'));
    setCopingText((plan.coping_steps || []).join('\n'));
    setSafeEnvironment(plan.safe_environment || '');
    setProfessionalText(
      (plan.professional_contacts || [])
        .map((item) => `${item.name || ''}|${item.number || item.phone || ''}`)
        .join('\n')
    );
    setContacts(contactResult.contacts || []);
  }, [open]);

  useEffect(() => {
    load().catch((error) => {
      message.error(error.response?.data?.detail || '加载个人安全设置失败。');
    });
  }, [load, message]);

  const configureLock = async (enabled) => {
    try {
      const next = await ChatAPI.configureAppLock({
        enabled,
        pin,
        current_pin: currentPin,
        biometric_enabled: biometric,
        auto_lock_minutes: autoLock,
      });
      setLockStatus(next);
      setPin('');
      setCurrentPin('');
      window.dispatchEvent(new Event('xinyu-app-lock-updated'));
      message.success(enabled ? '应用锁已启用。' : '应用锁已关闭。');
    } catch (error) {
      message.error(error.response?.data?.detail || '应用锁设置失败。');
    }
  };

  const saveSafety = async () => {
    try {
      const professional_contacts = professionalText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [name, number] = line.split('|');
          return { name: name.trim(), number: (number || '').trim() };
        });
      await ChatAPI.updatePersonalSafetyPlan({
        warning_signs: warningText
          .split('\n')
          .map((item) => item.trim())
          .filter(Boolean),
        coping_steps: copingText
          .split('\n')
          .map((item) => item.trim())
          .filter(Boolean),
        safe_environment: safeEnvironment,
        professional_contacts,
      });
      message.success('个人安全计划已保存。');
    } catch (error) {
      message.error(error.response?.data?.detail || '保存个人安全计划失败。');
    }
  };

  const changeAccountPassword = async () => {
    if (newAccountPassword !== confirmAccountPassword) {
      message.warning('两次输入的新密码不一致。');
      return;
    }
    setPasswordChanging(true);
    try {
      await AuthAPI.changePassword(
        currentAccountPassword,
        newAccountPassword,
      );
      setCurrentAccountPassword('');
      setNewAccountPassword('');
      setConfirmAccountPassword('');
      message.success('登录密码已修改，请重新登录；历史对话和个人配置保持不变。');
      window.dispatchEvent(new Event('xinyu-auth-expired'));
    } catch (error) {
      message.error(error.response?.data?.detail || '修改登录密码失败。');
    } finally {
      setPasswordChanging(false);
    }
  };

  const saveContact = async (event) => {
    event.preventDefault();
    if (!contactDraft.consent_confirmed) {
      message.warning('请先确认对方同意在你需要时被联系。');
      return;
    }
    try {
      await ChatAPI.saveTrustedContact(contactDraft, editingContactId);
      setEditingContactId(null);
      setContactDraft({
        name: '',
        relationship: '',
        email: '',
        phone: '',
        consent_confirmed: true,
        enabled: true,
      });
      message.success(
        editingContactId ? '可信联系人已更新。' : '可信联系人已保存。'
      );
      await load();
    } catch (error) {
      message.error(error.response?.data?.detail || '保存可信联系人失败。');
    }
  };

  const resetContactDraft = () => {
    setEditingContactId(null);
    setContactDraft({
      name: '',
      relationship: '',
      email: '',
      phone: '',
      consent_confirmed: true,
      enabled: true,
    });
  };

  const deleteContact = async (contact) => {
    const accepted = await confirm({
      title: `删除 ${contact.name}？`,
      content: '删除后，该联系人不会再出现在你的安全支持列表中。',
      okText: '删除联系人',
      danger: true,
    });
    if (!accepted) return;
    try {
      await ChatAPI.deleteTrustedContact(contact.contact_id);
      if (editingContactId === contact.contact_id) resetContactDraft();
      message.success('可信联系人已删除。');
      await load();
    } catch (error) {
      message.error(error.response?.data?.detail || '删除可信联系人失败。');
    }
  };

  const exportBackup = async () => {
    setBackupBusy('export');
    try {
      const backup = await ChatAPI.exportEncryptedBackup(backupPassword);
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `xinyu-encrypted-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      message.success('加密备份已下载。');
    } catch (error) {
      message.error(error.response?.data?.detail || '导出加密备份失败。');
    } finally {
      setBackupBusy('');
    }
  };

  const restoreBackup = async () => {
    if (!restoreFile) return;
    setBackupBusy('restore');
    try {
      const backup = JSON.parse(await restoreFile.text());
      const result = await ChatAPI.restoreEncryptedBackup(
        restorePassword,
        backup
      );
      message.success(`恢复完成：${Object.keys(result).length - 1} 类数据。`);
      await load();
    } catch (error) {
      message.error(
        error.response?.data?.detail ||
          '恢复失败，请检查备份文件和密码。'
      );
    } finally {
      setBackupBusy('');
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <Overlay
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <Panel
            role="dialog"
            aria-modal="true"
            aria-label="个人安全与联系人"
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.99 }}
          >
            <Header>
              <HeaderMain>
                <div className="mark"><ShieldCheck size={20} /></div>
                <div>
                  <h2>个人安全与联系人</h2>
                  <p>设备访问保护、危机支持计划和可信支持网络</p>
                </div>
              </HeaderMain>
              <Close
                type="button"
                onClick={onClose}
                aria-label="关闭个人安全面板"
              >
                <X size={18} />
              </Close>
            </Header>
            <Tabs role="tablist">
              {[
                ['lock', '应用锁', <Lock size={12} />],
                ['password', '登录密码', <KeyRound size={12} />],
                ['plan', '安全计划', <ShieldCheck size={12} />],
                ['contacts', '可信联系人', <Contact size={12} />],
                ['backup', '加密备份', <Download size={12} />],
              ].map(([rawId, label, icon]) => {
                const id = String(rawId);
                return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  className={tab === id ? 'active' : ''}
                  onClick={() => setTab(id)}
                >
                  {icon} {label}
                </button>
                );
              })}
            </Tabs>
            <Body ref={bodyRef}>
              {tab === 'lock' && (
                <SettingsCard>
                  <SectionHeader>
                    <span className="mark"><Lock size={16} /></span>
                    <div>
                      <h3>应用锁</h3>
                      <p>保护当前设备上的私人内容，不替代账号 MFA。</p>
                    </div>
                    <StatusPill $active={Boolean(lockStatus?.enabled)}>
                      {lockStatus?.enabled ? '已启用' : '未启用'}
                    </StatusPill>
                  </SectionHeader>
                  <InfoNote>
                    <ShieldCheck size={14} />
                    <span>
                      PIN 保存在服务端密码哈希中；生物识别只在当前设备本地完成验证。
                      修改 PIN 或关闭应用锁时需要验证当前 PIN。
                    </span>
                  </InfoNote>
                  <Grid>
                    <Field>
                      新 PIN（4–12 位）
                      <input
                        type="password"
                        inputMode="numeric"
                        autoComplete="new-password"
                        placeholder={lockStatus?.has_pin ? '留空表示不修改' : '设置 4–12 位数字 PIN'}
                        value={pin}
                        onChange={(event) => setPin(event.target.value)}
                      />
                    </Field>
                    <Field>
                      当前 PIN（修改时填写）
                      <input
                        type="password"
                        inputMode="numeric"
                        autoComplete="current-password"
                        placeholder="仅修改或关闭时填写"
                        value={currentPin}
                        onChange={(event) => setCurrentPin(event.target.value)}
                      />
                    </Field>
                    <Field>
                      无操作后自动锁定
                      <input
                        type="number"
                        min="1"
                        max="120"
                        value={autoLock}
                        onChange={(event) =>
                          setAutoLock(Number(event.target.value))
                        }
                      />
                    </Field>
                    <ToggleRow>
                      <div>
                        <strong>设备生物识别</strong>
                        <small>支持时使用系统指纹或面容验证</small>
                      </div>
                      <ToggleSwitch
                        type="button"
                        $active={biometric}
                        aria-pressed={biometric}
                        aria-label={biometric ? '关闭生物识别' : '启用生物识别'}
                        onClick={() => setBiometric((value) => !value)}
                      />
                    </ToggleRow>
                  </Grid>
                  <FormActions>
                    <Action
                      type="button"
                      $primary
                      onClick={() => configureLock(true)}
                    >
                      <KeyRound size={12} />
                      {lockStatus?.enabled ? '保存应用锁设置' : '启用应用锁'}
                    </Action>
                    {lockStatus?.enabled && (
                      <>
                        <Action
                          type="button"
                          onClick={() => {
                            onClose();
                            window.dispatchEvent(
                              new Event('xinyu-app-lock-requested')
                            );
                          }}
                        >
                          <Lock size={11} /> 立即锁定
                        </Action>
                        <Action
                          type="button"
                          $danger
                          onClick={() => configureLock(false)}
                        >
                          关闭应用锁
                        </Action>
                      </>
                    )}
                  </FormActions>
                </SettingsCard>
              )}
              {tab === 'password' && (
                <SettingsCard>
                  <SectionHeader>
                    <span className="mark"><KeyRound size={16} /></span>
                    <div>
                      <h3>修改登录密码</h3>
                      <p>只更新登录凭据，不删除历史对话、记忆或个人配置。</p>
                    </div>
                    <StatusPill $active>账号安全</StatusPill>
                  </SectionHeader>
                  <InfoNote>
                    <ShieldCheck size={14} />
                    <span>
                      修改后会清除管理员此前生成的临时密码记录。当前页面不会退出登录，
                      聊天历史和个性化设置保持不变。
                    </span>
                  </InfoNote>
                  <Grid>
                    <Field>
                      当前密码
                      <input
                        type="password"
                        autoComplete="current-password"
                        value={currentAccountPassword}
                        onChange={(event) =>
                          setCurrentAccountPassword(event.target.value)
                        }
                      />
                    </Field>
                    <Field>
                      新密码
                      <input
                        type="password"
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={128}
                        value={newAccountPassword}
                        onChange={(event) =>
                          setNewAccountPassword(event.target.value)
                        }
                      />
                    </Field>
                    <Field>
                      确认新密码
                      <input
                        type="password"
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={128}
                        value={confirmAccountPassword}
                        onChange={(event) =>
                          setConfirmAccountPassword(event.target.value)
                        }
                      />
                    </Field>
                  </Grid>
                  <FormActions>
                    <Action
                      type="button"
                      $primary
                      disabled={
                        passwordChanging ||
                        !currentAccountPassword ||
                        !newAccountPassword ||
                        !confirmAccountPassword
                      }
                      onClick={changeAccountPassword}
                    >
                      <KeyRound size={12} />
                      {passwordChanging ? '正在修改…' : '修改登录密码'}
                    </Action>
                  </FormActions>
                </SettingsCard>
              )}
              {tab === 'plan' && (
                <SettingsCard>
                  <SectionHeader>
                    <span className="mark"><ShieldCheck size={16} /></span>
                    <div>
                      <h3>个人安全计划</h3>
                      <p>提前写下困难时刻能帮助你的具体步骤。</p>
                    </div>
                    <StatusPill $active>仅本人可见</StatusPill>
                  </SectionHeader>
                  <InfoNote>
                    <ShieldCheck size={14} />
                    <span>
                      这份计划在危机支持场景中展示，用于帮助你恢复安全感。
                      每行填写一个预警信号或行动步骤。
                    </span>
                  </InfoNote>
                  <Grid>
                    <Field>
                      我可能出现哪些预警信号？
                      <textarea
                        rows={5}
                        placeholder={'例如：连续失眠\n开始回避朋友\n觉得没有人理解我'}
                        value={warningText}
                        onChange={(event) => setWarningText(event.target.value)}
                      />
                    </Field>
                    <Field>
                      我可以按顺序做哪些事？
                      <textarea
                        rows={5}
                        placeholder={'例如：先离开危险环境\n给可信联系人发消息\n做 4-6 呼吸'}
                        value={copingText}
                        onChange={(event) => setCopingText(event.target.value)}
                      />
                    </Field>
                  </Grid>
                  <Field style={{ marginTop: 12 }}>
                    如何先把环境变得更安全？
                    <textarea
                      rows={3}
                      placeholder="例如：把药物交给家人保管，暂时远离高处和危险物品。"
                      value={safeEnvironment}
                      onChange={(event) => setSafeEnvironment(event.target.value)}
                    />
                  </Field>
                  <Field style={{ marginTop: 12 }}>
                    专业支持联系人，每行一个“名称|电话”
                    <textarea
                      rows={3}
                      placeholder={'心理援助热线|12356\n学校心理中心|010-00000000'}
                      value={professionalText}
                      onChange={(event) => setProfessionalText(event.target.value)}
                    />
                  </Field>
                  <FormActions>
                    <Action type="button" $primary onClick={saveSafety}>
                      <ShieldCheck size={12} /> 保存安全计划
                    </Action>
                  </FormActions>
                </SettingsCard>
              )}
              {tab === 'contacts' && (
                <>
                  <SettingsCard>
                    <SectionHeader>
                      <span className="mark"><Contact size={16} /></span>
                      <div>
                        <h3>
                          {editingContactId ? '编辑可信联系人' : '添加可信联系人'}
                        </h3>
                        <p>
                          只添加已经同意在你需要时被联系的人。
                        </p>
                      </div>
                      <StatusPill>{contacts.length} 位联系人</StatusPill>
                    </SectionHeader>
                    <InfoNote>
                      <Contact size={14} />
                      <span>
                        系统不会自动发送聊天正文。联系方式和授权状态加密保存。
                      </span>
                    </InfoNote>
                    <Grid>
                      <Field>
                        姓名
                        <input
                          value={contactDraft.name}
                          placeholder="例如：小林"
                          onChange={(event) =>
                            setContactDraft((current) => ({
                              ...current,
                              name: event.target.value,
                            }))
                          }
                        />
                      </Field>
                      <Field>
                        关系
                        <input
                          value={contactDraft.relationship}
                          placeholder="例如：朋友、家人"
                          onChange={(event) =>
                            setContactDraft((current) => ({
                              ...current,
                              relationship: event.target.value,
                            }))
                          }
                        />
                      </Field>
                      <Field>
                        邮箱
                        <input
                          type="email"
                          value={contactDraft.email}
                          placeholder="选填"
                          onChange={(event) =>
                            setContactDraft((current) => ({
                              ...current,
                              email: event.target.value,
                            }))
                          }
                        />
                      </Field>
                      <Field>
                        手机
                        <input
                          type="tel"
                          value={contactDraft.phone}
                          placeholder="选填"
                          onChange={(event) =>
                            setContactDraft((current) => ({
                              ...current,
                              phone: event.target.value,
                            }))
                          }
                        />
                      </Field>
                    </Grid>
                    <ConsentBox>
                      <input
                        type="checkbox"
                        checked={contactDraft.consent_confirmed}
                        onChange={(event) =>
                          setContactDraft((current) => ({
                            ...current,
                            consent_confirmed: event.target.checked,
                          }))
                        }
                      />
                      <span>
                        我确认对方已同意在你需要时被联系，并理解系统不会自动发送聊天正文。
                      </span>
                    </ConsentBox>
                    <FormActions>
                      <Action type="button" $primary onClick={saveContact}>
                        {editingContactId ? '保存修改' : '保存联系人'}
                      </Action>
                      {editingContactId && (
                        <Action
                          type="button"
                          onClick={resetContactDraft}
                        >
                          取消编辑
                        </Action>
                      )}
                    </FormActions>
                  </SettingsCard>
                  <SettingsCard style={{ marginTop: 12 }}>
                    <SectionHeader>
                      <span className="mark"><Contact size={16} /></span>
                      <div>
                        <h3>我的支持网络</h3>
                        <p>困难时可以主动联系的人，不会自动发送消息。</p>
                      </div>
                    </SectionHeader>
                    {contacts.length === 0 ? (
                      <div
                        style={{
                          padding: '22px 12px',
                          color: 'var(--text-tertiary)',
                          textAlign: 'center',
                          fontSize: 10,
                        }}
                      >
                        还没有可信联系人，可在上方添加。
                      </div>
                    ) : (
                      <ContactsList>
                        {contacts.map((contact) => (
                          <ContactRow key={contact.contact_id}>
                            <ContactAvatar>
                              {(contact.name || '联').slice(0, 1)}
                            </ContactAvatar>
                            <div>
                              <strong>
                                {contact.name}
                                {contact.relationship
                                  ? ` · ${contact.relationship}`
                                  : ''}
                              </strong>
                              <span>
                                {contact.phone ||
                                  contact.email ||
                                  '未填写联系方式'}{' '}
                                ·{' '}
                                {contact.consent_confirmed
                                  ? '已确认授权'
                                  : '未确认授权'}
                              </span>
                            </div>
                            <ContactActions>
                              <Action
                                type="button"
                                onClick={() => {
                                  setEditingContactId(contact.contact_id);
                                  setContactDraft({
                                    name: contact.name || '',
                                    relationship: contact.relationship || '',
                                    email: contact.email || '',
                                    phone: contact.phone || '',
                                    consent_confirmed: Boolean(
                                      contact.consent_confirmed
                                    ),
                                    enabled: Boolean(contact.enabled),
                                  });
                                }}
                              >
                                <Edit3 size={11} /> 编辑
                              </Action>
                              <Action
                                type="button"
                                $danger
                                onClick={() => deleteContact(contact)}
                              >
                                <Trash2 size={11} /> 删除
                              </Action>
                            </ContactActions>
                          </ContactRow>
                        ))}
                      </ContactsList>
                    )}
                  </SettingsCard>
                </>
              )}
              {tab === 'backup' && (
                <>
                  <BackupIntro>
                    <span className="mark"><ShieldCheck size={19} /></span>
                    <div>
                      <strong>你的数据，由你保管</strong>
                      <p>
                        备份覆盖聊天、成长记录、安全计划、联系人、记忆摘要和收藏；
                        密码只用于本次加密，不会保存在服务器。
                      </p>
                    </div>
                    <EncryptionBadge>AES-256-GCM</EncryptionBadge>
                  </BackupIntro>
                  <BackupGrid>
                    <SettingsCard>
                      <SectionHeader>
                        <span className="mark"><Download size={16} /></span>
                        <div>
                          <h3>导出加密备份</h3>
                          <p>生成可离线保存的加密 JSON 文件。</p>
                        </div>
                      </SectionHeader>
                      <PasswordField>
                        备份密码
                        <PasswordInput>
                          <input
                            type={showBackupPassword ? 'text' : 'password'}
                            value={backupPassword}
                            onChange={(event) =>
                              setBackupPassword(event.target.value)
                            }
                            placeholder="至少 8 位，建议使用独立密码"
                            autoComplete="new-password"
                          />
                          <button
                            type="button"
                            aria-label={
                              showBackupPassword ? '隐藏备份密码' : '显示备份密码'
                            }
                            onClick={() =>
                              setShowBackupPassword((value) => !value)
                            }
                          >
                            {showBackupPassword ? (
                              <EyeOff size={14} />
                            ) : (
                              <Eye size={14} />
                            )}
                          </button>
                        </PasswordInput>
                      </PasswordField>
                      <PrimaryAction
                        type="button"
                        onClick={exportBackup}
                        disabled={
                          backupBusy === 'export' ||
                          backupPassword.length < 8
                        }
                      >
                        <Download size={14} />
                        {backupBusy === 'export'
                          ? '正在生成…'
                          : '生成并下载备份'}
                      </PrimaryAction>
                      <BackupHint>
                        每份备份使用随机盐和随机 nonce，相同密码也不会生成相同密文。
                      </BackupHint>
                    </SettingsCard>
                    <SettingsCard>
                      <SectionHeader>
                        <span className="mark"><Upload size={16} /></span>
                        <div>
                          <h3>恢复备份</h3>
                          <p>数据只会恢复到当前登录账号。</p>
                        </div>
                      </SectionHeader>
                      <FileDrop>
                        <input
                          type="file"
                          accept=".json,application/json"
                          onChange={(event) =>
                            setRestoreFile(event.target.files?.[0] || null)
                          }
                        />
                        <FileText size={20} />
                        <strong>
                          {restoreFile?.name || '选择加密备份文件'}
                        </strong>
                        <span>
                          {restoreFile
                            ? `${Math.max(
                                1,
                                Math.round(restoreFile.size / 1024)
                              )} KB · 点击可重新选择`
                            : '支持 .json · 文件不会自动上传'}
                        </span>
                      </FileDrop>
                      <PasswordField style={{ marginTop: 10 }}>
                        备份密码
                        <PasswordInput>
                          <input
                            type={showRestorePassword ? 'text' : 'password'}
                            value={restorePassword}
                            onChange={(event) =>
                              setRestorePassword(event.target.value)
                            }
                            placeholder="输入创建备份时的密码"
                            autoComplete="current-password"
                          />
                          <button
                            type="button"
                            aria-label={
                              showRestorePassword
                                ? '隐藏恢复密码'
                                : '显示恢复密码'
                            }
                            onClick={() =>
                              setShowRestorePassword((value) => !value)
                            }
                          >
                            {showRestorePassword ? (
                              <EyeOff size={14} />
                            ) : (
                              <Eye size={14} />
                            )}
                          </button>
                        </PasswordInput>
                      </PasswordField>
                      <PrimaryAction
                        type="button"
                        onClick={restoreBackup}
                        disabled={
                          backupBusy === 'restore' ||
                          !restoreFile ||
                          restorePassword.length < 8
                        }
                      >
                        <Upload size={14} />
                        {backupBusy === 'restore'
                          ? '正在验证并恢复…'
                          : '恢复到此账号'}
                      </PrimaryAction>
                      <BackupHint>
                        恢复前会验证文件格式、认证标签和密码；失败不会写入数据。
                      </BackupHint>
                    </SettingsCard>
                  </BackupGrid>
                </>
              )}
            </Body>
          </Panel>
        </Overlay>
      )}
    </AnimatePresence>
  );
};

export default PersonalSecurityPanel;
