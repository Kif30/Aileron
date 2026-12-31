'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  Download,
  FileText,
  Heart,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import { CompanyScanList, DiscoveryControls, DiscoverySetup, DiscoverJobs } from './discovery-components';
import { StatusBadge } from './components';
import ResumeLibrary from './resume-library';
import AtsOptimizer from './ats-optimizer';
import SavedJobsView from '@/features/saved/SavedJobsView';
import AgentView from '@/features/agent/agent-view';
import DiscoverySourcesView from '@/features/discovery/sources-view';
import DiagnosticsView from '@/features/discovery/DiagnosticsView';
import BengaluruCoverage from '@/features/companies/BengaluruCoverage';
import { API_BASE as API } from '@/lib/api/client';

const DEFAULT_ROLES = [
  'AI/ML Engineer',
  'Machine Learning Engineer',
  'Junior Data Scientist',
  'Data Analyst',
  'Python Developer',
  'Python Backend Developer',
  'Software Engineer',
  'Generative AI Engineer',
  'AI Engineer',
  'Machine Learning Intern',
  'Data Science Intern',
];

const CHAPTER_META: Record<string, { index: string; title: string; subtitle: string; env: string }> = {
  'Discover jobs': {
    index: 'DISCOVER',
    title: 'Discover Opportunities',
    subtitle: 'Split-screen explorer pulling official ATS boards and permitted public feeds. Click any job to inspect its full description.',
    env: 'env-discover',
  },
  'Saved Jobs': {
    index: 'SAVED TARGETS',
    title: 'Saved Jobs',
    subtitle: 'Shortlisted roles unlocked for truthful ATS keyword optimization and application tracking.',
    env: 'env-saved',
  },
  Companies: {
    index: 'COMPANIES',
    title: 'Company Radar',
    subtitle: 'Verified employer domains, ATS detection, scan history, and watchlist management.',
    env: 'env-companies',
  },
  'Resume Library': {
    index: 'RESUMES',
    title: 'Resume Library',
    subtitle: 'Independent PDF & DOCX resume profiles with isolated skill evidence and per-resume matching.',
    env: 'env-resumes',
  },
  'Resume studio': {
    index: 'RESUME STUDIO',
    title: 'Resume Studio',
    subtitle: 'Local master resume parsing, editable candidate profile, and version history.',
    env: 'env-resumes',
  },
  'ATS Optimizer': {
    index: 'ATS OPTIMIZER',
    title: 'Saved-Job ATS Optimizer',
    subtitle: 'Truthful keyword coverage analysis using strictly your saved jobs and proven resume evidence.',
    env: 'env-resumes',
  },
  Applications: {
    index: 'PIPELINE',
    title: 'Track Applications',
    subtitle: 'Manage every saved, applied, assessment, interview, and offer stage with linked resume versions.',
    env: 'env-applications',
  },
  'Cover Letters': {
    index: 'WRITING',
    title: 'Cover Letter Studio',
    subtitle: 'Draft evidence-backed role-specific cover letters grounded solely in your saved profile.',
    env: 'env-resumes',
  },
  'Interview Preparation': {
    index: 'INTERVIEW PREP',
    title: 'Interview Preparation',
    subtitle: 'Focused role-specific practice questions powered locally with Ollama and deterministic fallback.',
    env: 'env-interview',
  },
  'Skill Intelligence': {
    index: 'SKILL INTELLIGENCE',
    title: 'Skill Intelligence',
    subtitle: 'Live skill demand extracted across active jobs compared directly against your profile.',
    env: 'env-skills',
  },
  'AI matches': {
    index: 'MATCH EXPLORER',
    title: 'AI Match Explorer',
    subtitle: 'Transparent fit breakdowns with technical, role, location, and fresher eligibility checks.',
    env: 'env-discover',
  },
  'Discovery Diagnostics': {
    index: 'DIAGNOSTICS',
    title: 'Discovery Diagnostics',
    subtitle: 'Full pipeline funnel, rejection breakdown by reason, source health, and Bengaluru fresher coverage.',
    env: 'env-companies',
  },
  'Discovery Sources': {
    index: 'SOURCES',
    title: 'Discovery Sources',
    subtitle: 'Hybrid ATS & portal health, yield analytics, robots compliance, and local GPU/Ollama compute status.',
    env: 'env-companies',
  },
  'AI Agent': {
    index: 'AI AGENT',
    title: 'Aileron Command Agent',
    subtitle: '100% local tool-using career assistant with 3-tier permission guardrails and persistent memory.',
    env: 'env-agent',
  },
  Notifications: {
    index: 'ACTIVITY',
    title: 'Activity & Alerts',
    subtitle: 'Automated scan summaries, discovery events, and application follow-up reminders.',
    env: 'env-overview',
  },
  Settings: {
    index: 'SYSTEM',
    title: 'System Settings',
    subtitle: 'Configure target tracks, locations, automated daily scheduling, and local Ollama AI health.',
    env: 'env-overview',
  },
};

