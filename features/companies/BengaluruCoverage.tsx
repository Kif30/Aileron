'use client';

import { useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  Compass,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { API_BASE as API } from '@/lib/api/client';

const SOURCE_STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  supported: { label: 'Supported', cls: 'bg-[#F06B68]/15 border-[#F06B68]/35 text-[#F4B0AE]' },
  supported_limited: { label: 'Limited', cls: 'bg-[#E44747]/15 border-[#E44747]/35 text-[#F4B0AE]' },
  temporarily_unavailable: { label: 'HTTP 502 (Retry)', cls: 'bg-[#E44747]/15 border-[#E44747]/35 text-[#F06B68]' },
  api_disallowed: { label: 'robots.txt Disallow', cls: 'bg-[#858083]/15 border-[#858083]/35 text-[#B9B2AF]' },
  blocked_or_restricted: { label: 'HTTP 403 (Respected)', cls: 'bg-[#E44747]/15 border-[#E44747]/35 text-[#F06B68]' },
  optional_api_key: { label: 'Optional API Key', cls: 'bg-[#F4F1ED]/10 border-[#F4F1ED]/20 text-[#B9B2AF]' },
};

export default function BengaluruCoverage({
  onReloadCompanies,
  onFilterLocality,
  onFilterIndustry,
  onToast,
}: {
  onReloadCompanies?: () => void;
  onFilterLocality?: (locality: string) => void;
  onFilterIndustry?: (industry: string) => void;
  onToast?: (msg: string) => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');

  async function loadCoverage() {
    setLoading(true);
    try {
      const r = await fetch(`${API}/discovery/bengaluru/coverage`, { credentials: 'include' });
      const d = await r.json();
      if (r.ok) setData(d);
    } catch (e: any) {
      onToast?.(e.message || 'Could not load Bengaluru coverage.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCoverage();
  }, []);

  async function runDiscovery() {
    setBusy('discover');
    try {
      const r = await fetch(`${API}/discovery/bengaluru/run`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ probe_limit: 20, max_per_source: 150 }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || 'Bengaluru discovery failed');
      onToast?.(
        `Bengaluru Discovery: +${d.new_companies ?? 0} new · ${d.merged_duplicates ?? 0} merged · ${d.career_pages_found ?? 0} careers found · ${d.ats_detected ?? 0} ATS detected`
      );
      await loadCoverage();
      onReloadCompanies?.();
    } catch (e: any) {
      onToast?.(e.message);
    } finally {
      setBusy('');
    }
  }

  async function runMonitor() {
    setBusy('monitor');
    try {
      const r = await fetch(`${API}/discovery/bengaluru/monitor`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: 20 }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail || 'Vacancy monitoring failed');
      onToast?.(
        d.message ||
          `BLR Monitor: ${d.companies_scanned ?? 0} scanned · ${d.jobs_fetched ?? 0} found · +${d.new_jobs ?? 0} new`
      );
      await loadCoverage();
      onReloadCompanies?.();
    } catch (e: any) {
      onToast?.(e.message);
    } finally {
      setBusy('');
    }
  }

  const m = data?.metrics || {};
  const tiles = [
    { label: 'Total Discovered', val: m.total_companies_discovered ?? 0, accent: '#F4F1ED' },
    { label: 'Verified Bengaluru', val: m.verified_bengaluru_companies ?? 0, accent: '#E44747' },
    { label: 'Startups', val: m.startups_discovered ?? 0, accent: '#F06B68' },
    { label: 'Small Biz / SMEs', val: m.smes_small_businesses ?? 0, accent: '#858083' },
    { label: 'Career Pages Found', val: m.companies_with_career_pages ?? 0, accent: '#E44747' },
    { label: 'ATS Detected', val: m.companies_with_ats ?? 0, accent: '#F06B68' },
    { label: 'Active Vacancies', val: m.companies_with_active_vacancies ?? 0, accent: '#F4F1ED', sub: `${m.active_vacancies_total ?? 0} open jobs` },
    { label: 'No Openings Yet', val: m.companies_no_current_openings ?? 0, accent: '#B9B2AF' },
    { label: 'Needs Verification', val: m.companies_needing_verification ?? 0, accent: '#F06B68' },
    { label: 'Scanned OK', val: m.companies_scanned_ok ?? 0, accent: '#F4F1ED' },
    { label: 'Failed Scans', val: m.failed_source_scans ?? 0, accent: '#E44747' },
  ];

  return (
    <section className="space-y-4">
      {/* Phase A & B Command Header */}
      <div className="rounded-2xl bg-[#252426] border border-[#E44747]/30 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#F06B68] flex items-center gap-1.5">
            <MapPin size={12} /> Bengaluru Startup, SME &amp; Ecosystem Discovery Engine
          </div>
          <h2 className="font-display text-xl font-bold text-[#F4F1ED] mt-1">
            Company Discovery &amp; Coverage
          </h2>
          <p className="text-xs text-[#B9B2AF] mt-1 leading-relaxed">
            Discovers Bengaluru startups, early-stage teams, bootstrapped firms, and SMEs independently of current job openings — then incrementally monitors verified employers with backoff.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!!busy}
            onClick={runDiscovery}
            className="jp-button primary !min-h-[38px] !px-4"
          >
            <Compass size={14} className={busy === 'discover' ? 'animate-spin' : ''} />
            {busy === 'discover' ? 'Discovering BLR…' : 'Discover BLR Companies'}
          </button>
          <button
            type="button"
            disabled={!!busy}
            onClick={runMonitor}
            className="jp-button secondary !min-h-[38px] !px-4"
          >
            <Activity size={14} className={busy === 'monitor' ? 'animate-spin' : ''} />
            {busy === 'monitor' ? 'Monitoring…' : 'Monitor BLR Vacancies'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={loadCoverage}
            className="studio-icon-btn !h-[38px] !w-[38px]"
            aria-label="Refresh coverage metrics"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Real Measurable Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl bg-[#19191B]/90 border border-[#F4F1ED]/10 px-3.5 py-3">
            <div className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#858083] truncate">
              {t.label}
            </div>
            <div className="font-num text-2xl font-bold mt-1 leading-none" style={{ color: t.accent }}>
              {loading && !data ? '—' : t.val}
            </div>
            {t.sub && <div className="font-num text-[10px] text-[#B9B2AF] mt-1 truncate">{t.sub}</div>}
          </div>
        ))}
      </div>

      {/* Source Contribution & Ecosystem Compliance Table */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.5fr_1fr] gap-4">
        <div className="jp-card panel !p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="font-display text-sm font-bold text-[#F4F1ED] flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-[#F06B68]" /> Ecosystem Source Contribution &amp; Compliance
              </h3>
              <p className="text-[11px] text-[#858083] mt-0.5">
                Every source reports exact verified counts and honors robots.txt / HTTP access restrictions.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11.5px]">
              <thead>
                <tr className="border-b border-[#F4F1ED]/10 text-[9.5px] uppercase tracking-wider text-[#858083]">
                  <th className="py-2 pr-3">Source</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3 text-right">In DB</th>
                  <th className="py-2 text-right">BLR Verified</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F1ED]/[0.06]">
                {(data?.sources || []).map((src: any) => {
                  const badge = SOURCE_STATUS_BADGE[src.status] || {
                    label: src.status,
                    cls: 'bg-[#F4F1ED]/10 border-[#F4F1ED]/20 text-[#B9B2AF]',
                  };
                  return (
                    <tr key={src.key}>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-[#F4F1ED]">{src.name}</div>
                        <div className="text-[10px] text-[#858083] truncate max-w-[320px]">
                          {src.access_method}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <span className={`inline-block rounded-full border px-2 py-0.5 text-[9.5px] font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-num text-[#F4F1ED]">
                        {src.companies_in_db}
                      </td>
                      <td className="py-2.5 text-right font-num font-semibold text-[#E44747]">
                        {src.verified_blr_in_db}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Localities & Industries Breakdown */}
        <div className="space-y-4">
          <div className="jp-card panel !p-4">
            <h3 className="font-display text-sm font-bold text-[#F4F1ED] flex items-center gap-1.5 mb-2.5">
              <MapPin size={13} className="text-[#E44747]" /> Top Bengaluru Localities
            </h3>
            {(data?.top_localities || []).length ? (
              <div className="flex flex-wrap gap-1.5">
                {data.top_localities.map((l: any) => (
                  <button
                    key={l.name}
                    type="button"
                    onClick={() => onFilterLocality?.(l.name)}
                    className="rounded-full border border-[#F4F1ED]/12 bg-[#19191B] hover:border-[#E44747]/60 px-2.5 py-1 text-[10.5px] text-[#E6E0DC] transition"
                  >
                    {l.name} <strong className="font-num text-[#E44747] ml-1">{l.count}</strong>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-[#858083]">Run BLR discovery &amp; career-page inspection to populate verified locality tags.</p>
            )}
          </div>

          <div className="jp-card panel !p-4">
            <h3 className="font-display text-sm font-bold text-[#F4F1ED] flex items-center gap-1.5 mb-2.5">
              <Sparkles size={13} className="text-[#F06B68]" /> Industries Represented
            </h3>
            {(data?.top_industries || []).length ? (
              <div className="flex flex-wrap gap-1.5">
                {data.top_industries.slice(0, 12).map((ind: any) => (
                  <button
                    key={ind.name}
                    type="button"
                    onClick={() => onFilterIndustry?.(ind.name)}
                    className="rounded-full border border-[#F4F1ED]/12 bg-[#19191B] hover:border-[#F06B68]/60 px-2.5 py-1 text-[10.5px] text-[#E6E0DC] transition"
                  >
                    {ind.name} <strong className="font-num text-[#F06B68] ml-1">{ind.count}</strong>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-[#858083]">No industry classifications recorded yet.</p>
            )}
          </div>

          <div className="rounded-xl border border-[#F4F1ED]/10 bg-[#111112]/80 px-3.5 py-2.5 text-[10.5px] text-[#858083] flex items-start gap-2">
            <Building2 size={13} className="shrink-0 mt-0.5 text-[#F06B68]" />
            <span>{data?.disclaimer || 'Measurable verified database coverage only — Aileron does not claim to have indexed every Bengaluru company.'}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
