'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bell,
  Bot,
  BriefcaseBusiness,
  Building2,
  ChevronLeft,
  ChevronRight,
  Command,
  FileText,
  FolderOpen,
  LayoutDashboard,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  X,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import FeaturePage from './feature-page';
import { Button, CompanyAvatar, EmptyState, Panel, StatCard, StatusBadge } from './components';

const API = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://127.0.0.1:8002/api';
const nav = [
  ['Overview', LayoutDashboard],
  ['AI Agent', Bot],
  ['Discover jobs', Search],
  ['AI matches', Sparkles],
  ['Resume Library', FolderOpen],
  ['ATS Optimizer', ShieldCheck],
  ['Companies', Building2],
  ['Resume studio', FileText],
  ['Cover Letters', FileText],
  ['Applications', BriefcaseBusiness],
  ['Interview Preparation', Users],
  ['Skill Intelligence', Target],
  ['Notifications', Bell],
] as const;

type Job = { id: number; title: string; company: string; location: string; url: string; source: string; posted: string; description?: string };
type AppRecord = { id: number; job: string; status: string; updated: string };
type Company = { id: number; name: string; domain: string; official_website: string; logo_url?: string; open_jobs?: number; verification: string; ats: string; last_scan: string | null; watchlisted: boolean };
type ScanRun = { id: number; started: string; finished: string | null; status: string; new_jobs: number; jobs_fetched?: number; companies_scanned: number; companies_discovered?: number; errors: any[] };
type Profile = { name: string; email: string; phone: string; summary: string; skills: string[]; education: any[]; experience: any[]; projects: any[]; certifications: any[] };
const blankProfile: Profile = { name: '', email: '', phone: '', summary: '', skills: [], education: [], experience: [], projects: [], certifications: [] };

