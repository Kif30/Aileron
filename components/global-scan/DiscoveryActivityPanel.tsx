'use client';

import { AlertCircle } from 'lucide-react';
import { AnimatedNumber } from '@/components/atmosphere/MotionPrimitives';

const PIPELINE_PHASES = [
  { code: '01', label: 'Companies & Domains', detail: 'Querying verified directories & employer domains' },
  { code: '02', label: 'ATS Platforms Checked', detail: 'Greenhouse, Lever, Ashby, SmartRecruiters & Workable' },
  { code: '03', label: 'Vacancies Retrieved', detail: 'Streaming live postings & canonical URLs' },
  { code: '04', label: 'Listings Verified', detail: 'Checking domain ownership & official apply links' },
  { code: '05', label: 'Duplicates Removed', detail: 'Fingerprinting & cross-source reconciliation' },
  { code: '06', label: 'Jobs Matched', detail: 'Scoring eligibility & skills against your active profile' },
];

export interface GlobalScanResult {
  newJobs?: number;
  updatedJobs?: number;
  fetchedJobs?: number;
  companiesScanned?: number;
  companiesDiscovered?: number;
  companiesVerified?: number;
  duplicatesRemoved?: number;
  error?: string;
}

export default function DiscoveryActivityPanel({
  phaseIdx,
  result,
}: {
  phaseIdx: number;
  result?: GlobalScanResult | null;
}) {
  const isError = Boolean(result?.error);
  const isDone = Boolean(result && !result.error);

  if (isError) {
    return (
      <div className="rounded-2xl border border-[#E44747]/45 bg-[#E44747]/12 p-4 flex items-center gap-3 text-xs text-[#F4F1ED]">
        <AlertCircle size={18} className="text-[#E44747] shrink-0" />
        <span>{result?.error}</span>
      </div>
    );
  }

  if (isDone && result) {
    return (
      <div className="grid grid-cols-2 gap-3">
        {[
          { label: 'Companies Scanned', val: result.companiesScanned ?? 0, color: '#F06B68' },
          { label: 'Vacancies Retrieved', val: result.fetchedJobs ?? 0, color: '#F4F1ED' },
          { label: 'New Opportunities', val: result.newJobs ?? 0, color: '#E44747' },
          { label: 'Updated / Verified', val: result.updatedJobs ?? 0, color: '#858083' },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl border border-[#F4F1ED]/12 bg-[#19191B] p-4">
            <div className="text-3xl font-bold leading-none" style={{ color: item.color }}>
              <AnimatedNumber value={item.val} />
            </div>
            <div className="text-[11px] text-[#B9B2AF] mt-2">{item.label}</div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-1.5 border-t border-[#F4F1ED]/10 pt-3.5">
      {PIPELINE_PHASES.map((phase, idx) => {
        const active = idx === phaseIdx;
        const past = idx < phaseIdx;
        return (
          <div
            key={phase.code}
            className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 border transition ${
              active
                ? 'border-[#E44747]/50 bg-[#E44747]/12 text-[#F4F1ED]'
                : past
                ? 'border-[#F4F1ED]/10 bg-[#252426]/65 text-[#F06B68]'
                : 'border-transparent text-[#858083]'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="font-mono-label text-[10px] opacity-80">{phase.code}</span>
              <div className="min-w-0">
                <div className="text-[12px] font-semibold truncate">{phase.label}</div>
                {active && <div className="text-[11px] text-[#B9B2AF] truncate">{phase.detail}</div>}
              </div>
            </div>
            <span className="font-mono-label text-[9.5px] shrink-0">
              {past ? 'DONE' : active ? 'LIVE' : 'WAIT'}
            </span>
          </div>
        );
      })}
    </div>
  );
}
