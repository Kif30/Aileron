'use client';

import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileText,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { StatusBadge } from './components';

const API = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://127.0.0.1:8002/api';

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
      const r = await fetch(`${API}/resumes/library`);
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
      const r = await fetch(`${API}/resumes/upload`, { method: 'POST', body: fd });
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
      const r = await fetch(`${API}/resumes/${id}`);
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
      const r = await fetch(`${API}/resumes/${id}/default`, { method: 'POST' });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail);
      onToast?.(`"${d.name}" set as default resume for job discovery.`);
      onSelectDefault?.(id);
      await load();
    } catch (e: any) {
      onToast?.(e.message);
    }
  }

  async function removeResume(id: number) {
    try {
      const r = await fetch(`${API}/resumes/${id}`, { method: 'DELETE' });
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
    <div className="space-y-4">
      <section className="jp-card panel">
        <div className="panel-heading !mb-3">
          <div>
            <h2>Upload a Resume to Library</h2>
            <p>Each resume is stored securely with its own independent extracted profile and evidence provenance.</p>
          </div>
        </div>
        <div className="form-grid four items-end">
          <div>
            <label className="text-[10px] font-semibold text-[#596579] block mb-1">Resume Name</label>
            <input
              className="field"
              placeholder="e.g. AI/ML Engineer Resume"
              value={uploadName}
              onChange={(e) => setUploadName(e.target.value)}
            />
          </div>
          <div>
            <label className="text-[10px] font-semibold text-[#596579] block mb-1">Category</label>
            <select className="field" value={uploadCat} onChange={(e) => setUploadCat(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-semibold text-[#596579] block mb-1">Job Track</label>
            <select className="field" value={uploadJobCat} onChange={(e) => setUploadJobCat(e.target.value)}>
              <option value="auto">Auto-detect</option>
              <option value="technical">Technical</option>
              <option value="non_technical">Non-Technical</option>
            </select>
          </div>
          <label className="jp-button primary cursor-pointer justify-center !min-h-[36px]">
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
        <label className="mt-2.5 inline-flex items-center gap-2 text-xs text-[#596579]">
          <input type="checkbox" checked={setDef} onChange={(e) => setSetDef(e.target.checked)} />
          Set as default resume for discovery & matching
        </label>
      </section>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[1, 2].map((k) => <div key={k} className="h-44 animate-pulse rounded-2xl bg-slate-100" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {resumes.map((r) => (
            <article key={r.id} className={`jp-card p-4 flex flex-col gap-3 ${r.is_default ? 'ring-2 ring-[#7865ed]/40' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="h-10 w-10 rounded-xl bg-[#f0edff] text-[#6652dd] grid place-items-center shrink-0">
                    <FileText size={18} />
                  </div>
                  <div>
                    <div className="font-bold text-sm text-[#172033] flex items-center gap-1.5">
                      {r.name}
                      {r.is_default && (
                        <span className="rounded-full bg-[#eaf7f0] px-2 py-0.5 text-[9px] font-bold text-[#147653]">
                          Default
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#778196]">
                      {r.category} · {r.job_category === 'non_technical' ? 'Non-Technical' : 'Technical'} · {r.filename}
                    </div>
                  </div>
                </div>
                <span className="match-pill">{r.matched_jobs_count} fits</span>
              </div>

              <div>
                <div className="flex justify-between text-[10px] text-[#667085] mb-1">
                  <span>Profile completeness</span>
                  <strong>{r.completeness}%</strong>
                </div>
                <div className="h-1.5 rounded-full bg-[#edf0f4] overflow-hidden">
                  <div className="h-full bg-[#7865ed]" style={{ width: `${r.completeness}%` }} />
                </div>
              </div>

              <div className="flex flex-wrap gap-1">
                {(r.skills || []).slice(0, 8).map((s: string) => (
                  <span key={s} className="job-tag !bg-[#f0edff] !text-[#5742c0]">{s}</span>
                ))}
                {(r.skills || []).length > 8 && <span className="job-tag">+{r.skills.length - 8} more</span>}
              </div>

              <div className="text-[10px] text-[#8b94a4]">
                Uploaded {r.created_at ? new Date(r.created_at).toLocaleDateString() : '—'} · Updated {r.updated_at ? new Date(r.updated_at).toLocaleDateString() : '—'}
              </div>

              <div className="pt-2 border-t border-[#f0f1f4] flex flex-wrap gap-1.5 mt-auto">
                {!r.is_default && (
                  <button onClick={() => makeDefault(r.id)} className="jp-button primary !min-h-[27px] !px-2.5">
                    <Star size={11} /> Set Default
                  </button>
                )}
                <button onClick={() => openPreview(r.id)} className="jp-button secondary !min-h-[27px] !px-2.5">
                  <Eye size={11} /> Preview
                </button>
                <button
                  onClick={() =>
                    setEditing({
                      ...r,
                      skillsText: (r.skills || []).join(', '),
                      toolsText: (r.tools || []).join(', '),
                    })
                  }
                  className="jp-button secondary !min-h-[27px] !px-2.5"
                >
                  <Edit3 size={11} /> Edit
                </button>
                {r.has_original_file && (
                  <a href={`${API}/resumes/${r.id}/download`} className="jp-button secondary !min-h-[27px] !px-2.5">
                    <Download size={11} /> Original
                  </a>
                )}
                <button
                  onClick={() => setConfirmDelete(r)}
                  className="jp-button secondary !min-h-[27px] !px-2.5 !text-[#b34750] ml-auto"
                >
                  <Trash2 size={11} /> Delete
                </button>
              </div>
            </article>
          ))}
          {!resumes.length && (
            <div className="empty-state md:col-span-2">
              <div className="empty-icon"><FileText size={20} /></div>
              <h3>No resumes in your library yet</h3>
              <p>Upload multiple targeted resumes (AI/ML, Python Developer, Data Analyst, Business Analyst) to unlock resume-specific matching and truthful ATS optimization.</p>
            </div>
          )}
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4" onClick={() => setPreview(null)}>
          <div className="jp-card max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start mb-3">
              <div>
                <h2 className="text-lg font-bold">{preview.name}</h2>
                <p className="text-xs text-[#778196]">{preview.category} · {preview.filename}</p>
              </div>
              <button onClick={() => setPreview(null)} className="top-icon"><X size={18} /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="rounded-lg bg-[#f8f9fb] p-3">
                <strong>Summary:</strong> {preview.summary || 'None extracted'}
              </div>
              <div>
                <strong>Skills with section provenance:</strong>
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {(preview.skills || []).map((s: string) => (
                    <span key={s} className="job-tag !bg-[#f0edff] !text-[#5742c0]">
                      {s} <span className="opacity-60">({(preview.evidence_map?.[s] || ['doc']).join('/')})</span>
                    </span>
                  ))}
                </div>
              </div>
              {preview.versions?.length > 0 && (
                <div>
                  <strong>Version history:</strong>
                  <div className="mt-1 space-y-1">
                    {preview.versions.map((v: any) => (
                      <div key={v.id} className="rounded border border-[#edf0f4] px-2.5 py-1.5 flex justify-between">
                        <span>{v.label} <StatusBadge status={v.mode} /></span>
                        <span className="text-[#8b94a4] text-[10px]">{new Date(v.created).toLocaleDateString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <strong>Extracted original text:</strong>
                <pre className="mt-1 whitespace-pre-wrap rounded-lg border border-[#edf0f4] bg-[#fcfcfd] p-3 text-[11px] max-h-60 overflow-y-auto">
                  {preview.raw_text || 'No text available'}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4" onClick={() => setEditing(null)}>
          <div className="jp-card max-w-xl w-full p-6 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center">
              <h2 className="font-bold text-sm">Edit Resume Profile</h2>
              <button onClick={() => setEditing(null)} className="top-icon"><X size={16} /></button>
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
              <button className="jp-button secondary" onClick={() => setEditing(null)}>Cancel</button>
              <button className="jp-button primary" disabled={busy} onClick={saveEdit}>
                <CheckCircle2 size={13} /> Save & Refresh Matches
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4" onClick={() => setConfirmDelete(null)}>
          <div className="jp-card max-w-sm w-full p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-bold text-sm">Delete "{confirmDelete.name}"?</h2>
            <p className="text-xs text-[#596579]">This removes the resume and its cached matches from JobPilot. Historical saved applications keep their version record.</p>
            <div className="flex justify-end gap-2">
              <button className="jp-button secondary" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className="jp-button primary !bg-[#c9414d]" onClick={() => removeResume(confirmDelete.id)}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
