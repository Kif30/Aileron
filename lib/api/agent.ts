/** Typed API helpers for the JobPilot AI Agent. */

import { apiRequest } from './client';
import type { AgentConversation, AgentMessage, JobMode } from '@/lib/types';

export const agentApi = {
  listConversations: () => apiRequest<{ items: AgentConversation[] }>('/agent/conversations'),
  createConversation: (title?: string, active_resume_id?: number | null, job_mode?: JobMode) =>
    apiRequest<{ id: number; title: string }>('/agent/conversations', {
      method: 'POST',
      body: JSON.stringify({ title, active_resume_id, job_mode }),
    }),
  getConversation: (id: number) =>
    apiRequest<{ conversation: AgentConversation; messages: AgentMessage[] }>(`/agent/conversations/${id}`),
  deleteConversation: (id: number) =>
    apiRequest<{ deleted: boolean }>(`/agent/conversations/${id}`, { method: 'DELETE' }),
  chat: (payload: {
    message: string;
    conversation_id?: number | null;
    active_resume_id?: number | null;
    job_mode?: JobMode;
  }) =>
    apiRequest<{
      conversation_id: number;
      message_id: number;
      reply: string;
      tool_calls: any[];
      pending_approval: any;
      model: string;
    }>('/agent/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  approve: (conversation_id: number, message_id: number, approved: boolean) =>
    apiRequest<{ conversation_id: number; status: string; reply: string }>('/agent/approve', {
      method: 'POST',
      body: JSON.stringify({ conversation_id, message_id, approved }),
    }),
  listTools: () => apiRequest<{ items: any[] }>('/agent/tools'),
};
