'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bookmark,
  BriefcaseBusiness,
  Building2,
  Clock3,
  ExternalLink,
  LayoutGrid,
  List,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { CompanyAvatar, StatusBadge } from './components';

const API = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://127.0.0.1:8002/api';

function formatScanToast(prefix: string, d: any) {
  const ing = d.ingestion || d;
  const disc = d.discovery || {};
  const parts: string[] = [];
  if (disc.companies_discovered || ing.companies_discovered) {
    parts.push(`${disc.companies_discovered ?? ing.companies_discovered} discovered`);
  }
  if (disc.companies_verified || ing.companies_verified) {
    parts.push(`${disc.companies_verified ?? ing.companies_verified} verified`);
  }
  if (ing.companies_scanned !== undefined) parts.push(`${ing.companies_scanned} scanned`);
  if (ing.jobs_fetched !== undefined) parts.push(`${ing.jobs_fetched} found`);
  if (ing.new_jobs !== undefined) parts.push(`${ing.new_jobs} new`);
  if (ing.updated_jobs !== undefined) parts.push(`${ing.updated_jobs} updated`);
  if (ing.closed_jobs !== undefined) parts.push(`${ing.closed_jobs} closed`);
  if (ing.errors?.length) parts.push(`${ing.errors.length} failed`);
  return `${prefix}: ${parts.join(' · ') || 'Done'}`;
}

