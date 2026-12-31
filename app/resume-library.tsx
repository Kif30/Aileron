'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Edit3, Eye, FileText, Star, Trash2, Upload, X } from 'lucide-react';
import { StatusBadge } from './components';
import { API_BASE as API } from '@/lib/api/client';

const CATEGORIES = [
  'AI/ML Engineer',
  'Python Developer',
  'Data Analyst',
  'Software Engineer',
  'Business Analyst',
  'General',
];

export default function ResumeLibrary({
  onToast,
  onSelectDefault,
}: {
  onToast?: (msg: string) => void;
  onSelectDefault?: (id: number) => void;
}) {
  const [resumes, setResumes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploadName, setUploadName] = useState('');
  const [uploadCat, setUploadCat] = useState('AI/ML Engineer');
  const [uploadJobCat, setUploadJobCat] = useState('auto');
  const [setDef, setSetDef] = useState(false);
  const [preview, setPreview] = useState<any>(null);
  const [editing, setEditing] = useState<any>(null);
  const [confirmDelete, setConfirmDelete] = useState<any>(null);

  async function load() {
    setLoading(true);
    try {
      const r = await fetch(`${API}/resumes/library`, { credentials: 'include' });
      const d = await r.json();
      if (r.ok) setResumes(d.items || []);
    } catch (e: any) {
      onToast?.(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleUpload(file: File) {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('name', uploadName || file.name.replace(/\.(pdf|docx)$/i, ''));
      fd.append('category', uploadCat);
      fd.append('job_category', uploadJobCat);
      fd.append('set_default', String(setDef));
      const r = await fetch(`${API}/resumes/upload`, { method: 'POST', credentials: 'include', body: fd });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || 'Upload failed');
      onToast?.(`Uploaded "${d.resume.name}" · parsed ${d.resume.skills.length} skills · evaluated ${d.jobs_evaluated} jobs`);
      setUploadName('');
      await load();
      if (d.resume.is_default) onSelectDefault?.(d.resume.id);
    } catch (e: any) {
      onToast?.(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function openPreview(id: number) {
    try {
      const r = await fetch(`${API}/resumes/${id}`, { credentials: 'include' });
      const d = await r.json();
      if (r.ok) setPreview(d.resume);
    } catch (e: any) {
      onToast?.(e.message);
    }
  }

  async function saveEdit() {
    if (!editing) return;
    setBusy(true);
    try {
      const r = await fetch(`${API}/resumes/${editing.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editing.name,
          category: editing.category,
          job_category: editing.job_category,
          summary: editing.summary,
          skills: editing.skillsText.split(',').map((s: string) => s.trim()).filter(Boolean),
          tools: editing.toolsText.split(',').map((s: string) => s.trim()).filter(Boolean),
        }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || 'Update failed');
      onToast?.(`Saved "${d.resume.name}" and refreshed job matches.`);
      setEditing(null);
      await load();
    } catch (e: any) {
      onToast?.(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function makeDefault(id: number) {
    try {
      const r = await fetch(`${API}/resumes/${id}/default`, { method: 'POST', credentials: 'include' });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail);
      onToast?.(`"${d.name}" set as default resume.`);
      onSelectDefault?.(id);
      await load();
    } catch (e: any) {
      onToast?.(e.message);
    }
  }

  async function removeResume(id: number) {
    try {
      const r = await fetch(`${API}/resumes/${id}`, { method: 'DELETE', credentials: 'include' });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail);
      onToast?.('Resume deleted.');
      setConfirmDelete(null);
      await load();
    } catch (e: any) {
      onToast?.(e.message);
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-[#252426] border border-[#E44747]/30 text-[#F4F1ED] p-6">
        <div className="mb-4">
          <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F06B68] mb-1">
            Independent Evidence Profiles
          </div>
          <h2 className="font-display text-xl font-bold">Upload a Resume to Library</h2>
          <p className="text-xs text-[#B9B2AF] mt-0.5">Each resume stays isolated with its own extracted skills, tools, and section provenance.</p>
        </div>
        <div className="form-grid four items-end">
          <div>
            <label className="text-[10px] font-semibold uppercase tracking-wider text-[#B9B2AF] block mb-1.5">Resume Name</label>
            <input className="field" placeholder="e.g. AI/ML Engineer Resume" value={uploadName} onChange={(e) => setUploadName(e.target.value)} />
          </div>
          <div>
            <label className="text-[10px] font-semibold uppercase tracking-wider text-[#B9B2AF] block mb-1.5">Category</label>
            <select className="field" value={uploadCat} onChange={(e) => setUploadCat(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-semibold uppercase tracking-wider text-[#B9B2AF] block mb-1.5">Job Track</label>
            <select className="field" value={uploadJobCat} onChange={(e) => setUploadJobCat(e.target.value)}>
              <option value="auto">Auto-detect</option>
              <option value="technical">Technical</option>
              <option value="non_technical">Non-Technical</option>
            </select>
          </div>
          <label className="jp-button primary cursor-pointer justify-center !min-h-[38px]">
            <Upload size={14} /> {busy ? 'Parsing…' : 'Upload PDF / DOCX'}
            <input
              type="file"
              accept=".pdf,.docx"
              className="hidden"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUpload(f);
                e.currentTarget.value = '';
              }}
            />
          </label>
        </div>
        <label className="mt-3 inline-flex items-center gap-2 text-xs text-[#B9B2AF]">
          <input type="checkbox" checked={setDef} onChange={(e) => setSetDef(e.target.checked)} />
          Set as default resume for discovery &amp; matching
        </label>
      </section>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((k) => <div key={k} className="h-44 animate-pulse rounded-2xl bg-[#252426]" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {resumes.map((r) => (
            <article key={r.id} className={`jp-card p-5 flex flex-col gap-3.5 ${r.is_default ? 'ring-1 ring-[#E44747]' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 rounded-xl bg-[#E44747]/15 border border-[#E44747]/35 text-[#F06B68] grid place-items-center shrink-0">
                    <FileText size={19} />
                  </div>
                  <div>
                    <div className="font-display text-base font-bold text-[#F4F1ED] flex items-center gap-2">
                      {r.name}
                      {r.is_default && (
                        <span className="rounded-full bg-[#E44747] px-2 py-0.5 text-[9px] font-bold text-[#111112] uppercase">
                          Default
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#B9B2AF]">
                      {r.category} · {r.job_category === 'non_technical' ? 'Non-Technical' : 'Technical'} · {r.filename}
                    </div>
                  </div>
                </div>
                <span className="match-pill">{r.matched_jobs_count} fits</span>
              </div>

              <div>
                <div className="flex justify-between text-[10px] font-semibold text-[#B9B2AF] mb-1">
                  <span>PROFILE COMPLETENESS</span>
                  <strong className="font-num text-[#F4F1ED]">{r.completeness}%</strong>
                </div>
                <div className="h-1.5 rounded-full bg-[#F4F1ED]/10 overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-[#E44747] to-[#F06B68]" style={{ width: `${r.completeness}%` }} />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(r.skills || []).slice(0, 8).map((s: string) => (
                  <span key={s} className="job-tag !border-[#E44747]/30 !text-[#F4B0AE]">{s}</span>
                ))}
                {(r.skills || []).length > 8 && <span className="job-tag">+{r.skills.length - 8} more</span>}
              </div>

              <div className="font-num text-[10px] text-[#858083]">
                Uploaded {r.created_at ? new Date(r.created_at).toLocaleDateString() : '—'} · Updated {r.updated_at ? new Date(r.updated_at).toLocaleDateString() : '—'}
              </div>

              <div className="pt-3 border-t border-[#F4F1ED]/10 flex flex-wrap gap-1.5 mt-auto">
                {!r.is_default && (
                  <button type="button" onClick={() => makeDefault(r.id)} className="jp-button primary !min-h-[28px] !px-3">
                    <Star size={11} /> Set Default
                  </button>
                )}
                <button type="button" onClick={() => openPreview(r.id)} className="jp-button secondary !min-h-[28px] !px-3">
                  <Eye size={11} /> Preview
                </button>
                <button
                  type="button"
                  onClick={() => setEditing({ ...r, skillsText: (r.skills || []).join(', '), toolsText: (r.tools || []).join(', ') })}
                  className="jp-button secondary !min-h-[28px] !px-3"
                >
                  <Edit3 size={11} /> Edit
                </button>
                {r.has_original_file && (
                  <a href={`${API}/resumes/${r.id}/download`} className="jp-button secondary !min-h-[28px] !px-3">
                    <Download size={11} /> Original
                  </a>
                )}
                <button type="button" onClick={() => setConfirmDelete(r)} className="jp-button secondary !min-h-[28px] !px-3 !text-[#F06B68] ml-auto">
                  <Trash2 size={11} /> Delete
                </button>
              </div>
            </article>
          ))}
          {!resumes.length && (
            <div className="empty-state md:col-span-2">
              <div className="empty-icon"><FileText size={20} /></div>
              <h3>No resumes in your library yet</h3>
              <p>Upload targeted PDF or DOCX resumes (AI/ML, Python Developer, Data Analyst, Business Analyst) to unlock per-resume matching and saved-job ATS optimization.</p>
            </div>
          )}
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#09090A]/80 backdrop-blur-sm p-4" onClick={() => setPreview(null)}>
          <div className="jp-card max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 !rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start mb-3">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#F4F1ED]">{preview.name}</h2>
                <p className="text-xs text-[#B9B2AF]">{preview.category} · {preview.filename}</p>
              </div>
              <button type="button" onClick={() => setPreview(null)} className="studio-icon-btn"><X size={18} /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="rounded-xl bg-[#19191B] p-3.5 border border-[#F4F1ED]/10 text-[#C9C1BE]">
                <strong>Summary:</strong> {preview.summary || 'None extracted'}
              </div>
              <div>
                <strong className="text-[#F4F1ED]">Skills with section provenance:</strong>
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {(preview.skills || []).map((s: string) => (
                    <span key={s} className="job-tag !border-[#E44747]/30 !text-[#F4B0AE]">
                      {s} <span className="opacity-65">({(preview.evidence_map?.[s] || ['doc']).join('/')})</span>
                    </span>
                  ))}
                </div>
              </div>
              {preview.versions?.length > 0 && (
                <div>
                  <strong className="text-[#F4F1ED]">Version history:</strong>
                  <div className="mt-1 space-y-1">
                    {preview.versions.map((v: any) => (
                      <div key={v.id} className="rounded-lg border border-[#F4F1ED]/10 bg-[#19191B] px-3 py-1.5 flex justify-between">
                        <span>{v.label} <StatusBadge status={v.mode} /></span>
                        <span className="font-num text-[#858083] text-[10px]">{new Date(v.created).toLocaleDateString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <strong className="text-[#F4F1ED]">Extracted original text:</strong>
                <pre className="mt-1 whitespace-pre-wrap rounded-xl border border-[#F4F1ED]/10 bg-[#111112] p-3 text-[11px] text-[#C9C1BE] max-h-60 overflow-y-auto">
                  {preview.raw_text || 'No text available'}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#09090A]/80 backdrop-blur-sm p-4" onClick={() => setEditing(null)}>
          <div className="jp-card max-w-xl w-full p-6 space-y-3 !rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center">
              <h2 className="font-display text-xl font-bold text-[#F4F1ED]">Edit Resume Profile</h2>
              <button type="button" onClick={() => setEditing(null)} className="studio-icon-btn"><X size={16} /></button>
            </div>
            <input className="field" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="Resume name" />
            <div className="form-grid">
              <select className="field" value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select className="field" value={editing.job_category} onChange={(e) => setEditing({ ...editing, job_category: e.target.value })}>
                <option value="technical">Technical</option>
                <option value="non_technical">Non-Technical</option>
              </select>
            </div>
            <textarea className="field-area" rows={3} value={editing.summary || ''} onChange={(e) => setEditing({ ...editing, summary: e.target.value })} placeholder="Professional summary" />
            <textarea className="field-area" rows={2} value={editing.skillsText} onChange={(e) => setEditing({ ...editing, skillsText: e.target.value })} placeholder="Verified skills (comma-separated)" />
            <input className="field" value={editing.toolsText} onChange={(e) => setEditing({ ...editing, toolsText: e.target.value })} placeholder="Tools & platforms (comma-separated)" />
            <div className="flex justify-end gap-2">
              <button type="button" className="jp-button secondary" onClick={() => setEditing(null)}>Cancel</button>
              <button type="button" className="jp-button primary" disabled={busy} onClick={saveEdit}>
                <CheckCircle2 size={13} /> Save &amp; Refresh Matches
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#09090A]/80 backdrop-blur-sm p-4" onClick={() => setConfirmDelete(null)}>
          <div className="jp-card max-w-sm w-full p-5 space-y-3 !rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-display text-lg font-bold text-[#F4F1ED]">Delete &ldquo;{confirmDelete.name}&rdquo;?</h2>
            <p className="text-xs text-[#B9B2AF]">Removes the resume and cached matches. Historical saved applications retain their version record.</p>
            <div className="flex justify-end gap-2">
              <button type="button" className="jp-button secondary" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button type="button" className="jp-button primary !bg-rose-600" onClick={() => removeResume(confirmDelete.id)}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