export default function FeaturePage({
  name,
  initialQuery = '',
  initialFeed = 'best_matches',
  initialAtsJobId = null,
  jobMode = 'all',
  onModeChange,
  resumes = [],
  selectedResumeId = null,
  onResumeChange,
  applications = [],
  companies = [],
  appStatusByJob = {},
  jobsEpoch = 0,
  onToggleSave,
  onMarkApplied,
  onOpenJob,
  onOptimizeSaved,
  onRefreshApps,
  onToast,
  onNavigate,
}: {
  name: string;
  initialQuery?: string;
  initialFeed?: 'best_matches' | 'all_fresher' | 'needs_review' | 'all';
  initialAtsJobId?: number | null;
  jobMode?: 'all' | 'technical' | 'non_technical';
  onModeChange?: (m: 'all' | 'technical' | 'non_technical') => void;
  resumes?: any[];
  selectedResumeId?: number | null;
  onResumeChange?: (id: number | null) => void;
  applications?: any[];
  companies?: any[];
  appStatusByJob?: Record<number, string>;
  jobsEpoch?: number;
  onToggleSave?: (jobId: number) => void;
  onMarkApplied?: (jobId: number, meta?: { title?: string; company?: string }) => void;
  onOpenJob?: (jobId: number, initial?: any) => void;
  onOptimizeSaved?: (jobId: number) => void;
  onRefreshApps?: () => void;
  onToast?: (message: string) => void;
  onNavigate?: (page: string) => void;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [undoTarget, setUndoTarget] = useState<any>(null);
  const [blrLocFilter, setBlrLocFilter] = useState('');
  const [blrIndFilter, setBlrIndFilter] = useState('');
  const [versions, setVersions] = useState<any[]>([]);
  const [aiStatus, setAiStatus] = useState<any>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [company, setCompany] = useState({ name: '', careers_url: '', official_website: '', ats: 'auto' });
  const [selectedDocJob, setSelectedDocJob] = useState<any>(null);
  const [draftOutput, setDraftOutput] = useState('');
  const [profile, setProfile] = useState<{
    name: string;
    email: string;
    phone: string;
    summary: string;
    skills: string[];
    education: any[];
    experience: any[];
    projects: any[];
    certifications: any[];
  }>({ name: '', email: '', phone: '', summary: '', skills: [], education: [], experience: [], projects: [], certifications: [] });
  const [prefs, setPrefs] = useState<any>({
    roles: DEFAULT_ROLES,
    locations: ['Bengaluru, India', 'Remote - India'],
    experience: ['Freshers', 'Graduate roles', 'Entry-level', '0–2 years', 'Internships'],
    work_modes: ['Work from office', 'Hybrid', 'Remote'],
    scan_frequency: 'daily',
  });
  const [searchApiConfigured, setSearchApiConfigured] = useState(false);

  const meta = CHAPTER_META[name] || {
    index: 'WORKSPACE',
    title: name,
    subtitle: 'Local-first career intelligence backed by live verified company sources.',
    env: 'env-overview',
  };

  async function load() {
    setLoading(true);
    try {
      const qs = `?mode=${encodeURIComponent(jobMode)}${selectedResumeId ? `&resume_id=${selectedResumeId}` : ''}`;
      if (['Discover jobs', 'Saved Jobs', 'Resume Library', 'ATS Optimizer', 'AI Agent', 'Discovery Sources', 'Discovery Diagnostics'].includes(name)) {
        if (name === 'Saved Jobs') await onRefreshApps?.();
        setLoading(false);
        return;
      }
      const endpoint =
        name === 'Companies'
          ? 'companies'
          : name === 'Applications'
          ? 'applications'
          : name === 'AI matches'
          ? `matches${qs}`
          : name === 'Settings'
          ? 'settings'
          : name === 'Notifications'
          ? 'notifications'
          : name === 'Skill Intelligence'
          ? 'skills/intelligence'
          : `jobs${qs}&page_size=60`;
      const r = await fetch(`${API}/${endpoint}`, { credentials: 'include' });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || `${endpoint} returned ${r.status}`);
      setItems(d.items || []);
      if (name === 'Applications') await onRefreshApps?.();
      if (name === 'Settings') {
        if (d.preferences) setPrefs(d.preferences);
        setSearchApiConfigured(Boolean(d.search_api_configured));
        setAiStatus(d.ai || null);
      }
      if (name === 'Resume studio') {
        const [pr, vr] = await Promise.all([
          fetch(`${API}/profile`, { credentials: 'include' }).then((x) => x.json()),
          fetch(`${API}/resumes/versions`, { credentials: 'include' }).then((x) => x.json()),
        ]);
        if (pr.profile) setProfile((cur) => ({ ...cur, ...pr.profile }));
        setVersions(vr.items || []);
      }
    } catch (e: any) {
      setMessage(e.message || 'API unavailable. Start the Aileron backend.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setMessage('');
    setDraftOutput('');
    setSelectedDocJob(null);
    load();
  }, [name, jobMode, selectedResumeId]);

  async function act(path: string, options: RequestInit = {}) {
    setBusy(true);
    setMessage('');
    try {
      const r = await fetch(`${API}${path}`, { credentials: 'include', ...options });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || `Request failed (${r.status})`);
      const result =
        d.text ||
        (Array.isArray(d.questions) ? d.questions.map((q: string, i: number) => `${i + 1}. ${q}`).join('\n\n') : d.questions) ||
        d.message ||
        d.integrity_note ||
        (d.verification ? `Company status: ${d.verification} (${d.jobs_found ?? 0} jobs found)` : '') ||
        d.status ||
        'Saved successfully.';
      if (d.text || d.questions) setDraftOutput(String(result));
      setMessage(d.text || d.questions ? 'Generated locally — review carefully before using.' : String(result));
      onToast?.(String(d.message || 'Done.').slice(0, 120));
      await load();
    } catch (e: any) {
      setMessage(e.message);
      onToast?.(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-[calc(100vh-76px)] bg-transparent text-[#F4F1ED]">
      <header className="chapter-hero">
        <div className="container-studio relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#F06B68] mb-1">
              {meta.index}
            </div>
            <h1 className="font-display text-2xl sm:text-[28px] font-bold leading-tight text-[#F4F1ED]">
              {meta.title}
            </h1>
            <p className="text-[12.5px] mt-1 leading-snug text-[#B9B2AF]">
              {meta.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {name === 'Resume Library' && onNavigate && (
              <button type="button" onClick={() => onNavigate('Resume studio')} className="jp-button primary !min-h-[34px]">
                Open Resume Studio <ArrowUpRight size={14} />
              </button>
            )}
            {name === 'Saved Jobs' && onNavigate && (
              <button type="button" onClick={() => onNavigate('ATS Optimizer')} className="jp-button primary !min-h-[34px]">
                Open ATS Optimizer <ArrowUpRight size={14} />
              </button>
            )}
            {name === 'Discover jobs' && onNavigate && (
              <>
                <button type="button" onClick={() => onNavigate('Discovery Diagnostics')} className="jp-button secondary !min-h-[34px]">
                  Diagnostics
                </button>
                <button type="button" onClick={() => onNavigate('Discovery Sources')} className="jp-button secondary !min-h-[34px]">
                  Sources &amp; GPU
                </button>
              </>
            )}
            {!['Discover jobs', 'Saved Jobs', 'Resume Library', 'ATS Optimizer', 'AI Agent', 'Discovery Sources', 'Discovery Diagnostics'].includes(name) && (
              <button type="button" disabled={busy} onClick={load} className="jp-button secondary !min-h-[34px]">
                <RefreshCw size={13} className={busy ? 'animate-spin' : ''} /> Refresh
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="content-wrap">
        {message && (
          <div className="mb-5 rounded-xl border border-[#E44747]/40 bg-[#252426] px-4 py-3 text-xs text-[#E6E0DC] whitespace-pre-wrap break-words">
            {message}
          </div>
        )}

        {name === 'Discover jobs' && (
          <DiscoverJobs
            initialQuery={initialQuery}
            initialFeed={initialFeed}
            jobMode={jobMode}
            onModeChange={onModeChange}
            resumes={resumes}
            selectedResumeId={selectedResumeId}
            onResumeChange={onResumeChange}
            appStatusByJob={appStatusByJob}
            jobsEpoch={jobsEpoch}
            onToggleSave={onToggleSave}
            onMarkApplied={onMarkApplied}
            onOptimizeSaved={onOptimizeSaved}
            onNavigate={onNavigate}
            onToast={onToast}
          />
        )}

        {name === 'Saved Jobs' && (
          <SavedJobsView
            applications={applications}
            companies={companies}
            loading={loading}
            onOpenJob={(id, init) => onOpenJob?.(id, init)}
            onUnsave={(id) => onToggleSave?.(id)}
            onMarkApplied={(id) => onMarkApplied?.(id)}
            onOptimize={(id) => onOptimizeSaved?.(id)}
            onBrowseDiscover={() => onNavigate?.('Discover jobs')}
          />
        )}

        {name === 'Resume Library' && (
          <ResumeLibrary onToast={onToast} onSelectDefault={(id) => onResumeChange?.(id)} />
        )}

        {name === 'ATS Optimizer' && (
          <AtsOptimizer initialJobId={initialAtsJobId} onToast={onToast} onNavigate={onNavigate} />
        )}

        {name === 'Discovery Diagnostics' && <DiagnosticsView onToast={onToast} />}

        {name === 'Discovery Sources' && <DiscoverySourcesView onToast={onToast} />}

        {name === 'AI Agent' && (
          <AgentView
            jobMode={jobMode}
            selectedResumeId={selectedResumeId}
            resumes={resumes}
            onToast={onToast}
          />
        )}

        {name === 'Companies' && (
          <div className="space-y-5">
            <BengaluruCoverage
              onReloadCompanies={load}
              onFilterLocality={(loc) => setBlrLocFilter(loc)}
              onFilterIndustry={(ind) => setBlrIndFilter(ind)}
              onToast={onToast}
            />
            <DiscoveryControls onReload={load} onToast={onToast} />
            <CompanyScanList
              items={items}
              loading={loading}
              initialLocality={blrLocFilter}
              initialIndustry={blrIndFilter}
              onOpenJob={onOpenJob}
              onReload={load}
              onToast={onToast}
            />
            <section className="jp-card panel mt-5">
              <h2 className="font-display text-lg font-bold text-[#F4F1ED]">Add company manually (watchlist)</h2>
              <p className="text-xs text-[#B9B2AF] mt-1">
                Aileron probes the official website, verifies ownership, detects the ATS provider, and checks public job accessibility.
              </p>
              <div className="form-grid four mt-4">
                <input className="field" placeholder="Company name" value={company.name} onChange={(e) => setCompany({ ...company, name: e.target.value })} />
                <input className="field" placeholder="Careers page or ATS URL" value={company.careers_url} onChange={(e) => setCompany({ ...company, careers_url: e.target.value })} />
                <input className="field" placeholder="Official website (optional)" value={company.official_website} onChange={(e) => setCompany({ ...company, official_website: e.target.value })} />
                <select className="field" value={company.ats} onChange={(e) => setCompany({ ...company, ats: e.target.value })}>
                  <option value="auto">Auto-detect ATS</option>
                  <option value="greenhouse">Greenhouse</option>
                  <option value="lever">Lever</option>
                  <option value="ashby">Ashby</option>
                  <option value="workday">Workday</option>
                  <option value="smartrecruiters">SmartRecruiters</option>
                  <option value="recruitee">Recruitee</option>
                  <option value="breezyhr">Breezy HR</option>
                  <option value="workable">Workable</option>
                  <option value="icims">iCIMS</option>
                  <option value="oracle">Oracle Recruiting</option>
                  <option value="successfactors">SAP SuccessFactors</option>
                </select>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || !company.name || !company.careers_url}
                  onClick={() => act('/companies', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(company) })}
                  className="jp-button primary"
                >
                  <Plus size={13} /> Register &amp; Verify Company
                </button>
                <button type="button" disabled={busy} onClick={() => act('/scan', { method: 'POST' })} className="jp-button secondary">
                  <Search size={13} /> Scan All Verified Boards
                </button>
              </div>
            </section>
          </div>
        )}

        {name === 'AI matches' && (
          <>
            <div className="mb-4 rounded-2xl border border-[#F4F1ED]/10 bg-[#19191B] px-5 py-3 text-xs text-[#B9B2AF] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                {([
                  ['technical', 'Technical'],
                  ['non_technical', 'Non-Technical'],
                  ['all', 'All Jobs'],
                ] as const).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onModeChange?.(val)}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                      jobMode === val ? 'bg-[#E44747] text-[#F4F1ED]' : 'bg-[#F4F1ED]/[0.06] text-[#B9B2AF] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                {resumes.length > 0 && (
                  <select
                    aria-label="Match resume"
                    className="filter-select"
                    value={selectedResumeId ?? ''}
                    onChange={(e) => onResumeChange?.(e.target.value ? Number(e.target.value) : null)}
                  >
                    <option value="">Default profile</option>
                    {resumes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                )}
              </div>
              <span>Internal fit estimates — <strong className="text-[#F4F1ED]">not employer ATS scores</strong>.</span>
              <button type="button" disabled={busy} className="jp-button primary !min-h-[32px]" onClick={() => act('/matches/recalculate', { method: 'POST' })}>
                <Sparkles size={12} /> Recalculate
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {items.slice(0, 60).map((m: any) => {
                const st = appStatusByJob[m.job_id];
                return (
                  <article
                    key={m.job_id}
                    onClick={() => onOpenJob?.(m.job_id, { id: m.job_id, title: m.title, company: m.company, location: m.location, url: m.url, apply_url: m.apply_url, match_score: m.score })}
                    className="jp-card p-5 flex flex-col gap-3 hover:border-[#E44747]/55 cursor-pointer transition"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="font-display text-lg font-bold text-[#F4F1ED] truncate">{m.title}</div>
                        <div className="text-xs text-[#B9B2AF] mt-0.5">
                          {m.company} · {m.location || 'Location unspecified'} {m.workplace_type ? `· ${m.workplace_type}` : ''}
                        </div>
                      </div>
                      <span className="font-num text-2xl font-bold text-[#E44747] shrink-0">{m.score}%</span>
                    </div>
                    <p className="text-xs text-[#B9B2AF]">{m.explanation}</p>
                    <div className="grid grid-cols-4 gap-2 text-[10px]">
                      {[
                        ['Tech', m.technical_score],
                        ['Role', m.role_score],
                        ['Loc', m.location_score],
                        ['Exp', m.experience_score],
                      ].map(([lbl, val]: any) => (
                        <div key={lbl} className="rounded-lg bg-[#19191B] border border-[#F4F1ED]/10 p-2">
                          <div className="flex justify-between text-[#B9B2AF] mb-1"><span>{lbl}</span><strong className="font-num text-[#F4F1ED]">{val}%</strong></div>
                          <div className="h-1.5 rounded bg-[#F4F1ED]/10 overflow-hidden">
                            <div className="h-full bg-gradient-to-r from-[#E44747] to-[#F06B68]" style={{ width: `${val}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(m.matched_skills || []).slice(0, 6).map((s: string) => (
                        <span key={s} className="job-tag !border-[#F06B68]/30 !text-[#F4B0AE]">✓ {s}</span>
                      ))}
                      {(m.missing_required_skills || []).slice(0, 4).map((s: string) => (
                        <span key={s} className="job-tag !border-[#E44747]/30 !text-[#F4B0AE]">− {s}</span>
                      ))}
                    </div>
                    {m.eligibility_warnings?.length > 0 && (
                      <div className="flex items-start gap-1.5 text-[11px] text-[#F4B0AE]">
                        <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                        <span>{m.eligibility_warnings.join(' · ')}</span>
                      </div>
                    )}
                    <div className="mt-auto pt-3 border-t border-[#F4F1ED]/10 flex flex-wrap gap-2 items-center" onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="jp-button primary !min-h-[30px]" onClick={() => onOpenJob?.(m.job_id, { id: m.job_id, title: m.title, company: m.company, location: m.location, url: m.url, apply_url: m.apply_url })}>
                        View Job
                      </button>
                      <button type="button" className="jp-button secondary !min-h-[30px]" onClick={() => onToggleSave?.(m.job_id)}>
                        <Heart size={12} className={st ? 'fill-[#E44747] text-[#E44747]' : ''} /> {st === 'saved' ? 'Saved' : st ? 'Tracked' : 'Save'}
                      </button>
                      <button type="button" className="jp-link ml-auto text-xs" onClick={() => onMarkApplied?.(m.job_id, { title: m.title, company: m.company })}>
                        Mark as Applied
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}

        {name === 'Resume studio' && (
          <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-5">
            <div className="space-y-5">
              <section className="jp-card panel">
                <div className="flex items-start gap-4">
                  <div className="h-12 w-12 rounded-2xl bg-[#E44747]/15 border border-[#E44747]/35 text-[#F06B68] grid place-items-center shrink-0">
                    <Upload size={20} />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#F4F1ED]">Upload master resume</h2>
                    <p className="text-xs text-[#B9B2AF] mt-0.5">PDF or DOCX · 10 MB max · parsed 100% locally</p>
                  </div>
                </div>
                <input
                  type="file"
                  accept=".pdf,.docx"
                  className="mt-4 block text-xs text-[#B9B2AF] file:mr-3 file:rounded-full file:border-0 file:bg-[#E44747] file:px-4 file:py-1.5 file:text-xs file:font-bold file:text-[#F4F1ED] file:cursor-pointer hover:file:bg-[#C93636]"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const fd = new FormData();
                    fd.append('file', f);
                    try {
                      const r = await fetch(`${API}/resumes`, { method: 'POST', credentials: 'include', body: fd });
                      const d = await r.json();
                      if (!r.ok) throw Error(d.detail);
                      setProfile((p) => ({
                        ...p,
                        name: d.extracted.name || p.name,
                        email: d.extracted.emails[0] || p.email,
                        phone: d.extracted.phones[0] || p.phone,
                        skills: d.extracted.skills || [],
                      }));
                      setMessage(`Extracted ${d.extracted.skills.length} skills. Review and save your profile.`);
                      await load();
                    } catch (err: any) {
                      setMessage(err.message);
                    }
                  }}
                />
              </section>

              <section className="jp-card panel">
                <h2 className="font-display text-lg font-bold text-[#F4F1ED]">Editable candidate profile</h2>
                <div className="form-grid mt-4">
                  <input className="field" placeholder="Full name" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
                  <input className="field" placeholder="Email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} />
                  <input className="field" placeholder="Phone" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
                  <input
                    className="field"
                    placeholder="Verified skills (comma-separated)"
                    value={profile.skills.join(', ')}
                    onChange={(e) => setProfile({ ...profile, skills: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })}
                  />
                </div>
                <textarea
                  className="field-area mt-3"
                  rows={5}
                  placeholder="Evidence-backed professional summary"
                  value={profile.summary}
                  onChange={(e) => setProfile({ ...profile, summary: e.target.value })}
                />
                <button type="button" onClick={() => act('/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(profile) })} className="jp-button primary mt-4">
                  Save candidate profile
                </button>
              </section>
            </div>

            <section className="jp-card panel h-fit">
              <h2 className="font-display text-lg font-bold text-[#F4F1ED] mb-1">Version history ({versions.length})</h2>
              <p className="text-xs text-[#B9B2AF] mb-4">Tailored &amp; ATS-optimized snapshots are preserved here.</p>
              <div className="space-y-2.5">
                {versions.map((v) => (
                  <div key={v.id} className="rounded-xl border border-[#F4F1ED]/10 bg-[#19191B] p-3.5 text-xs">
                    <div className="flex justify-between items-center gap-2">
                      <strong className="text-[#F4F1ED]">{v.label}</strong>
                      <span className="font-num text-[10px] text-[#858083]">{new Date(v.created).toLocaleDateString()}</span>
                    </div>
                    <p className="text-[11px] text-[#B9B2AF] mt-1">{v.notes}</p>
                    {v.job_id && (
                      <div className="flex gap-3 mt-2">
                        <a className="jp-link" href={`${API}/jobs/${v.job_id}/resume.docx`}><Download size={11} /> DOCX</a>
                        <a className="jp-link" href={`${API}/jobs/${v.job_id}/resume.pdf`}><Download size={11} /> PDF</a>
                      </div>
                    )}
                  </div>
                ))}
                {!versions.length && <p className="text-xs text-[#858083]">Upload a resume or optimize a saved job to track versions here.</p>}
              </div>
            </section>
          </div>
        )}

        {name === 'Settings' && (
          <div className="space-y-5">
            <DiscoverySetup searchApiConfigured={searchApiConfigured} />
            <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_0.75fr] gap-5">
              <section className="jp-card panel">
                <h2 className="font-display text-lg font-bold text-[#F4F1ED]">Candidate job preferences</h2>
                <p className="text-xs text-[#B9B2AF] mt-0.5">Steers matching, filters, and automated daily discovery.</p>
                {(['technical_roles', 'non_technical_roles', 'locations', 'experience', 'work_modes'] as const).map((k) => (
                  <label key={k} className="block mt-4 text-[10.5px] font-semibold uppercase tracking-wider text-[#B9B2AF]">
                    {k.replaceAll('_', ' ')}
                    <textarea
                      className="field-area mt-1.5 font-sans font-normal normal-case tracking-normal"
                      rows={2}
                      value={(prefs[k] || []).join(', ')}
                      onChange={(e) => setPrefs({ ...prefs, [k]: e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean) })}
                    />
                  </label>
                ))}
                <label className="block mt-4 text-[10.5px] font-semibold uppercase tracking-wider text-[#B9B2AF]">
                  Automated scan schedule
                  <select value={prefs.scan_frequency || 'daily'} onChange={(e) => setPrefs({ ...prefs, scan_frequency: e.target.value })} className="filter-select ml-3 normal-case">
                    <option value="daily">Once daily (6:00 AM IST + startup recovery)</option>
                    <option value="weekly">Once weekly</option>
                    <option value="manual">Manual only</option>
                  </select>
                </label>
                <button type="button" onClick={() => act('/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ preferences: prefs }) })} className="jp-button primary mt-5">
                  Save preferences
                </button>
              </section>

              <section className="space-y-4">
                <div className="jp-card panel">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Cpu size={18} className="text-[#F06B68]" />
                      <h2 className="font-display text-lg font-bold text-[#F4F1ED]">Local AI (Ollama)</h2>
                    </div>
                    <StatusBadge status={aiStatus?.status || 'unknown'} />
                  </div>
                  <p className="text-xs text-[#B9B2AF] leading-relaxed">
                    {aiStatus?.privacy || '100% local — personal candidate data is never sent to cloud AI services.'}
                  </p>
                  {aiStatus?.selected_model && (
                    <p className="text-[11px] font-semibold text-[#F4B0AE] mt-3">
                      Active: {aiStatus.selected_model} · Installed: {(aiStatus.models || []).join(', ')}
                    </p>
                  )}
                  <button type="button" onClick={() => act('/ai/status')} className="jp-button primary mt-4">
                    Check Ollama Health
                  </button>
                </div>

                <div className="jp-card panel">
                  <h3 className="text-sm font-bold text-[#F4F1ED]">About Aileron</h3>
                  <p className="text-xs text-[#B9B2AF] mt-1 leading-relaxed">
                    Aileron is your local-first career intelligence cockpit for discovering official openings, reading complete job descriptions in-app, saving targets, and tailoring resumes truthfully.
                  </p>
                </div>
              </section>
            </div>
          </div>
        )}

        {name === 'Applications' && (
          <div className="overflow-x-auto pb-4">
            <div className="grid grid-flow-col auto-cols-[272px] gap-3.5">
              {['saved', 'ready_to_apply', 'applied', 'assessment', 'interview_scheduled', 'interview_completed', 'offer', 'rejected', 'withdrawn'].map((s, idx) => {
                const colItems = items.filter((x) => x.status === s);
                return (
                  <div className="rounded-2xl border border-[#F4F1ED]/10 bg-[#252426]/85 p-4 flex flex-col min-h-[260px]" key={s}>
                    <div className="flex items-center justify-between pb-3 mb-3 border-b border-[#F4F1ED]/10">
                      <div>
                        <div className="text-[9.5px] font-mono-label text-[#858083]">0{idx + 1}</div>
                        <div className="font-display text-sm font-bold capitalize text-[#F4F1ED]">{s.replaceAll('_', ' ')}</div>
                      </div>
                      <span className="font-num text-xs font-bold rounded-full bg-[#E44747]/20 border border-[#E44747]/35 text-[#F4B0AE] px-2.5 py-0.5">
                        {colItems.length}
                      </span>
                    </div>
                    <div className="space-y-2.5 flex-1">
                      {colItems.map((x) => (
                        <div key={x.id} className="rounded-xl border border-[#F4F1ED]/10 bg-[#19191B] p-3 text-xs space-y-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenJob?.(x.job_id, { id: x.job_id, title: x.job, company: x.company, url: x.url, apply_url: x.apply_url })}
                            className="text-left font-semibold text-[#F4F1ED] hover:text-[#E44747] leading-snug block w-full"
                          >
                            {x.job}
                          </button>
                          {x.company && <div className="text-[11px] text-[#B9B2AF]">{x.company}</div>}
                          {x.applied_at && (
                            <div className="font-num text-[10px] text-[#B9B2AF]">
                              Applied: {new Date(x.applied_at).toLocaleDateString()}
                            </div>
                          )}
                          {x.notes && (
                            <div className="text-[10px] text-[#C9C1BE] bg-[#111112] rounded-lg px-2 py-1 border border-[#F4F1ED]/8">
                              {x.notes}
                            </div>
                          )}
                          {x.resume_name && (
                            <div className="text-[10px] font-medium text-[#F06B68]">
                              Resume: {x.resume_name}{x.resume_version_id ? ` v#${x.resume_version_id}` : ''}
                            </div>
                          )}
                          <select
                            aria-label="Update application status"
                            value={x.status}
                            onChange={(e) => act(`/applications/${x.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: e.target.value }) })}
                            className="filter-select mt-1 w-full"
                          >
                            {['saved', 'ready_to_apply', 'applied', 'assessment', 'interview_scheduled', 'interview_completed', 'offer', 'rejected', 'withdrawn'].map((v) => (
                              <option key={v} value={v}>{v.replaceAll('_', ' ')}</option>
                            ))}
                          </select>
                          {x.is_applied && (
                            <button
                              type="button"
                              onClick={() => setUndoTarget(x)}
                              className="mt-1.5 w-full rounded-lg border border-[#E44747]/35 bg-[#E44747]/10 hover:bg-[#E44747]/20 py-1 text-[10.5px] font-semibold text-[#F06B68] transition"
                            >
                              Undo Applied Status
                            </button>
                          )}
                        </div>
                      ))}
                      {!colItems.length && (
                        <div className="text-[11px] text-[#858083] py-6 text-center">No entries</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {(name === 'Cover Letters' || name === 'Interview Preparation') && (
          <div className="grid grid-cols-1 lg:grid-cols-[0.40fr_0.60fr] gap-5 items-start">
            <section className="jp-card panel min-w-0">
              <h2 className="font-display text-lg font-bold text-[#F4F1ED] mb-1">
                {name === 'Cover Letters' ? 'Select target role' : 'Pick a job to rehearse'}
              </h2>
              <p className="text-xs text-[#B9B2AF] mb-4">
                {name === 'Cover Letters'
                  ? 'Drafts use only your saved profile and verified skills.'
                  : 'Local Ollama prompts with deterministic fallback.'}
              </p>
              <div className="divide-y divide-white/[0.06] max-h-[60vh] overflow-y-auto pr-1">
                {loading ? (
                  [1, 2, 3, 4, 5].map((k) => (
                    <div key={k} className="py-3 animate-pulse space-y-1.5">
                      <div className="h-3.5 w-3/4 rounded bg-[#302D30]" />
                      <div className="h-3 w-1/3 rounded bg-[#302D30]" />
                    </div>
                  ))
                ) : items.length ? (
                  items.slice(0, 40).map((j) => {
                    const sel = selectedDocJob?.id === j.id;
                    return (
                      <button
                        key={j.id}
                        type="button"
                        onClick={() => {
                          setSelectedDocJob(j);
                          if (name === 'Cover Letters') {
                            act(`/jobs/${j.id}/cover-letter`, { method: 'POST' });
                          } else {
                            act('/interview/questions', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ job_id: j.id }),
                            });
                          }
                        }}
                        className={`w-full text-left py-3 px-2.5 rounded-xl flex items-center justify-between gap-2 transition min-w-0 ${
                          sel ? 'bg-[#E44747]/18 text-white' : 'hover:bg-[#F4F1ED]/[0.04]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#F4F1ED] truncate">{j.title}</div>
                          <div className="text-[11px] text-[#B9B2AF] truncate">{j.company}</div>
                        </div>
                        <span className="text-[10.5px] font-semibold shrink-0 text-[#F06B68]">
                          {name === 'Cover Letters' ? 'Draft →' : 'Ask →'}
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <p className="text-xs text-[#858083] py-8 text-center">No active jobs found.</p>
                )}
              </div>
            </section>

            <section className="rounded-2xl bg-[#19191B] border border-[#F4F1ED]/10 text-[#F4F1ED] p-7 min-h-[400px] flex flex-col min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F4F1ED]/10 pb-4 mb-5">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#F06B68]">
                    {name === 'Cover Letters' ? 'Evidence-Backed Draft' : 'Local Practice Console'}
                  </div>
                  <h2 className="font-display text-xl font-bold mt-1 truncate">
                    {selectedDocJob ? selectedDocJob.title : 'Select a role on the left'}
                  </h2>
                  {selectedDocJob && <p className="text-xs text-[#B9B2AF]">{selectedDocJob.company}</p>}
                </div>
                {draftOutput && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(draftOutput);
                      onToast?.('Copied to clipboard.');
                    }}
                    className="jp-button primary !min-h-[34px]"
                  >
                    Copy Text
                  </button>
                )}
              </div>
              {busy ? (
                <div className="flex-1 grid place-items-center text-xs font-semibold text-[#F06B68] animate-pulse">
                  Generating locally…
                </div>
              ) : draftOutput ? (
                <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[#C9C1BE] flex-1">
                  {draftOutput}
                </pre>
              ) : (
                <div className="flex-1 grid place-items-center text-center text-xs text-[#858083] max-w-sm mx-auto">
                  Click any live job listing to generate {name === 'Cover Letters' ? 'a truthful tailored cover letter' : 'role-specific practice prompts'} inside Aileron.
                </div>
              )}
            </section>
          </div>
        )}

        {name === 'Skill Intelligence' && (
          <section className="jp-card panel">
            <div className="panel-heading">
              <div>
                <h2>In-demand skills vs. your profile</h2>
                <p>Mined across active job records stored in your Aileron database.</p>
              </div>
            </div>
            <div className="space-y-3">
              {loading ? (
                [1, 2, 3, 4, 5, 6].map((k) => (
                  <div key={k} className="grid grid-cols-[150px_1fr_100px] items-center gap-4 animate-pulse">
                    <div className="h-3.5 rounded bg-[#302D30]" />
                    <div className="h-3 rounded-full bg-[#302D30]" />
                    <div className="h-3 rounded bg-[#302D30]" />
                  </div>
                ))
              ) : items.length ? (
                items.map((sk: any) => (
                  <div key={sk.skill} className="grid grid-cols-[140px_1fr_105px] items-center gap-4 text-xs">
                    <span className="font-semibold capitalize text-[#F4F1ED] flex items-center gap-1.5">
                      {sk.candidate_has_skill && <CheckCircle2 size={13} className="text-[#F06B68]" />}
                      {sk.skill}
                    </span>
                    <div className="h-2.5 rounded-full bg-white/[0.07] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, sk.pct || Math.round((sk.demand / Math.max(1, items[0]?.demand || 1)) * 100))}%`,
                          background: sk.candidate_has_skill ? '#F06B68' : '#E44747',
                        }}
                      />
                    </div>
                    <span className="text-right font-num text-[11px] text-[#B9B2AF]">{sk.demand} ({sk.pct ?? 0}%)</span>
                  </div>
                ))
              ) : (
                <p className="text-xs text-[#858083] py-6 text-center">No skill demand data yet. Run Global Scan to populate active jobs.</p>
              )}
            </div>
          </section>
        )}

        {name === 'Notifications' && (
          <section className="jp-card panel">
            <div className="divide-y divide-white/[0.06]">
              {items.map((n: any) => (
                <div key={n.id} className="flex items-center justify-between gap-4 py-3.5 text-xs">
                  <div className="flex items-start gap-3">
                    <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${n.read ? 'bg-white/15' : 'bg-[#F06B68]'}`} />
                    <div>
                      <div className={n.read ? 'text-[#B9B2AF]' : 'font-semibold text-[#F4F1ED]'}>{n.message}</div>
                      <div className="font-num text-[10.5px] text-[#858083] mt-0.5">{new Date(n.created).toLocaleString()}</div>
                    </div>
                  </div>
                  {!n.read && (
                    <button type="button" onClick={() => act(`/notifications/${n.id}`, { method: 'PATCH' })} className="jp-link shrink-0">
                      Mark read
                    </button>
                  )}
                </div>
              ))}
              {!items.length && <p className="text-xs text-[#858083] py-8 text-center">No activity logged yet.</p>}
            </div>
          </section>
        )}
      </main>

      {undoTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm undo applied status"
          className="fixed inset-0 z-[95] bg-[#09090A]/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setUndoTarget(null)}
        >
          <div
            className="max-w-md w-full p-6 rounded-2xl space-y-4 bg-[#19191B] border border-[#E44747]/45 shadow-2xl text-[#F4F1ED]"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#E44747]">
                Confirm Restoration
              </div>
              <h2 className="font-display text-xl font-bold text-[#F4F1ED] mt-0.5">
                Undo Applied Status?
              </h2>
              <p className="text-xs text-[#B9B2AF] mt-1.5 leading-relaxed">
                Remove applied status for <strong className="text-[#F4F1ED]">{undoTarget.job}</strong>
                {undoTarget.company ? ` at ${undoTarget.company}` : ''}. If the listing is still active, it will become eligible in Discover Jobs and Best Matches again.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 justify-end">
              <button type="button" onClick={() => setUndoTarget(null)} className="jp-button secondary !min-h-[34px]">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const targetId = undoTarget.id;
                  setUndoTarget(null);
                  await act(`/applications/${targetId}/undo-applied`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ restore_to: 'saved' }),
                  });
                  onToast?.('Moved back to Saved Jobs and restored to discovery.');
                }}
                className="jp-button secondary !min-h-[34px] !border-[#F06B68]/40 !text-[#F4B0AE]"
              >
                Move to Saved
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const targetId = undoTarget.id;
                  setUndoTarget(null);
                  await act(`/applications/${targetId}/undo-applied`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ restore_to: 'none' }),
                  });
                  onToast?.('Applied status removed — job restored to discovery.');
                }}
                className="jp-button primary !min-h-[34px]"
              >
                Restore to Discovery
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
