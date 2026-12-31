'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  Bell,
  Bot,
  BriefcaseBusiness,
  Building2,
  ChevronDown,
  Compass,
  Cpu,
  FileText,
  FolderOpen,
  Globe,
  Heart,
  Layers,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import FeaturePage from './feature-page';
import { CompanyAvatar, StatusBadge } from './components';
import { AccountButton, AuthUser, LoginModal } from './login-gate';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { OnboardingBanner } from '@/components/auth/OnboardingBanner';
import { API_BASE as API, normalizeLoopbackOrigin } from '@/lib/api/client';
import { AileronLogo } from '@/components/brand/AileronLogo';
import { JobDetailModal } from '@/components/jobs/JobDetailModal';
import { MarkAppliedModal } from '@/components/jobs/MarkAppliedModal';
import GlobalScanOverlay, { GlobalScanResult } from '@/components/global-scan/GlobalScanOverlay';
import { BackgroundScene, type SceneKind } from '@/components/atmosphere/AileronAtmosphere';
import {
  AnimatedNumber,
  ClipReveal,
  MotionSection,
  PageTransition,
  SectionDivider,
} from '@/components/atmosphere/MotionPrimitives';
import { formatFresherLabel } from '@/lib/utils/format';

const SIDEBAR_GROUPS: {
  caption: string;
  items: { id: string; label: string; icon: any }[];
}[] = [
  {
    caption: 'WORKSPACE',
    items: [
      { id: 'Overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'Discover jobs', label: 'Discover Jobs', icon: Compass },
      { id: 'Best Matches', label: 'Best Matches', icon: Sparkles },
      { id: 'All Jobs', label: 'All Jobs', icon: Layers },
      { id: 'Saved Jobs', label: 'Saved Jobs', icon: Heart },
    ],
  },
  {
    caption: 'CAREER MANAGEMENT',
    items: [
      { id: 'Applications', label: 'Applications', icon: BriefcaseBusiness },
      { id: 'Companies', label: 'Companies', icon: Building2 },
      { id: 'Resume Library', label: 'Resume Library', icon: FolderOpen },
      { id: 'Resume studio', label: 'Resume Studio', icon: FileText },
      { id: 'Cover Letters', label: 'Cover Letters', icon: FileText },
    ],
  },
  {
    caption: 'CAREER DEVELOPMENT',
    items: [
      { id: 'Interview Preparation', label: 'Interview Preparation', icon: Users },
      { id: 'Skill Intelligence', label: 'Skill Intelligence', icon: Target },
    ],
  },
  {
    caption: 'TOOLS',
    items: [
      { id: 'AI Agent', label: 'AI Agent', icon: Bot },
      { id: 'Discovery Diagnostics', label: 'Diagnostics', icon: Activity },
      { id: 'Notifications', label: 'Notifications', icon: Bell },
      { id: 'Settings', label: 'Settings', icon: Settings },
    ],
  },
];

const QUICK_TOOLS: {
  group: string;
  items: { id: string; label: string; desc: string; icon: any }[];
}[] = [
  {
    group: 'Intelligence & Sources',
    items: [
      { id: 'AI matches', label: 'Match Explorer', desc: 'Score breakdowns & skill gaps', icon: Target },
      { id: 'Discovery Diagnostics', label: 'Discovery Diagnostics', desc: 'Pipeline funnel & rejection audit', icon: Activity },
      { id: 'Discovery Sources', label: 'Discovery Sources', desc: 'ATS boards, portals & GPU health', icon: Globe },
      { id: 'ATS Optimizer', label: 'ATS Optimizer', desc: 'Saved-job-only keyword guard', icon: ShieldCheck },
    ],
  },
  {
    group: 'Fast Actions',
    items: [
      { id: 'Saved Jobs', label: 'Saved Jobs', desc: 'Gateway to ATS optimization', icon: Heart },
      { id: 'Applications', label: 'Applications', desc: 'Full tracking pipeline', icon: BriefcaseBusiness },
      { id: 'AI Agent', label: 'AI Agent', desc: '28 local tools & memory', icon: Bot },
    ],
  },
];

function sceneForPage(page: string): SceneKind {
  if (page === 'Overview') return 'overview';
  if (page === 'Discover jobs' || page === 'All Jobs') return 'discover';
  if (page === 'Best Matches' || page === 'AI matches') return 'matches';
  if (page === 'Companies' || page === 'Discovery Sources') return 'companies';
  if (page === 'Applications') return 'applications';
  if (page === 'Saved Jobs') return 'saved';
  if (page === 'Resume Library' || page === 'Resume studio' || page === 'ATS Optimizer' || page === 'Cover Letters') return 'resumes';
  if (page === 'Interview Preparation') return 'interview';
  if (page === 'Skill Intelligence') return 'skills';
  if (page === 'AI Agent') return 'agent';
  return 'settings';
}

type Job = { id: number; title: string; company: string; location: string; url: string; source: string; posted: string; description?: string };
type Company = { id: number; name: string; domain: string; official_website: string; logo_url?: string; open_jobs?: number; fresher_jobs?: number; verification: string; ats: string; last_scan: string | null; watchlisted: boolean };
type ScanRun = { id: number; started: string; finished: string | null; status: string; new_jobs: number; jobs_fetched?: number; companies_scanned: number; companies_discovered?: number; errors: any[] };
type Profile = { name: string; email: string; phone: string; summary: string; skills: string[]; education: any[]; experience: any[]; projects: any[]; certifications: any[] };
const blankProfile: Profile = { name: '', email: '', phone: '', summary: '', skills: [], education: [], experience: [], projects: [], certifications: [] };

function getGreeting() {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function Home() {
  const router = useRouter();
  const [active, setActive] = useState('Overview');
  const [greeting, setGreeting] = useState('Welcome back');
  const [collapsed, setCollapsed] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [matches, setMatches] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [scans, setScans] = useState<ScanRun[]>([]);
  const [profile, setProfile] = useState<Profile>(blankProfile);
  const [hardware, setHardware] = useState<any>(null);
  const [unread, setUnread] = useState(0);
  const [jobMode, setJobMode] = useState<'all' | 'technical' | 'non_technical'>('all');
  const [resumes, setResumes] = useState<any[]>([]);
  const [selectedResumeId, setSelectedResumeId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState('');
  const [toast, setToast] = useState('');
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authState, setAuthState] = useState<'checking' | 'unauthenticated' | 'authenticated' | 'offline'>('checking');
  const [loginOpen, setLoginOpen] = useState(false);
  const [onboardingParam, setOnboardingParam] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [dashSummary, setDashSummary] = useState<any>(null);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [overlayTitle, setOverlayTitle] = useState('GLOBAL INTELLIGENCE SCAN');
  const [overlayResult, setOverlayResult] = useState<GlobalScanResult | null>(null);
  const [atsTargetJobId, setAtsTargetJobId] = useState<number | null>(null);
  const [modalJob, setModalJob] = useState<{ id: number; initial?: any } | null>(null);
  const [applyTarget, setApplyTarget] = useState<{ jobId: number; title?: string; company?: string } | null>(null);
  const [jobsEpoch, setJobsEpoch] = useState(0);
  const toolsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (toolsRef.current && !toolsRef.current.contains(e.target as Node)) setToolsOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setToolsOpen(false);
        setMobileOpen(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setToolsOpen((v) => !v);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [active]);

  const refresh = useCallback(async (overrideMode?: string, overrideResumeId?: number | null) => {
    setLoading(true);
    setApiError('');
    try {
      const stRes = await fetch(`${API}/settings`, { credentials: 'include' });
      if (!stRes.ok) throw Error(`settings: ${stRes.status}`);
      const st = await stRes.json();
      const modeVal = overrideMode ?? st.preferences?.job_mode ?? 'all';
      const rlRes = await fetch(`${API}/resumes/library`, { credentials: 'include' });
      if (!rlRes.ok) throw Error(`resumes/library: ${rlRes.status}`);
      const rl = await rlRes.json();
      const rItems = rl.items || [];
      setResumes(rItems);
      const defResume = rItems.find((x: any) => x.is_default) || rItems[0];
      const rid =
        overrideResumeId !== undefined
          ? overrideResumeId
          : st.preferences?.selected_resume_id ?? (defResume ? defResume.id : null);
      setJobMode(modeVal);
      setSelectedResumeId(rid);

      const qs = `?mode=${encodeURIComponent(modeVal)}${rid ? `&resume_id=${rid}` : ''}`;
      const [j, m, a, c, s, p, n, ds, au, hw] = await Promise.all([
        ...[`jobs${qs}&page_size=20&feed=best_matches`, `matches${qs}&min_score=50`, 'applications', 'companies', 'scan-runs', 'profile', 'notifications', 'dashboard/summary', 'auth/status'].map((x) =>
          fetch(`${API}/${x}`, { credentials: 'include' }).then(async (r) => {
            if (!r.ok) throw Error(`${x}: ${r.status}`);
            return r.json();
          })
        ),
        fetch(`${API}/discovery/hardware`, { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      setJobs(j.items || []);
      setMatches(m.items || []);
      setApplications(a.items || []);
      setCompanies(c.items || []);
      setScans(s.items || []);
      setProfile(p.profile || blankProfile);
      setUnread((n.items || []).filter((x: any) => !x.read).length);
      setDashSummary(ds);
      if (au.authenticated && au.user) {
        setAuthUser(au.user);
      } else if (au.authenticated === false) {
        console.warn('[aileron-auth] Session invalidated during workspace refresh');
        setAuthUser(null);
        setAuthState('unauthenticated');
      }
      setHardware(hw);
    } catch (e: any) {
      console.warn('[aileron-auth] Workspace refresh error (preserving session state):', e?.message);
      setApiError(e.message || 'Cannot reach Aileron API at http://127.0.0.1:8000/api.');
    } finally {
      setLoading(false);
    }
  }, []);

  const checkAuthAndLoad = useCallback(async () => {
    setAuthState('checking');
    setApiError('');
    try {
      console.info('[aileron-auth] Checking session status...');
      const r = await fetch(`${API}/auth/status`, { credentials: 'include' });
      if (!r.ok) throw Error(`Auth service returned HTTP ${r.status}`);
      const d = await r.json();
      if (d.authenticated && d.user) {
        console.info('[aileron-auth] Session valid for user id=' + d.user.id);
        setAuthUser(d.user);
        setAuthState('authenticated');
        // Sliding renewal keeps active sessions alive cleanly without losing state
        fetch(`${API}/auth/refresh`, { method: 'POST', credentials: 'include' }).catch(() => {});
        await refresh();
      } else {
        console.info('[aileron-auth] No active session; displaying login screen');
        setAuthUser(null);
        setAuthState('unauthenticated');
        setLoading(false);
      }
    } catch (e: any) {
      console.warn('[aileron-auth] Auth check unreachable:', e?.message);
      setApiError(
        `Cannot reach the Aileron backend at ${API}. Make sure FastAPI is running on port 8000 (${e?.message || 'network error'}).`
      );
      setAuthState('offline');
      setLoading(false);
    }
  }, [refresh]);

  useEffect(() => {
    if (normalizeLoopbackOrigin()) return;
    setGreeting(getGreeting());
    checkAuthAndLoad();
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('page') === 'ats' && sp.get('job')) {
        setAtsTargetJobId(Number(sp.get('job')));
        setActive('ATS Optimizer');
      }
      if (sp.get('onboarding') === '1') {
        setOnboardingParam(true);
      }
    }
  }, [checkAuthAndLoad]);

  const refreshApplicationsOnly = useCallback(async () => {
    try {
      const r = await fetch(`${API}/applications`, { credentials: 'include' });
      if (r.ok) {
        const d = await r.json();
        setApplications(d.items || []);
      }
      setJobsEpoch((n) => n + 1);
    } catch {}
  }, []);

  const appStatusByJob = useMemo(() => {
    const map: Record<number, string> = {};
    for (const a of applications) {
      if (a.job_id) map[a.job_id] = a.status;
    }
    return map;
  }, [applications]);

  const savedCount = useMemo(() => applications.filter((a) => a.status === 'saved').length, [applications]);
  const trackedAppCount = useMemo(() => applications.filter((a) => a.status !== 'saved').length, [applications]);

  async function changeJobMode(nextMode: 'all' | 'technical' | 'non_technical') {
    setJobMode(nextMode);
    try {
      const st = await fetch(`${API}/settings`, { credentials: 'include' }).then((r) => r.json());
      await fetch(`${API}/settings`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferences: { ...(st.preferences || {}), job_mode: nextMode } }),
      });
    } catch {}
    await refresh(nextMode, selectedResumeId);
  }

  async function changeResume(nextRid: number | null) {
    setSelectedResumeId(nextRid);
    try {
      const st = await fetch(`${API}/settings`, { credentials: 'include' }).then((r) => r.json());
      await fetch(`${API}/settings`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferences: { ...(st.preferences || {}), selected_resume_id: nextRid } }),
      });
    } catch {}
    await refresh(jobMode, nextRid);
  }

  async function toggleSaveJob(jobId: number) {
    const current = appStatusByJob[jobId];
    try {
      if (current === 'saved') {
        const r = await fetch(`${API}/applications/by-job/${jobId}`, { method: 'DELETE', credentials: 'include' });
        if (!r.ok) {
          const d = await r.json().catch(() => ({}));
          throw Error(d.detail || 'Could not remove saved job');
        }
        setToast('Removed from Saved Jobs.');
      } else if (current) {
        setToast(`Already tracked under "${current.replaceAll('_', ' ')}".`);
        return;
      } else {
        const r = await fetch(`${API}/applications`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ job_id: jobId, status: 'saved', resume_id: selectedResumeId }),
        });
        const d = await r.json();
        if (!r.ok) throw Error(d.detail || 'Could not save job');
        setToast(`Saved to Saved Jobs${d.resume_name ? ` (${d.resume_name})` : ''}.`);
      }
      await refreshApplicationsOnly();
    } catch (e: any) {
      setToast(e.message || 'Could not update saved status.');
    }
  }

  function requestMarkApplied(jobId: number, meta?: { title?: string; company?: string }) {
    const known = jobs.find((x) => x.id === jobId) || matches.find((x) => x.job_id === jobId);
    setApplyTarget({
      jobId,
      title: meta?.title || known?.title || modalJob?.initial?.title,
      company: meta?.company || known?.company || modalJob?.initial?.company,
    });
  }

  async function confirmMarkApplied(jobId: number, payload: { notes: string; resume_id: number | null }) {
    try {
      const r = await fetch(`${API}/applications`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          job_id: jobId,
          status: 'applied',
          notes: payload.notes,
          resume_id: payload.resume_id ?? selectedResumeId,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || 'Could not mark as applied');
      setToast('Marked as Applied — excluded from discovery and moved to Applications.');
      setModalJob((cur) => (cur?.id === jobId ? null : cur));
      await refresh(jobMode, selectedResumeId);
      setJobsEpoch((n) => n + 1);
    } catch (e: any) {
      setToast(e.message || 'Failed to update application status.');
    }
  }

  function openJobDetail(jobId: number, _initial?: any) {
    router.push(`/jobs/${jobId}`);
  }

  function openOptimizeSaved(jobId: number) {
    setAtsTargetJobId(jobId);
    navigate('ATS Optimizer');
  }

  const strength = useMemo(
    () => Math.round(([profile.name, profile.email, profile.summary, profile.skills?.length, profile.education?.length].filter(Boolean).length / 5) * 100),
    [profile]
  );
  const interviews = applications.filter((x) => x.status === 'interview_scheduled' || x.status === 'interview_completed').length;
  const lastScan = scans[0];
  const activity = useMemo(() => {
    const slice = [...scans].slice(0, 8).reverse();
    const dates = slice.map((s) => new Date(s.started).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
    const hasDuplicates = new Set(dates).size !== dates.length;
    return slice.map((s, idx) => ({
      date: hasDuplicates
        ? `#${s.id} ${new Date(s.started).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })}`
        : dates[idx],
      jobs: s.new_jobs,
      boards: s.companies_scanned,
    }));
  }, [scans]);

  function navigate(page: string) {
    setActive(page);
    setToolsOpen(false);
    setMobileOpen(false);
    if (page === 'Notifications') setUnread(0);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  async function runScan() {
    setBusy(true);
    setOverlayTitle('SCANNING VERIFIED BOARDS');
    setOverlayResult(null);
    setOverlayOpen(true);
    try {
      const r = await fetch(`${API}/scan`, { method: 'POST', credentials: 'include' });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || 'Scan failed');
      setOverlayResult({
        companiesScanned: d.companies_scanned ?? 0,
        fetchedJobs: d.jobs_fetched ?? 0,
        newJobs: d.new_jobs ?? 0,
        updatedJobs: d.updated_jobs ?? 0,
      });
      await refresh();
    } catch (e: any) {
      setOverlayResult({ error: e.message });
    } finally {
      setBusy(false);
    }
  }

  async function runDiscover() {
    setBusy(true);
    setOverlayTitle('GLOBAL INTELLIGENCE SCAN');
    setOverlayResult(null);
    setOverlayOpen(true);
    try {
      const r = await fetch(`${API}/discovery/run`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: 8 }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || 'Discovery failed');
      setOverlayResult({
        companiesDiscovered: d.discovery?.companies_discovered ?? 0,
        companiesVerified: d.discovery?.companies_verified ?? 0,
        companiesScanned: d.ingestion?.companies_scanned ?? 0,
        fetchedJobs: d.ingestion?.jobs_fetched ?? 0,
        newJobs: d.ingestion?.new_jobs ?? 0,
        updatedJobs: d.ingestion?.updated_jobs ?? 0,
      });
      await refresh();
    } catch (e: any) {
      setOverlayResult({ error: e.message });
    } finally {
      setBusy(false);
    }
  }

  const mappedPage = active === 'Best Matches' || active === 'All Jobs' ? 'Discover jobs' : active;
  const initialFeed = active === 'All Jobs' ? 'all' : 'best_matches';
  const companyNames = useMemo(() => companies.map((c) => c.name).filter(Boolean), [companies]);
  const matchMap = useMemo(() => Object.fromEntries(matches.map((m) => [m.job_id, m])), [matches]);
  const logoMap = useMemo(() => Object.fromEntries(companies.map((c) => [c.name.toLowerCase(), c.logo_url])), [companies]);
  const displayTitle = active === 'Resume studio' ? 'Resume Studio' : active === 'Discover jobs' ? 'Discover Jobs' : active;
  const currentScene = sceneForPage(active);

    if (authState === 'checking') {
    return (
      <div className="min-h-screen bg-[#111112] text-[#F4F1ED] grid place-items-center">
        <div className="flex flex-col items-center gap-4">
          <AileronLogo variant="full" />
          <div className="text-xs text-[#858083] animate-pulse">Verifying session…</div>
        </div>
      </div>
    );
  }

  if (authState === 'offline') {
    return (
      <div className="relative min-h-screen bg-[#111112] text-[#F4F1ED] grid place-items-center p-6">
        <BackgroundScene scene="overview" />
        <div
          style={{ backgroundColor: '#19191B' }}
          className="relative z-10 max-w-md w-full rounded-2xl border border-[#E44747]/40 p-7 text-center space-y-4 shadow-2xl"
        >
          <AileronLogo variant="full" className="justify-center" />
          <h1 className="font-display text-xl font-bold text-[#F4F1ED]">Backend Unavailable</h1>
          <p className="text-xs text-[#B9B2AF] leading-relaxed">
            {apiError || `Cannot reach the Aileron API at ${API}.`}
          </p>
          <div className="rounded-xl bg-[#111112] border border-[#393539] p-3 text-left text-[11px] font-mono text-[#B9B2AF] overflow-x-auto">
            backend\.venv-repair\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
          </div>
          <button type="button" onClick={checkAuthAndLoad} className="jp-button primary w-full !min-h-[40px]">
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (authState === 'unauthenticated') {
    return (
      <AuthScreen
        initialMode="login"
        onAuthenticated={async (user, opts) => {
          setAuthUser(user);
          setAuthState('authenticated');
          if (opts?.isNew) {
            setOnboardingDismissed(false);
            setOnboardingParam(true);
          }
          await refresh();
        }}
      />
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen bg-[#111112] text-[#F4F1ED]">
        {/* Persistent Layered Atmospheric Background Scene per Page */}
        <BackgroundScene scene={currentScene} />

        {/* ═══ PERMANENT COLLAPSIBLE LEFT SIDEBAR (Dark Aubergine) ═══ */}
        <aside
          className={`app-sidebar ${collapsed ? 'collapsed' : ''} ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
          aria-label="Primary sidebar navigation"
        >
          <div className={`h-[76px] flex items-center border-b border-[#F4F1ED]/10 shrink-0 ${collapsed ? 'justify-center px-2' : 'justify-between px-4'}`}>
            <button type="button" onClick={() => navigate('Overview')} className="bg-transparent border-0 p-0" title="Aileron Home">
              <AileronLogo variant={collapsed ? 'icon' : 'sidebar'} />
            </button>
            <button type="button" className="studio-icon-btn lg:hidden !h-8 !w-8" onClick={() => setMobileOpen(false)} aria-label="Close sidebar">
              <X size={15} />
            </button>
          </div>

          <div className="sidebar-scroll space-y-4">
            {SIDEBAR_GROUPS.map((group) => (
              <div key={group.caption}>
                {!collapsed ? (
                  <div className="px-3 pb-1.5 text-[9.5px] font-semibold tracking-[0.16em] text-[#858083]">
                    {group.caption}
                  </div>
                ) : (
                  <div className="mx-3 mb-2 border-t border-[#F4F1ED]/10" />
                )}
                <nav className="space-y-0.5" aria-label={group.caption}>
                  {group.items.map(({ id, label, icon: Icon }) => {
                    const isAct = active === id;
    return (
                      <button
                        key={id}
                        type="button"
                        title={collapsed ? label : undefined}
                        aria-current={isAct ? 'page' : undefined}
                        onClick={() => navigate(id)}
                        className={`sidebar-item ${isAct ? 'active' : ''} ${collapsed ? 'justify-center !px-0 !py-2.5' : ''}`}
                      >
                        {isAct && (
                          <motion.span
                            layoutId="aileron-warm-sidebar-pill"
                            transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                            className="absolute inset-0 rounded-[10px] bg-gradient-to-r from-[#E44747]/20 to-[#F06B68]/8 border border-[#E44747]/40"
                          />
                        )}
                        {isAct && !collapsed && (
                          <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-[#E44747]" />
                        )}
                        <Icon
                          size={16}
                          strokeWidth={isAct ? 2.2 : 1.75}
                          className={`relative z-10 shrink-0 ${isAct ? 'text-[#E44747]' : 'text-[#858083]'}`}
                        />
                        {!collapsed && <span className="relative z-10 truncate">{label}</span>}
                        {!collapsed && id === 'Saved Jobs' && savedCount > 0 && (
                          <span className="relative z-10 ml-auto font-num rounded-full bg-[#E44747]/22 border border-[#E44747]/40 px-1.5 py-0.5 text-[9.5px] font-bold text-[#F4F1ED]">
                            {savedCount}
                          </span>
                        )}
                        {!collapsed && id === 'Notifications' && unread > 0 && (
                          <span className="relative z-10 ml-auto font-num rounded-full bg-[#E44747] px-1.5 py-0.5 text-[9.5px] font-bold text-[#111112]">
                            {unread > 99 ? '99+' : unread}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>
            ))}
          </div>

          <div className="border-t border-[#F4F1ED]/10 p-3 space-y-2 shrink-0 bg-[#111112]/65">
            {!collapsed && (
              <div className="flex items-center gap-2.5 px-1.5 py-1">
                <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-[#E44747] to-[#E44747] text-[#111112] grid place-items-center text-[11px] font-extrabold shrink-0">
                  {(authUser?.name || profile.name || 'SA')
                    .split(' ')
                    .map((s) => s[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[11.5px] font-semibold text-[#F4F1ED] truncate">
                    {authUser?.name || profile.name || 'Local Workspace'}
                  </div>
                  <div className="text-[10px] text-[#858083] truncate">
                    {authUser?.email || profile.email || 'Aileron Member'}
                  </div>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden lg:flex w-full items-center justify-center gap-2 h-8 rounded-lg border border-[#F4F1ED]/10 bg-[#252426] text-[11px] font-medium text-[#B9B2AF] hover:text-[#F4F1ED] hover:border-[#E44747]/55 transition"
            >
              {collapsed ? <PanelLeftOpen size={14} /> : <><PanelLeftClose size={14} /> <span>Collapse</span></>}
            </button>
          </div>
        </aside>

        {/* Mobile Drawer Backdrop */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-50 bg-[#080809]/75 backdrop-blur-sm lg:hidden"
              aria-hidden="true"
            />
          )}
        </AnimatePresence>

        {/* ═══ FLOATING WARM TOP COMMAND BAR ═══ */}
        <div className={`studio-nav-wrap ${collapsed ? 'sidebar-collapsed' : ''}`}>
          <nav className="studio-nav" aria-label="Aileron top bar">
            <button type="button" className="studio-icon-btn lg:hidden" aria-label="Open navigation menu" onClick={() => setMobileOpen(true)}>
              <Menu size={16} />
            </button>
            <button type="button" className="lg:hidden bg-transparent border-0 p-0" onClick={() => navigate('Overview')}>
              <AileronLogo variant="topbar" />
            </button>

            <div className="hidden lg:flex items-center gap-2 text-xs pl-1 shrink-0">
              <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#858083]">Aileron</span>
              <span className="text-[#F4F1ED]/20">/</span>
              <span className="font-semibold text-[#F4F1ED] truncate max-w-[150px]">{displayTitle}</span>
            </div>

            <form
              className="hidden md:flex items-center relative flex-1 max-w-[300px] mx-auto"
              onSubmit={(e) => {
                e.preventDefault();
                navigate('Discover jobs');
              }}
            >
              <Search size={13} className="absolute left-3.5 text-[#858083] pointer-events-none" />
              <input
                aria-label="Search roles, companies, or skills"
                className="w-full h-8 rounded-full bg-[#F4F1ED]/[0.05] border border-[#F4F1ED]/10 pl-9 pr-4 text-[11.5px] text-[#F4F1ED] placeholder:text-[#858083] outline-none focus:border-[#E44747] transition"
                placeholder="Search roles, skills…"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
              />
            </form>

            <div className="flex items-center gap-2 ml-auto lg:ml-0">
              <button
                type="button"
                onClick={() => navigate('Applications')}
                className={`hidden sm:inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-[11.5px] font-semibold transition whitespace-nowrap ${
                  active === 'Applications'
                    ? 'border-[#E44747]/70 bg-[#E44747]/20 text-[#F4F1ED]'
                    : 'border-[#F4F1ED]/12 bg-[#F4F1ED]/[0.04] text-[#B9B2AF] hover:border-[#E44747]/50 hover:text-[#F4F1ED]'
                }`}
                title="Track Applications"
              >
                <BriefcaseBusiness size={13} />
                <span className="hidden xl:inline">Applications</span>
                <span className="font-num rounded-full bg-[#F4F1ED]/10 px-1.5 text-[10px] font-bold text-[#F4F1ED]">
                  {trackedAppCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigate('Saved Jobs')}
                title="Saved Jobs"
                aria-label={`Saved Jobs (${savedCount})`}
                className={`group studio-icon-btn !w-auto !px-2.5 gap-1.5 flex items-center ${
                  active === 'Saved Jobs' ? '!border-[#E44747]/70 !bg-[#E44747]/20 !text-[#F4F1ED]' : ''
                }`}
              >
                <Heart
                  size={14}
                  className={`transition-transform duration-200 group-hover:scale-110 ${
                    savedCount > 0 || active === 'Saved Jobs' ? 'fill-[#E44747] text-[#E44747]' : 'text-[#B9B2AF]'
                  }`}
                />
                {savedCount > 0 && <span className="font-num text-[10.5px] font-bold text-[#F4F1ED] pr-0.5">{savedCount}</span>}
              </button>

              <div className="relative hidden md:block" ref={toolsRef}>
                <button
                  type="button"
                  onClick={() => setToolsOpen((v) => !v)}
                  className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-full border text-[11.5px] font-semibold transition ${
                    ['ATS Optimizer', 'Discovery Sources', 'AI matches'].includes(active)
                      ? 'border-[#F06B68]/60 bg-[#F06B68]/15 text-[#F06B68]'
                      : 'border-[#F4F1ED]/12 bg-[#F4F1ED]/[0.04] text-[#B9B2AF] hover:text-[#F4F1ED]'
                  }`}
                  aria-expanded={toolsOpen}
                >
                  <span>Tools</span>
                  <ChevronDown size={12} className={`transition ${toolsOpen ? 'rotate-180' : ''}`} />
                </button>
                <AnimatePresence>
                  {toolsOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 10, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.97 }}
                      transition={{ duration: 0.16 }}
                      className="fixed right-6 top-[74px] w-[min(560px,calc(100vw-36px))] rounded-2xl border border-[#F4F1ED]/18 bg-[#19191B]/96 backdrop-blur-2xl p-5 shadow-2xl text-[#F4F1ED] z-[70]"
                    >
                      <div className="flex items-center justify-between border-b border-[#F4F1ED]/10 pb-3 mb-4">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#F06B68]">
                          Quick Tools &amp; Intelligence
                        </span>
                        <button type="button" onClick={() => setToolsOpen(false)} className="studio-icon-btn !w-7 !h-7" aria-label="Close tools">
                          <X size={13} />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {QUICK_TOOLS.map((grp) => (
                          <div key={grp.group} className="space-y-1.5">
                            <div className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#858083] px-2">
                              {grp.group}
                            </div>
                            {grp.items.map(({ id, label, desc, icon: Icon }) => (
                              <button
                                key={id}
                                type="button"
                                onClick={() => navigate(id)}
                                className="w-full flex items-start gap-2.5 rounded-xl p-2 text-left hover:bg-[#F4F1ED]/5 transition"
                              >
                                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#302D30] text-[#E44747]">
                                  <Icon size={13} />
                                </span>
                                <span className="min-w-0">
                                  <span className="block text-xs font-semibold text-[#F4F1ED]">{label}</span>
                                  <span className="block text-[10.5px] text-[#858083] truncate mt-0.5">{desc}</span>
                                </span>
                              </button>
                            ))}
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <button
                type="button"
                className="studio-icon-btn"
                aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
                onClick={() => navigate('Notifications')}
              >
                <Bell size={14} />
                {unread > 0 && <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#E44747] ring-2 ring-[#19191B]" />}
              </button>

              <div className="flex items-center">
                <AccountButton
                  user={authUser}
                  dark
                  onOpen={() => setLoginOpen(true)}
                  onLogout={async () => {
                    await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => {});
                    setAuthUser(null);
                    setAuthState('unauthenticated');
                    setToast('Logged out.');
                  }}
                />
              </div>

              <button type="button" disabled={busy} onClick={runDiscover} className="studio-cta-lime hidden sm:inline-flex">
                <Radar size={13} /> Global Scan
              </button>
            </div>
          </nav>
        </div>

        {/* ═══ MAIN CONTENT AREA ═══ */}
        <div className={`app-main ${collapsed ? 'sidebar-collapsed' : ''}`}>
          <AnimatePresence mode="wait">
            <PageTransition pageKey={active}>
              {active === 'Overview' ? (
                <EditorialOverview
                  jobs={jobs}
                  matches={matches}
                  applications={applications}
                  companies={companies}
                  scans={scans}
                  activity={activity}
                  strength={strength}
                  interviews={interviews}
                  lastScan={lastScan}
                  hardware={hardware}
                  loading={loading}
                  busy={busy}
                  error={apiError}
                  jobMode={jobMode}
                  onModeChange={changeJobMode}
                  resumes={resumes}
                  selectedResumeId={selectedResumeId}
                  onResumeChange={changeResume}
                  appStatusByJob={appStatusByJob}
                  onScan={runScan}
                  onDiscover={runDiscover}
                  onToggleSave={toggleSaveJob}
                  onMarkApplied={requestMarkApplied}
                  onOpenJob={openJobDetail}
                  onNavigate={navigate}
                  dashSummary={dashSummary}
                  greeting={greeting}
                  profileName={authUser?.name || profile.name}
                  profileSkills={profile.skills}
                  showOnboarding={!onboardingDismissed && Boolean(onboardingParam || (authUser && !authUser.onboarding_completed))}
                  onDismissOnboarding={() => {
                    setOnboardingDismissed(true);
                    setOnboardingParam(false);
                    setAuthUser((prev) => (prev ? { ...prev, onboarding_completed: true } : prev));
                    if (typeof window !== 'undefined') {
                      const url = new URL(window.location.href);
                      if (url.searchParams.has('onboarding')) {
                        url.searchParams.delete('onboarding');
                        window.history.replaceState({}, '', url.pathname + url.search);
                      }
                    }
                  }}
                />
              ) : (
                <FeaturePage
                  name={mappedPage}
                  initialQuery={globalSearch}
                  initialFeed={initialFeed}
                  initialAtsJobId={atsTargetJobId}
                  jobMode={jobMode}
                  onModeChange={changeJobMode}
                  resumes={resumes}
                  selectedResumeId={selectedResumeId}
                  onResumeChange={changeResume}
                  applications={applications}
                  companies={companies}
                  appStatusByJob={appStatusByJob}
                  onToggleSave={toggleSaveJob}
                  onMarkApplied={requestMarkApplied}
                  onOpenJob={openJobDetail}
                  onOptimizeSaved={openOptimizeSaved}
                  onRefreshApps={async () => {
                    await refresh(jobMode, selectedResumeId);
                    setJobsEpoch((n) => n + 1);
                  }}
                  jobsEpoch={jobsEpoch}
                  onToast={setToast}
                  onNavigate={navigate}
                />
              )}
            </PageTransition>
          </AnimatePresence>
        </div>

        <JobDetailModal
          jobId={modalJob?.id ?? null}
          initialJob={modalJob?.initial}
          match={modalJob ? matchMap[modalJob.id] : null}
          logoUrl={modalJob?.initial?.company ? logoMap[modalJob.initial.company.toLowerCase()] : undefined}
          applicationStatus={modalJob ? appStatusByJob[modalJob.id] || null : null}
          onClose={() => setModalJob(null)}
          onToggleSave={toggleSaveJob}
          onMarkApplied={requestMarkApplied}
          onTrackApplications={() => navigate('Applications')}
          onOptimizeSaved={openOptimizeSaved}
        />

        <MarkAppliedModal
          target={applyTarget}
          resumes={resumes}
          defaultResumeId={selectedResumeId}
          onClose={() => setApplyTarget(null)}
          onConfirm={confirmMarkApplied}
        />

        <AnimatePresence>
          {toast && (
            <motion.button
              type="button"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 14 }}
              className="toast"
              onClick={() => setToast('')}
              aria-live="polite"
            >
              {toast}
              <X size={13} className="inline ml-3 opacity-60" />
            </motion.button>
          )}
        </AnimatePresence>

        {loginOpen && (
          <LoginModal onClose={() => setLoginOpen(false)} onAuthChange={(u) => setAuthUser(u)} />
        )}

        <GlobalScanOverlay
          open={overlayOpen}
          title={overlayTitle}
          liveCompanies={companyNames}
          result={overlayResult}
          onClose={() => setOverlayOpen(false)}
          onViewResults={() => {
            setOverlayOpen(false);
            navigate('Discover jobs');
          }}
        />
      </div>
    </MotionConfig>
  );
}

function MatchRing({ score }: { score: number }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, score));
  const offset = c - (pct / 100) * c;
    return (
    <div className="relative h-11 w-11 shrink-0 grid place-items-center">
      <svg className="h-11 w-11 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="22" cy="22" r={r} fill="none" stroke="rgba(244,241,237,0.12)" strokeWidth="3.2" />
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke={pct >= 75 ? '#E44747' : '#F06B68'}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="absolute font-num text-[11px] font-bold text-[#F4F1ED]">{pct}</span>
    </div>
  );
}

function ReadinessRing({ pct }: { pct: number }) {
  const r = 28;
  const c = 2 * Math.PI * r;
  const offset = c - (Math.max(0, Math.min(100, pct)) / 100) * c;
    return (
    <div className="relative h-[68px] w-[68px] shrink-0 grid place-items-center">
      <svg className="h-[68px] w-[68px] -rotate-90" viewBox="0 0 68 68" aria-hidden="true">
        <circle cx="34" cy="34" r={r} fill="none" stroke="rgba(244,241,237,0.14)" strokeWidth="5.5" />
        <circle
          cx="34"
          cy="34"
          r={r}
          fill="none"
          stroke="url(#aileronWarmRing)"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
        <defs>
          <linearGradient id="aileronWarmRing" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E44747" />
            <stop offset="100%" stopColor="#F06B68" />
          </linearGradient>
        </defs>
      </svg>
      <span className="absolute font-num text-sm font-bold text-[#F4F1ED]">{pct}%</span>
    </div>
  );
}

function EditorialOverview({
  jobs,
  matches,
  applications,
  companies,
  scans,
  activity,
  strength,
  interviews,
  lastScan,
  hardware,
  loading,
  busy,
  error,
  jobMode,
  onModeChange,
  resumes,
  selectedResumeId,
  onResumeChange,
  appStatusByJob,
  onScan,
  onDiscover,
  onToggleSave,
  onMarkApplied,
  onOpenJob,
  onNavigate,
  dashSummary,
  greeting = 'Welcome back',
  profileName,
  profileSkills,
  showOnboarding = false,
  onDismissOnboarding,
}: {
  jobs: Job[];
  matches: any[];
  applications: any[];
  companies: Company[];
  scans: ScanRun[];
  activity: any[];
  strength: number;
  interviews: number;
  lastScan?: ScanRun;
  hardware?: any;
  loading: boolean;
  busy: boolean;
  error: string;
  jobMode: 'all' | 'technical' | 'non_technical';
  onModeChange: (m: 'all' | 'technical' | 'non_technical') => void;
  resumes: any[];
  selectedResumeId: number | null;
  onResumeChange: (id: number | null) => void;
  appStatusByJob: Record<number, string>;
  onScan: () => void;
  onDiscover: () => void;
  onToggleSave: (jobId: number) => void;
  onMarkApplied: (jobId: number, meta?: { title?: string; company?: string }) => void;
  onOpenJob: (jobId: number, initial?: any) => void;
  onNavigate: (x: string) => void;
  dashSummary?: any;
  greeting?: string;
  profileName?: string;
  profileSkills?: string[];
  showOnboarding?: boolean;
  onDismissOnboarding?: () => void;
}) {
  const firstName = (profileName || '').split(' ')[0];
  const stats = dashSummary?.stats;
  const totalOpen = stats?.total_jobs ?? jobs.length;
  const fresherCount = stats?.fresher_friendly_jobs ?? 0;
  const newToday = stats?.new_jobs_today ?? 0;
  const submitted = applications.filter((a) => !['saved', 'ready_to_apply'].includes(a.status)).length;
  const savedOnlyCount = applications.filter((a) => a.status === 'saved').length;
  const assessmentsCount = applications.filter((a) => a.status === 'assessment').length;
  const offersCount = applications.filter((a) => a.status === 'offer').length;
  const rejectionsCount = applications.filter((a) => a.status === 'rejected').length;

  const bestMatchesList = useMemo(
    () => matches.filter((m) => m.is_fresher_friendly || m.feed_bucket === 'best_matches').slice(0, 6),
    [matches]
  );
  const strongMatchCount = useMemo(() => matches.filter((m) => (m.score ?? 0) >= 60).length, [matches]);
  const logoMap = useMemo(() => Object.fromEntries(companies.map((c) => [c.name.toLowerCase(), c.logo_url])), [companies]);

  const tickerItems = useMemo(() => {
    const base = companies.slice(0, 16).map((c) => `${c.name.toUpperCase()} · ${c.ats.toUpperCase()}`);
    return base.length ? [...base, ...base] : ['MONITORING VERIFIED BOARDS', 'MONITORING VERIFIED BOARDS'];
  }, [companies]);

  const pipelineRows = [
    { label: 'Applied', count: submitted, color: '#E44747' },
    { label: 'Assessments', count: assessmentsCount, color: '#F06B68' },
    { label: 'Interviews', count: interviews, color: '#858083' },
    { label: 'Offers', count: offersCount, color: '#F4F1ED' },
    { label: 'Rejections', count: rejectionsCount, color: '#E44747' },
  ];

  const recentFeed = useMemo(() => {
    const items: { id: string; title: string; sub: string; ts: number; dot: string }[] = [];
    for (const r of scans.slice(0, 3)) {
      items.push({
        id: `scan-${r.id}`,
        title: `Scan #${r.id} indexed ${r.new_jobs} new roles`,
        sub: `${r.companies_scanned} verified boards · ${r.status}`,
        ts: new Date(r.started).getTime(),
        dot: '#F06B68',
      });
    }
    for (const a of applications.slice(0, 4)) {
      items.push({
        id: `app-${a.id}`,
        title: `${a.status === 'saved' ? 'Saved' : a.status.replaceAll('_', ' ')}: ${a.job}`,
        sub: a.company || 'Company',
        ts: new Date(a.updated || a.created).getTime(),
        dot: a.status === 'saved' ? '#E44747' : '#E44747',
      });
    }
    return items.sort((x, y) => y.ts - x.ts).slice(0, 5);
  }, [scans, applications]);

    return (
    <main className="min-h-[calc(100vh-76px)]">
      <div className="container-studio py-4 pb-12 space-y-5">
        {/* ─── EDITORIAL HERO OVER DOTTED WORLD MAP ─── */}
        <section className="flex flex-wrap items-end justify-between gap-4 pt-2 pb-1">
          <div className="min-w-0 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#252426]/80 border border-[#F4F1ED]/12 px-3 py-1 text-[10.5px] font-medium text-[#B9B2AF] mb-2">
              <span className={`h-1.5 w-1.5 rounded-full ${lastScan ? 'bg-[#F06B68]' : 'bg-[#858083]'}`} />
              {loading ? 'Synchronizing boards…' : `${stats?.companies_scanned ?? 0}/${stats?.companies_discovered ?? companies.length} official boards verified`}
            </div>
            <h1 className="font-display text-[28px] sm:text-[36px] font-bold tracking-tight text-[#F4F1ED] leading-[1.06]">
              <ClipReveal>
                {greeting}{firstName ? `, ${firstName}` : ''} —{' '}
                <span className="text-[#E44747]">chart your next role.</span>
              </ClipReveal>
            </h1>
            <p className="text-[13px] text-[#B9B2AF] mt-1.5">
              Fresher-first opportunities straight from official company pages across Bengaluru, Karnataka, and India-eligible remote corridors.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => onNavigate('Saved Jobs')} className="jp-button secondary !min-h-[36px] !px-3.5">
              <Heart size={13} className={savedOnlyCount > 0 ? 'fill-[#E44747] text-[#E44747]' : ''} />
              Saved <span className="font-num opacity-85">({savedOnlyCount})</span>
            </button>
            <button type="button" disabled={busy} onClick={onScan} className="jp-button secondary !min-h-[36px] !px-3.5">
              <Activity size={13} /> Scan
            </button>
            <button type="button" onClick={() => onNavigate('Discover jobs')} className="jp-button primary !min-h-[36px] !px-5">
              <Compass size={14} /> Discover Jobs <ArrowRight size={13} />
            </button>
          </div>
        </section>

        {/* Subtle Autopilot-inspired Editorial Company Ticker */}
        <div className="overflow-hidden border-y border-[#F4F1ED]/10 bg-[#19191B]/50 backdrop-blur-sm py-2 rounded-lg">
          <div className="marquee-track">
            {tickerItems.map((label, i) => (
              <span key={`${label}-${i}`} className="font-mono-label text-[10px] tracking-[0.18em] text-[#B9B2AF] whitespace-nowrap flex items-center gap-4">
                <span>{label}</span>
                <span className="h-1 w-1 rounded-full bg-[#E44747]/70" />
              </span>
            ))}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-[#E44747]/45 bg-[#E44747]/12 px-4 py-2.5 text-xs text-[#F4F1ED]">
            {error}
          </div>
        )}

        {showOnboarding && onDismissOnboarding && (
          <OnboardingBanner
            userName={profileName}
            onNavigate={onNavigate}
            onDismiss={onDismissOnboarding}
          />
        )}

        {/* ─── ASYMMETRIC CONTRAST METRICS (Warm Ivory Feature Block + Plum Tiles!) ─── */}
        <MotionSection>
          <section className="grid grid-cols-2 lg:grid-cols-12 gap-3.5">
            {/* High-Contrast Warm Ivory Editorial Feature Metric */}
            <div className="col-span-2 lg:col-span-4 rounded-2xl bg-[#F4F1ED] text-[#111112] p-5 flex items-center justify-between gap-3 shadow-[0_18px_40px_-20px_rgba(228,71,71,0.35)]">
              <div className="min-w-0">
                <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#5A5456]">
                  Relevant Fresher Jobs
                </div>
                <div className="text-[40px] font-extrabold leading-none mt-2 text-[#111112]">
                  {loading ? '—' : <AnimatedNumber value={fresherCount} />}
                </div>
                <div className="text-[11.5px] text-[#464143] mt-2 font-medium">
                  {totalOpen.toLocaleString()} active · BLR {stats?.bengaluru_jobs ?? 0} · Remote {stats?.remote_india_eligible ?? 0}
                </div>
              </div>
              <div className="w-[100px] h-[58px] shrink-0 hidden sm:block">
                {activity.length > 1 && (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={activity} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="ivorySpark" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#E44747" stopOpacity={0.5} />
                          <stop offset="100%" stopColor="#E44747" stopOpacity={0.04} />
                        </linearGradient>
                      </defs>
                      <Area type="monotone" dataKey="jobs" stroke="#9E262D" strokeWidth={2.2} fill="url(#ivorySpark)" isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {[
              { label: 'New Discoveries', value: newToday, prefix: '+', sub: 'Latest 24h cycle', bar: '#E44747', go: 'All Jobs' },
              { label: 'Best Matches', value: strongMatchCount, prefix: '', sub: 'Score ≥ 60% fit', bar: '#F06B68', go: 'Best Matches' },
              { label: 'Applied Jobs', value: submitted, prefix: '', sub: `${savedOnlyCount} saved`, bar: '#E44747', go: 'Applications' },
              { label: 'Interviews', value: interviews, prefix: '', sub: `${offersCount} offers`, bar: '#858083', go: 'Applications' },
            ].map((k) => (
              <button
                key={k.label}
                type="button"
                onClick={() => onNavigate(k.go)}
                className="lg:col-span-2 group text-left rounded-2xl bg-[#252426]/75 backdrop-blur-md border border-[#F4F1ED]/10 p-4 hover:border-[#E44747]/55 hover:bg-[#302D30]/85 transition flex flex-col justify-between min-w-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#B9B2AF] truncate">{k.label}</span>
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ background: k.bar }} />
                </div>
                <div className="mt-2.5">
                  <div className="text-[28px] font-bold text-[#F4F1ED] leading-none truncate">
                    {loading ? '—' : <AnimatedNumber value={k.value} prefix={k.prefix} />}
                  </div>
                  <div className="text-[11px] text-[#858083] mt-1.5 truncate">{k.sub}</div>
                </div>
              </button>
            ))}
          </section>
        </MotionSection>

        {/* Compact Track / Resume Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[#19191B]/78 backdrop-blur-md border border-[#F4F1ED]/10 rounded-2xl px-4 py-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#858083] px-1">Track:</span>
            {([
              ['technical', 'Technical'],
              ['non_technical', 'Non-Technical'],
              ['all', 'All Tracks'],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => onModeChange(val)}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  jobMode === val ? 'bg-[#E44747] text-[#F4F1ED]' : 'text-[#B9B2AF] hover:bg-[#F4F1ED]/5 hover:text-[#F4F1ED]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#858083]">Resume:</span>
            <select
              aria-label="Select active resume"
              className="filter-select !py-1 min-w-[180px]"
              value={selectedResumeId ?? ''}
              onChange={(e) => onResumeChange(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">Default profile ({profileName || 'Local'})</option>
              {resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.category}){r.is_default ? ' ★' : ''}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => onNavigate('ATS Optimizer')} className="jp-link text-[11.5px]">
              <ShieldCheck size={12} /> Saved ATS Optimizer
            </button>
          </div>
        </div>

        <SectionDivider index="01" label="Best Matches & Tracking" />

        {/* ─── PRIMARY 2-COLUMN EDITORIAL GRID ─── */}
        <MotionSection delay={0.05}>
          <section className="grid grid-cols-1 xl:grid-cols-[1.58fr_1fr] gap-4 items-start">
            <div className="jp-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
                <div>
                  <h2 className="font-display text-[17px] font-bold text-[#F4F1ED]">Best matching opportunities</h2>
                  <p className="text-[11.5px] text-[#B9B2AF]">
                    Click any card to read the full job description inside Aileron · heart saves for ATS optimization
                  </p>
                </div>
                <button type="button" onClick={() => onNavigate('Best Matches')} className="jp-link">
                  View all <ArrowRight size={13} />
                </button>
              </div>

              {loading ? (
                <div className="space-y-2.5">
                  {[1, 2, 3, 4].map((k) => <div key={k} className="h-[74px] rounded-xl bg-[#302D30]/60 animate-pulse" />)}
                </div>
              ) : bestMatchesList.length ? (
                <div className="divide-y divide-[#F4F1ED]/[0.07]">
                  {bestMatchesList.map((m: any, idx: number) => {
                    const status = appStatusByJob[m.job_id];
                    const isSaved = Boolean(status);
    return (
                      <motion.article
                        key={m.job_id}
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: idx * 0.035 }}
                        onClick={() =>
                          onOpenJob(m.job_id, {
                            id: m.job_id,
                            title: m.title,
                            company: m.company,
                            location: m.location,
                            url: m.url,
                            apply_url: m.apply_url,
                            fresher_category: m.fresher_category,
                            workplace_type: m.workplace_type,
                            match_score: m.score,
                          })
                        }
                        className="group cursor-pointer py-3 first:pt-1 last:pb-1 flex items-center gap-3.5 hover:bg-[#F4F1ED]/[0.035] px-2.5 -mx-2.5 rounded-xl transition"
                      >
                        <CompanyAvatar name={m.company} logoUrl={logoMap[m.company?.toLowerCase()]} size={40} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[13.5px] font-semibold text-[#F4F1ED] group-hover:text-[#E44747] transition truncate">
                              {m.title}
                            </span>
                            <span className="hidden sm:inline-block shrink-0 rounded-full bg-[#F06B68]/14 border border-[#F06B68]/30 px-2 py-0.5 text-[9.5px] font-semibold uppercase text-[#F4B0AE]">
                              {formatFresherLabel(m.fresher_category)}
                            </span>
                          </div>
                          <div className="text-[11.5px] text-[#B9B2AF] truncate mt-0.5">
                            <strong className="font-medium text-[#F4F1ED]/90">{m.company}</strong> · {m.location || 'Location unspecified'}
                            {m.workplace_type ? ` · ${m.workplace_type}` : ''}
                          </div>
                          {(m.matched_skills || []).length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {(m.matched_skills || []).slice(0, 4).map((s: string) => (
                                <span key={s} className="rounded-md bg-[#F4F1ED]/[0.05] border border-[#F4F1ED]/[0.09] px-1.5 py-0.5 text-[9.5px] font-medium text-[#B9B2AF]">
                                  {s}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenJob(m.job_id);
                            }}
                            className="hidden sm:inline-flex items-center rounded-full bg-[#E44747] hover:bg-[#C93636] px-3 py-1 text-[10.5px] font-bold text-[#F4F1ED] transition whitespace-nowrap"
                          >
                            View Job
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMarkApplied(m.job_id, { title: m.title, company: m.company });
                            }}
                            title="Mark as Applied"
                            className="hidden xl:inline-flex items-center rounded-full border border-[#F4F1ED]/14 bg-[#F4F1ED]/[0.04] hover:border-[#E44747]/60 hover:text-[#F06B68] px-2.5 py-1 text-[10px] font-semibold text-[#B9B2AF] transition whitespace-nowrap"
                          >
                            Mark as Applied
                          </button>
                          <MatchRing score={m.score ?? 0} />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleSave(m.job_id);
                            }}
                            title={isSaved ? 'Saved — click to remove' : 'Save job'}
                            aria-label={isSaved ? 'Unsave job' : 'Save job'}
                            className={`h-9 w-9 rounded-full border grid place-items-center transition ${
                              isSaved
                                ? 'bg-[#E44747]/20 border-[#E44747]/55 text-[#E44747]'
                                : 'bg-[#F4F1ED]/[0.04] border-[#F4F1ED]/12 text-[#B9B2AF] hover:border-[#E44747] hover:text-[#E44747]'
                            }`}
                          >
                            <Heart size={14} className={isSaved ? 'fill-current' : ''} />
                          </button>
                        </div>
                      </motion.article>
                    );
                  })}
                </div>
              ) : (
                <div className="py-12 text-center space-y-2.5">
                  <Sparkles className="mx-auto text-[#E44747]" size={22} />
                  <div className="text-sm font-semibold text-[#F4F1ED]">No matches computed yet</div>
                  <p className="text-xs text-[#B9B2AF]">Launch Global Scan or upload a targeted resume to rank verified roles.</p>
                  <button type="button" onClick={onDiscover} className="jp-button primary mt-1">
                    Launch Global Scan
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-4">
              <div className="jp-card p-5">
                <div className="flex items-center justify-between gap-2 mb-3.5">
                  <div>
                    <h2 className="font-display text-[16px] font-bold text-[#F4F1ED]">Application tracking</h2>
                    <p className="text-[11px] text-[#B9B2AF]">Status breakdown across saved &amp; applied roles</p>
                  </div>
                  <button type="button" onClick={() => onNavigate('Applications')} className="jp-link text-[11.5px] whitespace-nowrap shrink-0">
                    Open Board <ArrowRight size={12} />
                  </button>
                </div>
                <div className="space-y-2.5">
                  {pipelineRows.map((row) => {
                    const maxVal = Math.max(1, ...pipelineRows.map((x) => x.count));
    return (
                      <button key={row.label} type="button" onClick={() => onNavigate('Applications')} className="w-full text-left group">
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-[#B9B2AF] group-hover:text-[#F4F1ED] transition">{row.label}</span>
                          <span className="font-num font-semibold text-[#F4F1ED]">{row.count}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#F4F1ED]/[0.08] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${row.count > 0 ? Math.max(8, Math.round((row.count / maxVal) * 100)) : 2}%`,
                              background: row.color,
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="jp-card p-5">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="font-display text-[16px] font-bold text-[#F4F1ED]">Discovery velocity</h2>
                    <p className="text-[11px] text-[#B9B2AF]">New listings indexed per scan run</p>
                  </div>
                  <StatusBadge status={lastScan ? lastScan.status : 'idle'} />
                </div>
                {activity.length ? (
                  <div className="h-[168px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={activity} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
                        <defs>
                          <linearGradient id="aileronWarmArea" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#E44747" stopOpacity={0.42} />
                            <stop offset="95%" stopColor="#F06B68" stopOpacity={0.03} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="rgba(244,241,237,0.07)" strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="date" tick={{ fontSize: 9.5, fill: '#858083' }} axisLine={false} tickLine={false} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 9.5, fill: '#858083' }} axisLine={false} tickLine={false} />
                        <Tooltip
                          contentStyle={{
                            background: '#19191B',
                            border: '1px solid rgba(244,241,237,0.18)',
                            borderRadius: 10,
                            color: '#F4F1ED',
                            fontSize: 11.5,
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="jobs"
                          name="New listings"
                          stroke="#E44747"
                          strokeWidth={2.2}
                          fill="url(#aileronWarmArea)"
                          activeDot={{ r: 4, fill: '#F06B68', stroke: '#19191B', strokeWidth: 2 }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="h-[168px] grid place-items-center text-xs text-[#858083]">
                    Run your first scan to populate discovery velocity.
                  </div>
                )}
              </div>
            </div>
          </section>
        </MotionSection>

        <SectionDivider index="02" label="Activity & Career Progress" />

        <MotionSection delay={0.08}>
          <section className="grid grid-cols-1 lg:grid-cols-[1.25fr_0.75fr] gap-4">
            <div className="jp-card p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="font-display text-[15.5px] font-bold text-[#F4F1ED]">Recent activity</h2>
                  <p className="text-[11px] text-[#B9B2AF]">Live job discoveries, saved roles &amp; application updates</p>
                </div>
                <button type="button" onClick={() => onNavigate('Notifications')} className="jp-link text-[11px]">
                  Feed <ArrowRight size={12} />
                </button>
              </div>
              <div className="divide-y divide-[#F4F1ED]/[0.07]">
                {recentFeed.map((ev) => (
                  <div key={ev.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-2 w-2 rounded-full shrink-0" style={{ background: ev.dot }} />
                      <div className="min-w-0">
                        <div className="text-[#F4F1ED] font-medium truncate">{ev.title}</div>
                        <div className="text-[11px] text-[#858083] truncate">{ev.sub}</div>
                      </div>
                    </div>
                    <span className="text-[10.5px] text-[#858083] whitespace-nowrap font-num">
                      {new Date(ev.ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </span>
                  </div>
                ))}
                {!recentFeed.length && <p className="text-xs text-[#858083] py-4">No activity recorded yet.</p>}
              </div>
            </div>

            <div className="rounded-2xl bg-[#19191B]/90 border border-[#F06B68]/22 p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <ReadinessRing pct={strength} />
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#F06B68]">
                    Career Progress
                  </div>
                  <div className="font-display text-base font-bold text-[#F4F1ED] mt-0.5">
                    {resumes.length} library {resumes.length === 1 ? 'resume' : 'resumes'}
                  </div>
                  <div className="text-[11.5px] text-[#B9B2AF] mt-0.5">
                    <span className="font-num font-semibold text-[#F4F1ED]">{(profileSkills || []).length}</span> verified skills in profile
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-[#111112]/80 border border-[#F4F1ED]/10 p-3 flex items-center gap-2.5 text-[11px]">
                <Cpu size={15} className="text-[#E44747] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[#F4F1ED] font-semibold truncate">
                    {hardware?.ollama?.selected_model ? `Ollama · ${hardware.ollama.selected_model}` : 'Local-Only AI Ready'}
                  </div>
                  <div className="text-[10px] text-[#858083] truncate">
                    {hardware?.hardware?.mode ? `${hardware.hardware.mode} · zero cloud leak` : 'Runs locally on your machine'}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => onNavigate('Resume Library')} className="jp-button primary !min-h-[32px] !px-3.5 !text-[11px]">
                  Manage Resumes
                </button>
                <button type="button" onClick={() => onNavigate('Skill Intelligence')} className="jp-button secondary !min-h-[32px] !px-3.5 !text-[11px]">
                  Skill Gaps
                </button>
                <button type="button" onClick={() => onNavigate('Companies')} className="jp-button secondary !min-h-[32px] !px-3.5 !text-[11px]">
                  Companies ({companies.length})
                </button>
              </div>
            </div>
          </section>
        </MotionSection>
      </div>
    </main>
  );
}
