import React, { useState } from 'react';
import { Bot, MessageSquare, Plus, Send, Trash2, Pencil, RefreshCw } from 'lucide-react';
import { adminApi } from '../../api/admin.api.js';
import { Alert } from '../../components/common/Alert.jsx';
import { LoadingSpinner } from '../../components/common/LoadingSpinner.jsx';
import { AssistantMarkdown } from '../../components/admin/AssistantMarkdown.jsx';
import { useAdminAssistant } from '../../contexts/AdminAssistantContext.jsx';

export const AdminAssistantPage = () => {
  const {
    conversations, conversation, message, setMessage, historyLoading, sending, pendingMessage,
    requestStatus, requestError, error, setError, loadConversations, openConversation,
    createConversation, deleteConversation, sendMessage
  } = useAdminAssistant();
  const [actionError, setActionError] = useState('');

  const rename = async () => {
    const title = window.prompt('Conversation title', conversation?.title);
    if (!title?.trim() || !conversation) return;
    try {
      const response = await adminApi.renameAssistantConversation(conversation._id, title.trim());
      const updated = response.data.data.conversation;
      openConversation(updated._id);
      setError('');
      await loadConversations({ showLoading: false });
    } catch (err) {
      setActionError(err.response?.data?.message || 'Unable to rename conversation');
    }
  };

  const remove = async () => {
    if (!conversation || !window.confirm('Delete this conversation and its messages?')) return;
    try {
      await deleteConversation(conversation._id);
    } catch (err) {
      setActionError(err.response?.data?.message || 'Unable to delete conversation');
    }
  };

  if (historyLoading && !conversations.length) return <LoadingSpinner label="Loading assistant history..." size="lg" />;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2"><Bot className="text-amber-600" /> Technical Admin Assistant</h1>
          <p className="text-sm text-slate-500">Answers use bounded conversation memory and recorded SmartPark audit events.</p>
        </div>
        <button onClick={createConversation} className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-sm font-bold text-white"><Plus className="w-4 h-4" /> New chat</button>
      </div>
      {(error || actionError) && <Alert type="error" message={error || actionError} onClose={() => { setError(''); setActionError(''); }} />}
      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-5 min-h-[600px]">
        <aside className="bg-white border border-slate-200 rounded-2xl p-3">
          <div className="flex items-center justify-between px-2 pb-2 border-b border-slate-100">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Previous chats</span>
            <button onClick={() => loadConversations()} title="Refresh"><RefreshCw className="w-4 h-4 text-slate-400" /></button>
          </div>
          <div className="space-y-1 mt-2">
            {conversations.map((item) => (
              <button key={item._id} onClick={() => openConversation(item._id)} className={`w-full text-left p-3 rounded-xl ${conversation?._id === item._id ? 'bg-amber-50 text-amber-900' : 'hover:bg-slate-50'}`}>
                <div className="flex gap-2 items-start"><MessageSquare className="w-4 h-4 mt-0.5 flex-shrink-0" /><span className="text-sm font-semibold truncate">{item.title}</span></div>
                <div className="text-[11px] text-slate-400 mt-1">{new Date(item.updatedAt).toLocaleString()}</div>
                {item.recentMessages?.[item.recentMessages.length - 1] && <div className="text-xs text-slate-500 truncate mt-1">{item.recentMessages[item.recentMessages.length - 1].content}</div>}
              </button>
            ))}
            {!conversations.length && <p className="text-sm text-slate-400 p-3">No conversations yet.</p>}
          </div>
        </aside>
        <section className="bg-white border border-slate-200 rounded-2xl flex flex-col">
          {conversation ? <>
            <header className="p-4 border-b border-slate-100 flex justify-between items-center">
              <h2 className="font-bold text-slate-900">{conversation.title}</h2>
              <div className="flex gap-2"><button onClick={rename} title="Rename" className="p-2 text-slate-500 hover:text-amber-600"><Pencil className="w-4 h-4" /></button><button onClick={remove} title="Delete" className="p-2 text-slate-500 hover:text-rose-600"><Trash2 className="w-4 h-4" /></button></div>
            </header>
            <div className="flex-1 p-5 space-y-4 overflow-y-auto">
              {conversation.summary && <div className="text-xs bg-slate-50 rounded-xl p-3 text-slate-500">Older context summary: {conversation.summary}</div>}
              {conversation.messages.map((item) => <div key={item._id} className={`max-w-[85%] rounded-2xl p-3 text-sm ${item.role === 'user' ? 'ml-auto bg-slate-900 text-white whitespace-pre-wrap' : 'bg-slate-100 text-slate-800'}`}><div>{item.role === 'assistant' ? <AssistantMarkdown content={item.content} /> : item.content}</div>{item.sources?.length > 0 && <div className="border-t border-slate-300/50 mt-2 pt-2 text-[11px] opacity-70">Sources: {item.sources.map((source) => source.label).join(', ')}</div>}</div>)}
              {pendingMessage && <div className="ml-auto max-w-[85%] space-y-2">
                <div className="rounded-2xl bg-slate-900 p-3 text-sm text-white whitespace-pre-wrap">{pendingMessage}</div>
                <div role="status" aria-live="polite" className="flex min-h-10 items-center justify-end gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                  {sending && <><span className="smartpark-ai-spinner" aria-hidden="true" /><span className="smartpark-ai-pulse" aria-hidden="true" /> <span>{requestStatus}</span></>}
                  {!sending && requestError && <><span>{requestError}</span><button type="button" onClick={() => sendMessage(null, pendingMessage)} className="ml-2 rounded-lg bg-amber-600 px-3 py-1.5 text-white hover:bg-amber-700">Retry</button></>}
                </div>
              </div>}
            </div>
            <form onSubmit={sendMessage} className="p-4 border-t border-slate-100 flex gap-2"><input value={message} onChange={(event) => setMessage(event.target.value)} maxLength={12000} disabled={sending} placeholder="Ask about SmartPark architecture, incidents, or unresolved work..." className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-amber-500 disabled:bg-slate-50" /><button type="submit" disabled={sending || !message.trim()} className="rounded-xl bg-amber-600 px-4 text-white disabled:opacity-50" aria-label="Send question"><Send className="w-4 h-4" /></button></form>
          </> : <div className="flex-1 flex flex-col items-center justify-center text-slate-400"><Bot className="w-12 h-12 mb-3" /><p className="font-semibold">Start a technical conversation</p><button onClick={createConversation} className="mt-4 text-sm text-amber-700 font-bold">Create chat</button></div>}
        </section>
      </div>
    </div>
  );
};
