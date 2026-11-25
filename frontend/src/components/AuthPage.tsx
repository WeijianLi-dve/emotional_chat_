import React, { useState } from 'react';
import styled from 'styled-components';
import { ArrowLeft, Heart, KeyRound, LogIn, UserPlus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLocale } from '../contexts/LocaleContext';
import AuthAPI from '../services/AuthAPI';

const Page = styled.div`
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  background:
    radial-gradient(circle at 18% 8%, color-mix(in srgb, var(--accent-primary) 16%, transparent), transparent 38%),
    radial-gradient(circle at 84% 92%, color-mix(in srgb, var(--success) 9%, transparent), transparent 34%),
    var(--bg-app);
`;

const Card = styled.div`
  width: min(440px, 100%);
  padding: 32px;
  border: 1px solid var(--border-default);
  border-radius: 20px;
  background: var(--bg-panel);
  box-shadow: var(--shadow-card), var(--shadow-float);

  @media (max-width: 520px) {
    padding: 24px 20px;
    border-radius: 17px;
  }
`;

const Brand = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 26px;

  .mark {
    width: 44px;
    height: 44px;
    border-radius: 13px;
    display: grid;
    place-items: center;
    color: white;
    background: var(--accent-primary);
    box-shadow: 0 7px 18px color-mix(in srgb, var(--accent-primary) 24%, transparent);
  }

  h1 {
    margin: 0;
    color: var(--text-primary);
    font-size: 20px;
  }

  p {
    margin: 3px 0 0;
    color: var(--text-secondary);
    font-size: 12px;
  }
`;

const ModeSwitch = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  margin-bottom: 20px;
  border-radius: 11px;
  background: var(--bg-subtle);

  button {
    height: 36px;
    border: 0;
    border-radius: 8px;
    color: var(--text-secondary);
    background: transparent;
    cursor: pointer;
    font: inherit;
    font-weight: 600;
  }

  button.active {
    color: var(--text-primary);
    background: var(--bg-panel);
    box-shadow: 0 1px 4px rgba(15, 23, 42, 0.1);
  }
`;

const Field = styled.label`
  display: grid;
  gap: 7px;
  margin-bottom: 14px;
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 600;

  input {
    height: 42px;
    padding: 0 13px;
    border: 1px solid var(--border-default);
    border-radius: 10px;
    background: var(--bg-panel);
    color: var(--text-primary);
    font: inherit;
  }

  input:focus {
    outline: none;
    border-color: var(--accent-primary);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }
`;

const Submit = styled.button`
  width: 100%;
  height: 42px;
  margin-top: 6px;
  border: 0;
  border-radius: 10px;
  background: var(--accent-primary);
  color: #fff;
  font: inherit;
  font-weight: 650;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  box-shadow: 0 7px 18px color-mix(in srgb, var(--accent-primary) 22%, transparent);
  transition: background 0.18s ease, transform 0.18s ease;

  &:hover:not(:disabled) {
    background: var(--accent-hover);
    transform: translateY(-1px);
  }

  &:disabled {
    opacity: 0.55;
    cursor: wait;
  }
`;

const ErrorText = styled.div`
  margin: 0 0 12px;
  padding: 9px 11px;
  border-radius: 9px;
  background: rgba(220, 38, 38, 0.08);
  color: var(--danger);
  font-size: 12px;
  line-height: 1.5;
`;

const LanguageSwitch = styled.button`
  margin-left: auto;
  align-self: flex-start;
  padding: 5px 9px;
  color: var(--text-secondary);
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 8px;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  font-weight: 650;
`;

const TextButton = styled.button`
  padding: 0;
  color: var(--accent-primary);
  background: transparent;
  border: 0;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 650;

  &:hover {
    text-decoration: underline;
  }
`;

const SuccessText = styled.div`
  margin: 0 0 12px;
  padding: 9px 11px;
  border-radius: 9px;
  color: var(--success);
  background: color-mix(in srgb, var(--success) 10%, transparent);
  font-size: 12px;
  line-height: 1.55;
`;

const ForgotHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;

  h2 {
    margin: 0;
    color: var(--text-primary);
    font-size: 17px;
  }