export function DiscoverJobs({
  initialQuery = '',
  jobMode = 'all',
  onModeChange,
  resumes = [],
  selectedResumeId = null,
  onResumeChange,
  onToast,
}: {
  initialQuery?: string;
  jobMode?: 'all' | 'technical' | 'non_technical';
  onModeChange?: (m: 'all' | 'technical' | 'non_technical') => void;
  resumes?: any[];
  selectedResumeId?: number | null;
  onResumeChange?: (id: number | null) => void;
  onToast?: (message: string) => void;
}) {
  const [jobs, setJobs] = useState<any[]>([]);
  const [matches, setMatches] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [health, setHealth] = useState<any>(null);
  const [search, setSearch] = useState(initialQuery);
  const [role, setRole] = useState('');
  const [location, setLocation] = useState('');
  const [work, setWork] = useState('');
  const [atsFilter, setAtsFilter] = useState('');
  const [sortBy, setSortBy] = useState('match');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [details, setDetails] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [compareData, setCompareData] = useState<any>(null);

  async function load() {
    setLoading(true);
    try {
      const qs = `?mode=${encodeURIComponent(jobMode)}${selectedResumeId ? `&resume_id=${selectedResumeId}` : ''}`;
      const [j, m, h, c] = await Promise.all(
        [`jobs${qs}`, `matches${qs}`, 'discovery/health', 'companies'].map(async (x) => {
          const r = await fetch(`${API}/${x}`);
          const d = await r.json();
          if (!r.ok) throw Error(d.detail || `${x}: ${r.status}`);
          return d;
        })
      );
      setJobs(j.items || []);
      setMatches(m.items || []);
      setHealth(h);
      setCompanies(c.items || []);
      setError('');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setSearch(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    load();
  }, [jobMode, selectedResumeId]);

  const matchMap = useMemo(
    () => Object.fromEntries(matches.map((x) => [x.job_id, x])),
    [matches]
  );

  const logoMap = useMemo(
    () => Object.fromEntries(companies.map((c) => [c.name.toLowerCase(), c.logo_url])),
    [companies]
  );

  const locations = useMemo(
    () => [...new Set(jobs.map((j) => j.location).filter(Boolean))].sort(),
    [jobs]
  );

  const atsList = useMemo(
    () => [...new Set(jobs.map((j) => j.ats || j.source).filter(Boolean))].sort(),
    [jobs]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const r = role.trim().toLowerCase();
    const list = jobs.filter((j) => {
      if (q && !`${j.title} ${j.company} ${j.location} ${j.description || ''}`.toLowerCase().includes(q)) return false;
      if (r && !j.title.toLowerCase().includes(r)) return false;
      if (location && j.location !== location) return false;
      if (work) {
        const wt = `${j.workplace_type || ''} ${j.location || ''}`.toLowerCase();
        if (!wt.includes(work.toLowerCase())) return false;
      }
      if (atsFilter && (j.ats || j.source) !== atsFilter) return false;
      return true;
    });
    if (sortBy === 'match') {
      list.sort((a, b) => (matchMap[b.id]?.score ?? b.match_score ?? 0) - (matchMap[a.id]?.score ?? a.match_score ?? 0));
    } else if (sortBy === 'posted') {
      list.sort((a, b) => (b.posted || '').localeCompare(a.posted || ''));
    } else if (sortBy === 'company') {
      list.sort((a, b) => (a.company || '').localeCompare(b.company || ''));
    }
    return list;
  }, [jobs, search, role, location, work, atsFilter, sortBy, matchMap]);

  async function runAction(label: string, path: string, method = 'POST', body?: any) {
    setBusy(label);
    try {
      const r = await fetch(`${API}${path}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || `${label} failed`);
      if (path === '/matches/recalculate') {
        onToast?.(`Matches recalculated: ${d.recalculated} jobs · ${d.high_matches} strong fits (avg ${d.average_score}%)`);
      } else {
        onToast?.(formatScanToast(label, d));
      }
      await load();
    } catch (e: any) {
      onToast?.(e.message);
    } finally {
      setBusy('');
    }
  }

  async function saveJob(jobId: number) {
    try {
      const r = await fetch(`${API}/applications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          job_id: jobId,
          status: 'saved',
          resume_id: selectedResumeId,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail);
      onToast?.(
        d.duplicate
          ? 'Job is already saved in Applications'
          : `Saved to Applications${d.resume_name ? ` (linked to ${d.resume_name})` : ''}`
      );
    } catch (e: any) {
      onToast?.(e.message);
    }
  }

  async function compareResumes(jobId: number) {
    try {
      const r = await fetch(`${API}/resumes/compare/${jobId}`);
      const d = await r.json();
      if (!r.ok) throw Error(d.detail);
      setCompareData(d);
    } catch (e: any) {
      onToast?.(e.message);
    }
  }

  return (
    <>
      <section className="jp-card panel mt-4">
        <div className="panel-heading !mb-3">
          <div>
            <h2>Discovery Command Bar</h2>
            <p>
              Automatically discover companies, verify official career sites, and collect open vacancies
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              disabled={!!busy}
              className="jp-button primary"
              onClick={() => runAction('Global Discovery', '/discovery/run', 'POST', { limit: 8 })}
            >
              <Sparkles size={13} />
              {busy === 'Global Discovery' ? 'Discovering…' : 'Discover New Companies'}
            </button>
            <button
              disabled={!!busy}
              className="jp-button secondary"
              onClick={() => runAction('Scan Verified', '/scan')}
            >
              <Activity size={13} />
              {busy === 'Scan Verified' ? 'Scanning…' : 'Scan All Verified'}
            </button>
            <button
              disabled={!!busy}
              className="jp-button secondary"
              onClick={() => runAction('Retry Failed', '/scan/retry-failed')}
            >
              <RotateCcw size={13} />
              Retry Failed
            </button>
            <button
              disabled={!!busy}
              className="jp-button secondary"
              onClick={() => runAction('Recalculate Matches', '/matches/recalculate')}
            >
              <Sparkles size={13} />
              Recalculate Matches
            </button>
          </div>
        </div>

        {health ? (
          <>
            <div className="stat-grid !mb-0">
              <HealthStat
                label="Discovery source"
                value={health.provider?.name || 'Public ATS Directory'}
                hint={health.provider?.search_api_configured ? 'Web Search API active' : 'Zero-config directory active'}
              />
              <HealthStat
                label="Verified companies"
                value={health.verified_companies}
                hint={`${health.discovered_companies} pending / review · ${health.failed_companies || 0} failed`}
              />
              <HealthStat
                label="Active vacancies"
                value={health.jobs_open}
                hint={`${health.jobs_stored} total stored · ${health.jobs_fetched} last fetched`}
              />
              <HealthStat
                label="Next scheduled scan"
                value={health.next_scheduled_scan ? new Date(health.next_scheduled_scan).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Manual'}
                hint={`${health.scan_frequency || 'daily'} at 6:00 AM IST · startup recovery`}
              />
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {Object.entries(health.connector_health || {}).map(([key, v]: any) => (
                <span
                  key={key}
                  className={`status-badge ${v.working > 0 ? 'success' : v.status.includes('unsupported') ? 'warning' : 'neutral'}`}
                >
                  {v.name || key}: {v.working}/{v.configured}
                </span>
              ))}
            </div>
          </>
        ) : (
          <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
        )}
      </section>

      <section className="jp-card panel mt-4">
        <div className="panel-heading !mb-2">
          <div>
            <h2>Open opportunities</h2>
            <p>
              Showing {filtered.length} of {jobs.length} active postings · sorted by {sortBy}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#e5e8ee] bg-[#fafbfc] p-0.5">
              <button
                type="button"
                aria-label="Card view"
                onClick={() => setViewMode('cards')}
                className={`rounded-md p-1.5 ${viewMode === 'cards' ? 'bg-white shadow-sm text-[#6652dd]' : 'text-[#8b94a4]'}`}
              >
                <LayoutGrid size={14} />
              </button>
              <button
                type="button"
                aria-label="Table view"
                onClick={() => setViewMode('table')}
                className={`rounded-md p-1.5 ${viewMode === 'table' ? 'bg-white shadow-sm text-[#6652dd]' : 'text-[#8b94a4]'}`}
              >
                <List size={14} />
              </button>
            </div>
            <button className="jp-button secondary" disabled={loading || !!busy} onClick={load}>
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
          </div>
        </div>

        <div className="filter-row !mt-0 !mb-2 pb-2 border-b border-[#f0f1f4]">
          <div className="flex items-center gap-1.5 flex-wrap">
            {([
              ['technical', 'Technical'],
              ['non_technical', 'Non-Technical'],
              ['all', 'All Jobs'],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => onModeChange?.(val)}
                className={`rounded-full px-3 py-1 text-[10px] font-semibold ${
                  jobMode === val ? 'bg-[#7865ed] text-white' : 'bg-[#f1f3f6] text-[#596579]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {resumes.length > 0 && (
            <select
              aria-label="Filter by resume"
              className="filter-select ml-auto"
              value={selectedResumeId ?? ''}
              onChange={(e) => onResumeChange?.(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">All / default resume</option>
              {resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  Resume: {r.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="filter-row">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={14} className="absolute left-3 top-2.5 text-[#98a1b1]" />
            <input
              aria-label="Search jobs"
              className="field !pl-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, company, skills, description…"
            />
          </div>
          <input
            aria-label="Role filter"
            className="field !w-auto min-w-[130px]"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            placeholder="Role contains…"
          />
          <select aria-label="Location filter" className="filter-select" value={location} onChange={(e) => setLocation(e.target.value)}>
            <option value="">All locations</option>
            {locations.map((x) => (
              <option key={x} value={x}>{x}</option>
            ))}
          </select>
          <select aria-label="Work mode filter" className="filter-select" value={work} onChange={(e) => setWork(e.target.value)}>
            <option value="">All work modes</option>
            <option value="Remote">Remote</option>
            <option value="Hybrid">Hybrid</option>
            <option value="On-site">On-site</option>
          </select>
          <select aria-label="ATS filter" className="filter-select" value={atsFilter} onChange={(e) => setAtsFilter(e.target.value)}>
            <option value="">All ATS</option>
            {atsList.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <select aria-label="Sort by" className="filter-select" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="match">Sort: Best match</option>
            <option value="posted">Sort: Most recent</option>
            <option value="company">Sort: Company A–Z</option>
          </select>
        </div>

        {error && (
          <div className="mb-3 rounded-lg border border-[#f2d5d8] bg-[#fff5f6] px-3 py-2 text-xs text-[#a53f4b]">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-2 mt-3">
            {[1, 2, 3, 4].map((k) => (
              <div key={k} className="h-20 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : viewMode === 'table' ? (
          <div className="overflow-x-auto mt-2">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#e7eaf0] text-[10px] uppercase tracking-wider text-[#778196]">
                  <th className="py-2.5 pr-3">Role & Company</th>
                  <th className="py-2.5 pr-3">Location</th>
                  <th className="py-2.5 pr-3">Mode</th>
                  <th className="py-2.5 pr-3">ATS</th>
                  <th className="py-2.5 pr-3">Match</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, 120).map((j) => {
                  const m = matchMap[j.id];
                  const score = m?.score ?? j.match_score ?? 0;
                  return (
                    <tr key={j.id} className="border-b border-[#f1f3f6] hover:bg-[#faf9ff]">
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2.5">
                          <CompanyAvatar name={j.company} logoUrl={logoMap[j.company?.toLowerCase()]} size={28} />
                          <div>
                            <a href={j.url} target="_blank" rel="noreferrer" className="font-semibold text-[#172033] hover:text-[#6652dd]">
                              {j.title}
                            </a>
                            <div className="text-[10px] text-[#818b9a]">{j.company}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-[#596579]">{j.location || '—'}</td>
                      <td className="py-2.5 pr-3 text-[#596579]">{j.workplace_type || '—'}</td>
                      <td className="py-2.5 pr-3"><span className="job-tag">{j.ats || j.source}</span></td>
                      <td className="py-2.5 pr-3">
                        <span className={`match-pill ${score < 65 ? 'neutral' : ''}`}>{score}%</span>
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <button onClick={() => saveJob(j.id)} className="jp-link mr-2">Save</button>
                        <a href={j.apply_url || j.url} target="_blank" rel="noreferrer" className="jp-link">
                          Apply <ExternalLink size={11} />
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="data-list mt-2">
            {filtered.slice(0, 100).map((j) => {
              const m = matchMap[j.id];
              const score = m?.score ?? j.match_score ?? 0;
              const isOpen = details === j.id;
              return (
                <article className="data-row !items-start !py-4" key={j.id}>
                  <CompanyAvatar name={j.company} logoUrl={logoMap[j.company?.toLowerCase()]} size={38} />
                  <div className="job-main">
                    <div className="flex flex-wrap items-center gap-2">
                      <a href={j.url} target="_blank" rel="noreferrer" className="job-title !text-[13px] hover:text-[#6652dd]">
                        {j.title}
                      </a>
                      {j.salary && <span className="job-tag !bg-[#eaf7f0] !text-[#147653]">{j.salary}</span>}
                    </div>
                    <div className="job-meta !text-[10px]">
                      <strong>{j.company}</strong> · <MapPin size={10} className="inline" /> {j.location || 'Not specified'} ·{' '}
                      <Clock3 size={10} className="inline" /> {j.posted ? new Date(j.posted).toLocaleDateString() : 'Date unavailable'}
                    </div>
                    <div className="job-tags">
                      <span className={`job-tag ${j.job_category === 'non_technical' ? '!bg-[#fff4e6] !text-[#a65f0d]' : '!bg-[#edf4ff] !text-[#3b66b0]'}`}>
                        {j.job_category === 'non_technical' ? 'Non-Technical' : 'Technical'}
                      </span>
                      <span className="job-tag">{j.ats || j.source}</span>
                      {j.workplace_type && <span className="job-tag">{j.workplace_type}</span>}
                      {j.employment_type && <span className="job-tag">{j.employment_type}</span>}
                      {j.experience_requirements && <span className="job-tag">{j.experience_requirements}</span>}
                      {(m?.matched_skills || []).slice(0, 4).map((s: string) => (
                        <span key={s} className="job-tag !bg-[#f0edff] !text-[#5742c0]">✓ {s}</span>
                      ))}
                    </div>

                    {isOpen && (
                      <div className="mt-3 rounded-xl border border-[#e7eaf0] bg-[#f8f9fb] p-3.5 text-xs leading-6 text-[#455065]">
                        {m && (
                          <div className="mb-3 rounded-lg bg-white p-3 border border-[#edf0f4]">
                            <div className="font-semibold text-[#172033] mb-1">Match Breakdown (JobPilot estimate — not an employer ATS score)</div>
                            <p className="text-[11px] text-[#667085]">{m.explanation}</p>
                            {m.missing_required_skills?.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-1">
                                <span className="text-[10px] font-semibold text-[#a65f0d]">Missing required:</span>
                                {m.missing_required_skills.slice(0, 8).map((s: string) => (
                                  <span key={s} className="job-tag !bg-[#fff3e1] !text-[#a65f0d]">{s}</span>
                                ))}
                              </div>
                            )}
                            {m.eligibility_warnings?.length > 0 && (
                              <ul className="mt-2 list-disc ml-4 text-[10px] text-[#b34750]">
                                {m.eligibility_warnings.map((w: string, idx: number) => <li key={idx}>{w}</li>)}
                              </ul>
                            )}
                          </div>
                        )}
                        <div className="flex flex-wrap gap-4 mb-2 text-[11px] text-[#667085]">
                          <span><strong>Experience:</strong> {j.experience_requirements || 'Not stated'}</span>
                          <span><strong>Education:</strong> {j.education_requirements || 'Not stated'}</span>
                          <span><strong>Source:</strong> {j.ats || j.source}</span>
                        </div>
                        <p className="whitespace-pre-wrap text-[11px] max-h-60 overflow-y-auto">
                          {j.description || 'No description provided by employer.'}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <span className={`match-pill ${score < 65 ? 'neutral' : ''}`}>{score}% fit</span>
                    <div className="flex gap-1.5">
                      <button className="jp-button secondary !min-h-[28px] !px-2.5" onClick={() => setDetails(isOpen ? null : j.id)}>
                        {isOpen ? 'Hide' : 'Details'}
                      </button>
                      {resumes.length > 1 && (
                        <button className="jp-button secondary !min-h-[28px] !px-2.5" onClick={() => compareResumes(j.id)}>
                          Compare
                        </button>
                      )}
                      <button className="jp-button primary !min-h-[28px] !px-2.5" onClick={() => saveJob(j.id)}>
                        <Bookmark size={11} /> Save
                      </button>
                    </div>
                    <a className="jp-link" href={j.apply_url || j.url} target="_blank" rel="noreferrer">
                      Official Apply <ExternalLink size={11} />
                    </a>
                  </div>
                </article>
              );
            })}
            {!filtered.length && (
              <div className="empty-state">
                <div className="empty-icon"><BriefcaseBusiness size={20} /></div>
                <h3>{jobs.length ? 'No jobs match these filters' : 'No active jobs collected yet'}</h3>
                <p>
                  {jobs.length
                    ? 'Clear a filter or broaden your search.'
                    : 'Click "Discover New Companies" above to automatically find verified companies and pull their live job postings.'}
                </p>
              </div>
            )}
          </div>
        )}
      </section>
      {compareData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4" onClick={() => setCompareData(null)}>
          <div className="jp-card max-w-lg w-full p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start">
              <div>
                <h2 className="font-bold text-sm">Resume Match Comparison</h2>
                <p className="text-xs text-[#778196]">{compareData.job_title} @ {compareData.company}</p>
              </div>
              <button onClick={() => setCompareData(null)} className="top-icon"><X size={16} /></button>
            </div>
            <div className="space-y-2">
              {(compareData.comparisons || []).map((c: any, idx: number) => (
                <div key={c.resume_id} className={`rounded-lg border p-3 text-xs ${idx === 0 ? 'border-[#7865ed] bg-[#f7f5ff]' : 'border-[#edf0f4]'}`}>
                  <div className="flex justify-between items-center font-bold">
                    <span>{c.resume_name} {idx === 0 && <span className="ml-1 text-[10px] text-[#6652dd]">(Best fit)</span>}</span>
                    <span className="match-pill">{c.score}% match</span>
                  </div>
                  <div className="text-[11px] text-[#596579] mt-1">{c.explanation}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function HealthStat({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return (
    <div className="stat-card !min-h-[88px] !p-3">
      <div className="stat-card-top">{label}</div>
      <div className="stat-value !text-[15px] !mt-1.5 truncate">{value}</div>
      <div className="stat-caption !mt-1">{hint}</div>
    </div>
  );
}

export function CompanyScanList({
  items,
  onReload,
  onToast,
}: {
  items: any[];
  onReload?: () => void;
  onToast?: (message: string) => void;
}) {
  const [busy, setBusy] = useState<number | null>(null);
  const [filter, setFilter] = useState('all');
  const [runs, setRuns] = useState<any[]>([]);
  const [detail, setDetail] = useState<any>(null);

  async function loadRuns() {
    try {
      const r = await fetch(`${API}/scan-runs`);
      const d = await r.json();
      if (r.ok) setRuns(d.items || []);
    } catch {}
  }

  async function openDetail(id: number) {
    try {
      const r = await fetch(`${API}/companies/${id}`);
      const d = await r.json();
      if (r.ok) setDetail(d);
    } catch (e: any) {
      onToast?.(e.message);
    }
  }

  useEffect(() => {
    loadRuns();
  }, []);

  const filtered = items.filter((c) => filter === 'all' || c.verification === filter);

  return (
    <>
      <section className="jp-card panel mt-4">
        <div className="panel-heading">
          <div>
            <h2>Company Directory & Verification</h2>
            <p>{items.length} tracked companies · click any company for intelligence & scan history</p>
          </div>
          <div className="flex flex-wrap gap-1">
            {['all', 'verified', 'needs_review', 'verification_pending', 'discovered', 'failed'].map((st) => (
              <button
                key={st}
                onClick={() => setFilter(st)}
                className={`rounded-full px-2.5 py-1 text-[10px] font-semibold capitalize ${
                  filter === st
                    ? 'bg-[#7865ed] text-white'
                    : 'bg-[#f1f3f6] text-[#596579] hover:bg-[#e7e5fb]'
                }`}
              >
                {st.replaceAll('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#e7eaf0] text-[10px] uppercase tracking-wider text-[#778196]">
                <th className="py-2 pr-3">Company</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">ATS</th>
                <th className="py-2 pr-3">Jobs</th>
                <th className="py-2 pr-3">Last scan</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id} className="border-b border-[#f1f3f6] hover:bg-[#faf9ff]">
                  <td className="py-2.5 pr-3">
                    <button onClick={() => openDetail(c.id)} className="flex items-center gap-2.5 text-left">
                      <CompanyAvatar name={c.name} logoUrl={c.logo_url} size={30} />
                      <div>
                        <div className="font-semibold text-[#172033] hover:text-[#6652dd]">{c.name}</div>
                        <div className="text-[10px] text-[#818b9a] truncate max-w-[230px]">{c.careers_url}</div>
                      </div>
                    </button>
                  </td>
                  <td className="py-2.5 pr-3"><StatusBadge status={c.verification} /></td>
                  <td className="py-2.5 pr-3"><span className="job-tag">{c.ats}</span></td>
                  <td className="py-2.5 pr-3 text-[#455065]">
                    <strong>{c.open_jobs ?? 0}</strong> open
                    {c.relevant_jobs > 0 && <span className="text-[#168760] ml-1">({c.relevant_jobs} fit)</span>}
                  </td>
                  <td className="py-2.5 pr-3 text-[10px] text-[#818b9a]">
                    {c.last_scan ? new Date(c.last_scan).toLocaleString() : 'Never'}
                  </td>
                  <td className="py-2.5 text-right whitespace-nowrap space-x-1.5">
                    <button
                      onClick={() => openDetail(c.id)}
                      className="jp-button secondary !min-h-[26px] !px-2"
                    >
                      Profile
                    </button>
                    {c.verification !== 'verified' && (
                      <button
                        disabled={busy === c.id}
                        className="jp-button secondary !min-h-[26px] !px-2"
                        onClick={async () => {
                          setBusy(c.id);
                          try {
                            const r = await fetch(`${API}/companies/${c.id}/verify`, {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ auto_probe: true }),
                            });
                            const d = await r.json();
                            if (!r.ok) throw Error(d.detail);
                            onToast?.(`${c.name}: ${d.verification} (${d.jobs_found ?? 0} jobs found)`);
                            onReload?.();
                          } catch (e: any) {
                            onToast?.(e.message);
                          } finally {
                            setBusy(null);
                          }
                        }}
                      >
                        Re-verify
                      </button>
                    )}
                    <button
                      disabled={busy === c.id || c.verification !== 'verified'}
                      className="jp-button primary !min-h-[26px] !px-2.5"
                      onClick={async () => {
                        setBusy(c.id);
                        try {
                          const r = await fetch(`${API}/companies/${c.id}/scan`, { method: 'POST' });
                          const d = await r.json();
                          if (!r.ok) throw Error(d.detail || 'Company scan failed');
                          onToast?.(formatScanToast(c.name, d));
                          await loadRuns();
                          onReload?.();
                        } catch (e: any) {
                          onToast?.(e.message);
                        } finally {
                          setBusy(null);
                        }
                      }}
                    >
                      {busy === c.id ? 'Scanning…' : 'Scan'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filtered.length && (
            <p className="text-xs text-[#8b94a4] py-6 text-center">No companies match this filter.</p>
          )}
        </div>
      </section>

      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4" onClick={() => setDetail(null)}>
          <div className="jp-card max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-4 mb-4">
              <div className="flex items-center gap-3">
                <CompanyAvatar name={detail.company.name} logoUrl={detail.company.logo_url} size={42} />
                <div>
                  <h2 className="text-lg font-bold text-[#172033]">{detail.company.name}</h2>
                  <p className="text-xs text-[#778196]">{detail.company.domain} · {detail.company.ats}</p>
                </div>
              </div>
              <button onClick={() => setDetail(null)} className="top-icon" aria-label="Close"><X size={18} /></button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
              <HealthStat label="Status" value={detail.company.verification.replaceAll('_', ' ')} hint={detail.company.integration_health} />
              <HealthStat label="Open jobs" value={detail.company.open_jobs} hint={`${detail.company.relevant_jobs} relevant`} />
              <HealthStat label="Source" value={detail.company.discovery_source} hint={detail.company.watchlisted ? 'Watchlisted' : 'Standard'} />
              <HealthStat label="Last ok scan" value={detail.company.last_successful_scan ? new Date(detail.company.last_successful_scan).toLocaleDateString() : 'Never'} hint={detail.company.ats} />
            </div>
            <div className="rounded-lg bg-[#f8f9fb] p-3 text-xs text-[#455065] mb-4 space-y-1">
              <div><strong>Official website:</strong> {detail.company.official_website || '—'}</div>
              <div><strong>Careers URL:</strong> <a href={detail.company.careers_url} target="_blank" rel="noreferrer" className="text-[#6652dd] underline">{detail.company.careers_url}</a></div>
              <div><strong>Verification evidence:</strong> {detail.company.evidence || 'None recorded'}</div>
              {detail.company.last_error && <div className="text-[#b34750]"><strong>Last error:</strong> {detail.company.last_error}</div>}
            </div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#778196] mb-2">Scan history</h3>
            <div className="space-y-1.5 mb-4">
              {(detail.scan_history || []).slice(0, 6).map((h: any) => (
                <div key={h.id} className="flex items-center justify-between rounded-lg border border-[#edf0f4] px-3 py-2 text-[11px]">
                  <span>{new Date(h.created).toLocaleString()} · {h.method || h.ats}</span>
                  <span>
                    <StatusBadge status={h.status} /> {h.jobs_found} found · +{h.new_jobs} new · {h.duration_ms}ms
                  </span>
                </div>
              ))}
              {!detail.scan_history?.length && <p className="text-xs text-[#8b94a4]">No scan logs recorded yet.</p>}
            </div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#778196] mb-2">Available vacancies ({detail.jobs?.length || 0})</h3>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {(detail.jobs || []).slice(0, 20).map((j: any) => (
                <div key={j.id} className="flex items-center justify-between rounded-lg border border-[#edf0f4] px-3 py-2 text-xs">
                  <a href={j.url} target="_blank" rel="noreferrer" className="font-medium hover:text-[#6652dd]">{j.title}</a>
                  <span className="text-[10px] text-[#818b9a]">{j.location || '—'} · {j.match_score ?? 0}% fit</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <section className="jp-card panel mt-4">
        <div className="panel-heading !mb-2">
          <div>
            <h2>Recent scan runs</h2>
            <p>Full audit trail of automated and manual discovery runs</p>
          </div>
        </div>
        <div className="space-y-2">
          {runs.slice(0, 8).map((run) => (
            <div key={run.id} className="rounded-lg border border-[#edf0f4] px-3 py-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-[#172033]">
                  {new Date(run.started).toLocaleString()} <StatusBadge status={run.status} />
                </div>
                <div className="text-[11px] text-[#596579]">
                  {run.companies_discovered > 0 && `${run.companies_discovered} discovered · `}
                  {run.companies_verified > 0 && `${run.companies_verified} verified · `}
                  {run.companies_scanned} scanned · {run.jobs_fetched} fetched ·{' '}
                  <strong className="text-[#168760]">+{run.new_jobs} new</strong> · {run.updated_jobs} updated · {run.closed_jobs} closed
                </div>
              </div>
              {run.errors?.length > 0 && (
                <div className="mt-1 text-[10px] text-[#b34750]">
                  {run.errors.map((e: any) => `${e.company || e.stage}: ${e.error}`).join(' · ')}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

export function DiscoveryControls({
  onReload,
  onToast,
}: {
  onReload?: () => void;
  onToast?: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <section className="jp-card panel mt-4">
      <div className="panel-heading !mb-0">
        <div>
          <h2>Automated Company Discovery</h2>
          <p>
            Probes public ATS directories & optional web search APIs, verifies ownership, and scans all verified boards.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            className="jp-button primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await fetch(`${API}/discovery/run`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ limit: 10 }),
                });
                const d = await r.json();
                if (!r.ok) throw Error(d.detail || 'Discovery failed');
                onToast?.(formatScanToast('Global Discovery', d));
                onReload?.();
              } catch (e: any) {
                onToast?.(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Building2 size={13} />
            {busy ? 'Discovering…' : 'Discover & Scan Companies'}
          </button>
        </div>
      </div>
    </section>
  );
}

export function DiscoverySetup({ searchApiConfigured = false }: { searchApiConfigured?: boolean }) {
  return (
    <section className="jp-card panel mt-4">
      <div className="panel-heading !mb-2">
        <div>
          <h2>Company Discovery Sources</h2>
          <p>
            Built-in Public ATS Directory: <strong className="text-[#168760]">Active</strong> · Optional Web Search API:{' '}
            <strong className={searchApiConfigured ? 'text-[#168760]' : 'text-[#a76516]'}>
              {searchApiConfigured ? 'Configured' : 'Not configured'}
            </strong>
          </p>
        </div>
      </div>
      <p className="text-xs leading-6 text-[#596579]">
        JobPilot automatically discovers and verifies companies from its public ATS directory without any API key. To expand discovery with live web search, copy <code>.env.example</code> to <code>.env</code> and set <code>COMPANY_SEARCH_URL</code> + <code>COMPANY_SEARCH_KEY</code> (or <code>BING_SEARCH_KEY</code>), then restart the API.
      </p>
    </section>
  );
}
