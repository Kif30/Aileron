'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, CheckCircle2, X } from 'lucide-react';
import DiscoveryMap from './DiscoveryMap';
import DiscoveryActivityPanel, { type GlobalScanResult } from './DiscoveryActivityPanel';
import { AileronMark } from '@/components/brand/AileronLogo';
import { AmbientLighting } from '@/components/atmosphere/AileronAtmosphere';

export type { GlobalScanResult };

export default function GlobalScanOverlay({
  open,
  title = 'GLOBAL INTELLIGENCE SCAN',
  liveCompanies = [],
  result,
  onClose,
  onViewResults,
}: {
  open: boolean;
  title?: string;
  liveCompanies?: string[];
  result?: GlobalScanResult | null;
  onClose: () => void;
  onViewResults?: () => void;
}) {
  const [phaseIdx, setPhaseIdx] = useState(0);

  useEffect(() => {
    if (!open || result) {
      if (!open) setPhaseIdx(0);
      return;
    }
    const id = setInterval(() => {
      setPhaseIdx((p) => (p < 5 ? p + 1 : p));
    }, 2200);
    return () => clearInterval(id);
  }, [open, result]);

  const isError = Boolean(result?.error);
  const isDone = Boolean(result && !result.error);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Aileron Global Intelligence Scan"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="fixed inset-0 z-[92] overflow-y-auto bg-[#111112]/97 backdrop-blur-2xl text-[#F4F1ED]"
        >
          <AmbientLighting variant="amber" />
          <div className="relative z-10 min-h-screen max-w-6xl mx-auto px-6 py-8 flex flex-col justify-center gap-6">
            <div className="flex items-center justify-between border-b border-[#F4F1ED]/12 pb-4">
              <div className="flex items-center gap-3">
                <AileronMark size={24} />
                <span className="font-mono-label text-[11px] uppercase tracking-[0.2em] text-[#F06B68]">
                  {isError ? 'SIGNAL INTERRUPTED' : isDone ? 'SCAN SETTLED' : `AILERON · ${title}`}
                </span>
              </div>
              <button type="button" onClick={onClose} className="studio-icon-btn" aria-label="Close scan overlay">
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1.28fr_0.72fr] gap-7 items-center">
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              >
                <DiscoveryMap scanning={!result} completed={isDone} liveCompanies={liveCompanies} />
              </motion.div>

              <div className="space-y-5">
                <div>
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.2em] text-[#E44747] mb-1.5">
                    {isError ? 'Execution Error' : isDone ? 'Verified Totals' : 'Live Telemetry'}
                  </div>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold leading-tight text-[#F4F1ED]">
                    {isError ? 'Scan halted.' : isDone ? 'Discovery complete.' : 'Scanning global corridors.'}
                  </h2>
                  <p className="text-xs text-[#B9B2AF] mt-2 leading-relaxed">
                    {isError
                      ? result?.error
                      : isDone
                      ? 'Actual database totals reported below — no fabricated metrics or progress percentages.'
                      : 'Indeterminate workflow stages while Aileron queries verified official ATS endpoints.'}
                  </p>
                </div>

                <DiscoveryActivityPanel phaseIdx={phaseIdx} result={result} />

                <div className="flex flex-wrap gap-3 pt-1">
                  {isDone && onViewResults && (
                    <button type="button" onClick={onViewResults} className="jp-button primary !min-h-[42px] !px-6">
                      <CheckCircle2 size={15} /> View Results <ArrowRight size={14} />
                    </button>
                  )}
                  <button type="button" onClick={onClose} className="jp-button secondary !min-h-[42px] !px-6">
                    {result ? 'Dismiss' : 'Run in Background'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