`;

const ForgotPasswordForm = ({
  isZh,
  onBack,
}: {
  isZh: boolean;
  onBack: () => void;
}) => {
  const [account, setAccount] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [requested, setRequested] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const requestReset = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const result = await AuthAPI.requestPasswordReset(account.trim());
      setRequested(true);
      setNotice(
        result.message ||
          '如果账号存在，重置方式将发送到已绑定的联系方式。',
      );
      if (result.reset_token) setResetToken(result.reset_token);
    } catch (err) {
      setError(
        err.response?.data?.detail || '无法提交找回密码请求，请稍后重试。',
      );
    } finally {
      setLoading(false);
    }
  };

  const confirmReset = async (event) => {
    event.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('两次输入的新密码不一致');
      return;
    }
    setLoading(true);
    try {
      await AuthAPI.confirmPasswordReset(resetToken.trim(), newPassword);
      setCompleted(true);
      setNotice('密码已更新，现在可以使用新密码登录。');
    } catch (err) {
      setError(err.response?.data?.detail || '重置密码失败，请检查令牌。');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <ForgotHeader>
        <h2>{isZh ? '找回密码' : 'Reset password'}</h2>
        <TextButton type="button" onClick={onBack}>
          <ArrowLeft size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
          返回登录
        </TextButton>
      </ForgotHeader>
      {error && <ErrorText role="alert">{error}</ErrorText>}
      {notice && <SuccessText role="status">{notice}</SuccessText>}

      {completed ? (
        <Submit type="button" onClick={onBack}>
          <LogIn size={17} /> 使用新密码登录
        </Submit>
      ) : (
        <>
          <form onSubmit={requestReset}>
            <Field>
              用户名、邮箱或手机
              <input
                autoComplete="username"
                value={account}
                onChange={(event) => setAccount(event.target.value)}
                placeholder="输入账号或已绑定联系方式"
                required
              />
            </Field>
            <Submit type="submit" disabled={loading || !account.trim()}>
              <KeyRound size={16} />
              {loading ? '正在提交…' : '获取重置方式'}
            </Submit>
          </form>
          {requested && (
            <form onSubmit={confirmReset} style={{ marginTop: 18 }}>
              <Field>
                重置令牌
                <input
                  value={resetToken}
                  onChange={(event) => setResetToken(event.target.value)}
                  placeholder="粘贴邮件或短信中的重置令牌"
                  autoComplete="one-time-code"
                  required
                />
              </Field>
              <Field>
                新密码
                <input
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                />
              </Field>
              <Field>
                确认新密码
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                />
              </Field>
              <Submit
                type="submit"
                disabled={loading || !resetToken.trim() || !newPassword}
              >
                {loading ? '正在重置…' : '设置新密码'}
              </Submit>
            </form>
          )}
        </>
      )}
    </div>
  );
};

const AuthPage = () => {
  const { login, register } = useAuth();
  const { locale, toggleLocale } = useLocale();
  const isZh = locale === 'zh';
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (mode === 'register' && password !== confirmPassword) {
      setError('两次输入的密码不一致');
      return;
    }
    setLoading(true);
    try {
      if (mode === 'login') {
        await login(username, password, mfaCode || undefined);
      } else {
        await register(username, password);
      }
    } catch (err) {
      const detail = err.response?.data?.detail;
      if (detail === 'MFA_REQUIRED') {
        setMfaRequired(true);
        setError('请输入身份验证器中的动态验证码');
      } else if (detail === 'MFA_INVALID') {
        setError('动态验证码或恢复码不正确');
      } else {
        setError(detail || '请求失败，请稍后重试');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Page>
      <Card>
        <Brand>
          <div className="mark"><Heart size={20} /></div>
          <div>
            <h1>心屿</h1>
            <p>{isZh ? '安全、私密的情感陪伴空间' : 'A safe and private support space'}</p>
          </div>
          <LanguageSwitch type="button" onClick={toggleLocale}>
            {isZh ? 'EN' : '中文'}
          </LanguageSwitch>
        </Brand>

        {forgotOpen ? (
          <ForgotPasswordForm
            isZh={isZh}
            onBack={() => {
              setForgotOpen(false);
              setPassword('');
              setConfirmPassword('');
              setError('');
            }}
          />
        ) : (
          <>
        <ModeSwitch>
          <button
            type="button"
            className={mode === 'login' ? 'active' : ''}
            onClick={() => setMode('login')}
          >
            {isZh ? '登录' : 'Sign in'}
          </button>
          <button
            type="button"
            className={mode === 'register' ? 'active' : ''}
            onClick={() => setMode('register')}
          >
            {isZh ? '注册' : 'Register'}
          </button>
        </ModeSwitch>

        <form onSubmit={submit}>
          {error && <ErrorText role="alert">{error}</ErrorText>}
          <Field>
            {isZh ? '用户名' : 'Username'}
            <input
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              minLength={3}
              maxLength={32}
              required
            />
          </Field>
          <Field>
            {isZh ? '密码' : 'Password'}
            <input
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={8}
              maxLength={128}
              required
            />
          </Field>
          {mode === 'login' && (
            <div style={{ textAlign: 'right', marginTop: -6, marginBottom: 10 }}>
              <TextButton
                type="button"
                onClick={() => setForgotOpen(true)}
              >
                忘记密码？
              </TextButton>
            </div>
          )}
          {mode === 'register' && (
            <Field>
              {isZh ? '确认密码' : 'Confirm password'}
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={8}
                maxLength={128}
                required
              />
            </Field>
          )}
          {mode === 'login' && mfaRequired && (
            <Field>
              {isZh ? '动态验证码' : 'Verification code'}
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                value={mfaCode}
                onChange={(event) => setMfaCode(event.target.value)}
                placeholder="6 位动态验证码或恢复码"
                maxLength={32}
                required
              />
            </Field>
          )}
          <Submit type="submit" disabled={loading}>
            {mode === 'login' ? <LogIn size={17} /> : <UserPlus size={17} />}
            {loading
              ? isZh ? '请稍候…' : 'Please wait…'
              : mode === 'login'
                ? isZh ? '登录' : 'Sign in'
                : isZh ? '创建账号' : 'Create account'}
          </Submit>
        </form>
          </>
        )}
      </Card>
    </Page>
  );
};

export default AuthPage;
