'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  Save,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { StatusBadge } from './components';

const API = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://127.0.0.1:8002/api';

export default function AtsOptimizer({
  onToast,
}: {
  onToast?: (msg: string) => void;
}) {
  const [resumes, setResumes] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [selectedResume, setSelectedResume] = useState<string>('');
  const [selectedJob, setSelectedJob] = useState<string>('');
  const [customTitle, setCustomTitle] = useState('');
  const [customCompany, setCustomCompany] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [opt, setOpt] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch(`${API}/resumes/library`).then((r) => r.json()),
      fetch(`${API}/jobs`).then((r) => r.json()),
    ])
      .then(([rs, js]) => {
        const rList = rs.items || [];
        setResumes(rList);
        const def = rList.find((x: any) => x.is_default) || rList[0];
        if (def) setSelectedResume(String(def.id));
        setJobs((js.items || []).slice(0, 100));
      })
      .catch(() => {});
  }, []);

  async function runAnalyze() {
    setBusy(true);
    try {
      const body: any = {
        resume_id: selectedResume ? Number(selectedResume) : null,
      };
      if (selectedJob) {
        body.job_id = Number(selectedJob);
      } else {
        body.job_title = customTitle || 'Target Role';
        body.job_company = customCompany;
        body.job_description = customDesc;
      }
      const r = await fetch(`${API}/ats/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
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
    <div className="space-y-4">
      <section className="jp-card panel">
        <div className="panel-heading !mb-3">
          <div>
            <h2>Truthful ATS Keyword Optimizer</h2>
            <p>
              Improve relevance using ONLY verified resume evidence. Unsupported skills are NEVER inserted.
            </p>
          </div>
          <span className="status-badge success">
            <ShieldCheck size={12} /> Zero-fabrication guard active
          </span>
        </div>

        <div className="form-grid">
          <div>
            <label className="text-[10px] font-semibold text-[#596579] block mb-1">Source Resume</label>
            <select className="field" value={selectedResume} onChange={(e) => setSelectedResume(e.target.value)}>
              <option value="">Default profile / resume</option>
              {resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.category}){r.is_default ? ' — Default' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-semibold text-[#596579] block mb-1">Select Stored Job (or leave blank to paste JD)</label>
            <select className="field" value={selectedJob} onChange={(e) => setSelectedJob(e.target.value)}>
              <option value="">— Paste custom job description below —</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} @ {j.company} ({j.job_category || 'technical'})
                </option>
              ))}
            </select>
          </div>
        </div>

        {!selectedJob && (
          <div className="mt-3 space-y-2">
            <div className="form-grid">
              <input className="field" placeholder="Target job title" value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} />
              <input className="field" placeholder="Company (optional)" value={customCompany} onChange={(e) => setCustomCompany(e.target.value)} />
            </div>
            <textarea
              className="field-area"
              rows={5}
              placeholder="Paste the full job description here…"
              value={customDesc}
              onChange={(e) => setCustomDesc(e.target.value)}
            />
          </div>
        )}

        <button className="jp-button primary mt-3" disabled={busy || (!selectedJob && !customDesc.trim())} onClick={runAnalyze}>
          <Sparkles size={14} /> {busy ? 'Analyzing…' : 'Analyze & Optimize Truthfully'}
        </button>
      </section>

      {opt && (
        <>
          <section className="jp-card panel">
            <div className="panel-heading !mb-3">
              <div>
                <h2>{opt.job_title}{opt.job_company ? ` @ ${opt.job_company}` : ''}</h2>
                <p>{opt.analysis?.disclaimer}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="jp-button primary" disabled={busy} onClick={saveVersion}>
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

            <div className="grid grid-cols-3 gap-3 mb-4">
              {[
                ['Optimization estimate', `${opt.optimization_score}%`, 'Internal coverage score'],
                ['Required coverage', `${opt.required_coverage}%`, 'Supported required keywords'],
                ['Preferred coverage', `${opt.preferred_coverage}%`, 'Supported preferred keywords'],
              ].map(([lbl, val, hint]) => (
                <div key={lbl} className="stat-card !min-h-[82px] !p-3">
                  <div className="stat-card-top">{lbl}</div>
                  <div className="stat-value !text-xl !mt-1">{val}</div>
                  <div className="stat-caption !mt-0.5">{hint}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-[#d6eee2] bg-[#f4fbf7] p-3">
                <div className="font-bold text-[#147653] mb-1.5 flex items-center gap-1">
                  <CheckCircle2 size={13} /> Supported in Resume ({(groups.supported || []).length})
                </div>
                <div className="flex flex-wrap gap-1">
                  {(groups.supported || []).map((k: any) => (
                    <span key={k.keyword} className="job-tag !bg-white !text-[#147653] border border-[#cde8da]">✓ {k.keyword}</span>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#dfd9fb] bg-[#f7f5ff] p-3">
                <div className="font-bold text-[#5742c0] mb-1.5">
                  Supported in Experience Body — Not Highlighted ({(groups.implicitly_supported || []).length})
                </div>
                <div className="flex flex-wrap gap-1">
                  {(groups.implicitly_supported || []).map((k: any) => (
                    <span key={k.keyword} className="job-tag !bg-white !text-[#5742c0] border border-[#dfd9fb]">{k.keyword}</span>
                  ))}
                  {!(groups.implicitly_supported || []).length && <span className="text-[#778196]">None found</span>}
                </div>
              </div>

              <div className="rounded-xl border border-[#f5dfc1] bg-[#fffaf2] p-3">
                <div className="font-bold text-[#a65f0d] mb-1.5 flex items-center gap-1">
                  <AlertTriangle size={13} /> Partial — Needs Your Confirmation ({(groups.partial || []).length})
                </div>
                <div className="flex flex-wrap gap-1">
                  {(groups.partial || []).map((k: any) => (
                    <span key={k.keyword} className="job-tag !bg-white !text-[#a65f0d] border border-[#f5dfc1]">{k.keyword}</span>
                  ))}
                  {!(groups.partial || []).length && <span className="text-[#778196]">None</span>}
                </div>
              </div>

              <div className="rounded-xl border border-[#f2d5d8] bg-[#fff7f7] p-3">
                <div className="font-bold text-[#b34750] mb-1.5">
                  Skills to Learn — Not Added to Resume ({unsupported.length})
                </div>
                <div className="flex flex-wrap gap-1">
                  {unsupported.map((k: any) => (
                    <span key={k.keyword} className="job-tag !bg-white !text-[#b34750] border border-[#f2d5d8]">✕ {k.keyword}</span>
                  ))}
                  {!unsupported.length && <span className="text-[#778196]">None — full evidence coverage!</span>}
                </div>
              </div>
            </div>
          </section>

          <section className="jp-card panel">
            <h2 className="font-bold text-sm mb-3">Suggested Truthful Improvements ({(opt.suggestions || []).length})</h2>
            <div className="space-y-3">
              {(opt.suggestions || []).map((s: any) => (
                <div key={s.id} className="rounded-xl border border-[#e7eaf0] p-3.5 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-[#172033]">{s.title}</span>
                      <span className="ml-2 job-tag">{s.section}</span>
                    </div>
                    <StatusBadge status={s.status} />
                  </div>
                  <p className="text-[11px] text-[#596579]">{s.reason}</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <div className="rounded-lg bg-[#f8f9fb] p-2.5 border border-[#edf0f4]">
                      <div className="text-[10px] font-bold uppercase text-[#8b94a4] mb-1">Before</div>
                      <div className="text-[11px] text-[#596579]">{s.before}</div>
                    </div>
                    <div className="rounded-lg bg-[#f4fbf7] p-2.5 border border-[#d6eee2]">
                      <div className="text-[10px] font-bold uppercase text-[#147653] mb-1">Suggested (Editable)</div>
                      <textarea
                        className="w-full bg-transparent text-[11px] text-[#172033] outline-none resize-y"
                        rows={2}
                        defaultValue={s.after}
                        onBlur={(e) => {
                          if (e.target.value !== s.after) {
                            decideSuggestion(s.id, s.status === 'pending' ? 'pending' as any : s.status, e.target.value);
                          }
                        }}
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => decideSuggestion(s.id, 'accepted')} className="jp-button primary !min-h-[27px] !px-2.5">
                      <Check size={12} /> Accept
                    </button>
                    <button onClick={() => decideSuggestion(s.id, 'rejected')} className="jp-button secondary !min-h-[27px] !px-2.5">
                      <X size={12} /> Reject
                    </button>
                  </div>
                </div>
              ))}
              {!(opt.suggestions || []).length && (
                <p className="text-xs text-[#778196]">No suggestions needed — all supported keywords are already highlighted.</p>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
