/** Shared TypeScript interfaces for JobPilot. */

export type JobMode = 'all' | 'technical' | 'non_technical';

export interface AgentToolCall {
  tool: string;
  status: string;
  permission?: string;
  duration_ms?: number;
  error?: string;
  result?: any;
}

export interface AgentPendingApproval {
  tool: string;
  permission: string;
  status: string;
  args: Record<string, any>;
  description?: string;
}

export interface AgentMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  tool_calls?: AgentToolCall[];
  pending_approval?: AgentPendingApproval | null;
  model?: string;
  created_at?: string;
}

export interface AgentConversation {
  id: number;
  title: string;
  active_resume_id?: number | null;
  job_mode: string;
  created_at?: string;
  updated_at?: string;
}
