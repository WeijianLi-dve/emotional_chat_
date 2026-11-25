import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import styled from 'styled-components';
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  ChevronRight,
  Clock3,
  X,
} from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import {
  disableWebPush,
  enableWebPush,
  getPushState,
} from '../utils/webPush';

const Trigger = styled.button`
  position: relative;
  width: 38px;
  height: 38px;
  display: inline-grid;
  place-items: center;
  color: var(--text-secondary);
  background: transparent;
  border: 0;
  border-radius: 9px;
  cursor: pointer;

  &:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }
`;

const Badge = styled.span`
  position: absolute;
  top: 3px;
  right: 2px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  display: grid;
  place-items: center;
  color: #fff;
  background: var(--danger);
  border: 2px solid var(--bg-panel);
  border-radius: 999px;
  font-size: 8px;
  font-weight: 800;
`;

const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 4200;
  display: flex;
  justify-content: flex-end;
  background: rgba(15, 23, 42, 0.3);
  backdrop-filter: blur(3px);
`;

const Panel = styled(motion.aside)`
  width: min(420px, 100%);
  height: 100%;
  display: flex;
  flex-direction: column;
  color: var(--text-primary);
  background: var(--bg-panel);
  border-left: 1px solid var(--border-default);
  box-shadow: -20px 0 60px rgba(15, 23, 42, 0.18);
`;

const Header = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px;
  border-bottom: 1px solid var(--border-default);

  h2 {
    margin: 0;
    font-size: 17px;
  }
`;

const Body = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: 16px 18px 24px;
`;

const GroupTitle = styled.h3`
  margin: 16px 0 8px;
  color: var(--text-tertiary);
  font-size: 10px;
  font-weight: 750;
  letter-spacing: 0.08em;
  text-transform: uppercase;
`;

const NotificationItem = styled.article`
  padding: 12px;
  margin-bottom: 8px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 12px;

  strong {
    display: block;
    font-size: 12px;
  }

  p {
    margin: 5px 0 0;
    color: var(--text-secondary);
    font-size: 11px;
    line-height: 1.55;
  }