export default function Home() {
  const [active, setActive] = useState('Overview');
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [matches, setMatches] = useState<any[]>([]);
  const [applications, setApplications] = useState<AppRecord[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [scans, setScans] = useState<ScanRun[]>([]);
  const [profile, setProfile] = useState<Profile>(blankProfile);
  const [unread, setUnread] = useState(0);
  const [jobMode, setJobMode] = useState<'all' | 'technical' | 'non_technical'>('all');
  const [resumes, setResumes] = useState<any[]>([]);
  const [selectedResumeId, setSelectedResumeId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState('');
  const [toast, setToast] = useState('');

  const refresh = useCallback(async (overrideMode?: string, overrideResumeId?: number | null) => {
    setLoading(true);
    setApiError('');
    try {
      const st = await fetch(`${API}/settings`).then((r) => r.json());
      const modeVal = overrideMode ?? st.preferences?.job_mode ?? 'all';
      const rl = await fetch(`${API}/resumes/library`).then((r) => r.json());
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
      const [j, m, a, c, s, p, n] = await Promise.all(
        [`jobs${qs}`, `matches${qs}`, 'applications', 'companies', 'scan-runs', 'profile', 'notifications'].map((x) =>
          fetch(`${API}/${x}`).then(async (r) => {
            if (!r.ok) throw Error(`${x}: ${r.status}`);
            return r.json();
          })
        )
      );
      setJobs(j.items || []);
      setMatches(m.items || []);
      setApplications(a.items || []);
      setCompanies(c.items || []);
      setScans(s.items || []);
      setProfile(p.profile || blankProfile);
      setUnread((n.items || []).filter((x: any) => !x.read).length);
    } catch (e: any) {
      setApiError(e.message || 'The local JobPilot API is unavailable. Start it with start.ps1.');
    } finally {
      setLoading(false);
    }
  }, []);

  async function changeJobMode(nextMode: 'all' | 'technical' | 'non_technical') {
    setJobMode(nextMode);
    try {
      const st = await fetch(`${API}/settings`).then((r) => r.json());
      const nextPrefs = { ...(st.preferences || {}), job_mode: nextMode };
      await fetch(`${API}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferences: nextPrefs }),
      });
    } catch {}
    await refresh(nextMode, selectedResumeId);
  }

  async function changeResume(nextRid: number | null) {
    setSelectedResumeId(nextRid);
    try {
      const st = await fetch(`${API}/settings`).then((r) => r.json());
      const nextPrefs = { ...(st.preferences || {}), selected_resume_id: nextRid };
      await fetch(`${API}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferences: nextPrefs }),
      });
    } catch {}
    await refresh(jobMode, nextRid);
  }

  useEffect(() => {
    refresh();
  }, [refresh]);

  const strength = useMemo(
    () => Math.round(([profile.name, profile.email, profile.summary, profile.skills?.length, profile.education?.length].filter(Boolean).length / 5) * 100),
    [profile]
  );
  const interviews = applications.filter((x) => x.status === 'interview_scheduled' || x.status === 'interview_completed').length;
  const lastScan = scans[0];
  const activity = useMemo(
    () =>
      [...scans]
        .slice(0, 7)
        .reverse()
        .map((s) => ({
          date: new Date(s.started).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
          jobs: s.new_jobs,
          fetched: s.jobs_fetched || s.new_jobs,
        })),
    [scans]
  );

  function navigate(page: string) {
    setActive(page);
    setMobileOpen(false);
    if (page === 'Notifications') setUnread(0);
  }

  async function runScan() {
    setBusy(true);
    setToast('Scanning verified career boards…');
    try {
      const r = await fetch(`${API}/scan`, { method: 'POST' });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || 'Scan failed');
      setToast(`Scan finished · ${d.jobs_fetched} found · ${d.new_jobs} new · ${d.updated_jobs} updated`);
      await refresh();
    } catch (e: any) {
      setToast(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function runDiscover() {
    setBusy(true);
    setToast('Discovering new companies & scanning verified boards…');
    try {
      const r = await fetch(`${API}/discovery/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: 8 }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || 'Discovery failed');
      setToast(
        `Discovery finished · ${d.discovery?.companies_discovered ?? 0} discovered · ${d.discovery?.companies_verified ?? 0} verified · ${d.ingestion?.new_jobs ?? 0} new jobs`
      );
      await refresh();
    } catch (e: any) {
      setToast(e.message);
    } finally {
      setBusy(false);
    }
  }

  function onSearch(e: React.FormEvent) {
    e.preventDefault();
    navigate('Discover jobs');
  }

  return (
    <div className="app-frame">
      <aside className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`} aria-label="Main navigation">
        <div className="brand">
          <div className="brand-mark"><Command size={18} /></div>
          <div className="brand-copy">
            <div className="brand-title">jobpilot</div>
            <div className="brand-sub">Career workspace</div>
          </div>
        </div>
        <div className="nav-caption">Workspace</div>
        <nav className="nav-group">
          {nav.map(([label, Icon]) => (
            <button
              key={label}
              title={collapsed ? label : undefined}
              aria-current={active === label ? 'page' : undefined}
              onClick={() => navigate(label)}
              className={`side-link ${active === label ? 'active' : ''}`}
            >
              <Icon size={16} />
              <span className="side-label">{label}</span>
              {label === 'Notifications' && unread > 0 && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#ff8790]" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="nav-caption">Manage</div>
          <button
            title={collapsed ? 'Settings' : undefined}
            onClick={() => navigate('Settings')}
            className={`side-link ${active === 'Settings' ? 'active' : ''}`}
          >
            <Settings size={16} />
            <span className="side-label">Settings</span>
          </button>
          <div className="profile-row">
            <div className="avatar">
              {profile.name ? profile.name.split(' ').map((s) => s[0]).join('').slice(0, 2).toUpperCase() : 'AK'}
            </div>
            <div className="profile-copy">
              <div className="profile-name">{profile.name || 'Your profile'}</div>
              <div className="profile-desc">{profile.email || 'Preferences & profile'}</div>
            </div>
          </div>
          <button
            className="collapse-btn"
            aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? <ChevronRight size={15} /> : <><ChevronLeft size={15} /><span className="collapse-label">Collapse sidebar</span></>}
          </button>
        </div>
      </aside>
      <div className={`sidebar-scrim ${mobileOpen ? 'show' : ''}`} onClick={() => setMobileOpen(false)} aria-hidden="true" />
      <div className={`main-frame ${collapsed ? 'expanded' : ''}`}>
        <header className="topbar">
          <button className="top-icon mobile-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}>
            <Menu size={19} />
          </button>
          <div className="crumbs">
            <span>Workspace</span>
            <span>/</span>
            <strong>{active}</strong>
          </div>
          <form onSubmit={onSearch} className="top-search">
            <Search size={14} />
            <input
              aria-label="Search jobs"
              placeholder="Search jobs and companies…"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
            />
            <kbd className="hidden sm:block rounded border border-[#e4e7ec] px-1 text-[9px] text-[#98a1b1]">↵</kbd>
          </form>
          <button className="top-icon" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} onClick={() => navigate('Notifications')}>
            <Bell size={17} />
            {unread > 0 && <span className="unread-dot" />}
          </button>
          <button className="top-icon" aria-label="Open candidate profile" onClick={() => navigate('Resume studio')}>
            <span className="avatar !h-[27px] !w-[27px] !text-[9px]">
              {profile.name ? profile.name.slice(0, 1).toUpperCase() : 'AK'}
            </span>
          </button>
        </header>
        {active === 'Overview' ? (
          <Dashboard
            jobs={jobs}
            matches={matches}
            applications={applications}
            companies={companies}
            activity={activity}
            strength={strength}
            interviews={interviews}
            lastScan={lastScan}
            loading={loading}
            busy={busy}
            error={apiError}
            jobMode={jobMode}
            onModeChange={changeJobMode}
            resumes={resumes}
            selectedResumeId={selectedResumeId}
            onResumeChange={changeResume}
            onScan={runScan}
            onDiscover={runDiscover}
            onNavigate={navigate}
          />
        ) : (
          <FeaturePage
            name={active}
            initialQuery={globalSearch}
            jobMode={jobMode}
            onModeChange={changeJobMode}
            resumes={resumes}
            selectedResumeId={selectedResumeId}
            onResumeChange={changeResume}
            onToast={setToast}
          />
        )}
      </div>
      {toast && (
        <button className="toast" onClick={() => setToast('')} aria-live="polite">
          {toast}
          <X size={13} className="inline ml-3 opacity-60" />
        </button>
      )}
    </div>
  );
}

function Dashboard({
  jobs,
  matches,
  applications,
  companies,
  activity,
  strength,
  interviews,
  lastScan,
  loading,
  busy,
  error,
  jobMode,
  onModeChange,
  resumes,
  selectedResumeId,
  onResumeChange,
  onScan,
  onDiscover,
  onNavigate,
}: {
  jobs: Job[];
  matches: any[];
  applications: AppRecord[];
  companies: Company[];
  activity: any[];
  strength: number;
  interviews: number;
  lastScan?: ScanRun;
  loading: boolean;
  busy: boolean;
  error: string;
  jobMode: 'all' | 'technical' | 'non_technical';
  onModeChange: (m: 'all' | 'technical' | 'non_technical') => void;
  resumes: any[];
  selectedResumeId: number | null;
  onResumeChange: (id: number | null) => void;
  onScan: () => void;
  onDiscover: () => void;
  onNavigate: (x: string) => void;
}) {
  const pipeline = ['saved', 'ready_to_apply', 'applied', 'assessment', 'interview_scheduled', 'offer'];
  const titleDate = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const verifiedCount = companies.filter((c) => c.verification === 'verified').length;
  const logoMap = Object.fromEntries(companies.map((c) => [c.name.toLowerCase(), c.logo_url]));

  return (
    <main className="content-wrap">
      <div className="page-heading">
        <div>
          <div className="eyebrow">{titleDate}</div>
          <h1>Career command center</h1>
          <p>Automated company discovery & verified job ingestion for Bengaluru and Remote - India.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={busy} onClick={onScan}>
            <Activity size={14} /> Scan verified
          </Button>
          <Button variant="primary" disabled={busy} onClick={onDiscover}>
            <Sparkles size={14} /> Discover new companies
          </Button>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-[#f2d5d8] bg-[#fff7f7] px-4 py-3 text-[11px] text-[#a53f4b]">
          {error}
        </div>
      )}

      <section className="jp-card px-4 py-3 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#778196]">Job Mode:</span>
          {([
            ['technical', 'Technical'],
            ['non_technical', 'Non-Technical'],
            ['all', 'All Jobs'],
          ] as const).map(([val, label]) => (
            <button
              key={val}
              onClick={() => onModeChange(val)}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                jobMode === val
                  ? 'bg-[#7865ed] text-white shadow-sm'
                  : 'bg-[#f1f3f6] text-[#596579] hover:bg-[#e8e5fb]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#778196]">Active Resume:</span>
          <select
            aria-label="Select active resume"
            className="filter-select min-w-[200px]"
            value={selectedResumeId ?? ''}
            onChange={(e) => onResumeChange(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Default profile / All resumes</option>
            {resumes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.category}){r.is_default ? ' ★' : ''}
              </option>
            ))}
          </select>
          <button onClick={() => onNavigate('Resume Library')} className="jp-link">
            Manage library
          </button>
        </div>
      </section>

      <div className="stat-grid">
        {loading ? (
          ['Opportunities', 'Verified companies', 'High-match roles', 'Applications'].map((x) => (
            <div key={x} className="stat-card animate-pulse">
              <div className="h-3 w-24 rounded bg-slate-100" />
              <div className="mt-5 h-6 w-12 rounded bg-slate-100" />
            </div>
          ))
        ) : (
          <>
            <StatCard label="Opportunities discovered" value={jobs.length} caption="Active verified postings" icon={BriefcaseBusiness} />
            <StatCard label="Verified companies" value={verifiedCount} caption={`${companies.length} total tracked`} icon={Building2} tone="blue" />
            <StatCard label="Strong matches (65%+)" value={matches.filter((x) => x.score >= 65).length} caption="Explainable profile fit" icon={Sparkles} tone="green" />
            <StatCard label="Applications tracked" value={applications.length} caption={`${interviews} interviews`} icon={BarChart3} tone="amber" />
          </>
        )}
      </div>

      <section className="welcome-banner">
        <div className="welcome-copy">
          <div className="welcome-kicker">Profile completeness · {strength}%</div>
          <h2>{strength < 60 ? 'Complete your profile to sharpen match scores' : 'Your profile is ready for intelligent matching'}</h2>
          <p>All candidate data and Ollama AI processing stay strictly on your local machine.</p>
        </div>
        <Button variant="secondary" onClick={() => onNavigate('Resume studio')}>
          Review profile <ArrowRight size={14} />
        </Button>
      </section>

      <div className="dashboard-grid">
        <div className="dashboard-stack">
          <Panel
            title="Job discovery activity"
            subtitle="New listings saved by each discovery scan"
            action={
              <span className="status-badge neutral">
                <Activity size={12} />
                {lastScan ? lastScan.status.replaceAll('_', ' ') : 'No scan yet'}
              </span>
            }
          >
            {activity.length ? (
              <div className="chart-wrap">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activity} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                    <CartesianGrid stroke="#eff1f5" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 9, fill: '#929aab' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 9, fill: '#a0a7b3' }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: '#f7f6ff' }} contentStyle={{ border: '1px solid #e8e8f0', borderRadius: 10, fontSize: 11 }} />
                    <Bar dataKey="jobs" name="New listings" fill="#8170ed" radius={[5, 5, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="chart-empty">
                <div><Activity size={21} className="mx-auto mb-2 text-[#aca4e8]" />Scan history appears here after the first scan.</div>
              </div>
            )}
          </Panel>

          <Panel
            title="Recommended opportunities"
            subtitle="Ranked from your saved profile and live verified boards"
            action={
              <button className="jp-link" onClick={() => onNavigate('AI matches')}>
                All matches <ArrowRight size={13} />
              </button>
            }
          >
            {matches.length ? (
              matches.slice(0, 5).map((m: any) => (
                <div className="job-row" key={m.job_id}>
                  <CompanyAvatar name={m.company} logoUrl={logoMap[m.company?.toLowerCase()]} size={34} />
                  <div className="job-main">
                    <a className="job-title hover:text-[#6652dd]" href={m.url} target="_blank" rel="noreferrer">
                      {m.title}
                    </a>
                    <div className="job-meta">{m.company} · {m.location || 'Location not provided'}</div>
                    <div className="job-tags">
                      {(m.matched_skills || []).slice(0, 3).map((s: string) => (
                        <span className="job-tag !bg-[#f0edff] !text-[#5742c0]" key={s}>{s}</span>
                      ))}
                      {m.missing_required_skills?.length > 0 && (
                        <span className="job-tag">{m.missing_required_skills.length} gaps</span>
                      )}
                    </div>
                  </div>
                  <span className={`match-pill ${m.score < 65 ? 'neutral' : ''}`}>{m.score}% fit</span>
                </div>
              ))
            ) : (
              <EmptyState
                icon={Sparkles}
                title="Discover companies to populate recommendations"
                body="Click Discover new companies to fetch live roles from verified public ATS boards."
                action={<Button variant="primary" onClick={onDiscover}>Discover new companies</Button>}
              />
            )}
          </Panel>
        </div>

        <div className="dashboard-stack">
          <Panel title="Application pipeline" subtitle="Current application stages">
            <div className="pipeline-list">
              {applications.length ? (
                pipeline.map((status) => {
                  const count = applications.filter((a) => a.status === status).length;
                  return (
                    <div key={status} className="pipeline-line">
                      <span>{status.replaceAll('_', ' ')}</span>
                      <div className="pipeline-track">
                        <i style={{ width: `${Math.min((count / applications.length) * 100, 100)}%` }} />
                      </div>
                      <strong>{count}</strong>
                    </div>
                  );
                })
              ) : (
                <EmptyState
                  icon={BriefcaseBusiness}
                  title="No applications tracked yet"
                  body="Save an opportunity to start your pipeline."
                  action={<Button variant="quiet" onClick={() => onNavigate('Discover jobs')}>Browse jobs <ArrowRight size={13} /></Button>}
                />
              )}
            </div>
          </Panel>

          <Panel
            title="Company coverage"
            subtitle="Verified official career sources"
            action={<button className="jp-link" onClick={() => onNavigate('Companies')}>View all <ArrowRight size={13} /></button>}
          >
            {companies.length ? (
              companies.slice(0, 5).map((c) => (
                <div className="company-mini" key={c.id}>
                  <CompanyAvatar name={c.name} logoUrl={c.logo_url} size={30} />
                  <div className="job-main">
                    <div className="job-title">{c.name}</div>
                    <div className="job-meta">{c.ats} · {c.open_jobs ?? 0} open jobs</div>
                  </div>
                  <StatusBadge status={c.verification} />
                </div>
              ))
            ) : (
              <EmptyState icon={Building2} title="No company sources yet" body="Run automated discovery to find verified companies." />
            )}
          </Panel>

          <Panel title="Latest scan" subtitle="Daily background monitor">
            {lastScan ? (
              <div className="scan-summary">
                <div className="scan-check"><Activity size={17} /></div>
                <div className="job-main">
                  <div className="job-title">{lastScan.status.replaceAll('_', ' ')}</div>
                  <div className="job-meta">{new Date(lastScan.started).toLocaleString()} · {lastScan.companies_scanned} companies</div>
                </div>
                <strong className="scan-total">+{lastScan.new_jobs}</strong>
              </div>
            ) : (
              <EmptyState icon={Activity} title="No scan history" body="Run a scan or wait for the daily monitor." />
            )}
            <div className="scan-foot">
              <span>Schedule</span>
              <strong>Daily 6:00 AM IST · startup recovery</strong>
            </div>
          </Panel>
        </div>
      </div>
    </main>
  );
}
