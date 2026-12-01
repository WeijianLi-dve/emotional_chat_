import {
  CalendarDays,
  History,
  LayoutDashboard,
  LockKeyhole,
  Newspaper,
  Plus,
  Settings,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import styled from 'styled-components';

type AppMobileNavigationProps = {
  active: {
    today: boolean;
    history: boolean;
    growth: boolean;
    skills: boolean;
    news: boolean;
    settings: boolean;
    privacy: boolean;
    security: boolean;
  };
  onToday: () => void;
  onNewChat: () => void;
  onHistory: () => void;
  onGrowth: () => void;
  onSkills: () => void;
  onNews: () => void;
  onSettings: () => void;
  onPrivacy: () => void;
  onSecurity: () => void;
};

const Navigation = styled.nav`
  display: none;

  @media (max-width: 840px) {
    position: fixed;
    inset: auto 0 0 0;
    z-index: 80;
    min-height: 64px;
    padding: 5px 6px calc(5px + env(safe-area-inset-bottom));
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 2px;
    overflow-x: auto;
    scrollbar-width: none;
    background: color-mix(in srgb, var(--bg-panel) 94%, transparent);
    backdrop-filter: blur(16px);
    border-top: 1px solid var(--border-default);
    box-shadow: 0 -10px 28px rgba(15, 23, 42, 0.1);

    &::-webkit-scrollbar {
      display: none;
    }
  }
`;

const Action = styled.button<{ $active?: boolean }>`
  min-width: 49px;
  height: 50px;
  padding: 4px 3px;
  display: inline-flex;
  flex: 0 0 49px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  border: 0;
  border-radius: 10px;
  background: ${(props) =>
    props.$active ? 'var(--accent-soft)' : 'transparent'};
  color: ${(props) =>
    props.$active ? 'var(--accent-primary)' : 'var(--text-tertiary)'};
  cursor: pointer;
  transition: color 0.16s ease, background 0.16s ease;

  &:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
`;

const Label = styled.span`
  font-size: 9px;
  font-weight: 650;
  line-height: 1;
  white-space: nowrap;
`;

const AppMobileNavigation = ({
  active,
  onToday,
  onNewChat,
  onHistory,
  onGrowth,
  onSkills,
  onNews,
  onSettings,
  onPrivacy,
  onSecurity,
}: AppMobileNavigationProps) => (
  <Navigation aria-label="移动导航">
    <Action
      $active={active.today}
      onClick={onToday}
      aria-label="今日首页"
      aria-current={active.today ? 'page' : undefined}
    >
      <LayoutDashboard size={18} />
      <Label>今日</Label>
    </Action>
    <Action onClick={onNewChat} aria-label="新对话">
      <Plus size={18} />
      <Label>新对话</Label>
    </Action>
    <Action
      $active={active.history}
      onClick={onHistory}
      aria-label="历史"
      aria-current={active.history ? 'page' : undefined}
    >
      <History size={18} />
      <Label>历史</Label>
    </Action>
    <Action
      $active={active.growth}
      onClick={onGrowth}
      aria-label="成长"
      aria-current={active.growth ? 'page' : undefined}
    >
      <CalendarDays size={18} />
      <Label>成长</Label>
    </Action>
    <Action
      $active={active.skills}
      onClick={onSkills}
      aria-label="技能"
      aria-current={active.skills ? 'page' : undefined}
    >
      <Zap size={18} />
      <Label>技能</Label>
    </Action>
    <Action
      $active={active.news}
      onClick={onNews}
      aria-label="今日资讯"
      aria-current={active.news ? 'page' : undefined}
    >
      <Newspaper size={18} />
      <Label>资讯</Label>
    </Action>
    <Action
      $active={active.settings}
      onClick={onSettings}
      aria-label="设置"
      aria-current={active.settings ? 'page' : undefined}
    >
      <Settings size={18} />
      <Label>设置</Label>
    </Action>
    <Action
      $active={active.privacy}
      onClick={onPrivacy}
      aria-label="隐私"
      aria-current={active.privacy ? 'page' : undefined}
    >
      <ShieldCheck size={18} />
      <Label>隐私</Label>
    </Action>
    <Action
      $active={active.security}
      onClick={onSecurity}
      aria-label="安全与联系人"
      aria-current={active.security ? 'page' : undefined}
    >
      <LockKeyhole size={18} />
      <Label>安全</Label>
    </Action>
  </Navigation>
);

export default AppMobileNavigation;
