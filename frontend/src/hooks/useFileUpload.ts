import {
  useEffect,
  useState,
  useRef,
  type ChangeEvent,
} from 'react';
import { validateFile, getFileIcon } from '../utils/fileUtils';
import { formatFileSize } from '../utils/formatters';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import {
  loadAttachmentDrafts,
  saveAttachmentDrafts,
} from '../utils/attachmentDraftStore';

type UploadAttachment = {
  id: number;
  file: File;
  name: string;
  size: number;
  type: string;
  previewUrl: string | null;
};

export const useFileUpload = (userId = 'anonymous') => {
  const [attachments, setAttachments] = useState<UploadAttachment[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hydratedRef = useRef(false);
  const { message } = useAppFeedback();

  useEffect(() => {
    let active = true;
    hydratedRef.current = false;
    loadAttachmentDrafts(userId)
      .then((restored) => {
        if (!active) return;
        setAttachments(restored);
        hydratedRef.current = true;
      })
      .catch(() => {
        hydratedRef.current = true;
      });
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    saveAttachmentDrafts(userId, attachments);
  }, [attachments, userId]);

  const handleFileUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    const validFiles: UploadAttachment[] = [];
    const validationErrors: string[] = [];
    
    for (const file of files) {
      const validation = validateFile(file);
      if (!validation.valid) {
        validationErrors.push(...validation.errors);
        continue;
      }

      // 添加到有效文件列表
      validFiles.push({
        id: Date.now() + Math.random(),
        file,
        name: file.name,
        size: file.size,
        type: file.type,
        // 为图片生成预览 URL
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null
      });
    }

    if (validFiles.length > 0) {
      setAttachments(prev => [...prev, ...validFiles]);
    }
    if (validationErrors.length > 0) {
      message.error(Array.from(new Set(validationErrors)).join('；'));
    }

    // 清空input，允许重复上传同一文件
    event.target.value = '';
  };

  // 直接添加 File 对象（用于粘贴图片等场景）
  const addFiles = (files: File[]) => {
    const validFiles: UploadAttachment[] = [];
    const validationErrors: string[] = [];

    for (const file of files) {
      const validation = validateFile(file);
      if (!validation.valid) {
        validationErrors.push(...validation.errors);
        continue;
      }

      validFiles.push({
        id: Date.now() + Math.random(),
        file,
        name: file.name,
        size: file.size,
        type: file.type,
        // 为图片生成预览 URL
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null
      });
    }

    if (validFiles.length > 0) {
      setAttachments(prev => [...prev, ...validFiles]);
    }
    if (validationErrors.length > 0) {
      message.error(Array.from(new Set(validationErrors)).join('；'));
    }
  };

  const removeAttachment = (attachmentId: number) => {
    setAttachments(prev => {
      const attachment = prev.find(att => att.id === attachmentId);
      // 释放预览 URL
      if (attachment?.previewUrl) {
        URL.revokeObjectURL(attachment.previewUrl);
      }
      return prev.filter(att => att.id !== attachmentId);
    });
  };

  return {
    attachments,
    setAttachments,
    fileInputRef,
    handleFileUpload,
    addFiles,
    removeAttachment,
    getFileIcon,
    formatFileSize
  };
};

