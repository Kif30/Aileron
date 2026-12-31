'use client';

import { useEffect, useRef, useState } from 'react';
import { Bot, Check, Cpu, MessageSquarePlus, Send, ShieldAlert, Trash2, Wrench, X } from 'lucide-react';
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
    setMessages((prev) => [...prev, { id: Date.now(), role: 'user', content: msg }]);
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
      setMessages((prev) => [...prev, { id: Date.now() + 1, role: 'assistant', content: `Error: ${e.message}` }]);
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
    <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4 min-h-[68vh]">
      <aside className="rounded-2xl bg-[#19191B] border border-[#F4F1ED]/10 p-4 flex flex-col gap-4 text-[#F4F1ED]">
        <button type="button" onClick={() => { setActiveId(null); setMessages([]); }} className="jp-button primary w-full justify-center !min-h-[38px]">
          <MessageSquarePlus size={14} /> New Thread
        </button>

        <div className="rounded-xl bg-[#111112] border border-[#F4F1ED]/10 p-3.5 text-[11px] text-[#B9B2AF] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[#C9C1BE]"><Cpu size={12} className="text-[#F06B68]" /> Ollama</span>
            <span className={ollama?.status === 'connected' ? 'text-[#F06B68] font-bold uppercase' : 'text-[#F4B0AE] font-bold uppercase'}>
              {ollama?.status || 'checking'}
            </span>
          </div>
          <div className="flex justify-between"><span>Tools</span><strong className="font-num text-[#F4F1ED]">{toolCount}</strong></div>
          <div className="flex justify-between"><span>Track</span><strong className="text-[#E44747] uppercase">{jobMode.replace('_', ' ')}</strong></div>
          {activeResume && (
            <div className="truncate pt-1 border-t border-[#F4F1ED]/10 text-[10.5px]">
              Resume: <strong className="text-[#F4F1ED]">{activeResume.name}</strong>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto space-y-1 max-h-[50vh]">
          {conversations.map((c) => (
            <div
              key={c.id}
              className={`group flex items-center justify-between rounded-xl px-3 py-2 text-xs cursor-pointer transition ${
                activeId === c.id
                  ? 'bg-[#E44747]/20 text-white border border-[#E44747]/40 font-semibold'
                  : 'text-[#B9B2AF] hover:bg-[#F4F1ED]/5 hover:text-white border border-transparent'
              }`}
              onClick={() => openConversation(c.id)}
            >
              <span className="truncate pr-2">{c.title}</span>
              <button
                type="button"
                aria-label="Delete conversation"
                onClick={(e) => {
                  e.stopPropagation();
                  removeConversation(c.id);
                }}
                className="opacity-0 group-hover:opacity-100 text-[#F06B68] p-0.5"
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
          {!conversations.length && <p className="text-[11px] text-[#858083] text-center py-8">No saved threads</p>}
        </div>
      </aside>

      <section className="rounded-2xl bg-[#19191B] border border-[#F4F1ED]/10 flex flex-col overflow-hidden text-[#F4F1ED]">
        <div className="px-5 py-3.5 border-b border-[#F4F1ED]/10 flex flex-wrap items-center justify-between gap-2 bg-[#1D1724]">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-[#E44747]/15 border border-[#E44747]/35 text-[#F06B68] grid place-items-center">
              <Bot size={18} />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#F4F1ED]">Aileron Command Agent</h2>
              <p className="text-[10.5px] text-[#858083]">100% Local Execution · Real Database &amp; ATS Tools</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F06B68]/12 border border-[#F06B68]/30 px-3 py-1 text-[10px] font-semibold text-[#F4B0AE]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#F06B68]" /> Permission Guard Active
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 max-h-[56vh]">
          {!messages.length && (
            <div className="py-8 space-y-6">
              <div className="text-center max-w-md mx-auto">
                <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#F06B68] mb-1.5">
                  Ready for Directives
                </div>
                <h3 className="font-display text-2xl font-bold text-[#F4F1ED]">Ask your local career operator.</h3>
                <p className="text-xs text-[#B9B2AF] mt-1.5">
                  Calls real Aileron tools for discovery, resume comparison, skill gaps, interview prep, and system health.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-3xl mx-auto">
                {STARTER_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => sendMessage(p)}
                    className="rounded-xl border border-[#F4F1ED]/10 bg-[#252426] px-4 py-3 text-left text-xs text-[#C9C1BE] hover:border-[#E44747]/55 hover:text-white transition"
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
                  m.role === 'user' ? 'bg-[#E44747] text-[#F4F1ED]' : 'bg-[#252426] border border-[#F4F1ED]/10 text-[#E6E0DC]'
                }`}
              >
                {m.tool_calls && m.tool_calls.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {m.tool_calls.map((tc, idx) => (
                      <span
                        key={idx}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                          tc.status === 'completed'
                            ? 'bg-[#F06B68]/15 text-[#F4B0AE] border border-[#F06B68]/30'
                            : tc.status === 'awaiting_approval'
                            ? 'bg-[#E44747]/15 text-[#F4B0AE] border border-[#E44747]/30'
                            : 'bg-[#E44747]/15 text-[#F4F1ED] border border-[#E44747]/30'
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
                  <div className="mt-3 rounded-xl border border-[#E44747]/40 bg-[#451A03]/40 p-3.5 text-xs space-y-2">
                    <div className="flex items-center gap-1.5 font-bold text-[#F4B0AE]">
                      <ShieldAlert size={14} /> Explicit approval required: {m.pending_approval.tool}
                    </div>
                    <p className="font-mono-label text-[10px] text-[#C9C1BE] break-all">
                      TIER: {m.pending_approval.permission} · ARGS: {JSON.stringify(m.pending_approval.args)}
                    </p>
                    <div className="flex gap-2">
                      <button type="button" disabled={busy} onClick={() => handleApproval(m.id, true)} className="jp-button primary !min-h-[30px] !px-3.5">
                        <Check size={12} /> Approve &amp; Execute
                      </button>
                      <button type="button" disabled={busy} onClick={() => handleApproval(m.id, false)} className="jp-button secondary !min-h-[30px] !px-3.5">
                        <X size={12} /> Reject
                      </button>
                    </div>
                  </div>
                )}

                {m.model && m.role === 'assistant' && (
                  <div className="mt-2 text-[9.5px] text-[#858083]">Engine: {m.model}</div>
                )}
              </div>
            </div>
          ))}

          {busy && (
            <div className="flex justify-start">
              <div className="rounded-2xl border border-[#F06B68]/30 bg-[#252426] px-4 py-2.5 text-xs font-semibold text-[#F06B68] animate-pulse">
                Planning &amp; executing tools…
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form onSubmit={(e) => { e.preventDefault(); sendMessage(); }} className="border-t border-[#F4F1ED]/10 bg-[#1D1724] p-3.5 flex gap-2.5">
          <input
            className="flex-1 h-10 rounded-full bg-[#252426] border border-[#F4F1ED]/10 px-4 text-xs text-[#F4F1ED] placeholder:text-[#858083] outline-none focus:border-[#F06B68]"
            placeholder="Ask Aileron AI Agent to find jobs, compare resumes, analyze skill gaps, or check health…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={busy}
          />
          <button type="submit" disabled={busy || !input.trim()} className="jp-button primary !min-h-[40px] !px-5">
            <Send size={14} /> Send
          </button>
        </form>
      </section>
    </div>
  );
}
