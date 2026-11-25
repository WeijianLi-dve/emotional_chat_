import { useEffect } from 'react';
import ChatAPI from '../services/ChatAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';

export const useProactiveCare = (userId) => {
  const { message } = useAppFeedback();

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;

    const poll = async () => {
      try {
        const result = await ChatAPI.getCareNotifications();
        if (!active) return;
        (result.notifications || []).forEach((notification) => {
          message.info(notification.message, {
            title: '心屿的问候',
            duration: 8000,
          });
        });
      } catch {
        // Proactive care should never interrupt the primary conversation.
      }
    };

    const timer = window.setInterval(poll, 60000);
    const initial = window.setTimeout(poll, 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.clearTimeout(initial);
    };
  }, [message, userId]);
};
