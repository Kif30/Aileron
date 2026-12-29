'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Cpu,
  MessageSquarePlus,
  Send,
  ShieldAlert,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { agentApi } from '@/lib/api/agent';
import { apiRequest } from '@/lib/api/client';
import type { AgentConversation, AgentMessage, JobMode } from '@/lib/types';

const STARTER_PROMPTS = [
  'Find AI/ML jobs suitable for my resume',
  'Find Python developer jobs in Bengaluru',
  'Find non-technical jobs matching my experience',
  'Identify my missing skills and learning roadmap',
  'Explain the current job discovery system health',
  'Track my job applications and follow-ups',
  'Prepare me for a technical interview',
  'Scan all verified companies for new jobs',
];

export default function AgentView({
  jobMode = 'all',
  selectedResumeId = null,
  resumes = [],
  onToast,
}: {
  jobMode?: JobMode;
  selectedResumeId?: number | null;
  resumes?: any[];
  onToast?: (msg: string) => void;
}) {
  const [conversations, setConversations] = useState<AgentConversation[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [ollama, setOllama] = useState<any>(null);
  const [toolCount, setToolCount] = useState(0);
  const bottomRef = useRef<HTMLDivElement>(null);

  async function loadConversations() {
    try {
      const [c, t, o] = await Promise.all([
        agentApi.listConversations(),
        agentApi.listTools(),
        apiRequest('/ai/status').catch(() => ({ status: 'unavailable' })),
      ]);
      setConversations(c.items || []);
      setToolCount((t.items || []).length);
      setOllama(o);
    } catch (e: any) {
      onToast?.(e.message);
    }
  }

  async function openConversation(id: number) {
    setActiveId(id);
    try {
      const d = await agentApi.getConversation(id);
      setMessages(d.messages || []);
    } catch (e: any) {
      onToast?.(e.message);
    }
  }

  useEffect(() => {
    loadConversations();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy]);

  async function sendMessage(text?: string) {
    const msg = (text ?? input).trim();
    if (!msg || busy) return;
    setInput('');
    setBusy(true);
    setMessages((prev) => [
      ...prev,
      { id: Date.now(), role: 'user', content: msg },
    ]);
    try {
      const res = await agentApi.chat({
        message: msg,
        conversation_id: activeId,
        active_resume_id: selectedResumeId,
        job_mode: jobMode,
      });
      setActiveId(res.conversation_id);
      await openConversation(res.conversation_id);
      await loadConversations();
    } catch (e: any) {
      onToast?.(e.message);
      setMessages((prev) => [
        ...prev,
        { id: Date.now() + 1, role: 'assistant', content: `Error: ${e.message}` },
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function handleApproval(messageId: number, approved: boolean) {
    if (!activeId) return;
    setBusy(true);
    try {
      await agentApi.approve(activeId, messageId, approved);
      await openConversation(activeId);
      onToast?.(approved ? 'Approved action executed.' : 'Action cancelled.');
    } catch (e: any) {
      onToast?.(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeConversation(id: number) {
    try {
      await agentApi.deleteConversation(id);
      if (activeId === id) {
        setActiveId(null);
        setMessages([]);
      }
      await loadConversations();
      onToast?.('Conversation deleted.');
    } catch (e: any) {
      onToast?.(e.message);
    }
  }

  const activeResume = resumes.find((r) => r.id === selectedResumeId);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4 min-h-[70vh]">
      {/* Conversation Sidebar */}
      <aside className="jp-card p-3 flex flex-col gap-3">
        <button
          onClick={() => {
            setActiveId(null);
            setMessages([]);
          }}
          className="jp-button primary w-full justify-center"
        >
          <MessageSquarePlus size={14} /> New conversation
        </button>

        <div className="rounded-lg bg-[#f8f9fb] p-2.5 text-[10px] text-[#596579] space-y-1 border border-[#edf0f4]">
          <div className="flex items-center justify-between">
            <span className="font-semibold flex items-center gap-1"><Cpu size={11} /> Local Ollama</span>
            <span className={ollama?.status === 'connected' ? 'text-[#168760] font-bold' : 'text-[#a65f0d] font-bold'}>
              {ollama?.status || 'checking'}
            </span>
          </div>
          <div>Tools registered: <strong>{toolCount}</strong></div>
          <div>Mode: <strong className="capitalize">{jobMode.replace('_', ' ')}</strong></div>
          {activeResume && <div className="truncate">Resume: <strong>{activeResume.name}</strong></div>}
        </div>

        <div className="flex-1 overflow-y-auto space-y-1 max-h-[52vh]">
          {conversations.map((c) => (
            <div
              key={c.id}
              className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-xs cursor-pointer ${
                activeId === c.id ? 'bg-[#f0edff] text-[#4b38b5] font-semibold' : 'hover:bg-[#f5f6f9] text-[#455065]'
              }`}
              onClick={() => openConversation(c.id)}
            >
              <span className="truncate pr-2">{c.title}</span>
              <button
                aria-label="Delete conversation"
                onClick={(e) => {
                  e.stopPropagation();
                  removeConversation(c.id);
                }}
                className="opacity-0 group-hover:opacity-100 text-[#b34750] p-0.5"
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
          {!conversations.length && (
            <p className="text-[11px] text-[#8b94a4] text-center py-6">No conversations yet.</p>
          )}
        </div>
      </aside>

      {/* Main Chat Pane */}
      <section className="jp-card flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-[#edf0f4] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-[#f0edff] text-[#6652dd] grid place-items-center">
              <Bot size={17} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#172033]">JobPilot AI Agent</h2>
              <p className="text-[10px] text-[#778196]">
                100% local tool-using career assistant · real database & ATS execution
              </p>
            </div>
          </div>
          <span className="status-badge success">Permission Guard Active</span>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 max-h-[58vh]">
          {!messages.length && (
            <div className="py-6 space-y-4">
              <div className="text-center">
                <h3 className="text-sm font-bold text-[#172033]">How can I help with your job search?</h3>
                <p className="text-xs text-[#778196] mt-1">
                  I call real JobPilot tools for discovery, resume comparison, ATS optimization, interview prep, and system health.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {STARTER_PROMPTS.map((p) => (
                  <button
                    key={p}
                    onClick={() => sendMessage(p)}
                    className="rounded-xl border border-[#e7eaf0] bg-[#fcfcfd] px-3 py-2.5 text-left text-xs text-[#344054] hover:border-[#b9aef7] hover:bg-[#f7f5ff] transition"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs leading-6 ${
                  m.role === 'user'
                    ? 'bg-[#7865ed] text-white'
                    : 'bg-[#f8f9fb] border border-[#e7eaf0] text-[#172033]'
                }`}
              >
                {m.tool_calls && m.tool_calls.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {m.tool_calls.map((tc, idx) => (
                      <span
                        key={idx}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          tc.status === 'completed'
                            ? 'bg-[#eaf7f0] text-[#147653]'
                            : tc.status === 'awaiting_approval'
                            ? 'bg-[#fff3e1] text-[#a65f0d]'
                            : 'bg-[#fff0f1] text-[#b34750]'
                        }`}
                      >
                        <Wrench size={10} /> {tc.tool} ({tc.status})
                        {tc.duration_ms ? ` · ${tc.duration_ms}ms` : ''}
                      </span>
                    ))}
                  </div>
                )}

                <div className="whitespace-pre-wrap">{m.content}</div>

                {m.pending_approval && (
                  <div className="mt-3 rounded-xl border border-[#f5dfc1] bg-[#fffaf2] p-3 text-xs space-y-2">
                    <div className="flex items-center gap-1.5 font-bold text-[#a65f0d]">
                      <ShieldAlert size={14} /> Explicit approval required: {m.pending_approval.tool}
                    </div>
                    <p className="text-[11px] text-[#596579]">
                      Tier: <strong>{m.pending_approval.permission}</strong> · Args: <code>{JSON.stringify(m.pending_approval.args)}</code>
                    </p>
                    <div className="flex gap-2">
                      <button disabled={busy} onClick={() => handleApproval(m.id, true)} className="jp-button primary !min-h-[28px]">
                        <Check size={12} /> Approve & Execute
                      </button>
                      <button disabled={busy} onClick={() => handleApproval(m.id, false)} className="jp-button secondary !min-h-[28px]">
                        <X size={12} /> Reject
                      </button>
                    </div>
                  </div>
                )}

                {m.model && m.role === 'assistant' && (
                  <div className="mt-2 text-[9px] text-[#8b94a4]">Engine: {m.model}</div>
                )}
              </div>
            </div>
          ))}

          {busy && (
            <div className="flex justify-start">
              <div className="rounded-2xl border border-[#e7eaf0] bg-[#f8f9fb] px-4 py-2.5 text-xs text-[#667085] animate-pulse">
                Planning & running tools…
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="border-t border-[#edf0f4] p-3 flex gap-2"
        >
          <input
            className="field flex-1"
            placeholder="Ask JobPilot AI Agent to find jobs, compare resumes, analyze skill gaps, or check health…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={busy}
          />
          <button type="submit" disabled={busy || !input.trim()} className="jp-button primary">
            <Send size={14} /> Send
          </button>
        </form>
      </section>
    </div>
  );
}
