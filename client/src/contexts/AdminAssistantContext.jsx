import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { adminApi } from '../api/admin.api.js';

const AdminAssistantContext = createContext(null);

const getErrorMessage = (err) => {
  if (err.response?.status === 503) return 'AI service is temporarily unavailable. Please retry.';
  if (err.response?.status === 429) return 'Gemini API quota or rate limit reached. Please retry later.';
  if (err.code === 'ECONNABORTED' || err.message?.toLowerCase().includes('timeout')) return 'The AI request timed out. Please retry.';
  if (err.code === 'ERR_CANCELED') return 'The AI request was cancelled. Please retry.';
  return err.response?.data?.message || (err.request ? 'Unable to reach the AI service. Please retry.' : 'Unable to process question');
};

export const AdminAssistantProvider = ({ children }) => {
  const [conversations, setConversations] = useState([]);
  const [conversation, setConversation] = useState(null);
  const [message, setMessage] = useState('');
  const [historyLoading, setHistoryLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [pendingMessage, setPendingMessage] = useState('');
  const [requestStatus, setRequestStatus] = useState('');
  const [requestError, setRequestError] = useState('');
  const [error, setError] = useState('');
  const activeRequest = useRef(null);
  const conversationRef = useRef(null);
  const loaded = useRef(false);

  useEffect(() => {
    conversationRef.current = conversation;
  }, [conversation]);

  const loadConversations = async ({ showLoading = true } = {}) => {
    if (showLoading) setHistoryLoading(true);
    try {
      const response = await adminApi.listAssistantConversations({ page: 1, limit: 30 });
      const items = response.data.data.conversations;
      setConversations(items);
      if (!conversationRef.current && items[0]) await openConversation(items[0]._id);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load assistant history');
    } finally {
      if (showLoading) setHistoryLoading(false);
    }
  };

  const openConversation = async (id) => {
    try {
      const response = await adminApi.getAssistantConversation(id);
      setConversation(response.data.data.conversation);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to open conversation');
    }
  };

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    loadConversations();
  }, []);

  const createConversation = async () => {
    try {
      const response = await adminApi.createAssistantConversation();
      const created = response.data.data.conversation;
      setConversations((items) => [created, ...items]);
      setConversation(created);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to create conversation');
    }
  };

  const deleteConversation = async (id) => {
    await adminApi.deleteAssistantConversation(id);
    if (conversationRef.current?._id === id) {
      setConversation(null);
      conversationRef.current = null;
    }
    await loadConversations({ showLoading: false });
  };

  const sendMessage = async (event, messageToSend = message) => {
    event?.preventDefault();
    const question = messageToSend.trim();
    const targetConversation = conversationRef.current;
    if (!question || !targetConversation || activeRequest.current) return;

    const requestId = Symbol('assistant-request');
    activeRequest.current = requestId;
    setSending(true);
    setPendingMessage(question);
    setRequestStatus('Sending your question...');
    setRequestError('');
    setError('');
    const statusTimer = window.setTimeout(() => {
      if (activeRequest.current === requestId) setRequestStatus('Waiting for AI response...');
    }, 150);

    try {
      const response = await adminApi.askAssistant(targetConversation._id, question, { timeout: 30000 });
      if (activeRequest.current !== requestId) return;
      const completedConversation = response.data.data.conversation;
      setConversation(completedConversation);
      conversationRef.current = completedConversation;
      setMessage('');
      setPendingMessage('');
      await loadConversations({ showLoading: false });
    } catch (err) {
      if (activeRequest.current !== requestId) return;
      const failedMessage = getErrorMessage(err);
      setRequestError(failedMessage);
      setError(failedMessage);
    } finally {
      if (activeRequest.current === requestId) {
        window.clearTimeout(statusTimer);
        activeRequest.current = null;
        setRequestStatus('');
        setSending(false);
      }
    }
  };

  const value = {
    conversations,
    conversation,
    message,
    setMessage,
    historyLoading,
    sending,
    pendingMessage,
    requestStatus,
    requestError,
    error,
    setError,
    loadConversations,
    openConversation,
    createConversation,
    deleteConversation,
    sendMessage
  };

  return <AdminAssistantContext.Provider value={value}>{children}</AdminAssistantContext.Provider>;
};

export const useAdminAssistant = () => {
  const context = useContext(AdminAssistantContext);
  if (!context) throw new Error('useAdminAssistant must be used within AdminAssistantProvider');
  return context;
};
