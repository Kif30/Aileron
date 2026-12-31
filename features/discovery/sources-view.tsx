'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, Globe, RefreshCw, ShieldAlert, Sparkles } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { StatusBadge } from '@/app/components';

export default function DiscoverySourcesView({ onToast }: { onToast?: (msg: string) => void }) {
  const [sources, setSources] = useState<any[]>([]);
  const [perf, setPerf] = useState<any[]>([]);
  const [totalLinks, setTotalLinks] = useState(0);
  const [hw, setHw] = useState<any>(null);
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const [s, h, p] = await Promise.all([
        apiRequest('/discovery/sources'),
        apiRequest('/discovery/hardware'),
        apiRequest('/discovery/source-performance'),
      ]);
      setSources(s.items || []);
      setTotalLinks(s.total_source_links || 0);
      setHw(h);
      setPerf(p.items || []);
    } catch (e: any) {
      onToast?.(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function scanPortal(key: string) {
    setBusy(key);
    try {
      const d = await apiRequest(`/discovery/sources/${key}/scan`, { method: 'POST' });
      onToast?.(
        d.status === 'completed'
          ? `${key}: ${d.fetched} fetched · +${d.new} new · ${d.merged_duplicates} merged`
          : `${key} failed: ${d.error}`
      );
      await load();
    } catch (e: any) {
      onToast?.(e.message);
    } finally {
      setBusy('');
    }
  }

  async function scanAllPortals() {
    setBusy('all_portals');
    try {
      const d = await apiRequest('/discovery/portals/scan-all', { method: 'POST' });
      const t = d.totals || {};
      onToast?.(`Portals scan done: ${t.fetched} fetched · +${t.new} new · ${t.merged_duplicates} merged · ${t.failed} failed`);
      await load();
    } catch (e: any) {
      onToast?.(e.message);
    } finally {
      setBusy('');
    }
  }

  async function scanRegion(region: string) {
    setBusy(`reg_${region}`);
    try {
      const d = await apiRequest(`/discovery/region/${region}/scan`, { method: 'POST' });
      onToast?.(d.message || `${region}: ${d.companies_scanned} scanned · ${d.new_jobs ?? 0} new jobs`);
      await load();
    } catch (e: any) {
      onToast?.(e.message);
    } finally {
      setBusy('');
    }
  }

  async function toggleEnabled(key: string, enabled: boolean) {
    try {
      await apiRequest(`/discovery/sources/${key}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      });
      await load();
    } catch (e: any) {
      onToast?.(e.message);
    }
  }

  const supported = sources.filter((s) => s.status === 'supported');
  const restricted = sources.filter((s) => s.status !== 'supported');

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-[#252426] border border-[#E44747]/30 text-[#F4F1ED] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F06B68] mb-1">
              Hybrid Ingestion Control
            </div>
            <h2 className="font-display text-xl font-bold">Sources &amp; Regional Sweeps</h2>
            <p className="text-xs text-[#B9B2AF] mt-1">
              Scan official company regions and permitted public portals independently · <span className="font-num">{totalLinks}</span> reconciled source links
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!!busy} onClick={scanAllPortals} className="jp-button primary !min-h-[34px]">
              <Globe size={13} /> {busy === 'all_portals' ? 'Scanning…' : 'Scan All Portals'}
            </button>
            <button type="button" disabled={!!busy} onClick={() => scanRegion('bengaluru')} className="jp-button secondary !min-h-[34px]">Bengaluru</button>
            <button type="button" disabled={!!busy} onClick={() => scanRegion('tumakuru')} className="jp-button secondary !min-h-[34px]">Tumakuru</button>
            <button type="button" disabled={!!busy} onClick={() => scanRegion('remote')} className="jp-button secondary !min-h-[34px]">Remote</button>
            <button type="button" disabled={loading || !!busy} onClick={load} className="studio-icon-btn" aria-label="Refresh sources">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {hw && (
          <div className="rounded-xl border border-[#F4F1ED]/10 bg-[#19191B] px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 flex-wrap">
              <Cpu size={16} className="text-[#F06B68]" />
              <strong className="text-[#F4F1ED]">Compute Runtime:</strong>
              <span className="rounded-full bg-[#E44747]/20 border border-[#E44747]/35 text-[#F4B0AE] px-2.5 py-0.5 text-[10px] font-bold">
                {hw.hardware?.mode}
              </span>
              <span className="text-[#B9B2AF]">{hw.hardware?.note}</span>
            </div>
            <div className="text-[11px] font-semibold text-[#F06B68]">
              OLLAMA: {hw.ollama?.status?.toUpperCase()}
              {hw.ollama?.selected_model ? ` (${hw.ollama.selected_model})` : ''}
            </div>
          </div>
        )}
      </section>

      <section className="jp-card panel">
        <div className="panel-heading !mb-3">
          <div>
            <h2>Source Performance Dashboard ({perf.length})</h2>
            <p>Actual yield, fresher compatibility, India/remote coverage, empty descriptions, and duplicate rate</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#F4F1ED]/10 text-[10px] font-semibold uppercase tracking-wider text-[#858083]">
                <th className="py-2.5 pr-3">Source</th>
                <th className="py-2.5 pr-3">Unique</th>
                <th className="py-2.5 pr-3">Fresher</th>
                <th className="py-2.5 pr-3">India / WW</th>
                <th className="py-2.5 pr-3">Relevant</th>
                <th className="py-2.5 pr-3">Best Matches</th>
                <th className="py-2.5 pr-3">Empty JD</th>
                <th className="py-2.5 pr-3">Dup %</th>
              </tr>
            </thead>
            <tbody>
              {perf.map((p) => (
                <tr key={p.key} className="border-b border-[#F4F1ED]/[0.07] hover:bg-[#F4F1ED]/[0.03]">
                  <td className="py-2.5 pr-3 font-semibold text-[#F4F1ED]">{p.name}</td>
                  <td className="py-2.5 pr-3 font-num">{p.unique_jobs}</td>
                  <td className="py-2.5 pr-3 text-[#F06B68] font-bold font-num">{p.fresher_jobs}</td>
                  <td className="py-2.5 pr-3 font-num">{p.india_or_ww_remote}</td>
                  <td className="py-2.5 pr-3 font-num">{p.relevant_jobs}</td>
                  <td className="py-2.5 pr-3 font-bold text-[#E44747] font-num">{p.best_matches}</td>
                  <td className="py-2.5 pr-3 text-[#F4B0AE] font-num">{p.empty_descriptions}</td>
                  <td className="py-2.5 pr-3 font-num text-[#B9B2AF]">{p.duplicate_pct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="jp-card panel">
        <div className="panel-heading !mb-3">
          <div>
            <h2>Permitted Public Sources ({supported.length})</h2>
            <p>Official public JSON APIs, RSS feeds, and verified directories — respectful of robots.txt &amp; rate limits</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#F4F1ED]/10 text-[10px] font-semibold uppercase tracking-wider text-[#858083]">
                <th className="py-2.5 pr-3">Source</th>
                <th className="py-2.5 pr-3">Type</th>
                <th className="py-2.5 pr-3">Method</th>
                <th className="py-2.5 pr-3">Last run</th>
                <th className="py-2.5 pr-3">Jobs</th>
                <th className="py-2.5 pr-3">Enabled</th>
                <th className="py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {supported.map((s) => (
                <tr key={s.key} className="border-b border-[#F4F1ED]/[0.07] hover:bg-[#F4F1ED]/[0.03]">
                  <td className="py-3 pr-3">
                    <div className="font-semibold text-[#F4F1ED] flex items-center gap-1.5">
                      <CheckCircle2 size={13} className="text-[#F06B68]" /> {s.name}
                    </div>
                    <div className="text-[10.5px] text-[#858083]">{s.notes}</div>
                    {s.last_error && <div className="text-[10.5px] text-[#F06B68]">{s.last_error}</div>}
                  </td>
                  <td className="py-3 pr-3"><span className="job-tag">{s.source_type}</span></td>
                  <td className="py-3 pr-3 text-[#B9B2AF]">{s.access_method}</td>
                  <td className="py-3 pr-3 font-num text-[10.5px] text-[#858083]">
                    {s.last_success ? new Date(s.last_success).toLocaleString() : 'Never'}
                  </td>
                  <td className="py-3 pr-3 font-bold font-num text-[#F4F1ED]">{s.jobs_found}</td>
                  <td className="py-3 pr-3">
                    <input type="checkbox" checked={s.enabled} onChange={(e) => toggleEnabled(s.key, e.target.checked)} />
                  </td>
                  <td className="py-3 text-right">
                    {s.source_type === 'portal' && (
                      <button type="button" disabled={!!busy || !s.enabled} onClick={() => scanPortal(s.key)} className="jp-button primary !min-h-[28px] !px-3">
                        <Sparkles size={11} /> {busy === s.key ? 'Scanning…' : 'Scan'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="jp-card panel">
        <div className="panel-heading !mb-3">
          <div>
            <h2>Restricted / API-Key Sources ({restricted.length})</h2>
            <p>Aileron never bypasses logins, CAPTCHA, paywalls, or Terms of Service</p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
          {restricted.map((s) => (
            <div key={s.key} className="rounded-xl border border-[#F4F1ED]/10 bg-[#19191B] p-3.5 flex items-start gap-2.5">
              <ShieldAlert size={15} className="text-[#F4B0AE] mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-[#F4F1ED]">{s.name}</strong>
                  <StatusBadge status={s.status} />
                </div>
                <p className="text-[11px] text-[#B9B2AF] mt-0.5">{s.notes}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