`;

const ItemActions = styled.div`
  display: flex;
  gap: 7px;
  margin-top: 9px;

  button {
    min-height: 30px;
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
`;

const Empty = styled.div`
  padding: 32px 16px;
  color: var(--text-tertiary);
  text-align: center;
  font-size: 12px;
`;

const PushCard = styled.div`
  padding: 12px;
  margin-bottom: 14px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 12px;

  strong {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 12px;
  }

  p {
    margin: 5px 0 9px;
    color: var(--text-tertiary);
    font-size: 10px;
    line-height: 1.5;
  }

  button {
    min-height: 31px;
    padding: 0 10px;
    color: var(--accent-primary);
    background: var(--accent-soft);
    border: 0;
    border-radius: 8px;
    cursor: pointer;
    font: inherit;
    font-size: 10px;
    font-weight: 650;
  }

  button:disabled {
    cursor: default;
    opacity: 0.55;
  }
`;

const NotificationCenter = ({
  userId,
  onNavigate = (..._args: any[]) => {},
}) => {
  const { message } = useAppFeedback();
  const [open, setOpen] = useState(false);
  const [careTasks, setCareTasks] = useState([]);
  const [dueReminders, setDueReminders] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [unread, setUnread] = useState(0);
  const [pushState, setPushState] = useState(null);
  const [pushBusy, setPushBusy] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const [care, due, announcementResult] = await Promise.all([
        ChatAPI.getCareNotifications(),
        ChatAPI.getDueGrowthReminders(),
        ChatAPI.getActiveAnnouncements(),
      ]);
      const tasks = care.notifications || [];
      const reminders = due.reminders || [];
      const notices = announcementResult.announcements || [];
      setCareTasks(tasks);
      setDueReminders(reminders);
      setAnnouncements(notices);
      setUnread(tasks.length + reminders.length + notices.length);
    } catch {
      // Notification polling must never interrupt the conversation.
    }
  }, [userId]);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 60000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    getPushState()
      .then((state) => active && setPushState(state))
      .catch(() => active && setPushState({ enabled: false, supported: false }));
    return () => {
      active = false;
    };
  }, [userId]);

  const snooze = async (reminderId, minutes) => {
    try {
      await ChatAPI.snoozeGrowthReminder(reminderId, minutes);
      message.success('提醒已延后。');
      await load();
    } catch (error) {
      message.error(error.response?.data?.detail || '提醒延后失败');
    }
  };

  const togglePush = async () => {
    setPushBusy(true);
    try {
      if (pushState?.subscribed) {
        await disableWebPush();
        message.success('已关闭浏览器系统通知。');
      } else {
        await enableWebPush();
        message.success('已开启浏览器系统通知。');
      }
      setPushState(await getPushState());
    } catch (error) {
      message.warning(
        error.response?.data?.detail || error.message || '系统通知设置失败。'
      );
    } finally {
      setPushBusy(false);
    }
  };

  const navigate = (destination, notificationId = null) => {
    if (notificationId) {
      ChatAPI.trackNotificationClick(notificationId).catch(() => {});
    }
    onNavigate?.(destination);
    setUnread(0);
    setOpen(false);
  };

  return (
    <>
      <Trigger
        type="button"
        aria-label={`通知中心${unread ? `，${unread} 条未读` : ''}`}
        onClick={() => setOpen(true)}
      >
        <Bell size={17} />
        {unread > 0 && <Badge>{unread > 9 ? '9+' : unread}</Badge>}
      </Trigger>
      {createPortal(
        <AnimatePresence>
          {open && (
            <Overlay
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) setOpen(false);
              }}
            >
              <Panel
                role="dialog"
                aria-modal="true"
                aria-label="通知中心"
                initial={{ x: 380 }}
                animate={{ x: 0 }}
                exit={{ x: 380 }}
                transition={{ type: 'tween', duration: 0.22 }}
              >
                <Header>
                  <h2>通知中心</h2>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="关闭通知中心"
                    style={{
                      border: 0,
                      background: 'transparent',
                      color: 'var(--text-tertiary)',
                      cursor: 'pointer',
                    }}
                  >
                    <X size={18} />
                  </button>
                </Header>
                <Body>
                  <PushCard>
                    <strong>
                      {pushState?.subscribed ? <BellRing size={14} /> : <BellOff size={14} />}
                      浏览器系统通知
                    </strong>
                    <p>
                      开启后，成长提醒和关怀任务可以在页面关闭时送达。仍遵守免打扰时段和每日上限。
                    </p>
                    <button
                      type="button"
                      disabled={
                        pushBusy ||
                        !pushState?.supported ||
                        !pushState?.enabled
                      }
                      onClick={togglePush}
                    >
                      {pushBusy
                        ? '处理中…'
                        : pushState?.subscribed
                          ? '关闭系统通知'
                          : pushState?.supported && pushState?.enabled
                            ? '开启系统通知'
                            : '系统通知未配置'}
                    </button>
                  </PushCard>
                  <GroupTitle>系统公告</GroupTitle>
                  {announcements.length === 0 ? (
                    <Empty>当前没有系统公告。</Empty>
                  ) : (
                    announcements.map((item) => (
                      <NotificationItem key={item.announcement_id}>
                        <strong>{item.title}</strong>
                        <p>{item.body}</p>
                        <ItemActions>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              color:
                                item.severity === 'maintenance'
                                  ? 'var(--danger)'
                                  : 'var(--accent-primary)',
                              fontSize: 9,
                              fontWeight: 700,
                            }}
                          >
                            {item.severity === 'maintenance'
                              ? '维护通知'
                              : item.severity === 'warning'
                                ? '重要提醒'
                                : '系统信息'}
                          </span>
                        </ItemActions>
                      </NotificationItem>
                    ))
                  )}
                  <GroupTitle>成长提醒</GroupTitle>
                  {dueReminders.length === 0 ? (
                    <Empty>当前没有待查看的成长提醒。</Empty>
                  ) : (
                    dueReminders.map((item) => (
                      <NotificationItem key={item.reminder_id}>
                        <strong>{item.plan_title || '成长计划'}</strong>
                        <p>现在可以记录一次进度，完成多少都可以。</p>
                        <ItemActions>
                          <button
                            type="button"
                            onClick={() =>
                              navigate({
                                kind: 'growth',
                                tab: 'plans',
                              })
                            }
                          >
                            <ChevronRight size={11} /> 打开成长计划
                          </button>
                          <button
                            type="button"
                            onClick={() => snooze(item.reminder_id, 30)}
                          >
                            <Clock3 size={11} /> 30 分钟后
                          </button>
                          <button
                            type="button"
                            onClick={() => snooze(item.reminder_id, 120)}
                          >
                            2 小时后
                          </button>
                        </ItemActions>
                      </NotificationItem>
                    ))
                  )}
                  <GroupTitle>主动关怀</GroupTitle>
                  {careTasks.length === 0 ? (
                    <Empty>当前没有新的主动关怀消息。</Empty>
                  ) : (
                    careTasks.map((item, index) => (
                      <NotificationItem key={item.task_id || index}>
                        <strong>{item.title || '心屿关怀'}</strong>
                        <p>{item.message || '想轻轻问候一下你最近的状态。'}</p>
                        <ItemActions>
                          <button
                            type="button"
                            onClick={() => {
                              const notificationId =
                                item.delivery?.notification_id;
                              if (item.session_id) {
                                navigate({
                                  kind: 'session',
                                  sessionId: item.session_id,
                                }, notificationId);
                              } else if (item.task_type === 'weekly_review') {
                                navigate({
                                  kind: 'companion',
                                  tab: 'review',
                                }, notificationId);
                              } else {
                                navigate({
                                  kind: 'companion',
                                  tab: 'notifications',
                                }, notificationId);
                              }
                            }}
                          >
                            <ChevronRight size={11} />
                            {item.session_id
                              ? '打开对话'
                              : item.task_type === 'weekly_review'
                                ? '查看周回顾'
                                : '打开关怀设置'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setUnread(0);
                              setOpen(false);
                            }}
                          >
                            <Check size={11} /> 已查看
                          </button>
                        </ItemActions>
                      </NotificationItem>
                    ))
                  )}
                </Body>
              </Panel>
            </Overlay>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
};

export default NotificationCenter;
