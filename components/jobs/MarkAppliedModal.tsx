'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, X } from 'lucide-react';

export function MarkAppliedModal({
  target,
  resumes = [],
  defaultResumeId = null,
  onClose,
  onConfirm,
}: {
  target: { jobId: number; title?: string; company?: string } | null;
  resumes?: any[];
  defaultResumeId?: number | null;
  onClose: () => void;
  onConfirm: (jobId: number, payload: { notes: string; resume_id: number | null }) => Promise<void>;
}) {
  const [notes, setNotes] = useState('');
  const [resumeId, setResumeId] = useState<number | null>(defaultResumeId);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setNotes('');
    setResumeId(defaultResumeId);
  }, [target?.jobId, defaultResumeId]);

  useEffect(() => {
    if (!target) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    setSubmitting(true);
    try {
      await onConfirm(target.jobId, { notes: notes.trim(), resume_id: resumeId });
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {target && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Mark job as applied"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] bg-[#09090A]/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.form
            onSubmit={submit}
            initial={{ scale: 0.97, y: 8 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.97, y: 6 }}
            transition={{ duration: 0.14 }}
            onClick={(e) => e.stopPropagation()}
            style={{ backgroundColor: '#19191B' }}
            className="w-full max-w-md p-6 rounded-2xl space-y-4 border border-[#E44747]/45 shadow-2xl text-[#F4F1ED]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#F06B68]">
                  Application Tracking
                </div>
                <h2 className="font-display text-xl font-bold text-[#F4F1ED] mt-0.5">
                  Mark as Applied
                </h2>
                {(target.title || target.company) && (
                  <p className="text-xs text-[#B9B2AF] mt-1 truncate">
                    {target.title || 'Selected role'}{target.company ? ` · ${target.company}` : ''}
                  </p>
                )}
              </div>
              <button type="button" onClick={onClose} className="studio-icon-btn shrink-0" aria-label="Close">
                <X size={15} />
              </button>
            </div>

            <p className="text-[11.5px] leading-relaxed text-[#B9B2AF] rounded-xl bg-[#111112] border border-[#F4F1ED]/10 px-3.5 py-2.5">
              This vacancy (and cross-source duplicates with matching identity) will be hidden from Discover Jobs, Best Matches, All Jobs, and discovery notifications immediately. You can undo this anytime in Applications.
            </p>

            {resumes.length > 0 && (
              <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#B9B2AF]">
                Resume used (optional)
                <select
                  className="field mt-1.5"
                  value={resumeId ?? ''}
                  onChange={(e) => setResumeId(e.target.value ? Number(e.target.value) : null)}
                >
                  <option value="">Default profile</option>
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.category}){r.is_default ? ' ★' : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#B9B2AF]">
              Notes (optional)
              <textarea
                className="field-area mt-1.5 font-sans font-normal normal-case tracking-normal"
                rows={3}
                placeholder="Referral, portal used, follow-up date…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className="jp-button secondary !min-h-[36px] !px-4">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="jp-button primary !min-h-[36px] !px-5">
                <CheckCircle2 size={14} /> {submitting ? 'Saving…' : 'Confirm Applied'}
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
