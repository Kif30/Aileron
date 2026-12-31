'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowUpRight,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  Clock3,
  Heart,
  MapPin,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { CompanyAvatar } from '@/app/components';
import { SanitizedJobDescription } from '@/components/jobs/SanitizedJobDescription';
import { API_BASE as API } from '@/lib/api/client';
import { cleanHtmlText, formatFresherLabel, isDescriptionIncomplete } from '@/lib/utils/format';

export function JobDetailModal({
  jobId,
  initialJob,
  match,
  logoUrl,
  applicationStatus,
  onClose,
  onToggleSave,
  onMarkApplied,
  onTrackApplications,
  onOptimizeSaved,
}: {
  jobId: number | null;
  initialJob?: any;
  match?: any;
  logoUrl?: string;
  applicationStatus?: string | null; // 'saved' | 'applied' | etc. | null
  onClose: () => void;
  onToggleSave: (jobId: number) => void;
  onMarkApplied: (jobId: number, meta?: { title?: string; company?: string }) => void;
  onTrackApplications: () => void;
  onOptimizeSaved: (jobId: number) => void;
}) {
  const [detail, setDetail] = useState<any>(initialJob || null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!jobId) {
      setDetail(null);
      return;
    }
    setDetail(initialJob || null);
    setLoading(true);
    fetch(`${API}/jobs/${jobId}`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.job) setDetail(d.job);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [jobId]);

  useEffect(() => {
    if (!jobId) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [jobId, onClose]);

  const isSaved = applicationStatus === 'saved';
  const isApplied = Boolean(
    applicationStatus &&
      ['applied', 'assessment', 'interview_scheduled', 'interview_completed', 'offer', 'rejected', 'withdrawn'].includes(
        applicationStatus
      )
  );
  const isTracked = Boolean(applicationStatus);
  const cleanDesc = cleanHtmlText(detail?.description || initialJob?.description || '');
  const incomplete = !loading && isDescriptionIncomplete(cleanDesc);
  const applyHref = detail?.apply_url || detail?.url || initialJob?.apply_url || initialJob?.url || '';
  const score = match?.score ?? detail?.match_score ?? initialJob?.match_score ?? 0;

  return (
    <AnimatePresence>
      {jobId !== null && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Job details"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[85] bg-[#09090A]/80 backdrop-blur-md flex justify-end"
          onClick={onClose}
        >
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[780px] h-full overflow-y-auto bg-[#19191B] border-l border-[#393539] shadow-2xl flex flex-col"
          >
            {/* Top Sticky Header */}
            <div className="sticky top-0 z-20 bg-[#19191B]/95 backdrop-blur-xl border-b border-[#F4F1ED]/10 px-6 py-4 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <CompanyAvatar name={detail?.company || initialJob?.company || '?'} logoUrl={logoUrl} size={46} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-medium text-[#F06B68]">
                    <span className="uppercase tracking-[0.12em]">
                      {(detail?.source_type || initialJob?.source_type) === 'job_portal' ? 'Public Portal' : 'Official Company Source'}
                    </span>
                    <span className="text-[#858083]">·</span>
                    <span className="text-[#B9B2AF] uppercase">{detail?.ats || initialJob?.ats || detail?.source || 'ATS'}</span>
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F4F1ED] leading-snug mt-0.5">
                    {detail?.title || initialJob?.title || 'Loading role…'}
                  </h2>
                  <div className="text-xs text-[#B9B2AF] mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1 font-medium text-[#E6E0DC]">
                      <Building2 size={12} /> {detail?.company || initialJob?.company}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin size={12} /> {detail?.location || initialJob?.location || 'Location unspecified'}
                    </span>
                    {(detail?.posted || initialJob?.posted) && (
                      <span className="inline-flex items-center gap-1">
                        <Clock3 size={12} /> {new Date(detail?.posted || initialJob?.posted).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button type="button" onClick={onClose} className="studio-icon-btn shrink-0" aria-label="Close job details">
                <X size={16} />
              </button>
            </div>

            <div className="p-6 space-y-6 flex-1">
              {/* Action Bar — explicit external Apply & manual Mark as Applied */}
              <div className="flex flex-wrap items-center gap-2.5">
                {applyHref && (
                  <a
                    href={applyHref}
                    target="_blank"
                    rel="noreferrer"
                    className="jp-button primary !min-h-[40px] !px-5"
                  >
                    Apply on Company Website <ArrowUpRight size={14} />
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => onToggleSave(jobId)}
                  className={`jp-button !min-h-[40px] !px-4 border transition ${
                    isSaved || isTracked
                      ? 'bg-[#E44747]/18 border-[#E44747]/50 text-[#F4F1ED] hover:bg-[#E44747]/25'
                      : 'bg-[#302D30] border-[#F4F1ED]/16 text-[#F4F1ED] hover:border-[#E44747]'
                  }`}
                >
                  <Heart size={14} className={isSaved || isTracked ? 'fill-[#E44747] text-[#E44747]' : ''} />
                  {isSaved ? 'Saved' : isTracked ? 'Tracked' : 'Save Job'}
                </button>

                {!isApplied ? (
                  <button
                    type="button"
                    onClick={() => onMarkApplied(jobId, { title: detail?.title || initialJob?.title, company: detail?.company || initialJob?.company })}
                    className="jp-button secondary !min-h-[40px] !px-4"
                  >
                    <CheckCircle2 size={14} /> Mark as Applied
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F06B68]/15 border border-[#F06B68]/35 px-3.5 py-2 text-xs font-semibold text-[#F4B0AE]">
                    <CheckCircle2 size={14} /> Applied ({applicationStatus?.replaceAll('_', ' ')})
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onTrackApplications();
                  }}
                  className="jp-link ml-auto text-xs"
                >
                  <BriefcaseBusiness size={13} /> Track Application
                </button>
              </div>

              {/* Saved-Job-Only ATS Optimization Gateway */}
              <div className="rounded-2xl border border-[#E44747]/30 bg-[#252426] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F1ED]">
                    <ShieldCheck size={14} className="text-[#F06B68]" /> ATS Keyword Analysis
                  </div>
                  <p className="text-[11.5px] text-[#B9B2AF] mt-0.5">
                    {isSaved
                      ? 'This job is saved — ready to analyze truthfully against your selected resume.'
                      : 'Save this job using the heart icon to unlock ATS keyword optimization.'}
                  </p>
                </div>
                {isSaved ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOptimizeSaved(jobId);
                    }}
                    className="jp-button primary !min-h-[34px] !px-4"
                  >
                    <Sparkles size={13} /> Optimize Resume
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onToggleSave(jobId)}
                    className="jp-button secondary !min-h-[34px] !px-4"
                  >
                    <Heart size={12} /> Save to Unlock
                  </button>
                )}
              </div>

              {/* Key Metadata Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Match Estimate', value: score > 0 ? `${score}%` : '—', accent: '#E44747' },
                  { label: 'Eligibility', value: formatFresherLabel(detail?.fresher_category || initialJob?.fresher_category), accent: '#F06B68' },
                  { label: 'Work Mode', value: detail?.workplace_type || initialJob?.workplace_type || 'Not stated', accent: '#E44747' },
                  { label: 'Employment', value: detail?.employment_type || initialJob?.employment_type || 'Not stated', accent: '#B9B2AF' },
                ].map((m) => (
                  <div key={m.label} className="rounded-xl bg-[#252426] border border-[#F4F1ED]/10 p-3">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-[#858083]">{m.label}</div>
                    <div className="font-num text-sm font-bold text-[#F4F1ED] mt-1 capitalize truncate">{m.value}</div>
                  </div>
                ))}
              </div>

              {(detail?.salary || initialJob?.salary || detail?.mandatory_experience || detail?.preferred_experience) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-xl bg-[#19191B] border border-[#F4F1ED]/10 p-3.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#858083] flex items-center gap-1">
                      <Wallet size={11} /> Salary
                    </div>
                    <div className="font-num text-[#F4F1ED] font-semibold mt-1">
                      {detail?.salary || initialJob?.salary || 'Not disclosed'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#19191B] border border-[#F4F1ED]/10 p-3.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#858083]">Mandatory Experience</div>
                    <div className="text-[#F4F1ED] font-semibold mt-1">
                      {detail?.mandatory_experience || 'Not stated'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#19191B] border border-[#F4F1ED]/10 p-3.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#858083]">Preferred Experience</div>
                    <div className="text-[#F4F1ED] font-semibold mt-1">
                      {detail?.preferred_experience || 'Not stated'}
                    </div>
                  </div>
                </div>
              )}

              {/* Match Breakdown (if available) */}
              {match && (
                <div className="rounded-2xl bg-[#252426] border border-[#F4F1ED]/10 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#B9B2AF]">
                      Internal Fit Breakdown · Not an employer ATS score
                    </span>
                    <span className="font-num text-xl font-bold text-[#E44747]">{match.score}%</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px]">
                    {[
                      ['Skills', match.technical_score],
                      ['Role Fit', match.role_score],
                      ['Fresher', match.experience_score],
                      ['Location', match.location_score],
                    ].map(([lbl, val]: any) => (
                      <div key={lbl} className="rounded-lg bg-[#19191B] border border-[#F4F1ED]/10 p-2.5">
                        <div className="flex justify-between text-[#B9B2AF] mb-1">
                          <span>{lbl}</span>
                          <strong className="font-num text-[#F4F1ED]">{val}%</strong>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#F4F1ED]/10 overflow-hidden">
                          <div className="h-full rounded-full bg-gradient-to-r from-[#E44747] to-[#F06B68]" style={{ width: `${val}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                  {(match.matched_skills?.length > 0 || match.missing_required_skills?.length > 0) && (
                    <div className="flex flex-wrap gap-1.5">
                      {(match.matched_skills || []).slice(0, 10).map((s: string) => (
                        <span key={s} className="rounded-full bg-[#F06B68]/14 border border-[#F06B68]/30 px-2.5 py-0.5 text-[10.5px] font-medium text-[#F4B0AE]">
                          ✓ {s}
                        </span>
                      ))}
                      {(match.missing_required_skills || []).slice(0, 8).map((s: string) => (
                        <span key={s} className="rounded-full bg-[#E44747]/14 border border-[#E44747]/30 px-2.5 py-0.5 text-[10.5px] font-medium text-[#F4B0AE]">
                          Gap: {s}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Required & Preferred Skills from structured record */}
              {((detail?.required_skills?.length || 0) > 0 || (detail?.preferred_skills?.length || 0) > 0) && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#B9B2AF]">Extracted Skills</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {(detail?.required_skills || []).map((s: string) => (
                      <span key={`r-${s}`} className="job-tag !border-[#E44747]/30 !text-[#F4B0AE]">
                        {s}
                      </span>
                    ))}
                    {(detail?.preferred_skills || []).map((s: string) => (
                      <span key={`p-${s}`} className="job-tag">
                        {s} (preferred)
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Eligibility / Remote Evidence */}
              {(detail?.fresher_evidence || detail?.remote_evidence) && (
                <div className="rounded-xl bg-[#19191B] border border-[#F4F1ED]/10 p-3.5 text-xs space-y-1.5">
                  {detail?.fresher_evidence && (
                    <div className="text-[#F4B0AE]">
                      <strong>Eligibility evidence:</strong> {detail.fresher_evidence}
                    </div>
                  )}
                  {detail?.remote_evidence && (
                    <div className="text-[#F4B0AE]">
                      <strong>Location evidence:</strong> {detail.remote_evidence}
                    </div>
                  )}
                </div>
              )}

              {/* Full Original Job Description */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#B9B2AF]">
                    Full Job Description (Original Source)
                  </h3>
                  {incomplete && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#E44747]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#F4B0AE]">
                      <AlertTriangle size={11} /> Incomplete source description
                    </span>
                  )}
                </div>
                {loading && !cleanDesc ? (
                  <div className="space-y-2 animate-pulse">
                    <div className="h-3.5 w-full rounded bg-[#302D30]" />
                    <div className="h-3.5 w-11/12 rounded bg-[#302D30]" />
                    <div className="h-3.5 w-4/5 rounded bg-[#302D30]" />
                  </div>
                ) : detail?.role_description_html || detail?.description_html || cleanDesc ? (
                  <div className="rounded-2xl bg-[#111112] border border-[#393539] p-5">
                    <SanitizedJobDescription
                      html={detail?.role_description_html || detail?.description_html}
                      plainFallback={cleanDesc}
                    />
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-[#F4F1ED]/16 bg-[#111112] p-5 text-xs text-[#B9B2AF]">
                    The employer source did not include a full description text. Use &ldquo;Apply on Company Website&rdquo; to read the original posting directly.
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-[#F4F1ED]/10 text-[11px] text-[#858083] flex flex-wrap items-center justify-between gap-2">
                <span>Opening the external link will NOT automatically mark this job as applied.</span>
                {applyHref && (
                  <a href={applyHref} target="_blank" rel="noreferrer" className="text-[#F06B68] hover:underline truncate max-w-[300px]">
                    Official source link ↗
                  </a>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
