'use client';

import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock3,
  Database,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { apiRequest } from '@/lib/api/client';

export default function DiagnosticsView({ onToast }: { onToast?: (msg: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const d = await apiRequest('/discovery/diagnostics');
      setData(d);
    } catch (e: any) {
      setError(e.message || 'Could not load discovery diagnostics.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function recomputeQuality() {
    setBusy('recompute');
    try {
      const r = await apiRequest('/jobs/quality-recompute', { method: 'POST' });
      onToast?.(`Recomputed quality across ${r.total_jobs ?? 'all'} jobs.`);
      await load();
    } catch (e: any) {
      onToast?.(e.message || 'Recompute failed.');
    } finally {
      setBusy('');
    }
  }

  async function scanBengaluru() {
    setBusy('blr');
    try {
      const r = await apiRequest('/discovery/region/bengaluru/scan', { method: 'POST' });
      onToast?.(r.message || `Bengaluru scan: ${r.companies_scanned ?? 0} companies · +${r.new_jobs ?? 0} new jobs`);
      await load();
    } catch (e: any) {
      onToast?.(e.message || 'Bengaluru scan failed.');
    } finally {
      setBusy('');
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-28 rounded-2xl bg-[#19191B] border border-[#393539] animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-[#19191B] border border-[#393539] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-[#E44747]/45 bg-[#19191B] p-6 text-xs text-[#F4F1ED] space-y-3">
        <div className="font-bold">Diagnostics Unavailable</div>
        <p className="text-[#B9B2AF]">{error}</p>
        <button type="button" onClick={load} className="jp-button primary !min-h-[34px]">Retry</button>
      </div>
    );
  }

  const c = data?.companies || {};
  const s = data?.sources || {};
  const j = data?.jobs || {};
  const scans = data?.scans || {};
  const rejections: { reason: string; count: number }[] = data?.rejections || [];
  const maxRej = Math.max(1, ...rejections.map((r) => r.count));
  const queries: any[] = data?.sample_queries || [];

  const funnelStages = [
    { label: 'Companies discovered', value: c.discovered ?? 0, sub: `${c.bengaluru_verified ?? 0} verified Bengaluru`, pct: 100 },
    { label: 'Career pages located', value: c.with_careers_url ?? 0, sub: `${c.unprobed_discovered ?? 0} unprobed`, pct: c.discovered ? Math.round((100 * (c.with_careers_url ?? 0)) / c.discovered) : 0 },
    { label: 'Verified & scanned ok', value: c.scanned_successfully ?? 0, sub: `${c.failing ?? 0} failing · ${c.needs_review ?? 0} review`, pct: c.discovered ? Math.round((100 * (c.scanned_successfully ?? 0)) / c.discovered) : 0 },
    { label: 'Jobs stored (total)', value: j.stored_total ?? 0, sub: `${j.expired_inactive ?? 0} expired/inactive`, pct: 100 },
    { label: 'Active jobs', value: j.active ?? 0, sub: `${j.duplicates_detected ?? 0} duplicate fingerprints`, pct: j.stored_total ? Math.round((100 * (j.active ?? 0)) / j.stored_total) : 0 },
    { label: 'Bengaluru (all levels)', value: j.bengaluru_total ?? 0, sub: `${j.remote_india_eligible ?? 0} remote India/WW eligible`, pct: j.active ? Math.round((100 * (j.bengaluru_total ?? 0)) / j.active) : 0 },
    { label: 'Bengaluru fresher-eligible', value: j.bengaluru_fresher ?? 0, sub: `${j.bengaluru_technical_fresher ?? 0} tech · ${j.bengaluru_nontechnical_fresher ?? 0} non-tech · ${j.bengaluru_unclear_retained ?? 0} unclear retained`, pct: j.bengaluru_total ? Math.round((100 * (j.bengaluru_fresher ?? 0)) / j.bengaluru_total) : 0 },
  ];

  const kpis = [
    { label: 'Companies Verified', value: c.verified ?? 0, sub: `of ${c.discovered ?? 0} discovered`, icon: Building2 },
    { label: 'Sources Enabled', value: s.enabled ?? 0, sub: `${s.failing ?? 0} failing · ${s.unsupported_or_restricted ?? 0} restricted`, icon: Database },
    { label: 'Bengaluru Fresher', value: j.bengaluru_fresher ?? 0, sub: `+${j.bengaluru_unclear_retained ?? 0} unclear retained`, icon: Sparkles },
    { label: 'Fresher-Eligible Total', value: j.fresher_eligible ?? 0, sub: `${j.active ?? 0} active · ${j.expired_inactive ?? 0} expired`, icon: CheckCircle2 },
  ];

  const fmtTime = (iso?: string | null) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Control Bar */}
      <section className="rounded-2xl border border-[#E44747]/30 bg-[#19191B] p-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F06B68] mb-1">
            Pipeline Audit · Live Database Telemetry
          </div>
          <h2 className="font-display text-xl font-bold text-[#F4F1ED]">Discovery Diagnostics</h2>
          <p className="text-xs text-[#B9B2AF] mt-1 flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <Clock3 size={12} className="text-[#F06B68]" /> Last successful scan: <strong className="text-[#F4F1ED]">{fmtTime(scans.last_successful_scan)}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Activity size={12} className="text-[#858083]" /> Next daily scan: <strong className="text-[#F4F1ED]">{fmtTime(scans.next_scheduled_scan)}</strong>
            </span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!!busy} onClick={scanBengaluru} className="jp-button primary !min-h-[34px]">
            <Search size={13} /> {busy === 'blr' ? 'Scanning Bengaluru…' : 'Scan Bengaluru Boards'}
          </button>
          <button type="button" disabled={!!busy} onClick={recomputeQuality} className="jp-button secondary !min-h-[34px]">
            <Sparkles size={13} /> {busy === 'recompute' ? 'Recomputing…' : 'Recompute Eligibility'}
          </button>
          <button type="button" disabled={loading || !!busy} onClick={load} className="studio-icon-btn" aria-label="Refresh diagnostics">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </section>

      {/* Top KPI Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map(({ label, value, sub, icon: Icon }) => (
          <div key={label} className="rounded-2xl border border-[#393539] bg-[#19191B] p-4">
            <div className="flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#858083]">
              <span>{label}</span>
              <Icon size={14} className="text-[#E44747]" />
            </div>
            <div className="font-num text-3xl font-extrabold text-[#F4F1ED] mt-1.5">{value.toLocaleString()}</div>
            <div className="text-[11px] text-[#B9B2AF] mt-0.5">{sub}</div>
          </div>
        ))}
      </section>

      {/* Discovery Funnel + Rejection Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 rounded-2xl border border-[#393539] bg-[#19191B] p-5 space-y-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[#F4F1ED]">End-to-End Discovery Funnel</h3>
            <p className="text-[11px] text-[#858083]">Exact drop-off at every pipeline stage (real DB counts)</p>
          </div>
          <div className="space-y-3">
            {funnelStages.map((st) => (
              <div key={st.label} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#F4F1ED]">{st.label}</span>
                  <span className="font-num font-bold text-[#F4F1ED]">{st.value.toLocaleString()}</span>
                </div>
                <div className="h-2 rounded-full bg-[#252426] overflow-hidden">
                  <div className="h-full rounded-full bg-[#E44747]" style={{ width: `${Math.max(st.value > 0 ? 3 : 0, Math.min(100, st.pct))}%` }} />
                </div>
                <div className="text-[10.5px] text-[#858083]">{st.sub}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-[#393539] bg-[#19191B] p-5 space-y-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[#F4F1ED]">Exclusion &amp; Retention Breakdown</h3>
            <p className="text-[11px] text-[#858083]">Why jobs are excluded from fresher feeds or retained for review</p>
          </div>
          <div className="space-y-2.5">
            {rejections.map((r) => (
              <div key={r.reason} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#B9B2AF] flex items-center gap-1.5 min-w-0 truncate">
                    {r.reason.includes('retained') ? (
                      <AlertTriangle size={12} className="text-[#F06B68] shrink-0" />
                    ) : (
                      <ShieldAlert size={12} className="text-[#858083] shrink-0" />
                    )}
                    <span className="truncate">{r.reason.replaceAll('_', ' ')}</span>
                  </span>
                  <span className="font-num font-bold text-[#F4F1ED] shrink-0">{r.count.toLocaleString()}</span>
                </div>
                <div className="h-1.5 rounded-full bg-[#252426] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${r.reason.includes('retained') ? 'bg-[#F06B68]' : 'bg-[#858083]'}`}
                    style={{ width: `${Math.max(2, Math.round((100 * r.count) / maxRej))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Experience Buckets + Feed Buckets + ATS Coverage */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[#393539] bg-[#19191B] p-4 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-[#F06B68]">Experience Buckets</h3>
          {Object.entries(j.by_experience_bucket || {}).map(([k, v]: [string, any]) => (
            <div key={k} className="flex justify-between text-xs border-b border-[#252426] pb-1.5 last:border-0">
              <span className="text-[#B9B2AF]">{k}</span>
              <span className="font-num font-bold text-[#F4F1ED]">{Number(v).toLocaleString()}</span>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-[#393539] bg-[#19191B] p-4 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-[#F06B68]">Active Jobs by ATS / Feed</h3>
          {Object.entries(j.by_ats || {}).map(([k, v]: [string, any]) => (
            <div key={k} className="flex justify-between text-xs border-b border-[#252426] pb-1.5 last:border-0">
              <span className="text-[#B9B2AF] capitalize">{k}</span>
              <span className="font-num font-bold text-[#F4F1ED]">{Number(v).toLocaleString()}</span>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-[#393539] bg-[#19191B] p-4 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-[#F06B68]">Deduplication &amp; Feeds</h3>
          <div className="flex justify-between text-xs border-b border-[#252426] pb-1.5">
            <span className="text-[#B9B2AF]">Duplicate fingerprints</span>
            <span className="font-num font-bold text-[#F4F1ED]">{j.duplicates_detected ?? 0}</span>
          </div>
          <div className="flex justify-between text-xs border-b border-[#252426] pb-1.5">
            <span className="text-[#B9B2AF]">Reconciled source links</span>
            <span className="font-num font-bold text-[#F4F1ED]">{j.source_links ?? 0}</span>
          </div>
          <div className="flex justify-between text-xs border-b border-[#252426] pb-1.5">
            <span className="text-[#B9B2AF]">Applied suppressed</span>
            <span className="font-num font-bold text-[#F4F1ED]">{j.applied_suppressed ?? 0}</span>
          </div>
          <div className="flex justify-between text-xs border-b border-[#252426] pb-1.5">
            <span className="text-[#B9B2AF]">Best Matches bucket</span>
            <span className="font-num font-bold text-[#F4F1ED]">{j.by_feed_bucket?.best_matches ?? 0}</span>
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-[#B9B2AF]">Needs Review bucket</span>
            <span className="font-num font-bold text-[#F4F1ED]">{j.by_feed_bucket?.needs_review ?? 0}</span>
          </div>
        </div>
      </section>

      {/* Sources Health Table */}
      <section className="rounded-2xl border border-[#393539] bg-[#19191B] p-5 space-y-3 overflow-x-auto">
        <div>
          <h3 className="font-display text-sm font-bold text-[#F4F1ED]">Source Health ({s.total ?? 0})</h3>
          <p className="text-[11px] text-[#858083]">
            Scan logs: {s.scan_logs_completed ?? 0} completed · {s.scan_logs_failed ?? 0} failed
          </p>
        </div>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#393539] text-[10px] uppercase tracking-wider text-[#858083]">
              <th className="py-2 pr-3">Source</th>
              <th className="py-2 pr-3">Type</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 pr-3">Jobs</th>
              <th className="py-2 pr-3">Companies</th>
              <th className="py-2">Last Error</th>
            </tr>
          </thead>
          <tbody>
            {(s.items || []).map((item: any) => (
              <tr key={item.key} className="border-b border-[#252426] last:border-0">
                <td className="py-2 pr-3 font-semibold text-[#F4F1ED]">{item.name}</td>
                <td className="py-2 pr-3 text-[#858083]">{item.source_type}</td>
                <td className="py-2 pr-3">
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      item.status === 'supported'
                        ? 'bg-[#E44747]/15 text-[#F4F1ED] border border-[#E44747]/35'
                        : 'bg-[#252426] text-[#858083] border border-[#393539]'
                    }`}
                  >
                    {item.status.replaceAll('_', ' ')}
                  </span>
                </td>
                <td className="py-2 pr-3 font-num text-[#F4F1ED]">{item.jobs_found}</td>
                <td className="py-2 pr-3 font-num text-[#F4F1ED]">{item.companies_found}</td>
                <td className="py-2 text-[#B9B2AF] truncate max-w-[260px]">{item.last_error || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Sample Dynamic Search Queries */}
      <section className="rounded-2xl border border-[#393539] bg-[#19191B] p-5 space-y-2.5">
        <h3 className="font-display text-sm font-bold text-[#F4F1ED]">Active Bengaluru Fresher Query Plan ({queries.length})</h3>
        <div className="flex flex-wrap gap-1.5">
          {queries.map((q) => (
            <span
              key={q.query}
              className="rounded-lg border border-[#393539] bg-[#252426] px-2.5 py-1 text-[11px] text-[#B9B2AF]"
            >
              {q.query}
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}
