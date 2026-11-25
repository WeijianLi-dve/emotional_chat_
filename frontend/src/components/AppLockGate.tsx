import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { Fingerprint, Lock, Unlock } from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import {
  clearAppLockToken,
  storeAppLockToken,
} from '../services/tokenStorage';

const Screen = styled.main`
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  background:
    radial-gradient(circle at 20% 20%, var(--accent-soft), transparent 36%),
    var(--bg-app);
`;

const Card = styled.section`
  width: min(390px, 100%);
  padding: 28px;
  color: var(--text-primary);
  text-align: center;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 20px;
  box-shadow: var(--shadow-float);

  h1 {
    margin: 16px 0 6px;
    font-size: 21px;
  }

  p {
    margin: 0 0 18px;
    color: var(--text-secondary);
    font-size: 12px;
    line-height: 1.6;
  }

  input {
    width: 100%;
    height: 44px;
    padding: 0 12px;
    color: var(--text-primary);
    text-align: center;
    letter-spacing: 0.3em;
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    border-radius: 10px;
    outline: none;
    font: inherit;
    font-size: 18px;
  }
`;

const Actions = styled.div`
  display: grid;
  gap: 8px;
  margin-top: 12px;

  button {
    min-height: 42px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    color: var(--text-secondary);
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    border-radius: 9px;
    cursor: pointer;
    font: inherit;
    font-size: 12px;
    font-weight: 650;
  }

  button.primary {
    color: #fff;
    background: var(--accent-primary);
    border-color: var(--accent-primary);
  }
`;

const randomChallenge = () => {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytes;
};

const bufferToBase64 = (buffer) => {
  let binary = '';
  new Uint8Array(buffer).forEach((value) => {
    binary += String.fromCharCode(value);
  });
  return btoa(binary);
};

const base64ToBuffer = (value) => {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0)).buffer;
};

const AppLockGate = ({ user, children }) => {
  const { message } = useAppFeedback();
  const [status, setStatus] = useState(null);
  const [locked, setLocked] = useState(false);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const lastActivityRef = useRef(Date.now());
  const statusRef = useRef(null);
  const credentialKey = `emotional_chat_webauthn_${user.user_id}`;

  const reloadStatus = useCallback(async ({ lockOnEnable = false } = {}) => {
    try {
      const result = await ChatAPI.getAppLockStatus();
      const wasEnabled = Boolean(statusRef.current?.enabled);
      statusRef.current = result;
      setStatus(result);
      if (result.enabled && lockOnEnable && !wasEnabled) {
        clearAppLockToken();
        setLocked(true);
        setPin('');
      }
      if (!result.enabled) setLocked(false);
      return result;
    } catch {
      statusRef.current = { enabled: false };
      setStatus({ enabled: false });
      setLocked(false);
      return { enabled: false };
    }
  }, []);

  const lock = useCallback(() => {
    if (statusRef.current?.enabled) {
      setLocked(true);
      clearAppLockToken();
      setPin('');
    }
  }, []);

  const registerBiometric = useCallback(async () => {
    if (!window.PublicKeyCredential || !status?.biometric_enabled) return;
    const existing = localStorage.getItem(credentialKey);
    if (existing) return;
    try {
      const credential = await navigator.credentials.create({
        publicKey: {
          challenge: randomChallenge(),
          rp: { name: '心屿', id: window.location.hostname },
          user: {
            id: new TextEncoder().encode(user.user_id),
            name: user.username,
            displayName: user.username,
          },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
          },
          timeout: 60000,
          attestation: 'none',
        },
      });
      if (credential) {
        localStorage.setItem(
          credentialKey,
          bufferToBase64((credential as PublicKeyCredential).rawId)
        );
      }
    } catch {
      // PIN remains available when device biometrics are unavailable.
    }
  }, [credentialKey, status, user.user_id, user.username]);

  const unlockWithBiometric = useCallback(async () => {
    const stored = localStorage.getItem(credentialKey);
    if (!stored || !window.PublicKeyCredential) return false;
    try {
      const credential = await navigator.credentials.get({
        publicKey: {
          challenge: randomChallenge(),
          timeout: 60000,
          userVerification: 'required',
          allowCredentials: [
            {
              id: base64ToBuffer(stored),
              type: 'public-key',
              transports: ['internal'],
            },
          ],
        },
      });
      return Boolean(credential);
    } catch {
      return false;
    }
  }, [credentialKey]);

  useEffect(() => {
    let active = true;
    ChatAPI.getAppLockStatus()
      .then((result) => {
        if (!active) return;
        statusRef.current = result;
        setStatus(result);
        setLocked(Boolean(result.enabled));
        if (result.enabled) clearAppLockToken();
      })
      .catch(() => {
        if (!active) return;
        statusRef.current = { enabled: false };
        setStatus({ enabled: false });
        setLocked(false);
      });
    const handleSettingsChanged = () => reloadStatus({ lockOnEnable: true });
    const handleManualLock = () => lock();
    window.addEventListener('xinyu-app-lock-updated', handleSettingsChanged);
    window.addEventListener('xinyu-app-lock-requested', handleManualLock);
    return () => {
      active = false;
      window.removeEventListener('xinyu-app-lock-updated', handleSettingsChanged);
      window.removeEventListener('xinyu-app-lock-requested', handleManualLock);
    };
  }, [lock, reloadStatus]);

  useEffect(() => {
    if (!status?.enabled) return undefined;
    const updateActivity = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener('pointerdown', updateActivity);
    window.addEventListener('keydown', updateActivity);
    const timer = window.setInterval(() => {
      const timeout = Math.max(1, status.auto_lock_minutes || 5) * 60000;
      if (!locked && Date.now() - lastActivityRef.current >= timeout) lock();
    }, 15000);
    return () => {
      window.removeEventListener('pointerdown', updateActivity);
      window.removeEventListener('keydown', updateActivity);
      window.clearInterval(timer);
    };
  }, [lock, locked, status]);

  const unlockWithPin = async (event) => {
    event.preventDefault();
    if (pin.length < 4) return;
    setBusy(true);
    try {
      const verified = await ChatAPI.verifyAppLock(pin);
      storeAppLockToken(verified.unlock_token);
      setLocked(false);
      setPin('');
      lastActivityRef.current = Date.now();
      await registerBiometric();
    } catch (error) {
      message.error(error.response?.data?.detail || '应用锁 PIN 不正确');
    } finally {
      setBusy(false);
    }
  };

  if (!status) return null;
  if (!status.enabled || !locked) return children;
  return (
    <Screen>
      <Card>
        <Lock size={34} style={{ color: 'var(--accent-primary)' }} />
        <h1>心屿已锁定</h1>
        <p>你的情感记录只在当前设备解锁后显示。</p>
        <form onSubmit={unlockWithPin}>
          <input
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 12))}
            placeholder="输入应用锁 PIN"
            autoFocus
          />
          <Actions>
            <button type="submit" className="primary" disabled={busy || pin.length < 4}>
              <Unlock size={15} /> {busy ? '验证中…' : '解锁'}
            </button>
            {status.biometric_enabled && (
              <button
                type="button"
                onClick={async () => {
                  if (await unlockWithBiometric()) {
                    message.info('设备生物识别已通过，请继续输入 PIN 解锁服务端数据。');
                  } else {
                    message.warning('生物识别未通过，请使用 PIN。');
                  }
                }}
              >
                <Fingerprint size={15} /> 使用设备生物识别
              </button>
            )}
          </Actions>
        </form>
      </Card>
    </Screen>
  );
};

export default AppLockGate;
