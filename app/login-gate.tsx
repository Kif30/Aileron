'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { LogOut, ShieldCheck, X } from 'lucide-react';
import { API_BASE, apiRequest } from '@/lib/api/client';
import { AileronLogo } from '@/components/brand/AileronLogo';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  picture?: string;
  auth_provider?: string;
  linked_providers?: string[];
  email_verified?: boolean;
  onboarding_completed?: boolean;
}

export function AccountButton({
  user,
  dark = true,
  onOpen,
  onLogout,
}: {
  user: AuthUser | null;
  dark?: boolean;
  onOpen: () => void;
  onLogout: () => void;
}) {
  if (user) {
    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onOpen}
          className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full border border-[#393539] bg-[#252426] text-[11px] font-medium text-[#F4F1ED] hover:border-[#E44747]/60 transition truncate max-w-[140px]"
          title={`${user.name} (${user.email})`}
        >
          <span className="h-2 w-2 rounded-full bg-[#E44747] shrink-0" />
          <span className="truncate">{user.name}</span>
        </button>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full border border-[#393539] bg-[#252426] text-[11px] font-semibold text-[#B9B2AF] hover:text-[#F4F1ED] hover:border-[#E44747] transition whitespace-nowrap"
          title="Log out"
        >
          <LogOut size={12} /> <span className="hidden sm:inline">Log out</span>
        </button>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1.5">
      <Link
        href="/login"
        className={
          dark
            ? 'inline-flex items-center h-8 px-3 rounded-full border border-[#393539] bg-[#252426] text-[11.5px] font-semibold text-[#F4F1ED] hover:border-[#E44747] hover:text-[#F06B68] transition whitespace-nowrap'
            : 'jp-button secondary !min-h-[30px] !px-3'
        }
      >
        Log In
      </Link>
      <Link
        href="/signup"
        className="inline-flex items-center h-8 px-3 rounded-full bg-[#E44747] text-[11.5px] font-bold text-[#F4F1ED] hover:bg-[#C93636] transition whitespace-nowrap"
      >
        Sign Up
      </Link>
    </div>
  );
}

export function LoginModal({
  onClose,
  onAuthChange,
}: {
  onClose: () => void;
  onAuthChange: (user: AuthUser | null) => void;
}) {
  const [status, setStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    apiRequest('/auth/status')
      .then((d) => {
        setStatus(d);
        if (d.user) onAuthChange(d.user);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  async function claimLocal() {
    setError('');
    setNotice('');
    try {
      const d = await apiRequest('/auth/claim-local', { method: 'POST' });
      setNotice(
        `Linked existing local records to ${d.user_email}: ${d.claimed.resumes} resumes, ${d.claimed.applications} applications, ${d.claimed.conversations} conversations.`
      );
    } catch (e: any) {
      setError(e.message);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Aileron account"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#09090A]/90 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        style={{ backgroundColor: '#19191B' }}
        className="max-w-md w-full p-6 space-y-4 rounded-2xl border border-[#393539] shadow-2xl text-[#F4F1ED]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <AileronLogo variant="topbar" />
            <h2 className="font-display text-xl font-bold text-[#F4F1ED] mt-3">Aileron Account</h2>
            <p className="text-xs text-[#B9B2AF] mt-0.5">Manage your session &amp; linked workspace data</p>
          </div>
          <button type="button" onClick={onClose} className="studio-icon-btn" aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-[#E44747]/45 bg-[#9E262D]/20 p-3 text-xs text-[#F4F1ED]">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-[#393539] bg-[#252426] p-3 text-xs text-[#F4F1ED]">
            {notice}
          </div>
        )}

        {loading ? (
          <div className="h-20 animate-pulse rounded-xl bg-[#252426]" />
        ) : status?.authenticated && status.user ? (
          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-3 rounded-xl bg-[#252426] border border-[#393539] p-3.5">
              {status.user.picture ? (
                <img src={status.user.picture} alt={status.user.name} className="h-10 w-10 rounded-full" />
              ) : (
                <div className="h-10 w-10 rounded-full bg-[#E44747] text-[#F4F1ED] grid place-items-center font-bold text-sm shrink-0">
                  {(status.user.name || 'U').slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="font-bold text-[#F4F1ED] truncate">{status.user.name}</div>
                <div className="text-[#B9B2AF] truncate">{status.user.email}</div>
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                  {(status.user.linked_providers?.length
                    ? status.user.linked_providers
                    : [status.user.auth_provider || 'local']
                  ).map((prov: string) => (
                    <span
                      key={prov}
                      className="rounded-full border border-[#393539] bg-[#19191B] px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#F06B68]"
                    >
                      {prov === 'local' ? 'Email' : prov}
                    </span>
                  ))}
                  {status.user.email_verified && (
                    <span className="text-[9.5px] text-[#858083]">· Verified</span>
                  )}
                </div>
              </div>
            </div>
            <button type="button" onClick={claimLocal} className="jp-button secondary w-full justify-center">
              <ShieldCheck size={14} /> Link existing local resumes &amp; applications
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-[#B9B2AF]">
              Log in or create an account to access your private Aileron workspace.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Link href="/login" onClick={onClose} className="jp-button primary w-full justify-center !min-h-[40px]">
                Log In
              </Link>
              <Link href="/signup" onClick={onClose} className="jp-button secondary w-full justify-center !min-h-[40px]">
                Sign Up
              </Link>
            </div>
            {status?.configured && (
              <a href={`${API_BASE}/auth/google/login`} className="jp-button secondary w-full justify-center !min-h-[40px]">
                Continue with Google
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
