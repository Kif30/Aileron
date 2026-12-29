'use client';

import { useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  FileText,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Cpu,
} from 'lucide-react';
import { CompanyScanList, DiscoveryControls, DiscoverySetup, DiscoverJobs } from './discovery-components';
import { StatusBadge } from './components';
import ResumeLibrary from './resume-library';
import AtsOptimizer from './ats-optimizer';
import AgentView from '@/features/agent/agent-view';

const API = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://127.0.0.1:8002/api';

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

export default function FeaturePage({
  name,
  initialQuery = '',
  jobMode = 'all',
  onModeChange,
  resumes = [],
  selectedResumeId = null,
  onResumeChange,
  onToast,
}: {
  name: string;
  initialQuery?: string;
  jobMode?: 'all' | 'technical' | 'non_technical';
  onModeChange?: (m: 'all' | 'technical' | 'non_technical') => void;
  resumes?: any[];
  selectedResumeId?: number | null;
  onResumeChange?: (id: number | null) => void;
  onToast?: (message: string) => void;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [versions, setVersions] = useState<any[]>([]);
  const [aiStatus, setAiStatus] = useState<any>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  const [company, setCompany] = useState({ name: '', careers_url: '', official_website: '', ats: 'auto' });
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

  async function load() {
    try {
      const qs = `?mode=${encodeURIComponent(jobMode)}${selectedResumeId ? `&resume_id=${selectedResumeId}` : ''}`;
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
          : `jobs${qs}`;
      if (name === 'Resume Library' || name === 'ATS Optimizer' || name === 'AI Agent') {
        return;
      }
      const r = await fetch(`${API}/${endpoint}`);
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || `${endpoint} returned ${r.status}`);
      setItems(name === 'Discover jobs' ? [] : d.items || []);
      if (name === 'Settings') {
        if (d.preferences) setPrefs(d.preferences);
        setSearchApiConfigured(Boolean(d.search_api_configured));
        setAiStatus(d.ai || null);
      }
      if (name === 'Resume studio') {
        const [pr, vr] = await Promise.all([
          fetch(`${API}/profile`).then((x) => x.json()),
          fetch(`${API}/resumes/versions`).then((x) => x.json()),
        ]);
        if (pr.profile) setProfile((cur) => ({ ...cur, ...pr.profile }));
        setVersions(vr.items || []);
      }
    } catch (e: any) {
      setMessage(e.message || 'API unavailable. Start JobPilot with start.ps1.');
    }
  }

  useEffect(() => {
    setMessage('');
    load();
  }, [name, jobMode, selectedResumeId]);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  async function act(path: string, options: RequestInit = {}) {
    setBusy(true);
    setMessage('');
    try {
      const r = await fetch(`${API}${path}`, options);
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || `Request failed (${r.status})`);
      const result =
        d.text ||
        d.message ||
        d.integrity_note ||
        (d.verification ? `Company status: ${d.verification} (${d.jobs_found ?? 0} jobs found)` : '') ||
        (Array.isArray(d.questions) ? d.questions.join('\n• ') : d.questions) ||
        d.status ||
        'Saved successfully.';
      setMessage(String(result));
      onToast?.(String(result).slice(0, 140));
      await load();
    } catch (e: any) {
      setMessage(e.message);
      onToast?.(e.message);
    } finally {
      setBusy(false);
    }
  }

  const title = name === 'Resume studio' ? 'Resume Studio' : name;

  return (
    <main className="content-wrap">
      <div className="page-heading">
        <div>
          <div className="eyebrow">JobPilot workspace</div>
          <h1>{title}</h1>
          <p>Local-first career intelligence backed by live verified company sources.</p>
        </div>
        <button disabled={busy} onClick={load} className="jp-button secondary">
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {message && (
        <div className="mb-4 whitespace-pre-wrap rounded-xl border border-[#dfd9fb] bg-[#f4f2ff] p-3.5 text-xs text-[#4b38b5] break-words">
          {message}
        </div>
      )}

      {name === 'Discover jobs' && (
        <DiscoverJobs
          initialQuery={initialQuery}
          jobMode={jobMode}
          onModeChange={onModeChange}
          resumes={resumes}
          selectedResumeId={selectedResumeId}
          onResumeChange={onResumeChange}
          onToast={onToast}
        />
      )}

      {name === 'Resume Library' && (
        <ResumeLibrary onToast={onToast} onSelectDefault={(id) => onResumeChange?.(id)} />
      )}

      {name === 'ATS Optimizer' && <AtsOptimizer onToast={onToast} />}

      {name === 'AI Agent' && (
        <AgentView
          jobMode={jobMode}
          selectedResumeId={selectedResumeId}
          resumes={resumes}
          onToast={onToast}
        />
      )}

      {name === 'Companies' && (
        <>
          <DiscoveryControls onReload={load} onToast={onToast} />
          <CompanyScanList items={items} onReload={load} onToast={onToast} />
          <section className="jp-card panel mt-4">
            <h2 className="font-bold text-sm">Add company manually (watchlist)</h2>
            <p className="text-xs text-[#778196] mt-1">
              JobPilot probes the official website, verifies ownership, detects the ATS provider, and checks public job accessibility.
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
            <div className="mt-3 flex gap-2">
              <button
                disabled={busy || !company.name || !company.careers_url}
                onClick={() => act('/companies', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(company) })}
                className="jp-button primary"
              >
                <Plus size={13} /> Register & Verify Company
              </button>
              <button disabled={busy} onClick={() => act('/scan', { method: 'POST' })} className="jp-button secondary">
                <Search size={13} /> Scan All Verified Boards
              </button>
            </div>
          </section>
        </>
      )}

      {name === 'AI matches' && (
        <>
          <div className="mb-3 rounded-xl border border-[#e7eaf0] bg-white px-4 py-2.5 text-[11px] text-[#596579] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              {([
                ['technical', 'Technical'],
                ['non_technical', 'Non-Technical'],
                ['all', 'All Jobs'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  onClick={() => onModeChange?.(val)}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                    jobMode === val ? 'bg-[#7865ed] text-white' : 'bg-[#f1f3f6] text-[#596579]'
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
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <span>Scores are internal estimates — <strong>not employer ATS scores</strong>.</span>
            <button
              disabled={busy}
              className="jp-button secondary !min-h-[28px]"
              onClick={() => act('/matches/recalculate', { method: 'POST' })}
            >
              <Sparkles size={12} /> Recalculate
            </button>
          </div>
          <div className="space-y-3">
            {items.slice(0, 60).map((m: any) => (
              <article key={m.job_id} className="jp-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <a href={m.url} target="_blank" rel="noreferrer" className="text-sm font-bold text-[#172033] hover:text-[#6652dd]">
                      {m.title}
                    </a>
                    <div className="text-xs text-[#778196] mt-0.5">
                      {m.company} · {m.location || 'Location unspecified'} {m.workplace_type ? `· ${m.workplace_type}` : ''}
                    </div>
                  </div>
                  <span className={`match-pill !text-xs ${m.score < 65 ? 'neutral' : ''}`}>{m.score}% match</span>
                </div>
                <p className="text-xs text-[#596579] mt-2">{m.explanation}</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-[10px]">
                  {[
                    ['Technical', m.technical_score],
                    ['Role fit', m.role_score],
                    ['Location', m.location_score],
                    ['Experience', m.experience_score],
                  ].map(([lbl, val]: any) => (
                    <div key={lbl} className="rounded-lg bg-[#f8f9fb] p-2">
                      <div className="flex justify-between text-[#667085] mb-1"><span>{lbl}</span><strong>{val}%</strong></div>
                      <div className="h-1.5 rounded bg-[#e7eaf0] overflow-hidden">
                        <div className="h-full bg-[#7865ed]" style={{ width: `${val}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {(m.matched_skills || []).map((s: string) => (
                    <span key={s} className="job-tag !bg-[#eaf7f0] !text-[#147653]">✓ {s}</span>
                  ))}
                  {(m.missing_required_skills || []).slice(0, 6).map((s: string) => (
                    <span key={s} className="job-tag !bg-[#fff3e1] !text-[#a65f0d]">− {s}</span>
                  ))}
                  {(m.missing_preferred_skills || []).slice(0, 4).map((s: string) => (
                    <span key={s} className="job-tag">○ {s} (pref)</span>
                  ))}
                </div>
                {m.eligibility_warnings?.length > 0 && (
                  <div className="mt-2 flex items-start gap-1.5 text-[11px] text-[#a65f0d]">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                    <span>{m.eligibility_warnings.join(' · ')}</span>
                  </div>
                )}
                <div className="mt-3 pt-2.5 border-t border-[#f0f1f4] flex flex-wrap gap-2">
                  <button
                    className="jp-button secondary !min-h-[28px]"
                    onClick={() => act(`/resumes/tailor/${m.job_id}`, { method: 'POST' })}
                  >
                    <FileText size={12} /> Tailor Resume
                  </button>
                  <a className="jp-button secondary !min-h-[28px]" href={`${API}/jobs/${m.job_id}/resume.docx`}>
                    <Download size={12} /> DOCX
                  </a>
                  <a className="jp-button secondary !min-h-[28px]" href={`${API}/jobs/${m.job_id}/resume.pdf`}>
                    <Download size={12} /> PDF
                  </a>
                  <button
                    className="jp-button primary !min-h-[28px]"
                    onClick={() =>
                      act('/applications', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          job_id: m.job_id,
                          status: 'saved',
                          resume_id: selectedResumeId,
                        }),
                      })
                    }
                  >
                    Save job
                  </button>
                  <a className="jp-link ml-auto" href={m.apply_url || m.url} target="_blank" rel="noreferrer">
                    Official Apply <ExternalLink size={12} />
                  </a>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      {name === 'Resume studio' && (
        <>
          <section className="jp-card panel">
            <div className="flex items-start gap-4">
              <div className="h-11 w-11 rounded-xl bg-[#f0edff] text-[#6652dd] grid place-items-center"><Upload size={20} /></div>
              <div>
                <h2 className="font-bold text-sm">Upload master resume</h2>
                <p className="text-xs text-[#778196] mt-0.5">PDF or DOCX · 10 MB max · parsed 100% locally</p>
              </div>
            </div>
            <input
              type="file"
              accept=".pdf,.docx"
              className="mt-4 block text-xs"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const fd = new FormData();
                fd.append('file', f);
                try {
                  const r = await fetch(`${API}/resumes`, { method: 'POST', body: fd });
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
          <section className="jp-card panel mt-4">
            <h2 className="font-bold text-sm">Editable candidate profile</h2>
            <div className="form-grid mt-3">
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
              rows={4}
              placeholder="Evidence-backed professional summary"
              value={profile.summary}
              onChange={(e) => setProfile({ ...profile, summary: e.target.value })}
            />
            <button
              onClick={() => act('/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(profile) })}
              className="jp-button primary mt-3"
            >
              Save candidate profile
            </button>
          </section>
          <section className="jp-card panel mt-4">
            <h2 className="font-bold text-sm mb-2">Resume version history ({versions.length})</h2>
            <div className="space-y-2">
              {versions.map((v) => (
                <div key={v.id} className="rounded-lg border border-[#edf0f4] p-3 text-xs">
                  <div className="flex justify-between items-center">
                    <strong>{v.label}</strong>
                    <span className="text-[10px] text-[#818b9a]">{new Date(v.created).toLocaleString()}</span>
                  </div>
                  <p className="text-[11px] text-[#596579] mt-1">{v.notes}</p>
                  {v.job_id && (
                    <div className="flex gap-2 mt-2">
                      <a className="jp-link" href={`${API}/jobs/${v.job_id}/resume.docx`}><Download size={11} /> DOCX</a>
                      <a className="jp-link" href={`${API}/jobs/${v.job_id}/resume.pdf`}><Download size={11} /> PDF</a>
                    </div>
                  )}
                </div>
              ))}
              {!versions.length && <p className="text-xs text-[#8b94a4]">Upload a resume or tailor one from AI Matches to track versions here.</p>}
            </div>
          </section>
        </>
      )}

      {name === 'Settings' && (
        <>
          <DiscoverySetup searchApiConfigured={searchApiConfigured} />
          <section className="jp-card panel mt-4">
            <h2 className="font-bold text-sm">Candidate job preferences</h2>
            <p className="text-xs text-[#778196] mt-0.5">Used to rank matches, filter opportunities, and steer automated discovery.</p>
            {(['technical_roles', 'non_technical_roles', 'locations', 'experience', 'work_modes'] as const).map((k) => (
              <label key={k} className="block mt-3 text-xs font-semibold capitalize text-[#344054]">
                {k.replaceAll('_', ' ')}
                <textarea
                  className="field-area mt-1 font-normal"
                  rows={2}
                  value={(prefs[k] || []).join(', ')}
                  onChange={(e) => setPrefs({ ...prefs, [k]: e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean) })}
                />
              </label>
            ))}
            <label className="block mt-3 text-xs font-semibold text-[#344054]">
              Automated scan schedule
              <select
                value={prefs.scan_frequency || 'daily'}
                onChange={(e) => setPrefs({ ...prefs, scan_frequency: e.target.value })}
                className="filter-select ml-3"
              >
                <option value="daily">Once daily (6:00 AM IST + startup recovery)</option>
                <option value="weekly">Once weekly</option>
                <option value="manual">Manual only</option>
              </select>
            </label>
            <button
              onClick={() => act('/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ preferences: prefs }) })}
              className="jp-button primary mt-4"
            >
              Save preferences
            </button>
          </section>
          <section className="jp-card panel mt-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu size={16} className="text-[#6652dd]" />
                <h2 className="font-bold text-sm">Local AI (Ollama)</h2>
              </div>
              <StatusBadge status={aiStatus?.status || 'unknown'} />
            </div>
            <p className="text-xs text-[#596579] mt-2">
              {aiStatus?.privacy || '100% local — personal candidate data is never sent to cloud AI services.'}
            </p>
            {aiStatus?.selected_model && (
              <p className="text-xs text-[#168760] mt-1">
                Active model: <strong>{aiStatus.selected_model}</strong> · Installed: {(aiStatus.models || []).join(', ')}
              </p>
            )}
            <button onClick={() => act('/ai/status')} className="jp-button secondary mt-3">
              Check Ollama health
            </button>
          </section>
        </>
      )}

      {name === 'Applications' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {['saved', 'ready_to_apply', 'applied', 'assessment', 'interview_scheduled', 'interview_completed', 'offer', 'rejected', 'withdrawn'].map((s) => (
            <div className="jp-card p-4" key={s}>
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#778196] font-bold mb-2">
                <span>{s.replaceAll('_', ' ')}</span>
                <span className="rounded-full bg-[#f1f3f6] px-2 py-0.5 text-[#344054]">
                  {items.filter((x) => x.status === s).length}
                </span>
              </div>
              <div className="space-y-2">
                {items.filter((x) => x.status === s).map((x) => (
                  <div key={x.id} className="rounded-lg border border-[#edf0f4] p-2.5 text-xs">
                    <div className="font-semibold text-[#172033]">{x.job}</div>
                    {x.company && <div className="text-[10px] text-[#778196]">{x.company}</div>}
                    {x.resume_name && (
                      <div className="mt-1 text-[10px] text-[#5742c0] font-medium">
                        Resume: {x.resume_name}{x.resume_version_id ? ` (v#${x.resume_version_id})` : ''}
                      </div>
                    )}
                    <select
                      aria-label="Update application status"
                      value={x.status}
                      onChange={(e) => act(`/applications/${x.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: e.target.value }) })}
                      className="filter-select mt-2 w-full"
                    >
                      {['saved', 'ready_to_apply', 'applied', 'assessment', 'interview_scheduled', 'interview_completed', 'offer', 'rejected', 'withdrawn'].map((v) => (
                        <option key={v} value={v}>{v.replaceAll('_', ' ')}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {name === 'Cover Letters' && (
        <section className="jp-card panel">
          <h2 className="font-bold text-sm">Generate evidence-backed cover letter</h2>
          <p className="text-xs text-[#778196] mt-0.5">Uses only your saved profile and verified skills. Review before sending.</p>
          <div className="mt-4 space-y-2 max-h-[60vh] overflow-y-auto">
            {items.slice(0, 40).map((j) => (
              <div key={j.id} className="flex items-center justify-between border-b border-[#f0f1f4] py-2.5 text-xs">
                <div>
                  <span className="font-semibold text-[#172033]">{j.title}</span>
                  <span className="text-[#778196]"> · {j.company}</span>
                </div>
                <button
                  className="jp-button secondary !min-h-[26px]"
                  onClick={() => act(`/jobs/${j.id}/cover-letter`, { method: 'POST' })}
                >
                  Draft
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {name === 'Interview Preparation' && (
        <section className="jp-card panel">
          <h2 className="font-bold text-sm">Role-specific practice questions</h2>
          <p className="text-xs text-[#778196] mt-0.5">Uses local Ollama when running, with deterministic fallback prompts otherwise.</p>
          <div className="mt-4 space-y-2 max-h-[60vh] overflow-y-auto">
            {items.slice(0, 40).map((j) => (
              <div key={j.id} className="flex items-center justify-between border-b border-[#f0f1f4] py-2.5 text-xs">
                <div>
                  <span className="font-semibold text-[#172033]">{j.title}</span>
                  <span className="text-[#778196]"> · {j.company}</span>
                </div>
                <button
                  className="jp-button secondary !min-h-[26px]"
                  onClick={() => act('/interview/questions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ job_id: j.id }) })}
                >
                  Generate questions
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {name === 'Skill Intelligence' && (
        <section className="jp-card panel">
          <h2 className="font-bold text-sm mb-1">In-demand skills vs. your profile</h2>
          <p className="text-xs text-[#778196] mb-4">Extracted from all active job descriptions currently stored in JobPilot.</p>
          <div className="space-y-2.5">
            {items.map((sk: any) => (
              <div key={sk.skill} className="grid grid-cols-[140px_1fr_90px] items-center gap-3 text-xs">
                <span className="font-semibold capitalize text-[#172033] flex items-center gap-1.5">
                  {sk.candidate_has_skill && <CheckCircle2 size={12} className="text-[#168760]" />}
                  {sk.skill}
                </span>
                <div className="h-2.5 rounded-full bg-[#f0f1f5] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${sk.candidate_has_skill ? 'bg-[#168760]' : 'bg-[#7865ed]'}`}
                    style={{ width: `${Math.min(100, sk.pct || Math.round((sk.demand / Math.max(1, items[0]?.demand || 1)) * 100))}%` }}
                  />
                </div>
                <span className="text-right text-[10px] text-[#667085]">{sk.demand} jobs ({sk.pct ?? 0}%)</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {name === 'Notifications' && (
        <section className="jp-card panel">
          <div className="space-y-2">
            {items.map((n: any) => (
              <div key={n.id} className="flex items-center justify-between border-b border-[#f0f1f4] py-2.5 text-xs">
                <div>
                  <div className={n.read ? 'text-[#778196]' : 'font-semibold text-[#172033]'}>{n.message}</div>
                  <div className="text-[10px] text-[#8b94a4]">{new Date(n.created).toLocaleString()}</div>
                </div>
                {!n.read && (
                  <button onClick={() => act(`/notifications/${n.id}`, { method: 'PATCH' })} className="jp-link">
                    Mark read
                  </button>
                )}
              </div>
            ))}
            {!items.length && <p className="text-xs text-[#8b94a4]">No notifications yet.</p>}
          </div>
        </section>
      )}
    </main>
  );
}
