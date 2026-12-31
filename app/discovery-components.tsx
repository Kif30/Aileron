'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowUpRight,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  Clock3,
  Heart,
  MapPin,
  Radar,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { CompanyAvatar, StatusBadge } from './components';
import { API_BASE as API } from '@/lib/api/client';
import DiscoveryMap from '@/components/global-scan/DiscoveryMap';
import GlobalScanOverlay, { GlobalScanResult } from '@/components/global-scan/GlobalScanOverlay';
import { SanitizedJobDescription } from '@/components/jobs/SanitizedJobDescription';
import { cleanHtmlText, formatFresherLabel, isDescriptionIncomplete } from '@/lib/utils/format';

function formatScanToast(prefix: string, d: any) {
  const ing = d.ingestion || d;
  const parts: string[] = [];
  if (ing.companies_scanned !== undefined) parts.push(`${ing.companies_scanned} scanned`);
  if (ing.jobs_fetched !== undefined) parts.push(`${ing.jobs_fetched} found`);
  if (ing.new_jobs !== undefined) parts.push(`+${ing.new_jobs} new`);
  if (ing.updated_jobs !== undefined) parts.push(`${ing.updated_jobs} updated`);
  return `${prefix}: ${parts.join(' · ') || 'Done'}`;
}

export function DiscoverJobs({
  initialQuery = '',
  initialFeed = 'best_matches',
  jobMode = 'all',
  onModeChange,
  resumes = [],
  selectedResumeId = null,
  onResumeChange,
  appStatusByJob = {},
  jobsEpoch = 0,
  onToggleSave,
  onMarkApplied,
  onOptimizeSaved,
  onNavigate,
  onToast,
}: {
  initialQuery?: string;
  initialFeed?: 'best_matches' | 'all_fresher' | 'needs_review' | 'all';
  jobMode?: 'all' | 'technical' | 'non_technical';
  onModeChange?: (m: 'all' | 'technical' | 'non_technical') => void;
  resumes?: any[];
  selectedResumeId?: number | null;
  onResumeChange?: (id: number | null) => void;
  appStatusByJob?: Record<number, string>;
  jobsEpoch?: number;
  onToggleSave?: (jobId: number) => void;
  onMarkApplied?: (jobId: number, meta?: { title?: string; company?: string }) => void;
  onOptimizeSaved?: (jobId: number) => void;
  onNavigate?: (page: string) => void;
  onToast?: (message: string) => void;
}) {
  const router = useRouter();
  const [jobs, setJobs] = useState<any[]>([]);
  const [matches, setMatches] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [health, setHealth] = useState<any>(null);
  const [search, setSearch] = useState(initialQuery);
  const [role, setRole] = useState('');
  const [location, setLocation] = useState('');
  const [work, setWork] = useState('');
  const [atsFilter, setAtsFilter] = useState('');
  const [expFilter, setExpFilter] = useState('');
  const [remoteFilter, setRemoteFilter] = useState('');
  const [postedDays, setPostedDays] = useState('');
  const [salaryFilter, setSalaryFilter] = useState('');
  const [fresherOnly, setFresherOnly] = useState(false);
  const [feedTab, setFeedTab] = useState<'best_matches' | 'all_fresher' | 'needs_review' | 'all'>(initialFeed);
  const [sourceTypeFilter, setSourceTypeFilter] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [excludeApplied, setExcludeApplied] = useState(true);
  const [sortBy, setSortBy] = useState('match');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [showRadar, setShowRadar] = useState(false);
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [selectedJobDetail, setSelectedJobDetail] = useState<any>(null);
  const [filterCounts, setFilterCounts] = useState<any>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(true);
  const [compareData, setCompareData] = useState<any>(null);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [overlayTitle, setOverlayTitle] = useState('GLOBAL SCAN');
  const [overlayResult, setOverlayResult] = useState<GlobalScanResult | null>(null);

  useEffect(() => {
    setFeedTab(initialFeed);
  }, [initialFeed]);

  async function load() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('mode', jobMode);
      params.set('sort', sortBy);
      params.set('page_size', '200');
      if (selectedResumeId) params.set('resume_id', String(selectedResumeId));
      if (search.trim()) params.set('q', search.trim());
      if (role.trim()) params.set('role', role.trim());
      if (location) params.set('location', location);
      if (work) params.set('work_mode', work);
      if (atsFilter) params.set('ats', atsFilter);
      if (expFilter) params.set('experience', expFilter);
      if (remoteFilter) params.set('remote_eligibility', remoteFilter);
      if (postedDays) params.set('posted_days', postedDays);
      if (salaryFilter) params.set('salary', salaryFilter);
      if (feedTab && feedTab !== 'all') params.set('feed', feedTab);
      if (sourceTypeFilter) params.set('source_type', sourceTypeFilter);
      if (fresherOnly) params.set('fresher_only', 'true');
      if (verifiedOnly) params.set('verified_only', 'true');
      params.set('exclude_applied', excludeApplied ? 'true' : 'false');
      if (!excludeApplied) params.set('show_applied', 'true');

      const mqs = `?mode=${encodeURIComponent(jobMode)}${selectedResumeId ? `&resume_id=${selectedResumeId}` : ''}&exclude_applied=${excludeApplied ? 'true' : 'false'}`;
      const [j, m, h, c] = await Promise.all(
        [`jobs?${params.toString()}`, `matches${mqs}`, 'discovery/health', 'companies'].map(async (x) => {
          const r = await fetch(`${API}/${x}`, { credentials: 'include' });
          const d = await r.json();
          if (!r.ok) throw Error(d.detail || `${x}: ${r.status}`);
          return d;
        })
      );
      const list = j.items || [];
      setJobs(list);
      setFilterCounts(j.filter_counts || null);
      setMatches(m.items || []);
      setHealth(h);
      setCompanies(c.items || []);
      setSelectedJobId((cur) => (list.some((it: any) => it.id === cur) ? cur : list[0]?.id ?? null));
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
  }, [jobMode, selectedResumeId, feedTab, sourceTypeFilter, fresherOnly, verifiedOnly, excludeApplied, expFilter, remoteFilter, postedDays, salaryFilter, atsFilter, location, work, sortBy, jobsEpoch]);

  const matchMap = useMemo(() => Object.fromEntries(matches.map((x) => [x.job_id, x])), [matches]);
  const logoMap = useMemo(() => Object.fromEntries(companies.map((c) => [c.name.toLowerCase(), c.logo_url])), [companies]);
  const companyNames = useMemo(() => companies.map((c) => c.name).filter(Boolean), [companies]);
  const locations = useMemo(() => [...new Set(jobs.map((j) => j.location).filter(Boolean))].sort(), [jobs]);
  const atsList = useMemo(() => [...new Set(jobs.map((j) => j.ats || j.source).filter(Boolean))].sort(), [jobs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const r = role.trim().toLowerCase();
    return jobs.filter((j) => {
      if (q && !`${j.title} ${j.company} ${j.location} ${j.description || ''}`.toLowerCase().includes(q)) return false;
      if (r && !j.title.toLowerCase().includes(r)) return false;
      return true;
    });
  }, [jobs, search, role]);

  const selectedJob = useMemo(
    () => filtered.find((j) => j.id === selectedJobId) || filtered[0] || null,
    [filtered, selectedJobId]
  );

  useEffect(() => {
    if (!selectedJob?.id) {
      setSelectedJobDetail(null);
      return;
    }
    if (selectedJob.description) {
      setSelectedJobDetail(selectedJob);
      return;
    }
    fetch(`${API}/jobs/${selectedJob.id}`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.job) setSelectedJobDetail(d.job);
      })
      .catch(() => {});
  }, [selectedJob?.id]);

  const selectedMatch = selectedJob ? matchMap[selectedJob.id] : null;
  const selectedStatus = selectedJob ? appStatusByJob[selectedJob.id] : undefined;
  const isSelectedSaved = selectedStatus === 'saved';
  const isSelectedApplied = Boolean(
    selectedJob?.is_applied ||
      (selectedStatus && ['applied', 'assessment', 'interview_scheduled', 'interview_completed', 'offer', 'rejected', 'withdrawn'].includes(selectedStatus))
  );
  const selectedDescHtml =
    selectedJobDetail?.id === selectedJob?.id
      ? selectedJobDetail?.role_description_html || selectedJobDetail?.description_html || ''
      : '';
  const selectedDesc = cleanHtmlText(
    selectedJobDetail?.id === selectedJob?.id ? selectedJobDetail?.description : selectedJob?.description
  );

  async function runOverlayAction(label: string, path: string, body?: any) {
    setBusy(label);
    setOverlayTitle(label.toUpperCase());
    setOverlayResult(null);
    setOverlayOpen(true);
    try {
      const r = await fetch(`${API}${path}`, {
        method: 'POST',
        credentials: 'include',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || `${label} failed`);
      const ing = d.ingestion || d;
      setOverlayResult({
        companiesScanned: ing.companies_scanned ?? 0,
        fetchedJobs: ing.jobs_fetched ?? 0,
        newJobs: ing.new_jobs ?? 0,
        updatedJobs: ing.updated_jobs ?? 0,
      });
      await load();
    } catch (e: any) {
      setOverlayResult({ error: e.message });
    } finally {
      setBusy('');
    }
  }

  async function compareResumes(jobId: number) {
    try {
      const r = await fetch(`${API}/resumes/compare/${jobId}`, { credentials: 'include' });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail);
      setCompareData(d);
    } catch (e: any) {
      onToast?.(e.message);
    }
  }

  function clearFilters() {
    setSearch(''); setRole(''); setLocation(''); setWork(''); setAtsFilter('');
    setExpFilter(''); setRemoteFilter(''); setPostedDays(''); setSalaryFilter('');
    setSourceTypeFilter(''); setFresherOnly(false); setVerifiedOnly(false); setExcludeApplied(true);
  }

  const activeChips: { label: string; clear: () => void }[] = [];
  if (location) activeChips.push({ label: location, clear: () => setLocation('') });
  if (work) activeChips.push({ label: work, clear: () => setWork('') });
  if (expFilter) activeChips.push({ label: formatFresherLabel(expFilter), clear: () => setExpFilter('') });
  if (remoteFilter) activeChips.push({ label: remoteFilter.replaceAll('_', ' '), clear: () => setRemoteFilter('') });
  if (postedDays) activeChips.push({ label: `Last ${postedDays}d`, clear: () => setPostedDays('') });
  if (salaryFilter) activeChips.push({ label: `Salary: ${salaryFilter}`, clear: () => setSalaryFilter('') });
  if (sourceTypeFilter) activeChips.push({ label: sourceTypeFilter.replaceAll('_', ' '), clear: () => setSourceTypeFilter('') });
  if (fresherOnly) activeChips.push({ label: 'Fresher only', clear: () => setFresherOnly(false) });
  if (verifiedOnly) activeChips.push({ label: 'Verified only', clear: () => setVerifiedOnly(false) });
  if (!excludeApplied) activeChips.push({ label: 'Showing Applied Jobs', clear: () => setExcludeApplied(true) });

  const feedTabs: { val: 'best_matches' | 'all_fresher' | 'needs_review' | 'all'; label: string }[] = [
    { val: 'best_matches', label: `Best Matches${filterCounts ? ` (${filterCounts.feed_best_matches ?? 0})` : ''}` },
    { val: 'all_fresher', label: `All Fresher${filterCounts ? ` (${filterCounts.feed_all_fresher ?? 0})` : ''}` },
    { val: 'needs_review', label: `Needs Review${filterCounts ? ` (${filterCounts.feed_needs_review ?? 0})` : ''}` },
    { val: 'all', label: 'All Active' },
  ];

  return (
    <div className="space-y-4">
      {/* Discovery Radar Panel — Flat Dotted World Map (replaces old spinning Earth!) */}
      {showRadar && (
        <section className="space-y-2.5">
          <DiscoveryMap scanning={!!busy} liveCompanies={companyNames} compact />
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#B9B2AF]">
            <span>
              {health ? `${health.jobs_open?.toLocaleString()} active openings across ${health.verified_companies} verified official boards` : 'Monitoring official employer endpoints'}
            </span>
            <button type="button" onClick={() => setShowRadar(false)} className="jp-link text-[11px]">
              Hide Map
            </button>
          </div>
        </section>
      )}

      {/* Command Bar */}
      <section className="rounded-2xl bg-[#19191B]/90 border border-[#F4F1ED]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-full bg-[#111112] border border-[#F4F1ED]/10">
          {feedTabs.map((t) => {
            const act = feedTab === t.val;
            return (
              <button
                key={t.val}
                type="button"
                onClick={() => setFeedTab(t.val)}
                className={`relative rounded-full px-3.5 py-1.5 text-[11.5px] font-semibold transition ${
                  act ? 'text-[#111112]' : 'text-[#B9B2AF] hover:text-white'
                }`}
              >
                {act && (
                  <motion.span
                    layoutId="aileron-feed-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 rounded-full bg-[#E44747]"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowRadar((v) => !v)}
            className="jp-button secondary !min-h-[34px] !px-3.5"
          >
            <Radar size={13} className="text-[#F06B68]" /> {showRadar ? 'Hide Map' : 'Show Map'}
          </button>
          <button
            type="button"
            disabled={!!busy}
            className="jp-button primary !min-h-[34px] !px-4"
            onClick={() => runOverlayAction('Discovering New Companies', '/discovery/run', { limit: 8 })}
          >
            <Radar size={13} /> Global Scan
          </button>
          <button
            type="button"
            disabled={!!busy}
            className="jp-button secondary !min-h-[34px] !px-3.5"
            onClick={() => runOverlayAction('Scanning Verified Boards', '/scan')}
          >
            <Activity size={13} /> Scan Verified
          </button>
          <button
            type="button"
            disabled={!!busy}
            className="jp-button secondary !min-h-[34px] !px-3.5"
            onClick={async () => {
              setBusy('retry');
              try {
                const r = await fetch(`${API}/scan/retry-failed`, { method: 'POST', credentials: 'include' });
                const d = await r.json();
                onToast?.(formatScanToast('Retry Failed', d));
                await load();
              } catch (e: any) { onToast?.(e.message); } finally { setBusy(''); }
            }}
          >
            <RotateCcw size={13} /> Retry Failed
          </button>
        </div>
      </section>

      {/* Search & Filters */}
      <section className="jp-card px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={14} className="absolute left-3.5 top-3 text-[#858083]" />
            <input
              aria-label="Search jobs"
              className="field !pl-9 !rounded-full"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, company, or skill…"
            />
          </div>

          <select aria-label="Track mode" className="filter-select" value={jobMode} onChange={(e) => onModeChange?.(e.target.value as any)}>
            <option value="all">All Tracks</option>
            <option value="technical">Technical</option>
            <option value="non_technical">Non-Technical</option>
          </select>

          {resumes.length > 0 && (
            <select aria-label="Match resume" className="filter-select" value={selectedResumeId ?? ''} onChange={(e) => onResumeChange?.(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Default profile</option>
              {resumes.map((r) => <option key={r.id} value={r.id}>Resume: {r.name}</option>)}
            </select>
          )}

          <select aria-label="Sort by" className="filter-select" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="match">Sort: Best match</option>
            <option value="posted">Sort: Newest</option>
            <option value="salary">Sort: Salary</option>
            <option value="company">Sort: Company</option>
          </select>

          <button
            type="button"
            onClick={() => setExcludeApplied((v) => !v)}
            className={`jp-button !min-h-[34px] !px-3.5 border ${
              excludeApplied
                ? 'bg-[#252426] border-[#F06B68]/40 text-[#F4B0AE]'
                : 'bg-[#E44747]/20 border-[#E44747]/60 text-[#F4F1ED]'
            }`}
            title="Hide Applied Jobs is enabled by default. Click to inspect previously applied listings."
          >
            <CheckCircle2 size={13} />
            {excludeApplied
              ? `Hide Applied Jobs${filterCounts?.applied_suppressed ? ` (${filterCounts.applied_suppressed})` : ''}`
              : 'Show Applied Jobs'}
          </button>

          <button type="button" onClick={() => setFiltersOpen(!filtersOpen)} className={`jp-button ${filtersOpen ? 'primary' : 'secondary'} !min-h-[34px]`}>
            <SlidersHorizontal size={13} /> Filters {activeChips.length > 0 ? `(${activeChips.length})` : ''}
          </button>

          <button type="button" className="studio-icon-btn" aria-label="Refresh results" onClick={load}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {filtersOpen && (
          <div className="pt-3 border-t border-[#F4F1ED]/10 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs">
            <select className="filter-select w-full" value={location} onChange={(e) => setLocation(e.target.value)}>
              <option value="">Any location</option>
              <option value="bengaluru">Bengaluru (all localities)</option>
              <option value="bengaluru_or_remote">Bengaluru + Remote India</option>
              <option value="tumakuru">Tumakuru</option>
              <option value="remote_india">Remote India</option>
              <option value="remote_worldwide">Remote Worldwide</option>
              {locations.slice(0, 30).map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <select className="filter-select w-full" value={expFilter} onChange={(e) => setExpFilter(e.target.value)}>
              <option value="">Any experience</option>
              <option value="fresher">Fresher / Entry (all)</option>
              <option value="explicit_fresher">Explicit fresher eligible</option>
              <option value="entry_0_2">Entry-level, 0–2 years</option>
              <option value="internship_trainee">Internship / trainee</option>
              <option value="explicitly_fresher_friendly">Explicitly fresher (strict)</option>
              <option value="internship">Internship</option>
              <option value="graduate_programme">Graduate programme</option>
              <option value="0_1_years">0–1 years</option>
              <option value="0_2_years">0–2 years</option>
              <option value="experience_unclear">Experience unclear</option>
              <option value="experienced_only">Experienced only</option>
            </select>
            <select className="filter-select w-full" value={remoteFilter} onChange={(e) => setRemoteFilter(e.target.value)}>
              <option value="">Any remote rule</option>
              <option value="india_eligible">India eligible</option>
              <option value="worldwide_remote">Worldwide remote</option>
              <option value="asia_eligible">Asia / APAC</option>
              <option value="country_restricted">Country restricted</option>
            </select>
            <select className="filter-select w-full" value={work} onChange={(e) => setWork(e.target.value)}>
              <option value="">Any work mode</option>
              <option value="Remote">Remote</option>
              <option value="Hybrid">Hybrid</option>
              <option value="On-site">On-site</option>
            </select>
            <select className="filter-select w-full" value={postedDays} onChange={(e) => setPostedDays(e.target.value)}>
              <option value="">Any date</option>
              <option value="1">Today</option>
              <option value="3">Last 3 days</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
            </select>
            <select className="filter-select w-full" value={sourceTypeFilter} onChange={(e) => setSourceTypeFilter(e.target.value)}>
              <option value="">All sources</option>
              <option value="official_ats">Official ATS</option>
              <option value="job_portal">Job portal</option>
            </select>
            <select className="filter-select w-full" value={atsFilter} onChange={(e) => setAtsFilter(e.target.value)}>
              <option value="">Any ATS/Portal</option>
              {atsList.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <select className="filter-select w-full" value={salaryFilter} onChange={(e) => setSalaryFilter(e.target.value)}>
              <option value="">Any salary</option>
              <option value="undisclosed">Not disclosed</option>
              <option value="under_3">Under ₹3 LPA</option>
              <option value="3_5">₹3–5 LPA</option>
              <option value="5_8">₹5–8 LPA</option>
              <option value="8_12">₹8–12 LPA</option>
              <option value="12_plus">₹12+ LPA</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#F4B0AE]">
              <input type="checkbox" checked={fresherOnly} onChange={(e) => setFresherOnly(e.target.checked)} /> Fresher only
            </label>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#B9B2AF]">
              <input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} /> Verified company
            </label>
            <button type="button" onClick={clearFilters} className="jp-link justify-self-end">Clear all</button>
          </div>
        )}

        {activeChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {activeChips.map((ch) => (
              <button
                key={ch.label}
                type="button"
                onClick={ch.clear}
                className="inline-flex items-center gap-1 rounded-full bg-[#E44747]/15 border border-[#E44747]/35 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#F4B0AE]"
              >
                {ch.label} <X size={11} />
              </button>
            ))}
            <button type="button" onClick={clearFilters} className="jp-link text-[11px] ml-1">Clear all</button>
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-xl border border-[#E44747]/40 bg-[#E44747]/10 px-4 py-3 text-xs text-[#F4F1ED]">{error}</div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#B9B2AF]">
        <span>
          Showing <strong className="font-num text-[#F4F1ED]">{filtered.length}</strong> opportunities
          {health ? ` · ${health.jobs_open?.toLocaleString()} total active across ${health.verified_companies} verified boards` : ''}
        </span>
        <span className="text-[11px] text-[#858083]">Click any listing to read the complete description inside Aileron</span>
      </div>

      {loading ? (
        <div className="discover-split">
          <div className="space-y-3">
            {[1, 2, 3, 4].map((k) => <div key={k} className="h-28 animate-pulse rounded-2xl bg-[#252426]" />)}
          </div>
          <div className="h-96 animate-pulse rounded-2xl bg-[#252426]" />
        </div>
      ) : !filtered.length ? (
        <div className="empty-state">
          <div className="empty-icon"><BriefcaseBusiness size={20} /></div>
          <h3>No matching opportunities in this feed</h3>
          <p>Switch to &ldquo;All Fresher&rdquo; or &ldquo;Needs Review&rdquo;, clear filters, or run Global Scan.</p>
          <div className="empty-action flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => { setFeedTab('all_fresher'); clearFilters(); }} className="jp-button secondary">
              View All Fresher Jobs
            </button>
            <button type="button" onClick={() => runOverlayAction('Discovering New Companies', '/discovery/run', { limit: 8 })} className="jp-button primary">
              Launch Global Scan
            </button>
          </div>
        </div>
      ) : (
        <div className="discover-split">
          {/* Left Job List */}
          <div className="discover-list-scroll">
            {filtered.slice(0, 120).map((j) => {
              const m = matchMap[j.id];
              const score = m?.score ?? j.match_score ?? 0;
              const isSelected = selectedJob?.id === j.id;
              const jStatus = appStatusByJob[j.id];
              return (
                <div
                  key={j.id}
                  onClick={() => setSelectedJobId(j.id)}
                  className={`job-card-item cursor-pointer ${isSelected ? 'selected' : ''}`}
                >
                  <CompanyAvatar name={j.company} logoUrl={logoMap[j.company?.toLowerCase()]} size={40} />
                  <div className="job-main">
                    <div className="flex items-start justify-between gap-2">
                      <div className="job-title">{j.title}</div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`match-pill ${score < 60 ? 'neutral' : ''}`}>{score}%</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleSave?.(j.id);
                          }}
                          title={jStatus === 'saved' ? 'Remove from Saved Jobs' : 'Save job'}
                          aria-label={jStatus === 'saved' ? 'Unsave job' : 'Save job'}
                          className={`h-7 w-7 rounded-full border grid place-items-center transition ${
                            jStatus
                              ? 'bg-[#E44747]/18 border-[#E44747]/50 text-[#E44747]'
                              : 'bg-[#F4F1ED]/[0.04] border-[#F4F1ED]/10 text-[#B9B2AF] hover:border-[#E44747] hover:text-[#E44747]'
                          }`}
                        >
                          <Heart size={12} className={jStatus ? 'fill-current' : ''} />
                        </button>
                      </div>
                    </div>
                    <div className="job-meta">
                      <strong className="text-[#E6E0DC]">{j.company}</strong> · {j.location || 'Unspecified'}
                    </div>
                    <div className="job-tags">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          router.push(`/jobs/${j.id}`);
                        }}
                        className="job-tag !bg-[#E44747] !border-[#E44747] !text-[#F4F1ED] hover:!bg-[#C93636] cursor-pointer transition"
                      >
                        View Job
                      </button>
                      {(j.is_applied || (jStatus && ['applied', 'assessment', 'interview_scheduled', 'interview_completed', 'offer', 'rejected', 'withdrawn'].includes(jStatus))) ? (
                        <span className="job-tag !border-[#F06B68]/45 !bg-[#F06B68]/15 !text-[#F4B0AE]">
                          Applied
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onMarkApplied?.(j.id, { title: j.title, company: j.company });
                          }}
                          className="job-tag !border-[#E44747]/35 hover:!bg-[#E44747]/20 !text-[#F4B0AE] cursor-pointer transition"
                        >
                          Mark as Applied
                        </button>
                      )}
                      <span className={`job-tag ${j.job_category === 'non_technical' ? '!border-[#E44747]/30 !text-[#F4B0AE]' : '!border-[#E44747]/30 !text-[#F4B0AE]'}`}>
                        {j.job_category === 'non_technical' ? 'Non-Tech' : 'Technical'}
                      </span>
                      {j.is_fresher_friendly ? (
                        <span className="job-tag !border-[#E44747]/40 !bg-[#E44747]/15 !text-[#F4F1ED]">
                          {j.experience_bucket_label || formatFresherLabel(j.fresher_category)}
                        </span>
                      ) : j.fresher_category === 'experience_unclear' ? (
                        <span className="job-tag !border-[#858083]/45 !text-[#B9B2AF]">
                          Experience unclear
                        </span>
                      ) : null}
                      {j.remote_eligibility && j.remote_eligibility !== 'eligibility_unclear' && (
                        <span className={`job-tag ${j.remote_eligibility === 'country_restricted' ? '!border-[#E44747]/30 !text-[#F06B68]' : ''}`}>
                          {j.remote_eligibility.replaceAll('_', ' ')}
                        </span>
                      )}
                      <span className="job-tag uppercase">{j.ats || j.source}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Sticky Internal Job Detail Pane */}
          {selectedJob && (
            <motion.aside
              key={selectedJob.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              className="discover-detail-pane jp-card p-6 space-y-5"
            >
              <div className="flex items-start gap-3.5">
                <CompanyAvatar name={selectedJob.company} logoUrl={logoMap[selectedJob.company?.toLowerCase()]} size={48} />
                <div className="min-w-0 flex-1">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#F06B68]">
                    {selectedJob.source_type === 'job_portal' ? 'Public Portal' : 'Official Company ATS'} · {selectedJob.ats || selectedJob.source}
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold leading-snug text-[#F4F1ED] mt-0.5">
                    {selectedJob.title}
                  </h2>
                  <div className="text-xs text-[#B9B2AF] mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <strong className="text-[#E6E0DC]">{selectedJob.company}</strong>
                    <span className="inline-flex items-center gap-1"><MapPin size={12} /> {selectedJob.location || 'Not stated'}</span>
                    <span className="inline-flex items-center gap-1"><Clock3 size={12} /> {selectedJob.posted ? new Date(selectedJob.posted).toLocaleDateString() : 'Date unavailable'}</span>
                  </div>
                </div>
              </div>

              {/* Explicit Action Bar — primary opens INTERNAL /jobs/[id] route */}
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/jobs/${selectedJob.id}`}
                  className="jp-button primary"
                >
                  View Job <ArrowUpRight size={14} />
                </Link>
                <button
                  type="button"
                  onClick={() => onToggleSave?.(selectedJob.id)}
                  className={`jp-button border ${
                    selectedStatus
                      ? 'bg-[#9E262D]/22 border-[#E44747]/55 text-[#F4F1ED]'
                      : 'bg-[#302D30] border-[#393539] text-[#F4F1ED] hover:border-[#E44747]'
                  }`}
                >
                  <Heart size={13} className={selectedStatus ? 'fill-[#E44747] text-[#E44747]' : ''} />
                  {isSelectedSaved ? 'Saved' : selectedStatus ? 'Tracked' : 'Save Job'}
                </button>
                {!isSelectedApplied ? (
                  <button type="button" onClick={() => onMarkApplied?.(selectedJob.id, { title: selectedJob.title, company: selectedJob.company })} className="jp-button secondary">
                    <CheckCircle2 size={13} /> Mark as Applied
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F06B68]/15 border border-[#F06B68]/35 px-3 py-1.5 text-[11px] font-semibold text-[#F4B0AE]">
                    <CheckCircle2 size={12} /> Applied
                  </span>
                )}
                <button type="button" onClick={() => onNavigate?.('Applications')} className="jp-link text-[11.5px]">
                  Track
                </button>
                {resumes.length > 1 && (
                  <button type="button" onClick={() => compareResumes(selectedJob.id)} className="jp-button secondary !min-h-[34px]">
                    <Sparkles size={13} /> Compare Resumes
                  </button>
                )}
              </div>

              {/* Saved-Job-Only ATS Optimization Banner */}
              <div className="rounded-xl bg-[#19191B] border border-[#E44747]/28 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                <span className="text-[#B9B2AF] flex items-center gap-1.5">
                  <ShieldCheck size={13} className="text-[#F06B68] shrink-0" />
                  {isSelectedSaved
                    ? 'Saved job — ready for ATS keyword optimization.'
                    : 'Save this job with the heart icon to unlock ATS optimization.'}
                </span>
                {isSelectedSaved ? (
                  <button type="button" onClick={() => onOptimizeSaved?.(selectedJob.id)} className="jp-link text-[11.5px]">
                    Optimize Resume →
                  </button>
                ) : (
                  <button type="button" onClick={() => onToggleSave?.(selectedJob.id)} className="jp-link text-[11.5px]">
                    Save First →
                  </button>
                )}
              </div>

              {/* Internal Fit Telemetry */}
              {selectedMatch && (
                <div className="rounded-2xl bg-[#111112] border border-[#F4F1ED]/10 p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#B9B2AF]">
                      Internal Fit Estimate (not employer ATS score)
                    </span>
                    <span className="font-num text-2xl font-bold text-[#E44747]">{selectedMatch.score}%</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10.5px]">
                    {[
                      ['Skills', selectedMatch.technical_score],
                      ['Role', selectedMatch.role_score],
                      ['Fresher', selectedMatch.experience_score],
                      ['Location', selectedMatch.location_score],
                    ].map(([lbl, val]: any) => (
                      <div key={lbl} className="bg-[#19191B] rounded-xl p-2.5 border border-[#F4F1ED]/10">
                        <div className="flex items-center justify-between gap-2 mb-1.5 text-[#B9B2AF]">
                          <span>{lbl}</span>
                          <strong className="font-num text-[#F4F1ED]">{val}%</strong>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#F4F1ED]/10 overflow-hidden">
                          <div className="h-full bg-gradient-to-r from-[#E44747] to-[#F06B68]" style={{ width: `${val}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                  {(selectedMatch.matched_skills?.length > 0 || selectedMatch.missing_required_skills?.length > 0) && (
                    <div className="flex flex-wrap gap-1.5">
                      {(selectedMatch.matched_skills || []).slice(0, 8).map((s: string) => (
                        <span key={s} className="rounded-full bg-[#F06B68]/14 border border-[#F06B68]/30 px-2.5 py-0.5 text-[10px] font-medium text-[#F4B0AE]">
                          ✓ {s}
                        </span>
                      ))}
                      {(selectedMatch.missing_required_skills || []).slice(0, 6).map((s: string) => (
                        <span key={s} className="rounded-full bg-[#E44747]/14 border border-[#E44747]/30 px-2.5 py-0.5 text-[10px] font-medium text-[#F4B0AE]">
                          Gap: {s}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Evidence & Metadata */}
              <div className="grid grid-cols-2 gap-3 text-xs border-y border-[#F4F1ED]/10 py-3.5">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[#858083]">Mandatory Experience</div>
                  <div className="font-semibold text-[#F4F1ED] mt-0.5">{selectedJob.mandatory_experience || 'Not stated'}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[#858083]">Preferred Experience</div>
                  <div className="font-semibold text-[#F4F1ED] mt-0.5">{selectedJob.preferred_experience || 'Not stated'}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[#858083]">Employment &amp; Mode</div>
                  <div className="font-semibold text-[#F4F1ED] mt-0.5">{[selectedJob.employment_type, selectedJob.workplace_type].filter(Boolean).join(' · ') || 'Not stated'}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[#858083]">Salary</div>
                  <div className="font-num font-semibold text-[#F4F1ED] mt-0.5">{selectedJob.salary || 'Not disclosed'}</div>
                </div>
              </div>

              {(selectedJob.fresher_evidence || selectedJob.remote_evidence) && (
                <div className="space-y-1.5 text-[11.5px]">
                  {selectedJob.fresher_evidence && (
                    <div className="text-[#F4B0AE]"><strong>Eligibility evidence:</strong> {selectedJob.fresher_evidence}</div>
                  )}
                  {selectedJob.remote_evidence && (
                    <div className="text-[#F4B0AE]"><strong>Location evidence:</strong> {selectedJob.remote_evidence}</div>
                  )}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#B9B2AF]">
                    Job Description Preview
                  </span>
                  <Link href={`/jobs/${selectedJob.id}`} className="jp-link text-[11px]">
                    Open full reading view →
                  </Link>
                </div>
                {selectedDescHtml || selectedDesc ? (
                  <div className="max-h-[340px] overflow-y-auto pr-2">
                    <SanitizedJobDescription html={selectedDescHtml} plainFallback={selectedDesc} className="!text-[13px]" />
                  </div>
                ) : (
                  <p className="text-xs text-[#858083]">
                    {selectedJobDetail?.id === selectedJob.id
                      ? 'Full job description unavailable from the source.'
                      : 'Loading full description…'}
                  </p>
                )}
                {selectedDesc && isDescriptionIncomplete(selectedDesc) && (
                  <div className="mt-2 text-[10.5px] font-semibold text-[#F06B68]">
                    Incomplete source description — open View Job to retry official source.
                  </div>
                )}
              </div>
            </motion.aside>
          )}
        </div>
      )}

      {compareData && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#09090A]/80 backdrop-blur-sm p-4" onClick={() => setCompareData(null)}>
          <div className="jp-card max-w-lg w-full p-6 space-y-3 !rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start">
              <div>
                <h2 className="font-display text-xl font-bold text-[#F4F1ED]">Resume Comparison</h2>
                <p className="text-xs text-[#B9B2AF]">{compareData.job_title} @ {compareData.company}</p>
              </div>
              <button type="button" onClick={() => setCompareData(null)} className="studio-icon-btn"><X size={16} /></button>
            </div>
            <div className="space-y-2">
              {(compareData.comparisons || []).map((c: any, idx: number) => (
                <div key={c.resume_id} className={`rounded-xl border p-3 text-xs ${idx === 0 ? 'border-[#E44747] bg-[#E44747]/14' : 'border-[#F4F1ED]/10 bg-[#19191B]'}`}>
                  <div className="flex justify-between items-center font-semibold text-[#F4F1ED]">
                    <span>{c.resume_name} {idx === 0 && <span className="ml-1 text-[10px] text-[#F06B68]">(Best fit)</span>}</span>
                    <span className="match-pill">{c.score}%</span>
                  </div>
                  <div className="text-[11px] text-[#B9B2AF] mt-1">{c.explanation}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <GlobalScanOverlay
        open={overlayOpen}
        title={overlayTitle}
        liveCompanies={companyNames}
        result={overlayResult}
        onClose={() => setOverlayOpen(false)}
        onViewResults={() => setOverlayOpen(false)}
      />
    </div>
  );
}

export function CompanyScanList({
  items,
  loading = false,
  initialLocality = '',
  initialIndustry = '',
  onOpenJob,
  onReload,
  onToast,
}: {
  items: any[];
  loading?: boolean;
  initialLocality?: string;
  initialIndustry?: string;
  onOpenJob?: (jobId: number, initial?: any) => void;
  onReload?: () => void;
  onToast?: (message: string) => void;
}) {
  const [busy, setBusy] = useState<number | null>(null);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [industryFilter, setIndustryFilter] = useState(initialIndustry);
  const [localityFilter, setLocalityFilter] = useState(initialLocality);
  const [stageFilter, setStageFilter] = useState('');
  const [sizeFilter, setSizeFilter] = useState('');
  const [careersFilter, setCareersFilter] = useState('');
  const [atsFilter, setAtsFilter] = useState('');
  const [openJobsFilter, setOpenJobsFilter] = useState('');
  const [blrOnly, setBlrOnly] = useState(false);
  const [startupOnly, setStartupOnly] = useState(false);
  const [runs, setRuns] = useState<any[]>([]);
  const [detail, setDetail] = useState<any>(null);

  useEffect(() => {
    if (initialLocality) setLocalityFilter(initialLocality);
  }, [initialLocality]);

  useEffect(() => {
    if (initialIndustry) setIndustryFilter(initialIndustry);
  }, [initialIndustry]);

  async function loadRuns() {
    try {
      const r = await fetch(`${API}/scan-runs`, { credentials: 'include' });
      const d = await r.json();
      if (r.ok) setRuns(d.items || []);
    } catch {}
  }

  async function openDetail(id: number) {
    try {
      const r = await fetch(`${API}/companies/${id}`, { credentials: 'include' });
      const d = await r.json();
      if (r.ok) setDetail(d);
    } catch (e: any) {
      onToast?.(e.message);
    }
  }

  useEffect(() => {
    loadRuns();
  }, []);

  const industryOpts = useMemo(() => [...new Set(items.map((c) => c.industry).filter(Boolean))].sort(), [items]);
  const localityOpts = useMemo(() => [...new Set(items.map((c) => c.locality).filter(Boolean))].sort(), [items]);
  const atsOpts = useMemo(() => [...new Set(items.map((c) => c.ats).filter((x) => x && x !== 'unknown'))].sort(), [items]);

  const startupStages = new Set(['startup', 'early_stage_startup', 'bootstrapped', 'small_business', 'sme']);
  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return items.filter((c) => {
      if (filter !== 'all' && c.verification !== filter) return false;
      if (ql && !`${c.name} ${c.domain || ''} ${c.industry || ''} ${c.locality || ''} ${c.discovery_source || ''}`.toLowerCase().includes(ql)) return false;
      if (industryFilter && (c.industry || '') !== industryFilter) return false;
      if (localityFilter && !(c.locality || '').toLowerCase().includes(localityFilter.toLowerCase())) return false;
      if (stageFilter && (c.company_stage || 'unknown') !== stageFilter) return false;
      if (sizeFilter && !(c.company_size || '').toLowerCase().includes(sizeFilter.toLowerCase()) && !(c.employee_range || '').toLowerCase().includes(sizeFilter.toLowerCase())) return false;
      if (careersFilter && (c.careers_status || 'verification_pending') !== careersFilter) return false;
      if (atsFilter && (c.ats || '') !== atsFilter) return false;
      if (openJobsFilter === 'true' && (c.open_jobs ?? 0) <= 0) return false;
      if (openJobsFilter === 'false' && (c.open_jobs ?? 0) > 0) return false;
      if (blrOnly && !c.bengaluru_verified && c.region !== 'bengaluru') return false;
      if (startupOnly && !startupStages.has((c.company_stage || 'unknown').toLowerCase())) return false;
      return true;
    });
  }, [items, filter, q, industryFilter, localityFilter, stageFilter, sizeFilter, careersFilter, atsFilter, openJobsFilter, blrOnly, startupOnly]);

  function clearCompanyFilters() {
    setFilter('all'); setQ(''); setIndustryFilter(''); setLocalityFilter('');
    setStageFilter(''); setSizeFilter(''); setCareersFilter(''); setAtsFilter('');
    setOpenJobsFilter(''); setBlrOnly(false); setStartupOnly(false);
  }

  return (
    <>
      <section className="jp-card panel mt-4">
        <div className="panel-heading">
          <div>
            <h2>Company Directory &amp; Verification</h2>
            <p>{loading ? 'Loading verified employers…' : `Showing ${filtered.length} of ${items.length} tracked employers · click any company for evidence, scan history & openings`}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['all', 'verified', 'needs_review', 'verification_pending', 'discovered', 'failed'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilter(st)}
                className={`rounded-full px-3 py-1 text-[10.5px] font-semibold capitalize border transition ${
                  filter === st
                    ? 'bg-[#E44747] border-[#E44747] text-[#F4F1ED]'
                    : 'bg-[#19191B] border-[#F4F1ED]/10 text-[#B9B2AF] hover:border-white/30'
                }`}
              >
                {st.replaceAll('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {/* Multi-Dimensional Bengaluru Company Filters */}
        <div className="mb-4 pb-4 border-b border-[#F4F1ED]/10 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-xs">
          <input className="field col-span-2 !py-1.5" placeholder="Search company, domain, locality, source…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="filter-select w-full" value={industryFilter} onChange={(e) => setIndustryFilter(e.target.value)}>
            <option value="">All industries</option>
            {industryOpts.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
          <select className="filter-select w-full" value={localityFilter} onChange={(e) => setLocalityFilter(e.target.value)}>
            <option value="">All BLR localities</option>
            {localityOpts.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
          <select className="filter-select w-full" value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}>
            <option value="">All stages</option>
            {['startup', 'early_stage_startup', 'bootstrapped', 'small_business', 'sme', 'scale_up', 'established', 'unknown'].map((s) => (
              <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>
            ))}
          </select>
          <select className="filter-select w-full" value={sizeFilter} onChange={(e) => setSizeFilter(e.target.value)}>
            <option value="">All sizes</option>
            {['micro', 'small', 'sme', 'mid', 'enterprise'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select className="filter-select w-full" value={careersFilter} onChange={(e) => setCareersFilter(e.target.value)}>
            <option value="">All careers statuses</option>
            {['ats_detected', 'vacancies_found', 'careers_found', 'no_current_openings', 'careers_not_found', 'verification_pending', 'needs_review'].map((s) => (
              <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>
            ))}
          </select>
          <select className="filter-select w-full" value={atsFilter} onChange={(e) => setAtsFilter(e.target.value)}>
            <option value="">All ATS</option>
            {atsOpts.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
          <select className="filter-select w-full" value={openJobsFilter} onChange={(e) => setOpenJobsFilter(e.target.value)}>
            <option value="">Open jobs: Any</option>
            <option value="true">Has open jobs</option>
            <option value="false">No openings yet</option>
          </select>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#F4B0AE]">
            <input type="checkbox" checked={blrOnly} onChange={(e) => setBlrOnly(e.target.checked)} /> Bengaluru verified
          </label>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#F4B0AE]">
            <input type="checkbox" checked={startupOnly} onChange={(e) => setStartupOnly(e.target.checked)} /> Startup / SME only
          </label>
          <button type="button" onClick={clearCompanyFilters} className="jp-link justify-self-end text-[11px]">Clear filters</button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#F4F1ED]/10 text-[10px] font-semibold uppercase tracking-wider text-[#858083]">
                <th className="py-2.5 pr-3">Company</th>
                <th className="py-2.5 pr-3">Stage / Size</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 pr-3">Careers / ATS</th>
                <th className="py-2.5 pr-3">Jobs</th>
                <th className="py-2.5 pr-3">Last scan</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [1, 2, 3, 4, 5].map((k) => (
                  <tr key={k} className="border-b border-[#F4F1ED]/[0.07] animate-pulse">
                    <td className="py-3.5 pr-3"><div className="h-4 w-44 rounded bg-[#302D30]" /></td>
                    <td className="py-3.5 pr-3"><div className="h-4 w-20 rounded bg-[#302D30]" /></td>
                    <td className="py-3.5 pr-3"><div className="h-4 w-20 rounded bg-[#302D30]" /></td>
                    <td className="py-3.5 pr-3"><div className="h-4 w-16 rounded bg-[#302D30]" /></td>
                    <td className="py-3.5 pr-3"><div className="h-4 w-16 rounded bg-[#302D30]" /></td>
                    <td className="py-3.5 pr-3"><div className="h-4 w-20 rounded bg-[#302D30]" /></td>
                    <td className="py-3.5 text-right"><div className="h-6 w-24 rounded bg-[#302D30] ml-auto" /></td>
                  </tr>
                ))
              ) : filtered.slice(0, 150).map((c) => (
                <tr key={c.id} className="border-b border-[#F4F1ED]/[0.07] hover:bg-[#F4F1ED]/[0.03]">
                  <td className="py-3 pr-3">
                    <button type="button" onClick={() => openDetail(c.id)} className="flex items-center gap-2.5 text-left">
                      <CompanyAvatar name={c.name} logoUrl={c.logo_url} size={34} />
                      <div className="min-w-0">
                        <div className="font-semibold text-[#F4F1ED] hover:text-[#E44747] truncate max-w-[220px]">{c.name}</div>
                        <div className="text-[10.5px] text-[#858083] truncate max-w-[240px]">
                          {[c.industry, c.locality || (c.bengaluru_verified ? 'Bengaluru' : ''), c.domain].filter(Boolean).join(' · ') || c.careers_url || '—'}
                        </div>
                      </div>
                    </button>
                  </td>
                  <td className="py-3 pr-3 whitespace-nowrap">
                    <div className="text-[11px] text-[#E6E0DC] capitalize">{(c.company_stage || 'unknown').replaceAll('_', ' ')}</div>
                    {c.employee_range && <div className="font-num text-[10px] text-[#858083]">{c.employee_range} emp</div>}
                  </td>
                  <td className="py-3 pr-3"><StatusBadge status={c.verification} /></td>
                  <td className="py-3 pr-3 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span className="job-tag uppercase">{c.ats || 'unknown'}</span>
                    </div>
                    <div className="text-[9.5px] text-[#858083] mt-0.5 capitalize">{(c.careers_status || 'verification_pending').replaceAll('_', ' ')}</div>
                  </td>
                  <td className="py-3 pr-3 font-num text-[#F4F1ED]">
                    <strong>{c.open_jobs ?? 0}</strong> open
                    {c.relevant_jobs > 0 && <span className="text-[#F06B68] ml-1">({c.relevant_jobs} fit)</span>}
                  </td>
                  <td className="py-3 pr-3 font-num text-[10.5px] text-[#858083]">
                    {c.last_scan ? new Date(c.last_scan).toLocaleDateString() : 'Never'}
                  </td>
                  <td className="py-3 text-right whitespace-nowrap space-x-1.5">
                    <button type="button" onClick={() => openDetail(c.id)} className="jp-button secondary !min-h-[28px] !px-3">Profile</button>
                    <button
                      type="button"
                      disabled={busy === c.id || c.verification !== 'verified'}
                      className="jp-button primary !min-h-[28px] !px-3"
                      onClick={async () => {
                        setBusy(c.id);
                        try {
                          const r = await fetch(`${API}/companies/${c.id}/scan`, { method: 'POST', credentials: 'include' });
                          const d = await r.json();
                          if (!r.ok) throw Error(d.detail || 'Company scan failed');
                          onToast?.(formatScanToast(c.name, d));
                          await loadRuns();
                          onReload?.();
                        } catch (e: any) { onToast?.(e.message); } finally { setBusy(null); }
                      }}
                    >
                      {busy === c.id ? 'Scanning…' : 'Scan'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {detail && (
        <div role="dialog" aria-modal="true" aria-label={`${detail.company.name} profile`} className="fixed inset-0 z-[80] flex items-center justify-center bg-[#09090A]/80 backdrop-blur-sm p-4" onClick={() => setDetail(null)}>
          <div className="jp-card max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 !rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-4 mb-4">
              <div className="flex items-center gap-3">
                <CompanyAvatar name={detail.company.name} logoUrl={detail.company.logo_url} size={44} />
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#F4F1ED]">{detail.company.name}</h2>
                  <p className="text-xs text-[#B9B2AF]">{detail.company.domain} · {detail.company.ats}</p>
                </div>
              </div>
              <button type="button" onClick={() => setDetail(null)} className="studio-icon-btn" aria-label="Close"><X size={18} /></button>
            </div>
            <div className="rounded-xl bg-[#19191B] border border-[#F4F1ED]/10 p-4 text-xs text-[#C9C1BE] mb-4 space-y-1.5">
              <div><strong>Official website:</strong> {detail.company.official_website ? <a href={detail.company.official_website} target="_blank" rel="noreferrer" className="text-[#F06B68] underline break-all">{detail.company.official_website}</a> : '—'}</div>
              <div><strong>Careers URL:</strong> {detail.company.careers_url ? <a href={detail.company.careers_url} target="_blank" rel="noreferrer" className="text-[#F06B68] underline break-all">{detail.company.careers_url}</a> : 'Not found yet'}</div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#B9B2AF]">
                <span><strong className="text-[#F4F1ED]">Stage:</strong> {(detail.company.company_stage || 'unknown').replaceAll('_', ' ')}</span>
                <span><strong className="text-[#F4F1ED]">Size:</strong> {detail.company.employee_range || detail.company.company_size || 'Unknown'}</span>
                <span><strong className="text-[#F4F1ED]">Industry:</strong> {detail.company.industry || 'Unspecified'}</span>
                <span><strong className="text-[#F4F1ED]">Locality:</strong> {detail.company.locality || (detail.company.bengaluru_verified ? 'Bengaluru' : '—')}</span>
                <span><strong className="text-[#F4F1ED]">Careers status:</strong> {(detail.company.careers_status || 'verification_pending').replaceAll('_', ' ')}</span>
                {detail.company.founding_year && <span><strong className="text-[#F4F1ED]">Founded/Batch:</strong> {detail.company.founding_year}</span>}
              </div>
              {detail.company.bengaluru_evidence && <div><strong>Bengaluru evidence:</strong> {detail.company.bengaluru_evidence}</div>}
              <div><strong>Evidence:</strong> {detail.company.evidence || 'None recorded'}</div>
              {(detail.company.source_provenance || []).length > 0 && (
                <div><strong>Sources:</strong> {(detail.company.source_provenance || []).map((p: any) => p.source).join(', ')}</div>
              )}
              {detail.company.last_error && <div className="text-[#F06B68]"><strong>Last error:</strong> {detail.company.last_error}</div>}
            </div>
            <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[#B9B2AF] mb-2">Vacancies ({detail.jobs?.length || 0}) — click to read inside Aileron</h3>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {(detail.jobs || []).slice(0, 25).map((j: any) => (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => {
                    if (onOpenJob) {
                      setDetail(null);
                      onOpenJob(j.id, { ...j, company: detail.company.name });
                    }
                  }}
                  className="w-full text-left flex items-center justify-between gap-3 rounded-xl border border-[#F4F1ED]/10 bg-[#19191B] px-3 py-2 text-xs hover:border-[#E44747]/55 transition"
                >
                  <span className="font-semibold text-[#F4F1ED] truncate">{j.title}</span>
                  <span className="font-num text-[10.5px] text-[#F06B68] shrink-0">{j.location || '—'} · {j.match_score ?? 0}%</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <section className="jp-card panel mt-5">
        <div className="panel-heading !mb-3">
          <div>
            <h2>Recent scan runs</h2>
            <p>Audit trail of automated and manual discovery scans</p>
          </div>
        </div>
        <div className="space-y-2">
          {runs.slice(0, 8).map((run) => (
            <div key={run.id} className="rounded-xl border border-[#F4F1ED]/10 bg-[#19191B] px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-[#F4F1ED] flex items-center gap-2">
                <span className="font-num">{new Date(run.started).toLocaleString()}</span>
                <StatusBadge status={run.status} />
              </div>
              <div className="font-num text-[11px] text-[#B9B2AF]">
                {run.companies_scanned} scanned · {run.jobs_fetched} fetched · <strong className="text-[#F06B68]">+{run.new_jobs} new</strong>
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

export function DiscoveryControls({ onReload, onToast }: { onReload?: () => void; onToast?: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <section className="rounded-2xl bg-[#252426] border border-[#E44747]/30 text-[#F4F1ED] p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#F06B68] mb-1">
            Automated Verification Pipeline
          </div>
          <h2 className="font-display text-xl font-bold">Discover &amp; verify official boards</h2>
          <p className="text-xs text-[#B9B2AF] mt-0.5">Probes public ATS directories &amp; optional web search APIs, verifies ownership, and scans verified boards.</p>
        </div>
        <button
          type="button"
          className="jp-button primary !min-h-[40px] !px-5"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await fetch(`${API}/discovery/run`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ limit: 10 }),
              });
              const d = await r.json();
              if (!r.ok) throw Error(d.detail || 'Discovery failed');
              onToast?.(formatScanToast('Global Discovery', d));
              onReload?.();
            } catch (e: any) { onToast?.(e.message); } finally { setBusy(false); }
          }}
        >
          <Building2 size={14} /> {busy ? 'Discovering…' : 'Discover & Scan Companies'}
        </button>
      </div>
    </section>
  );
}

export function DiscoverySetup({ searchApiConfigured = false }: { searchApiConfigured?: boolean }) {
  return (
    <section className="jp-card panel">
      <div className="panel-heading !mb-2">
        <div>
          <h2>Company Discovery Sources</h2>
          <p>
            Public ATS Directory: <strong className="text-[#F06B68]">Active</strong> · Optional Web Search API:{' '}
            <strong className={searchApiConfigured ? 'text-[#F06B68]' : 'text-[#F4B0AE]'}>
              {searchApiConfigured ? 'Configured' : 'Not configured'}
            </strong>
          </p>
        </div>
      </div>
      <p className="text-xs leading-6 text-[#B9B2AF]">
        Built-in public ATS discovery works out of the box. Optionally set <code>COMPANY_SEARCH_URL</code> + <code>COMPANY_SEARCH_KEY</code> (or <code>BING_SEARCH_KEY</code>) in <code>.env</code> for expanded search.
      </p>
    </section>
  );
}
