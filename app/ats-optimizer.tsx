'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Compass,
  Download,
  Heart,
  Save,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { StatusBadge } from './components';
import { API_BASE as API } from '@/lib/api/client';

export default function AtsOptimizer({
  initialJobId = null,
  onToast,
  onNavigate,
}: {
  initialJobId?: number | null;
  onToast?: (msg: string) => void;
  onNavigate?: (page: string) => void;
}) {
  const [resumes, setResumes] = useState<any[]>([]);
  const [savedJobs, setSavedJobs] = useState<any[]>([]);
  const [selectedResume, setSelectedResume] = useState<string>('');
  const [selectedJob, setSelectedJob] = useState<string>(initialJobId ? String(initialJobId) : '');
  const [loading, setLoading] = useState(true);
  const [opt, setOpt] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  async function loadSources() {
    setLoading(true);
    try {
      const [rs, apps] = await Promise.all([
        fetch(`${API}/resumes/library`, { credentials: 'include' }).then((r) => r.json()),
        fetch(`${API}/applications`, { credentials: 'include' }).then((r) => r.json()),
      ]);
      const rList = rs.items || [];
      setResumes(rList);
      const def = rList.find((x: any) => x.is_default) || rList[0];
      if (def) setSelectedResume((cur) => cur || String(def.id));

      // STRICT: Only jobs currently in Saved Jobs (status === 'saved') are eligible!
      const onlySaved = (apps.items || []).filter((a: any) => a.status === 'saved');
      setSavedJobs(onlySaved);

      if (initialJobId && onlySaved.some((x: any) => x.job_id === initialJobId)) {
        setSelectedJob(String(initialJobId));
      } else if (!onlySaved.some((x: any) => String(x.job_id) === selectedJob)) {
        setSelectedJob(onlySaved[0] ? String(onlySaved[0].job_id) : '');
      }
    } catch {
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSources();
  }, [initialJobId]);

  async function runAnalyze() {
    if (!selectedJob) {
      onToast?.('Select a saved job first.');
      return;
    }
    setBusy(true);
    try {
      const r = await fetch(`${API}/ats/analyze`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resume_id: selectedResume ? Number(selectedResume) : null,
          job_id: Number(selectedJob),
        }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || 'Analysis failed');
      setOpt(d);
      onToast?.(`ATS analysis complete: ${d.required_coverage}% required keyword coverage.`);
    } catch (e: any) {
      onToast?.(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function decideSuggestion(sugId: string, status: 'accepted' | 'rejected', editedAfter?: string) {
    if (!opt) return;
    try {
      const body: any = { status };
      if (editedAfter !== undefined) body.after = editedAfter;
      const r = await fetch(`${API}/ats/optimizations/${opt.id}/suggestions/${sugId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail);
      setOpt(d);
      onToast?.(`Suggestion ${status}.`);
    } catch (e: any) {
      onToast?.(e.message);
    }
  }

  async function saveVersion() {
    if (!opt) return;
    setBusy(true);
    try {
      const r = await fetch(`${API}/ats/optimizations/${opt.id}/save-version`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail);
      onToast?.(`Saved new version "${d.label}" (${d.applied_changes.length} accepted changes). Original untouched.`);
    } catch (e: any) {
      onToast?.(e.message);
    } finally {
      setBusy(false);
    }
  }

  const groups = opt?.analysis?.keyword_groups || {};
  const unsupported = groups.unsupported || [];

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-[#252426] border border-[#E44747]/30 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#F06B68] mb-1">
              Saved-Job-Only ATS Optimization
            </div>
            <h2 className="font-display text-2xl font-bold text-[#F4F1ED]">Analyze Saved Job vs. Resume</h2>
            <p className="text-xs text-[#B9B2AF] mt-1">
              Only jobs in your <strong className="text-[#E6E0DC]">Saved Jobs</strong> list can be used as optimization sources. Unsupported skills are never inserted as factual claims.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F06B68]/14 border border-[#F06B68]/35 px-3 py-1 text-[10px] font-semibold text-[#F4B0AE]">
            <ShieldCheck size={12} /> ZERO-FABRICATION GUARD
          </span>
        </div>

        {loading ? (
          <div className="h-24 rounded-xl bg-[#19191B] animate-pulse" />
        ) : savedJobs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E44747]/40 bg-[#19191B] p-7 text-center space-y-3">
            <Heart className="mx-auto text-[#E44747]" size={26} />
            <h3 className="text-sm font-bold text-[#F4F1ED]">No saved jobs available for ATS optimization</h3>
            <p className="text-xs text-[#B9B2AF] max-w-md mx-auto">
              Save an interesting role using the heart icon in Discover Jobs or Overview. Arbitrary unsaved jobs cannot be analyzed here.
            </p>
            <div className="flex justify-center gap-2">
              <button type="button" onClick={() => onNavigate?.('Discover jobs')} className="jp-button primary">
                <Compass size={14} /> Discover Jobs
              </button>
              <button type="button" onClick={() => onNavigate?.('Saved Jobs')} className="jp-button secondary">
                Open Saved Jobs
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="form-grid">
              <div>
                <label className="text-[10.5px] font-semibold uppercase tracking-wider text-[#B9B2AF] block mb-1.5">
                  Source Saved Job ({savedJobs.length} eligible)
                </label>
                <select className="field" value={selectedJob} onChange={(e) => setSelectedJob(e.target.value)}>
                  {savedJobs.map((j) => (
                    <option key={j.job_id} value={j.job_id}>
                      {j.job} @ {j.company}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10.5px] font-semibold uppercase tracking-wider text-[#B9B2AF] block mb-1.5">
                  Target Resume
                </label>
                <select className="field" value={selectedResume} onChange={(e) => setSelectedResume(e.target.value)}>
                  <option value="">Default profile / resume</option>
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.category}){r.is_default ? ' — Default' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button type="button" className="jp-button primary !min-h-[40px] !px-6" disabled={busy || !selectedJob} onClick={runAnalyze}>
                <Sparkles size={14} /> {busy ? 'Analyzing…' : 'Analyze & Optimize Truthfully'}
              </button>
              <button type="button" className="jp-button secondary !min-h-[40px]" onClick={() => onNavigate?.('Saved Jobs')}>
                <Heart size={13} /> Manage Saved Jobs
              </button>
            </div>
          </>
        )}
      </section>

      {opt && (
        <>
          <section className="jp-card panel space-y-5">
            <div className="panel-heading !mb-0">
              <div>
                <h2>{opt.job_title}{opt.job_company ? ` @ ${opt.job_company}` : ''}</h2>
                <p>{opt.analysis?.disclaimer}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="jp-button primary" disabled={busy} onClick={saveVersion}>
                  <Save size={13} /> Save New Version
                </button>
                <a className="jp-button secondary" href={`${API}/ats/optimizations/${opt.id}/export.docx`}>
                  <Download size={13} /> DOCX
                </a>
                <a className="jp-button secondary" href={`${API}/ats/optimizations/${opt.id}/export.pdf`}>
                  <Download size={13} /> PDF
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                ['Optimization Estimate', `${opt.optimization_score}%`, 'Internal coverage score'],
                ['Required Coverage', `${opt.required_coverage}%`, 'Supported required keywords'],
                ['Preferred Coverage', `${opt.preferred_coverage}%`, 'Supported preferred keywords'],
              ].map(([lbl, val, hint]) => (
                <div key={lbl} className="rounded-xl bg-[#19191B] border border-[#F4F1ED]/10 p-4">
                  <div className="text-[10.5px] font-medium uppercase tracking-wider text-[#B9B2AF]">{lbl}</div>
                  <div className="font-num text-3xl font-bold text-[#F4F1ED] mt-1">{val}</div>
                  <div className="text-[11px] text-[#858083] mt-0.5">{hint}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-2xl border border-[#F06B68]/30 bg-[#F06B68]/10 p-4">
                <div className="font-bold text-[#F4B0AE] mb-2 flex items-center gap-1.5">
                  <CheckCircle2 size={14} /> Already Supported in Resume ({(groups.supported || []).length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(groups.supported || []).map((k: any) => (
                    <span key={k.keyword} className="job-tag !border-[#F06B68]/35 !text-[#F4F1ED]">✓ {k.keyword}</span>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-[#E44747]/30 bg-[#E44747]/10 p-4">
                <div className="font-bold text-[#F4B0AE] mb-2">
                  Supported by Evidence — Missing in Resume ({(groups.implicitly_supported || []).length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(groups.implicitly_supported || []).map((k: any) => (
                    <span key={k.keyword} className="job-tag !border-[#E44747]/35 !text-[#F4F1ED]">{k.keyword}</span>
                  ))}
                  {!(groups.implicitly_supported || []).length && <span className="text-[#B9B2AF]">None found</span>}
                </div>
              </div>

              <div className="rounded-2xl border border-[#E44747]/30 bg-[#E44747]/10 p-4">
                <div className="font-bold text-[#F4B0AE] mb-2 flex items-center gap-1.5">
                  <AlertTriangle size={14} /> Partially Supported — Confirm First ({(groups.partial || []).length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(groups.partial || []).map((k: any) => (
                    <span key={k.keyword} className="job-tag !border-[#E44747]/35 !text-[#FEF3C7]">{k.keyword}</span>
                  ))}
                  {!(groups.partial || []).length && <span className="text-[#B9B2AF]">None</span>}
                </div>
              </div>

              <div className="rounded-2xl border border-[#E44747]/30 bg-[#E44747]/10 p-4">
                <div className="font-bold text-[#F06B68] mb-2">
                  Unsupported — Never Added as Factual Claim ({unsupported.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {unsupported.map((k: any) => (
                    <span key={k.keyword} className="job-tag !border-[#E44747]/35 !text-[#FFE4E6]">✕ {k.keyword}</span>
                  ))}
                  {!unsupported.length && <span className="text-[#B9B2AF]">Full evidence coverage!</span>}
                </div>
              </div>
            </div>
          </section>

          <section className="jp-card panel">
            <h2 className="font-display text-lg font-bold text-[#F4F1ED] mb-3">
              Suggested Truthful Improvements ({(opt.suggestions || []).length})
            </h2>
            <div className="space-y-3">
              {(opt.suggestions || []).map((s: any) => (
                <div key={s.id} className="rounded-2xl border border-[#F4F1ED]/10 bg-[#19191B] p-4 text-xs space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[#F4F1ED]">{s.title}</span>
                      <span className="job-tag">{s.section}</span>
                    </div>
                    <StatusBadge status={s.status} />
                  </div>
                  <p className="text-[11.5px] text-[#B9B2AF]">{s.reason}</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-[#111112] p-3 border border-[#F4F1ED]/10">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#858083] mb-1">Before</div>
                      <div className="text-[11.5px] text-[#B9B2AF]">{s.before}</div>
                    </div>
                    <div className="rounded-xl bg-[#E44747]/10 p-3 border border-[#E44747]/30">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#F4B0AE] mb-1">Suggested (Editable)</div>
                      <textarea
                        className="w-full bg-transparent text-[11.5px] text-[#F4F1ED] outline-none resize-y"
                        rows={2}
                        defaultValue={s.after}
                        onBlur={(e) => {
                          if (e.target.value !== s.after) {
                            decideSuggestion(s.id, s.status === 'pending' ? ('pending' as any) : s.status, e.target.value);
                          }
                        }}
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => decideSuggestion(s.id, 'accepted')} className="jp-button primary !min-h-[30px] !px-3.5">
                      <Check size={12} /> Accept
                    </button>
                    <button type="button" onClick={() => decideSuggestion(s.id, 'rejected')} className="jp-button secondary !min-h-[30px] !px-3.5">
                      <X size={12} /> Reject
                    </button>
                  </div>
                </div>
              ))}
              {!(opt.suggestions || []).length && (
                <p className="text-xs text-[#B9B2AF]">No suggestions needed — all supported keywords are already highlighted.</p>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
