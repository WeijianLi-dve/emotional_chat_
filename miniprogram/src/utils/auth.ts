import type { AuthUser } from '../types/api'

export function isWechatMiniAccount(user: AuthUser | null): boolean {
  if (!user) {
    return false
  }
  if (user.sso_provider === 'wechat_mini') {
    return true
  }
  // Old cached users may not contain sso_provider yet. WeChat-created
  // accounts use the wx_ prefix, so this keeps migration safe until /auth/me
  // refreshes the stored user.
  return !user.sso_provider && /^wx_[A-Za-z0-9_-]+$/.test(user.username)
}
