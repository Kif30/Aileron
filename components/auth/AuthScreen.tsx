'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { AileronLogo, AileronMark } from '@/components/brand/AileronLogo';
import { WorldMapBackground } from '@/components/atmosphere/AileronAtmosphere';
import { API_BASE, apiRequest, normalizeLoopbackOrigin } from '@/lib/api/client';
import type { AuthUser } from '@/app/login-gate';

type ProviderKey = 'google' | 'github' | 'microsoft';

interface ProviderMeta {
  configured: boolean;
  redirect_uri: string;
  env_vars: string[];
  console_url: string;
  setup_steps: string[];
}

const CHAPTERS = [
  {
    index: '01',
    eyebrow: 'DIRECT OFFICIAL DISCOVERY',
    headline: 'Your next opportunity starts here.',
    body: 'Bypass noisy aggregator feeds. Aileron tracks official company career pages, Bengaluru startups, and verified ATS boards directly.',
  },
  {
    index: '02',
    eyebrow: 'FULL INTERNAL READING',
    headline: 'Discover opportunities. Read everything inside.',
    body: 'Inspect complete sanitized role descriptions, mandatory vs. preferred qualifications, and company evidence before you ever leave Aileron.',
  },
  {
    index: '03',
    eyebrow: 'TRUTHFUL CAREER CONTROL',
    headline: 'Build your career. Take control of your journey.',
    body: 'Local-first privacy, salted scrypt security, applied-job deduplication, and resume optimization grounded strictly in your real evidence.',
  },
];

const TICKER_LABELS = [
  'BENGALURU ECOSYSTEM',
  '800+ VERIFIED EMPLOYERS',
  'GREENHOUSE · LEVER · ASHBY',
  'WORKDAY · SMARTRECRUITERS',
  'REMOTE — INDIA ELIGIBLE',
  'LOCAL-FIRST PRIVACY',
];

const OAUTH_ERRORS: Record<string, string> = {
  invalid_state: 'OAuth security verification failed (invalid state). Please try again.',
  missing_code: 'The identity provider did not return an authorization code.',
  google_access_denied: 'Google sign-in was cancelled.',
  github_access_denied: 'GitHub sign-in was cancelled.',
  microsoft_access_denied: 'Microsoft sign-in was cancelled.',
  google_email_unverified: 'Your Google account email must be verified to sign in.',
  github_email_unverified: 'Your GitHub account must have a verified primary email address.',
  microsoft_email_unverified: 'Your Microsoft account did not provide a valid email address.',
  google_token_exchange_failed: 'Google authentication could not be completed. Verify credentials and redirect URI.',
  github_token_exchange_failed: 'GitHub authentication could not be completed. Verify credentials and callback URL.',
  microsoft_token_exchange_failed: 'Microsoft authentication could not be completed. Verify tenant, secret, and redirect URI.',
};

function evaluatePasswordStrength(pw: string) {
  const checks = [
    { label: '8+ chars', ok: pw.length >= 8 },
    { label: 'Uppercase', ok: /[A-Z]/.test(pw) },
    { label: 'Number', ok: /\d/.test(pw) },
    { label: 'Symbol', ok: /[^A-Za-z0-9]/.test(pw) },
  ];
  const score = checks.filter((c) => c.ok).length;
  const label = score <= 1 ? 'Weak' : score === 2 ? 'Fair' : score === 3 ? 'Good' : 'Strong';
  return { checks, score, label };
}

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#F4F1ED" d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z" />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.9 1.53 2.35 1.09 2.92.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.95 0-1.09.39-1.99 1.03-2.69-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02A9.56 9.56 0 0 1 12 6.8c.85 0 1.7.11 2.5.33 1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.6 1.03 2.69 0 3.85-2.34 4.7-4.57 4.95.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
    </svg>
  );
}

function MicrosoftIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 21 21" aria-hidden="true">
      <rect x="1" y="1" width="9" height="9" fill="#F4F1ED" />
      <rect x="11" y="1" width="9" height="9" fill="#B9B2AF" />
      <rect x="1" y="11" width="9" height="9" fill="#B9B2AF" />
      <rect x="11" y="11" width="9" height="9" fill="#E44747" />
    </svg>
  );
}

export function AuthScreen({
  initialMode = 'login',
  onAuthenticated,
}: {
  initialMode?: 'login' | 'signup';
  onAuthenticated: (user: AuthUser, opts?: { isNew?: boolean }) => void;
}) {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot' | 'reset'>(initialMode);
  const [chapter, setChapter] = useState(0);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [providers, setProviders] = useState<Record<ProviderKey, ProviderMeta> | null>(null);
  const [setupModal, setSetupModal] = useState<ProviderKey | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    const id = setInterval(() => setChapter((c) => (c + 1) % CHAPTERS.length), 6200);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (normalizeLoopbackOrigin()) return;
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const authErr = sp.get('auth_error');
      const rTok = sp.get('reset_token');
      if (authErr) {
        setError(OAUTH_ERRORS[authErr] || `Authentication failed (${authErr.replaceAll('_', ' ')}).`);
      }
      if (rTok) {
        setResetToken(rTok);
        setMode('reset');
      }
    }
    apiRequest('/auth/status')
      .then((d) => {
        if (d.providers) setProviders(d.providers);
        if (d.authenticated && d.user) {
          onAuthenticated(d.user);
        }
      })
      .catch(() => {
        // Submit surfaces clear unreachable message
      });
  }, []);

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);
  const passwordsMatch = !confirmPassword || password === confirmPassword;

  function switchMode(next: 'login' | 'signup' | 'forgot' | 'reset') {
    setMode(next);
    setError('');
    setNotice('');
  }

  function handleOAuthClick(provider: ProviderKey) {
    setError('');
    const meta = providers?.[provider];
    if (meta?.configured) {
      console.info(`[aileron-auth] Initiating ${provider} OAuth redirect -> ${API_BASE}/auth/${provider}/login`);
      window.location.href = `${API_BASE}/auth/${provider}/login`;
      return;
    }
    setSetupModal(provider);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');

    if (mode === 'forgot') {
      if (!email.trim()) return setError('Please enter your email address.');
      setBusy(true);
      try {
        const res = await apiRequest('/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim() }),
        });
        setNotice(res.message);
      } catch (err: any) {
        setError(err.message || 'Request failed.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'reset') {
      if (!resetToken.trim()) return setError('Enter your password reset token.');
      if (password.length < 8) return setError('New password must be at least 8 characters long.');
      if (password !== confirmPassword) return setError('Passwords do not match.');
      setBusy(true);
      try {
        const res = await apiRequest('/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({
            token: resetToken.trim(),
            new_password: password,
            confirm_password: confirmPassword,
          }),
        });
        setNotice(res.message || 'Password updated. Please log in.');
        setPassword('');
        setConfirmPassword('');
        setMode('login');
      } catch (err: any) {
        setError(err.message || 'Could not reset password.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'signup') {
      if (name.trim().length < 2) return setError('Please enter your full name (at least 2 characters).');
      if (!email.trim()) return setError('Please enter your email address.');
      if (password.length < 8) return setError('Password must be at least 8 characters long.');
      if (password !== confirmPassword) return setError('Passwords do not match.');
      if (!termsAccepted) return setError('Please accept the Terms of Service and Privacy Policy to continue.');
      setBusy(true);
      try {
        const res = await apiRequest('/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            password,
            confirm_password: confirmPassword,
            remember_me: rememberMe,
            terms_accepted: termsAccepted,
          }),
        });
        if (res.user) onAuthenticated(res.user, { isNew: true });
      } catch (err: any) {
        setError(err.message || 'Could not create account.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!email.trim() || !password) return setError('Please enter your email and password.');
    setBusy(true);
    try {
      const res = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          password,
          remember_me: rememberMe,
        }),
      });
      if (res.user) onAuthenticated(res.user, { isNew: false });
    } catch (err: any) {
      setError(err.message || 'Invalid email or password.');
    } finally {
      setBusy(false);
    }
  }

  const activeChapter = CHAPTERS[chapter];
  const modalMeta = setupModal ? providers?.[setupModal] : null;
  const providerLabels: Record<ProviderKey, string> = {
    google: 'Google',
    github: 'GitHub',
    microsoft: 'Microsoft',
  };

  return (
    <div className="relative min-h-screen w-full max-w-full bg-[#111112] text-[#F4F1ED] flex flex-col lg:grid lg:grid-cols-[1.15fr_0.85fr] overflow-x-hidden">
      {/* ─── Subtle Obsidian Atmospheric Layer ─── */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(880px 440px at 18% 12%, rgba(228,71,71,0.12), transparent 62%), radial-gradient(620px 380px at 78% 88%, rgba(158,38,45,0.11), transparent 62%)',
          }}
        />
        <div className="absolute -top-6 -left-[6%] w-[112%] h-[560px] opacity-65 aileron-drift">
          <WorldMapBackground opacity={0.5} showRoutes />
        </div>
        <svg className="absolute inset-0 w-full h-full opacity-25" viewBox="0 0 1440 900" preserveAspectRatio="none">
          <path d="M0,740 Q420,580 960,640 T1440,510" fill="none" stroke="rgba(228,71,71,0.28)" strokeWidth="1.2" />
          <path d="M0,780 Q460,620 980,680 T1440,550" fill="none" stroke="rgba(244,241,237,0.08)" strokeWidth="0.9" />
          <line x1="72" y1="0" x2="72" y2="900" stroke="rgba(244,241,237,0.04)" strokeWidth="0.8" />
        </svg>
        <div className="absolute inset-0 bg-gradient-to-b from-[#111112]/35 via-transparent to-[#111112]/90" />
      </div>

      {/* ─── LEFT EDITORIAL BRAND SHOWCASE (United Carriers × Autopilot × Yogi Suria) ─── */}
      <section className="relative z-10 hidden lg:flex min-w-0 w-full overflow-hidden flex-col justify-between p-12 xl:p-16 border-r border-[#393539]/70 min-h-screen">
        {/* Top Row: Animated Aileron Mark + Wordmark + Chapter Indicator */}
        <div className="flex items-center justify-between gap-4">
          <motion.div
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="flex items-center gap-3.5"
          >
            <motion.span
              initial={{ rotate: -8, scale: 0.92 }}
              animate={{ rotate: 0, scale: 1 }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              className="inline-grid place-items-center rounded-2xl bg-[#19191B] border border-[#E44747]/40 h-12 w-12 shadow-[0_12px_28px_-12px_rgba(228,71,71,0.5)]"
            >
              <AileronMark size={32} />
            </motion.span>
            <div>
              <div className="font-display text-2xl font-bold tracking-[0.18em] text-[#F4F1ED] leading-none">
                AILERON
              </div>
              <div className="font-mono-label text-[9.5px] tracking-[0.22em] text-[#E44747] mt-1.5">
                JOB PILOT · NAVIGATE YOUR CAREER
              </div>
            </div>
          </motion.div>

          <div className="flex items-center gap-2 font-mono-label text-[11px] text-[#858083]">
            <span className="text-[#F4F1ED] font-semibold">{activeChapter.index}</span>
            <span>/</span>
            <span>03</span>
          </div>
        </div>

        {/* Center Rotating Editorial Manifesto */}
        <div className="max-w-xl my-auto py-10 space-y-6">
          <div className="min-h-[210px]">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeChapter.index}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-4"
              >
                <div className="inline-flex items-center gap-2.5 text-[10.5px] font-semibold uppercase tracking-[0.2em] text-[#F06B68]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#E44747]" />
                  {activeChapter.eyebrow}
                </div>
                <h1 className="font-display text-4xl xl:text-[50px] font-bold tracking-tight leading-[1.04] text-[#F4F1ED]">
                  {activeChapter.headline}
                </h1>
                <p className="text-[15px] leading-relaxed text-[#B9B2AF] max-w-lg">
                  {activeChapter.body}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Yogi Suria-style interactive chapter progress indicators */}
          <div className="flex items-center gap-2.5">
            {CHAPTERS.map((ch, idx) => {
              const active = idx === chapter;
              return (
                <button
                  key={ch.index}
                  type="button"
                  onClick={() => setChapter(idx)}
                  aria-label={`Show chapter ${ch.index}`}
                  className="group flex items-center gap-2 py-1"
                >
                  <span
                    className={`h-[3px] rounded-full transition-all duration-300 ${
                      active ? 'w-12 bg-[#E44747]' : 'w-5 bg-[#393539] group-hover:bg-[#858083]'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Autopilot-style Ticker & Metadata */}
        <div className="min-w-0 w-full space-y-4 border-t border-[#393539]/70 pt-5">
          <div className="min-w-0 w-full overflow-hidden">
            <div className="marquee-track">
              {[...TICKER_LABELS, ...TICKER_LABELS].map((item, i) => (
                <span
                  key={`${item}-${i}`}
                  className="font-mono-label text-[10px] tracking-[0.18em] text-[#858083] whitespace-nowrap flex items-center gap-4"
                >
                  <span>{item}</span>
                  <span className="h-1 w-1 rounded-full bg-[#E44747]" />
                </span>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#858083]">
            <span>Salted scrypt + HttpOnly sessions · OAuth 2.0 ready</span>
            <div className="flex items-center gap-4">
              <Link href="/privacy" className="hover:text-[#F4F1ED] transition">Privacy</Link>
              <Link href="/terms" className="hover:text-[#F4F1ED] transition">Terms</Link>
            </div>
          </div>
        </div>
      </section>

      {/* ─── RIGHT AUTHENTICATION PANEL ─── */}
      <section className="relative z-10 min-w-0 flex-1 flex flex-col justify-center items-center px-5 py-8 sm:px-8 lg:px-12">
        {/* Mobile Brand Header */}
        <div className="lg:hidden mb-6 text-center space-y-2">
          <div className="flex justify-center">
            <AileronLogo variant="full" />
          </div>
          <p className="text-xs text-[#B9B2AF]">Your next opportunity starts here.</p>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          style={{ backgroundColor: '#19191B' }}
          className="w-full max-w-[452px] rounded-2xl border border-[#393539] p-6 sm:p-8 shadow-2xl space-y-5"
        >
          {/* Mode Tabs */}
          {(mode === 'login' || mode === 'signup') && (
            <div className="grid grid-cols-2 p-1 rounded-full bg-[#111112] border border-[#393539]">
              {(['login', 'signup'] as const).map((tab) => {
                const active = mode === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => switchMode(tab)}
                    className={`relative rounded-full py-2 text-xs font-bold transition ${
                      active ? 'text-[#F4F1ED]' : 'text-[#858083] hover:text-[#F4F1ED]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="aileron-auth-switch"
                        transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                        className="absolute inset-0 rounded-full bg-[#E44747]"
                      />
                    )}
                    <span className="relative z-10">{tab === 'login' ? 'Log In' : 'Sign Up'}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div>
            <h2 className="font-display text-2xl font-bold text-[#F4F1ED]">
              {mode === 'login'
                ? 'Welcome back'
                : mode === 'signup'
                ? 'Create your account'
                : mode === 'forgot'
                ? 'Forgot password'
                : 'Set a new password'}
            </h2>
            <p className="text-xs text-[#B9B2AF] mt-1">
              {mode === 'login'
                ? 'Log in to your private Aileron career workspace.'
                : mode === 'signup'
                ? 'Register once with email or connect an OAuth provider.'
                : mode === 'forgot'
                ? 'Request password reset instructions for your email.'
                : 'Enter the reset token and choose a strong new password.'}
            </p>
          </div>

          {/* Real OAuth Providers (Google, GitHub, Microsoft) */}
          {(mode === 'login' || mode === 'signup') && (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => handleOAuthClick('google')}
                className="w-full h-10 rounded-xl border border-[#393539] bg-[#252426] hover:bg-[#302D30] hover:border-[#E44747]/55 px-4 flex items-center justify-between text-xs font-semibold text-[#F4F1ED] transition"
              >
                <span className="flex items-center gap-2.5">
                  <GoogleIcon />
                  Continue with Google
                </span>
                <span className={`text-[9.5px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full ${providers?.google?.configured ? 'bg-[#E44747]/18 text-[#F06B68]' : 'bg-[#111112] text-[#858083] border border-[#393539]'}`}>
                  {providers?.google?.configured ? 'Ready' : 'Setup'}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleOAuthClick('github')}
                  className="h-10 rounded-xl border border-[#393539] bg-[#252426] hover:bg-[#302D30] hover:border-[#E44747]/55 px-3 flex items-center justify-center gap-2 text-xs font-semibold text-[#F4F1ED] transition"
                  title={providers?.github?.configured ? 'Continue with GitHub' : 'GitHub OAuth setup required'}
                >
                  <GitHubIcon />
                  <span>GitHub</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOAuthClick('microsoft')}
                  className="h-10 rounded-xl border border-[#393539] bg-[#252426] hover:bg-[#302D30] hover:border-[#E44747]/55 px-3 flex items-center justify-center gap-2 text-xs font-semibold text-[#F4F1ED] transition"
                  title={providers?.microsoft?.configured ? 'Continue with Microsoft' : 'Microsoft OAuth setup required'}
                >
                  <MicrosoftIcon />
                  <span>Microsoft</span>
                </button>
              </div>

              <div className="flex items-center gap-3 pt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#858083]">
                <div className="h-px flex-1 bg-[#393539]" />
                <span>or with email</span>
                <div className="h-px flex-1 bg-[#393539]" />
              </div>
            </div>
          )}

          {error && (
            <div role="alert" className="rounded-xl border border-[#E44747]/50 bg-[#9E262D]/22 px-3.5 py-2.5 text-xs text-[#F4F1ED] flex items-start gap-2">
              <AlertCircle size={14} className="text-[#F06B68] shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div role="status" className="rounded-xl border border-[#393539] bg-[#252426] px-3.5 py-2.5 text-xs text-[#F4F1ED] flex items-start gap-2">
              <CheckCircle2 size={14} className="text-[#F06B68] shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <label className="block space-y-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#B9B2AF]">
                Full name
                <div className="relative">
                  <User size={14} className="absolute left-3.5 top-3 text-[#858083]" />
                  <input
                    type="text"
                    required
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Akif Ahmed"
                    className="field !pl-10 !bg-[#111112]"
                  />
                </div>
              </label>
            )}

            {mode === 'reset' && (
              <label className="block space-y-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#B9B2AF]">
                Reset token
                <div className="relative">
                  <KeyRound size={14} className="absolute left-3.5 top-3 text-[#858083]" />
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Paste reset token"
                    className="field !pl-10 !bg-[#111112] font-mono text-xs"
                  />
                </div>
              </label>
            )}

            {mode !== 'reset' && (
              <label className="block space-y-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#B9B2AF]">
                Email address
                <div className="relative">
                  <Mail size={14} className="absolute left-3.5 top-3 text-[#858083]" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="field !pl-10 !bg-[#111112]"
                  />
                </div>
              </label>
            )}

            {mode !== 'forgot' && (
              <label className="block space-y-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#B9B2AF]">
                {mode === 'reset' ? 'New password' : 'Password'}
                <div className="relative">
                  <Lock size={14} className="absolute left-3.5 top-3 text-[#858083]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'login' ? 'Enter your password' : 'Minimum 8 characters'}
                    className="field !pl-10 !pr-10 !bg-[#111112]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-2.5 text-[#858083] hover:text-[#F4F1ED] transition"
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </label>
            )}

            {/* Live Password Strength Meter on Sign Up / Reset */}
            {(mode === 'signup' || mode === 'reset') && password.length > 0 && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((lvl) => (
                    <div
                      key={lvl}
                      className={`h-1 rounded-full transition-colors ${
                        lvl <= strength.score
                          ? strength.score >= 4
                            ? 'bg-[#F4F1ED]'
                            : strength.score >= 3
                            ? 'bg-[#F06B68]'
                            : 'bg-[#E44747]'
                          : 'bg-[#302D30]'
                      }`}
                    />
                  ))}
                </div>
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="text-[#B9B2AF]">
                    Strength: <strong className="text-[#F4F1ED]">{strength.label}</strong>
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {strength.checks.map((c) => (
                      <span key={c.label} className={`inline-flex items-center gap-0.5 ${c.ok ? 'text-[#F06B68]' : 'text-[#858083]'}`}>
                        {c.ok && <Check size={9} />} {c.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {(mode === 'signup' || mode === 'reset') && (
              <label className="block space-y-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#B9B2AF]">
                Confirm password
                <div className="relative">
                  <Lock size={14} className="absolute left-3.5 top-3 text-[#858083]" />
                  <input
                    type={showConfirm ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className={`field !pl-10 !pr-10 !bg-[#111112] ${!passwordsMatch ? '!border-[#E44747]' : ''}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-3 top-2.5 text-[#858083] hover:text-[#F4F1ED] transition"
                  >
                    {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                {!passwordsMatch && (
                  <span className="text-[10.5px] font-normal normal-case tracking-normal text-[#F06B68]">
                    Passwords do not match.
                  </span>
                )}
              </label>
            )}

            {mode === 'login' && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-2 text-[#B9B2AF] cursor-pointer select-none">
                  <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} className="accent-[#E44747]" />
                  Remember me (30 days)
                </label>
                <button type="button" onClick={() => switchMode('forgot')} className="text-[#F06B68] hover:text-[#F4F1ED] font-medium transition">
                  Forgot password?
                </button>
              </div>
            )}

            {mode === 'signup' && (
              <label className="flex items-start gap-2 text-[11.5px] text-[#B9B2AF] cursor-pointer select-none leading-snug">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="accent-[#E44747] mt-0.5 shrink-0"
                />
                <span>
                  I agree to the{' '}
                  <Link href="/terms" className="text-[#F4F1ED] underline underline-offset-2 hover:text-[#F06B68]">
                    Terms of Service
                  </Link>{' '}
                  and{' '}
                  <Link href="/privacy" className="text-[#F4F1ED] underline underline-offset-2 hover:text-[#F06B68]">
                    Privacy Policy
                  </Link>.
                </span>
              </label>
            )}

            <button type="submit" disabled={busy} className="jp-button primary w-full !min-h-[42px] !text-[13px] mt-1">
              {busy
                ? 'Please wait…'
                : mode === 'signup'
                ? 'Create Account'
                : mode === 'login'
                ? 'Log In'
                : mode === 'forgot'
                ? 'Request Reset Token'
                : 'Reset Password'}
              {!busy && <ArrowRight size={14} />}
            </button>
          </form>

          <div className="text-center text-xs text-[#B9B2AF] pt-2 border-t border-[#393539] flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            {mode === 'login' ? (
              <span>
                New to Aileron?{' '}
                <button type="button" onClick={() => switchMode('signup')} className="text-[#F06B68] hover:text-[#F4F1ED] font-semibold">
                  Sign Up
                </button>
              </span>
            ) : mode === 'signup' ? (
              <span>
                Already registered?{' '}
                <button type="button" onClick={() => switchMode('login')} className="text-[#F06B68] hover:text-[#F4F1ED] font-semibold">
                  Log In
                </button>
              </span>
            ) : (
              <>
                <button type="button" onClick={() => switchMode('login')} className="text-[#F06B68] hover:text-[#F4F1ED] font-semibold">
                  ← Back to Log In
                </button>
                {mode === 'forgot' && (
                  <button type="button" onClick={() => switchMode('reset')} className="text-[#B9B2AF] hover:text-[#F4F1ED]">
                    Have a reset token?
                  </button>
                )}
              </>
            )}
          </div>
        </motion.div>

        {/* Mobile Legal Footer */}
        <div className="lg:hidden mt-5 flex items-center gap-4 text-[11px] text-[#858083]">
          <Link href="/privacy" className="hover:text-[#F4F1ED]">Privacy Policy</Link>
          <span>·</span>
          <Link href="/terms" className="hover:text-[#F4F1ED]">Terms of Service</Link>
        </div>
      </section>

      {/* ─── Honest OAuth Provider Setup Modal (when credentials not yet configured) ─── */}
      <AnimatePresence>
        {setupModal && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`${providerLabels[setupModal]} OAuth setup`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSetupModal(null)}
            className="fixed inset-0 z-[100] bg-[#09090A]/90 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.97, y: 8 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.97, y: 6 }}
              transition={{ duration: 0.14 }}
              style={{ backgroundColor: '#19191B' }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-2xl border border-[#393539] p-6 shadow-2xl space-y-4 text-[#F4F1ED]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#F06B68] flex items-center gap-1.5">
                    <ShieldCheck size={12} /> OAuth Configuration Required
                  </div>
                  <h3 className="font-display text-xl font-bold mt-1">
                    {providerLabels[setupModal]} Sign-In Setup
                  </h3>
                  <p className="text-xs text-[#B9B2AF] mt-0.5">
                    The backend OAuth route is implemented and ready — awaiting provider credentials in <code>.env</code>. Aileron never fakes OAuth login.
                  </p>
                </div>
                <button type="button" onClick={() => setSetupModal(null)} className="studio-icon-btn shrink-0" aria-label="Close">
                  <X size={15} />
                </button>
              </div>

              {modalMeta && (
                <div className="space-y-3 text-xs">
                  <div className="rounded-xl bg-[#111112] border border-[#393539] p-3.5 space-y-1.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#858083]">Authorized Redirect URI</div>
                    <div className="flex items-center justify-between gap-2">
                      <code className="text-[11px] text-[#F06B68] break-all">{modalMeta.redirect_uri}</code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(modalMeta.redirect_uri);
                          setCopiedUri(true);
                          setTimeout(() => setCopiedUri(false), 2000);
                        }}
                        className="jp-button secondary !min-h-[28px] !px-2.5 !text-[10.5px] shrink-0"
                      >
                        <Copy size={11} /> {copiedUri ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#111112] border border-[#393539] p-3.5 space-y-1">
                    <div className="text-[10px] uppercase tracking-wider text-[#858083]">Environment Variables (<code>.env</code>)</div>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {modalMeta.env_vars.map((v) => (
                        <code key={v} className="rounded-md bg-[#252426] border border-[#393539] px-2 py-0.5 text-[10.5px] text-[#F4F1ED]">
                          {v}
                        </code>
                      ))}
                    </div>
                  </div>

                  <ol className="list-decimal ml-4 space-y-1.5 text-[11.5px] text-[#B9B2AF]">
                    {modalMeta.setup_steps.map((st, i) => (
                      <li key={i}>{st}</li>
                    ))}
                  </ol>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#393539]">
                {modalMeta?.console_url && (
                  <a
                    href={modalMeta.console_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="jp-link text-xs"
                  >
                    Open {providerLabels[setupModal]} Developer Console <ExternalLink size={12} />
                  </a>
                )}
                <button type="button" onClick={() => setSetupModal(null)} className="jp-button primary !min-h-[36px] !px-5 ml-auto">
                  Got it
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
