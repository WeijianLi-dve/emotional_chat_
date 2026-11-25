import { useState } from 'react';
import ChatAPI from '../services/ChatAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';

export const useFeedback = (sessionId, currentUserId, messages) => {
  const { message } = useAppFeedback();
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState(null);
  const [feedbackType, setFeedbackType] = useState('');
  const [feedbackRating, setFeedbackRating] = useState(0);
  const [feedbackComment, setFeedbackComment] = useState('');

  const openFeedbackModal = (message) => {
    setFeedbackMessage(message);
    setShowFeedbackModal(true);
    setFeedbackType('');
    setFeedbackRating(0);
    setFeedbackComment('');
  };

  const closeFeedbackModal = () => {
    setShowFeedbackModal(false);
    setFeedbackMessage(null);
    setFeedbackType('');
    setFeedbackRating(0);
    setFeedbackComment('');
  };

  const submitFeedback = async () => {
    if (!feedbackType || feedbackRating === 0) {
      message.warning('请先选择反馈类型并完成评分。');
      return;
    }

    try {
      // 找到用户消息（与bot回复对应的前一条消息）
      const messageIndex = messages.findIndex(m => m.id === feedbackMessage.id);
      const userMessage = messageIndex > 0 ? messages[messageIndex - 1] : null;

      const feedbackData = {
        session_id: sessionId || 'unknown',
        user_id: currentUserId,
        message_id: feedbackMessage.id,
        feedback_type: feedbackType,
        rating: feedbackRating,
        comment: feedbackComment,
        user_message: userMessage?.content || '',
        bot_response: feedbackMessage.content
      };

      await ChatAPI.submitFeedback(feedbackData);
      message.success('感谢你的反馈，这会帮助心屿做得更好。');
      closeFeedbackModal();
    } catch (error) {
      console.error('提交反馈失败:', error);
      message.error(error.response?.data?.detail || '提交反馈失败，请稍后重试。');
    }
  };

  const submitQuickFeedback = async (targetMessage, feedbackType) => {
    if (!targetMessage) return false;
    const messageIndex = messages.findIndex(
      (item) => item.id === targetMessage.id
    );
    const userMessage = messageIndex > 0 ? messages[messageIndex - 1] : null;
    const ratingByType = {
      felt_heard: 5,
      too_long: 3,
      too_preachy: 3,
      not_this: 2,
      need_space: 3,
    };
    try {
      await ChatAPI.submitFeedback({
        session_id: sessionId || 'unknown',
        user_id: currentUserId,
        message_id: targetMessage.dbId || targetMessage.id,
        feedback_type: feedbackType,
        rating: ratingByType[feedbackType] || 3,
        comment: '',
        user_message: userMessage?.content || '',
        bot_response: targetMessage.content || '',
      });
      message.success(
        feedbackType === 'felt_heard'
          ? '已记录，这次回应方式会更多沿用。'
          : '已收到，后续会据此调整回应方式。'
      );
      return true;
    } catch (error) {
      message.error(
        error.response?.data?.detail || '反馈提交失败，请稍后再试。'
      );
      return false;
    }
  };

  return {
    showFeedbackModal,
    feedbackMessage,
    feedbackType,
    feedbackRating,
    feedbackComment,
    openFeedbackModal,
    closeFeedbackModal,
    setFeedbackType,
    setFeedbackRating,
    setFeedbackComment,
    submitFeedback,
    submitQuickFeedback
  };
};

