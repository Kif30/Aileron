'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  Clock3,
  Globe,
  Heart,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { CompanyAvatar, StatusBadge } from '@/app/components';
import { AileronLogo } from '@/components/brand/AileronLogo';
import { BackgroundScene } from '@/components/atmosphere/AileronAtmosphere';
import { MarkAppliedModal } from '@/components/jobs/MarkAppliedModal';
import { SanitizedJobDescription } from '@/components/jobs/SanitizedJobDescription';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { API_BASE as API, normalizeLoopbackOrigin } from '@/lib/api/client';
import { formatFresherLabel } from '@/lib/utils/format';

export default function JobDetailsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const jobId = Number(params?.id);

  const [job, setJob] = useState<any>(null);
  const [match, setMatch] = useState<any>(null);
  const [companyProfile, setCompanyProfile] = useState<any>(null);
  const [resumes, setResumes] = useState<any[]>([]);
  const [selectedResumeId, setSelectedResumeId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [applyModalOpen, setApplyModalOpen] = useState(false);
  const [authState, setAuthState] = useState<'checking' | 'unauthenticated' | 'authenticated' | 'offline'>('checking');

  const load = useCallback(async () => {
    if (!Number.isFinite(jobId) || jobId <= 0) {
      setError('Invalid job ID.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [jr, rl] = await Promise.all([
        fetch(`${API}/jobs/${jobId}`, { credentials: 'include' }),
        fetch(`${API}/resumes/library`, { credentials: 'include' }).catch(() => null),
      ]);
      const d = await jr.json();
      if (!jr.ok) throw Error(d.detail || `Job #${jobId} could not be loaded.`);
      setJob(d.job);
      setMatch(d.match || null);
      setCompanyProfile(d.company_profile || null);
      if (rl && rl.ok) {
        const rd = await rl.json();
        const items = rd.items || [];
        setResumes(items);
        const def = items.find((x: any) => x.is_default) || items[0];
        if (def) setSelectedResumeId(def.id);
      }
    } catch (e: any) {
      setError(e.message || 'Could not load job details.');
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    if (normalizeLoopbackOrigin()) return;
    fetch(`${API}/auth/status`, { credentials: 'include' })
      .then(async (r) => {
        if (!r.ok) throw Error(`Auth check returned HTTP ${r.status}`);
        return r.json();
      })
      .then((d) => {
        if (d.authenticated && d.user) {
          setAuthState('authenticated');
          load();
        } else {
          console.info('[aileron-auth] Job detail unauthenticated');
          setAuthState('unauthenticated');
          setLoading(false);
        }
      })
      .catch((e) => {
        console.warn('[aileron-auth] Job detail auth check failed:', e?.message);
        setError(`Cannot reach Aileron backend at ${API}.`);
        setAuthState('offline');
        setLoading(false);
      });
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  async function toggleSave() {
    if (!job) return;
    try {
      if (job.application_status === 'saved') {
        const r = await fetch(`${API}/applications/by-job/${job.id}`, {
          method: 'DELETE',
          credentials: 'include',
        });
        if (!r.ok) throw Error('Could not remove from Saved Jobs.');
        setToast('Removed from Saved Jobs.');
      } else if (job.is_applied) {
        setToast(`Already tracked as "${job.application_status?.replaceAll('_', ' ')}".`);
        return;
      } else {
        const r = await fetch(`${API}/applications`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ job_id: job.id, status: 'saved', resume_id: selectedResumeId }),
        });
        if (!r.ok) throw Error('Could not save job.');
        setToast('Saved to Saved Jobs — ATS optimization unlocked.');
      }
      await load();
    } catch (e: any) {
      setToast(e.message || 'Action failed.');
    }
  }

  async function confirmMarkApplied(jid: number, payload: { notes: string; resume_id: number | null }) {
    try {
      const r = await fetch(`${API}/applications`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          job_id: jid,
          status: 'applied',
          notes: payload.notes,
          resume_id: payload.resume_id ?? selectedResumeId,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || 'Could not mark job as applied.');
      setToast('Marked as Applied — excluded from discovery and moved to Applications.');
      await load();
    } catch (e: any) {
      setToast(e.message || 'Failed to update status.');
    }
  }

  async function refreshFromSource() {
    if (!job) return;
    setRefreshing(true);
    try {
      const r = await fetch(`${API}/jobs/${job.id}/refresh-description`, {
        method: 'POST',
        credentials: 'include',
      });
      const d = await r.json();
      setToast(d.note || (d.refreshed ? 'Description refreshed from official source.' : 'No fuller description returned by source.'));
      await load();
    } catch (e: any) {
      setToast(e.message || 'Refresh failed.');
    } finally {
      setRefreshing(false);
    }
  }

  const isSaved = job?.application_status === 'saved';
  const isApplied = Boolean(job?.is_applied);
  const applyHref = job?.apply_url || job?.url || '';
  const score = match?.score ?? job?.match_score ?? 0;
  const descQuality = job?.description_quality || 'complete';
  const roleHtml = job?.role_description_html || job?.description_html || '';

    if (authState === 'checking') {
    return (
      <div className="min-h-screen bg-[#111112] text-[#F4F1ED] grid place-items-center">
        <div className="text-xs text-[#858083] animate-pulse">Verifying session…</div>
      </div>
    );
  }

  if (authState === 'offline') {
    return (
      <div className="min-h-screen bg-[#111112] text-[#F4F1ED] grid place-items-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#393539] bg-[#19191B] p-6 space-y-4 text-center">
          <div className="text-sm font-bold text-[#F4F1ED]">Backend Unavailable</div>
          <p className="text-xs text-[#B9B2AF]">{error || `Cannot reach Aileron backend at ${API}.`}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="jp-button primary w-full !min-h-[38px]"
          >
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
        onAuthenticated={() => {
          setAuthState('authenticated');
          load();
        }}
      />
    );
  }

  return (
    <div className="relative min-h-screen bg-[#111112] text-[#F4F1ED]">
      <BackgroundScene scene="discover" />

      {/* Sticky Top Header */}
      <header className="sticky top-0 z-40 bg-[#19191B]/90 backdrop-blur-xl border-b border-[#393539]">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="shrink-0" title="Back to Aileron">
              <AileronLogo variant="topbar" />
            </Link>
            <span className="text-[#393539] hidden sm:inline">/</span>
            <button
              type="button"
              onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))}
              className="jp-button secondary !min-h-[32px] !px-3 !text-[11.5px]"
            >
              <ArrowLeft size={13} /> Back to Jobs
            </button>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center rounded-full border border-[#393539] bg-[#252426] px-2.5 py-1 font-num text-[10.5px] font-semibold text-[#B9B2AF]">
              Job #{Number.isFinite(jobId) ? jobId : '—'}
            </span>
            <Link href="/" className="jp-link text-[11.5px]">
              Workspace
            </Link>
          </div>
        </div>
      </header>

      <main className="relative z-10 max-w-[1320px] mx-auto px-4 sm:px-6 py-7 pb-16">
        {loading ? (
          <div className="space-y-4 animate-pulse">
            <div className="h-44 rounded-2xl bg-[#19191B] border border-[#393539]" />
            <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_0.9fr] gap-6">
              <div className="h-96 rounded-2xl bg-[#19191B] border border-[#393539]" />
              <div className="h-80 rounded-2xl bg-[#19191B] border border-[#393539]" />
            </div>
          </div>
        ) : error || !job ? (
          <div className="jp-card panel max-w-xl mx-auto text-center py-12 space-y-3">
            <AlertTriangle className="mx-auto text-[#E44747]" size={26} />
            <h1 className="font-display text-xl font-bold text-[#F4F1ED]">Could not open job</h1>
            <p className="text-xs text-[#B9B2AF]">{error || 'This vacancy does not exist in your local database.'}</p>
            <Link href="/" className="jp-button primary mt-2">
              <ArrowLeft size={14} /> Back to Jobs
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            {/* ─── HERO HEADER ─── */}
            <section className="rounded-2xl bg-[#19191B]/92 backdrop-blur-xl border border-[#393539] p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-5">
                <div className="flex items-start gap-4 min-w-0 flex-1">
                  <CompanyAvatar name={job.company} logoUrl={companyProfile?.logo_url} size={56} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.14em]">
                      <span className="text-[#F06B68]">
                        {job.source_type === 'job_portal' ? 'Public Job Portal' : 'Official Company Source'}
                      </span>
                      <span className="text-[#858083]">·</span>
                      <span className="text-[#B9B2AF]">{job.ats || job.source || 'ATS'}</span>
                      {companyProfile?.verification && <StatusBadge status={companyProfile.verification} />}
                      {isSaved && (
                        <span className="rounded-full bg-[#9E262D]/25 border border-[#E44747]/45 px-2 py-0.5 text-[10px] font-semibold text-[#F4F1ED]">
                          Saved
                        </span>
                      )}
                    </div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F1ED] leading-tight mt-1.5">
                      {job.title}
                    </h1>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-[#B9B2AF]">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#F4F1ED]">
                        <Building2 size={14} className="text-[#E44747]" /> {job.company}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin size={14} className="text-[#858083]" /> {job.location || 'Location unspecified'}
                      </span>
                      {job.workplace_type && (
                        <span className="rounded-full bg-[#252426] border border-[#393539] px-2.5 py-0.5 text-[11px] font-medium text-[#F4F1ED]">
                          {job.workplace_type}
                        </span>
                      )}
                      {job.employment_type && (
                        <span className="rounded-full bg-[#252426] border border-[#393539] px-2.5 py-0.5 text-[11px] font-medium text-[#B9B2AF]">
                          {job.employment_type}
                        </span>
                      )}
                      {job.posted && (
                        <span className="inline-flex items-center gap-1.5 text-xs text-[#858083]">
                          <Clock3 size={13} /> Posted {new Date(job.posted).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Match Score Highlight */}
                <div className="rounded-2xl bg-[#252426] border border-[#393539] px-5 py-3.5 text-center shrink-0 min-w-[116px]">
                  <div className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#858083]">Match Est.</div>
                  <div className="font-num text-3xl font-extrabold text-[#E44747] leading-none mt-1">
                    {score > 0 ? `${score}%` : '—'}
                  </div>
                  <div className="text-[10px] text-[#B9B2AF] mt-1 capitalize">
                    {formatFresherLabel(job.fresher_category)}
                  </div>
                </div>
              </div>

              {/* Explicit Separated Actions */}
              <div className="pt-4 border-t border-[#393539] flex flex-wrap items-center gap-2.5">
                {applyHref && (
                  <a
                    href={applyHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="jp-button primary !min-h-[42px] !px-5"
                  >
                    Apply on Company Website <ArrowUpRight size={15} />
                  </a>
                )}

                <button
                  type="button"
                  onClick={toggleSave}
                  className={`jp-button !min-h-[42px] !px-4 border transition ${
                    isSaved
                      ? 'bg-[#9E262D]/25 border-[#E44747]/55 text-[#F4F1ED]'
                      : 'bg-[#252426] border-[#393539] text-[#F4F1ED] hover:border-[#E44747]'
                  }`}
                >
                  <Heart size={14} className={isSaved ? 'fill-[#E44747] text-[#E44747]' : ''} />
                  {isSaved ? 'Saved' : 'Save Job'}
                </button>

                {!isApplied ? (
                  <button
                    type="button"
                    onClick={() => setApplyModalOpen(true)}
                    className="jp-button secondary !min-h-[42px] !px-4"
                  >
                    <CheckCircle2 size={14} /> Mark as Applied
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#9E262D]/25 border border-[#E44747]/45 px-4 py-2 text-xs font-semibold text-[#F4F1ED]">
                    <CheckCircle2 size={14} className="text-[#F06B68]" />
                    Applied ({job.application_status?.replaceAll('_', ' ')})
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))}
                  className="jp-button quiet ml-auto !min-h-[38px]"
                >
                  <ArrowLeft size={13} /> Back to Jobs
                </button>
              </div>
              <p className="text-[11px] text-[#858083]">
                Clicking &ldquo;Apply on Company Website&rdquo; opens the external verified URL without marking this job as applied. Use &ldquo;Mark as Applied&rdquo; after submitting.
              </p>
            </section>

            {/* ─── MAIN CONTENT: FULL READABLE DESCRIPTION + SIDE COLUMN ─── */}
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.65fr)_340px] gap-6 items-start">
              <div className="space-y-6 min-w-0">
                {/* Key Specs Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Salary', value: job.salary || 'Not disclosed', icon: Wallet },
                    { label: 'Experience', value: job.mandatory_experience || job.experience_requirements || 'Not stated', icon: BriefcaseBusiness },
                    { label: 'Preferred Exp.', value: job.preferred_experience || 'Not stated', icon: Sparkles },
                    { label: 'Education', value: job.education_requirements || 'Not specified', icon: ShieldCheck },
                  ].map((spec) => (
                    <div key={spec.label} className="rounded-xl bg-[#19191B] border border-[#393539] p-3.5">
                      <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#858083] flex items-center gap-1.5">
                        <spec.icon size={11} className="text-[#F06B68]" /> {spec.label}
                      </div>
                      <div className="text-[12.5px] font-semibold text-[#F4F1ED] mt-1.5 line-clamp-2">
                        {spec.value}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Missing / Incomplete / Company-Only Honest Banner */}
                {descQuality !== 'complete' && (
                  <div className="rounded-2xl border border-[#E44747]/45 bg-[#9E262D]/18 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-3 max-w-xl">
                      <AlertTriangle size={18} className="text-[#F06B68] shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-bold text-[#F4F1ED]">
                          {job.description_status_note || 'Full job description unavailable from the source.'}
                        </div>
                        <p className="text-[11.5px] text-[#B9B2AF] mt-0.5">
                          Aileron never invents responsibilities or qualifications. Retry fetching from the official employer source or open the original listing.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={refreshing}
                        onClick={refreshFromSource}
                        className="jp-button secondary !min-h-[34px] !px-3.5"
                      >
                        <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
                        {refreshing ? 'Retrying…' : 'Retry Official Source'}
                      </button>
                      {applyHref && (
                        <a href={applyHref} target="_blank" rel="noopener noreferrer" className="jp-button primary !min-h-[34px] !px-3.5">
                          Original Source <ArrowUpRight size={12} />
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {/* FULL JOB DESCRIPTION (NO tiny scrollbox — full comfortable editorial reading!) */}
                <article className="rounded-2xl bg-[#19191B]/95 border border-[#393539] p-6 sm:p-8">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-6 border-b border-[#393539]">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F06B68]">
                        Original Vacancy Description
                      </div>
                      <h2 className="font-display text-xl font-bold text-[#F4F1ED] mt-0.5">
                        Job Description
                      </h2>
                    </div>
                    <button
                      type="button"
                      disabled={refreshing}
                      onClick={refreshFromSource}
                      className="jp-button secondary !min-h-[30px] !px-3 !text-[11px]"
                      title="Re-fetch full description directly from the official ATS/source"
                    >
                      <RefreshCw size={11} className={refreshing ? 'animate-spin' : ''} /> Refresh Source
                    </button>
                  </div>

                  {roleHtml ? (
                    <SanitizedJobDescription html={roleHtml} plainFallback={job.description} />
                  ) : job.description ? (
                    <SanitizedJobDescription plainFallback={job.description} />
                  ) : (
                    <div className="py-10 text-center space-y-2.5">
                      <p className="text-sm font-semibold text-[#F4F1ED]">
                        Full job description unavailable from the source.
                      </p>
                      <p className="text-xs text-[#B9B2AF]">
                        The employer source returned no vacancy body for this posting.
                      </p>
                      {applyHref && (
                        <a href={applyHref} target="_blank" rel="noopener noreferrer" className="jp-button primary mt-2">
                          View Original Posting <ArrowUpRight size={13} />
                        </a>
                      )}
                    </div>
                  )}
                </article>

                {/* Extracted Structured Responsibilities (if present) */}
                {(job.responsibilities_list || []).length > 0 && (
                  <section className="rounded-2xl bg-[#19191B]/95 border border-[#393539] p-6 sm:p-7">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F06B68]">
                      Extracted From Advertisement
                    </div>
                    <h2 className="font-display text-lg font-bold text-[#F4F1ED] mt-0.5 mb-3">
                      Key Responsibilities
                    </h2>
                    <ul className="space-y-2 text-[13.5px] leading-relaxed text-[#DFD8D4] list-disc pl-5 marker:text-[#E44747]">
                      {job.responsibilities_list.map((item: string, idx: number) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </section>
                )}

                {/* Extracted Mandatory vs Preferred Requirements */}
                {((job.requirements_list || []).length > 0 || (job.preferred_list || []).length > 0) && (
                  <section className="rounded-2xl bg-[#19191B]/95 border border-[#393539] p-6 sm:p-7 space-y-5">
                    {(job.requirements_list || []).length > 0 && (
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F06B68]">
                          Mandatory Qualifications
                        </div>
                        <h2 className="font-display text-lg font-bold text-[#F4F1ED] mt-0.5 mb-3">
                          Requirements
                        </h2>
                        <ul className="space-y-2 text-[13.5px] leading-relaxed text-[#DFD8D4] list-disc pl-5 marker:text-[#E44747]">
                          {job.requirements_list.map((item: string, idx: number) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {(job.preferred_list || []).length > 0 && (
                      <div className="pt-4 border-t border-[#393539]">
                        <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#858083]">
                          Bonus / Good To Have
                        </div>
                        <h3 className="font-display text-base font-bold text-[#F4F1ED] mt-0.5 mb-2.5">
                          Preferred Qualifications
                        </h3>
                        <ul className="space-y-2 text-[13px] leading-relaxed text-[#B9B2AF] list-disc pl-5 marker:text-[#858083]">
                          {job.preferred_list.map((item: string, idx: number) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>
                )}

                {/* Technical / Non-Technical Skills */}
                {((job.required_skills || []).length > 0 || (job.preferred_skills || []).length > 0) && (
                  <section className="rounded-2xl bg-[#19191B]/95 border border-[#393539] p-6">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F06B68]">
                      Role Skills ({job.job_category === 'non_technical' ? 'Non-Technical' : 'Technical'})
                    </div>
                    <h2 className="font-display text-lg font-bold text-[#F4F1ED] mt-0.5 mb-3">
                      Extracted Skills
                    </h2>
                    <div className="flex flex-wrap gap-2">
                      {(job.required_skills || []).map((s: string) => (
                        <span key={`req-${s}`} className="job-tag !border-[#E44747]/40 !text-[#F4F1ED] !px-3 !py-1 !text-[11px]">
                          {s}
                        </span>
                      ))}
                      {(job.preferred_skills || []).map((s: string) => (
                        <span key={`pref-${s}`} className="job-tag !px-3 !py-1 !text-[11px]">
                          {s} (preferred)
                        </span>
                      ))}
                    </div>
                  </section>
                )}
              </div>

              {/* ─── RIGHT SIDE COLUMN ─── */}
              <aside className="space-y-4 lg:sticky lg:top-20">
                {/* Fit Estimate Breakdown */}
                {match && (
                  <div className="rounded-2xl bg-[#19191B] border border-[#393539] p-5 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#858083]">
                          Internal Fit Estimate
                        </div>
                        <div className="text-[10.5px] text-[#858083] mt-0.5">Not an employer ATS score</div>
                      </div>
                      <span className="font-num text-2xl font-bold text-[#E44747]">{match.score}%</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                      {[
                        ['Skills', match.technical_score],
                        ['Role Fit', match.role_score],
                        ['Fresher', match.experience_score],
                        ['Location', match.location_score],
                      ].map(([lbl, val]: any) => (
                        <div key={lbl} className="rounded-xl bg-[#252426] border border-[#393539] p-2.5">
                          <div className="flex justify-between text-[#B9B2AF] mb-1">
                            <span>{lbl}</span>
                            <strong className="font-num text-[#F4F1ED]">{val}%</strong>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#302D30] overflow-hidden">
                            <div className="h-full rounded-full bg-[#E44747]" style={{ width: `${val}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                    {(match.eligibility_warnings || []).length > 0 && (
                      <div className="rounded-xl bg-[#9E262D]/16 border border-[#E44747]/35 p-3 text-[11px] text-[#F4B0AE] space-y-1">
                        {match.eligibility_warnings.map((w: string, i: number) => (
                          <div key={i}>• {w}</div>
                        ))}
                      </div>
                    )}
                    {(job.fresher_evidence || job.remote_evidence) && (
                      <div className="space-y-1.5 pt-2 border-t border-[#393539] text-[11px] text-[#B9B2AF]">
                        {job.fresher_evidence && <div><strong className="text-[#F4F1ED]">Eligibility:</strong> {job.fresher_evidence}</div>}
                        {job.remote_evidence && <div><strong className="text-[#F4F1ED]">Location:</strong> {job.remote_evidence}</div>}
                      </div>
                    )}
                  </div>
                )}

                {/* Saved-Job-Only ATS Optimization Card */}
                <div className="rounded-2xl bg-[#252426] border border-[#393539] p-5 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#F4F1ED]">
                    <ShieldCheck size={15} className="text-[#E44747]" /> ATS Keyword Analysis
                  </div>
                  <p className="text-[11.5px] text-[#B9B2AF] leading-relaxed">
                    {isSaved
                      ? 'This job is saved — open Saved Jobs or ATS Optimizer inside Aileron to analyze keywords truthfully against your resume.'
                      : 'Save this job using the Save Job button above to unlock truthful ATS keyword optimization.'}
                  </p>
                  {isSaved ? (
                    <Link href={`/?page=ats&job=${job.id}`} className="jp-button primary w-full !min-h-[36px]">
                      <Sparkles size={13} /> Open Workspace Optimizer
                    </Link>
                  ) : (
                    <button type="button" onClick={toggleSave} className="jp-button secondary w-full !min-h-[36px]">
                      <Heart size={13} /> Save to Unlock
                    </button>
                  )}
                </div>

                {/* SEPARATED COMPANY INFORMATION CARD */}
                <div className="rounded-2xl bg-[#19191B] border border-[#393539] p-5 space-y-3">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#858083]">
                    Company Information (Separate from Job)
                  </div>
                  <div className="flex items-center gap-3">
                    <CompanyAvatar name={job.company} logoUrl={companyProfile?.logo_url} size={40} />
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold text-[#F4F1ED] truncate">{job.company}</div>
                      {companyProfile?.domain && (
                        <div className="text-[11px] text-[#858083] truncate">{companyProfile.domain}</div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5 text-[11.5px] text-[#B9B2AF] border-t border-[#393539] pt-3">
                    {companyProfile?.industry && (
                      <div><strong className="text-[#F4F1ED]">Industry:</strong> {companyProfile.industry}</div>
                    )}
                    {companyProfile?.company_stage && companyProfile.company_stage !== 'unknown' && (
                      <div><strong className="text-[#F4F1ED]">Stage:</strong> {companyProfile.company_stage.replaceAll('_', ' ')}</div>
                    )}
                    {(companyProfile?.employee_range || companyProfile?.company_size) && (
                      <div><strong className="text-[#F4F1ED]">Size:</strong> {companyProfile.employee_range || companyProfile.company_size}</div>
                    )}
                    {(companyProfile?.locality || companyProfile?.bengaluru_verified) && (
                      <div><strong className="text-[#F4F1ED]">Location:</strong> {companyProfile.locality ? `${companyProfile.locality}, Bengaluru` : 'Bengaluru'}</div>
                    )}
                    {companyProfile?.official_website && (
                      <a
                        href={companyProfile.official_website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[#F06B68] hover:underline pt-1"
                      >
                        <Globe size={12} /> Official Website <ArrowUpRight size={11} />
                      </a>
                    )}
                  </div>

                  {job.company_overview && (
                    <div className="rounded-xl bg-[#252426] border border-[#393539] p-3 text-[11.5px] leading-relaxed text-[#B9B2AF]">
                      <div className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#858083] mb-1">
                        About the Company
                      </div>
                      <p className="whitespace-pre-wrap line-clamp-6">{job.company_overview}</p>
                    </div>
                  )}

                  {job.original_source && (
                    <div className="text-[10.5px] text-[#858083] pt-2 border-t border-[#393539] break-all">
                      Source: <a href={job.original_source} target="_blank" rel="noopener noreferrer" className="text-[#B9B2AF] hover:text-[#F06B68] underline">{job.original_source}</a>
                    </div>
                  )}
                </div>
              </aside>
            </div>
          </div>
        )}
      </main>

      <MarkAppliedModal
        target={applyModalOpen && job ? { jobId: job.id, title: job.title, company: job.company } : null}
        resumes={resumes}
        defaultResumeId={selectedResumeId}
        onClose={() => setApplyModalOpen(false)}
        onConfirm={confirmMarkApplied}
      />

      {toast && (
        <button type="button" className="toast" onClick={() => setToast('')}>
          {toast}
        </button>
      )}
    </div>
  );
}
