'use client';

import { useState } from 'react';
import { ArrowRight, CheckCircle2, FolderOpen, Settings, ShieldCheck, X } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';

export function OnboardingBanner({
  userName,
  onNavigate,
  onDismiss,
}: {
  userName?: string;
  onNavigate: (page: string) => void;
  onDismiss: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function linkLocal() {
    setBusy(true);
    try {
      const d = await apiRequest('/auth/claim-local', { method: 'POST' });
      setMsg(`Linked ${d.claimed.resumes} resumes, ${d.claimed.applications} applications, and ${d.claimed.conversations} conversations.`);
    } catch (e: any) {
      setMsg(e.message || 'Could not link local data.');
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    await apiRequest('/auth/onboarding/complete', { method: 'POST' }).catch(() => {});
    onDismiss();
  }

  return (
    <section className="rounded-2xl border border-[#E44747]/40 bg-[#19191B] p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#F06B68]">
            Welcome to Aileron · Quick Setup
          </div>
          <h2 className="font-display text-lg font-bold text-[#F4F1ED] mt-0.5">
            Finish setting up your workspace{userName ? `, ${userName.split(' ')[0]}` : ''}
          </h2>
          <p className="text-xs text-[#B9B2AF] mt-0.5">
            Three fast steps personalize matching, skill gap analysis, and Bengaluru job discovery.
          </p>
        </div>
        <button type="button" onClick={finish} className="studio-icon-btn shrink-0" aria-label="Dismiss onboarding">
          <X size={14} />
        </button>
      </div>

      {msg && (
        <div className="rounded-xl border border-[#393539] bg-[#252426] px-3.5 py-2 text-xs text-[#F4F1ED] flex items-center gap-2">
          <CheckCircle2 size={14} className="text-[#F06B68] shrink-0" />
          <span>{msg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('Resume Library')}
          className="text-left rounded-xl border border-[#393539] bg-[#252426] hover:border-[#E44747]/60 p-4 transition space-y-1.5"
        >
          <FolderOpen size={16} className="text-[#E44747]" />
          <div className="text-xs font-bold text-[#F4F1ED]">1. Upload your resume</div>
          <div className="text-[11px] text-[#B9B2AF]">Add PDF/DOCX resumes for accurate matching &amp; ATS keyword checks.</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('Settings')}
          className="text-left rounded-xl border border-[#393539] bg-[#252426] hover:border-[#E44747]/60 p-4 transition space-y-1.5"
        >
          <Settings size={16} className="text-[#F06B68]" />
          <div className="text-xs font-bold text-[#F4F1ED]">2. Confirm target roles</div>
          <div className="text-[11px] text-[#B9B2AF]">Tune Bengaluru, remote-India, fresher &amp; track preferences.</div>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={linkLocal}
          className="text-left rounded-xl border border-[#393539] bg-[#252426] hover:border-[#E44747]/60 p-4 transition space-y-1.5"
        >
          <ShieldCheck size={16} className="text-[#F06B68]" />
          <div className="text-xs font-bold text-[#F4F1ED]">3. Link local data (optional)</div>
          <div className="text-[11px] text-[#B9B2AF]">Associate existing saved jobs &amp; applications with your account.</div>
        </button>
      </div>

      <div className="flex justify-end">
        <button type="button" onClick={finish} className="jp-button primary !min-h-[34px] !px-4 !text-xs">
          Mark Setup Complete <ArrowRight size={13} />
        </button>
      </div>
    </section>
  );
}
