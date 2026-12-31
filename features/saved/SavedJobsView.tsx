'use client';

import { motion } from 'framer-motion';
import {
  ArrowUpRight,
  CheckCircle2,
  Compass,
  FileText,
  Heart,
  MapPin,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { CompanyAvatar } from '@/app/components';
import { formatFresherLabel } from '@/lib/utils/format';

export default function SavedJobsView({
  applications,
  companies,
  loading,
  onOpenJob,
  onUnsave,
  onMarkApplied,
  onOptimize,
  onBrowseDiscover,
}: {
  applications: any[];
  companies: any[];
  loading: boolean;
  onOpenJob: (jobId: number, initialJob?: any) => void;
  onUnsave: (jobId: number) => void;
  onMarkApplied: (jobId: number, meta?: { title?: string; company?: string }) => void;
  onOptimize: (jobId: number) => void;
  onBrowseDiscover: () => void;
}) {
  const saved = applications.filter((a) => a.status === 'saved');
  const logoMap = Object.fromEntries(companies.map((c) => [c.name?.toLowerCase(), c.logo_url]));

  return (
    <div className="space-y-5">
      {/* Gateway Callout */}
      <section className="rounded-2xl border border-[#E44747]/30 bg-[#252426]/90 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 max-w-2xl">
          <span className="h-10 w-10 rounded-xl bg-[#E44747]/15 border border-[#E44747]/35 text-[#F06B68] grid place-items-center shrink-0">
            <ShieldCheck size={19} />
          </span>
          <div>
            <h2 className="font-display text-base font-bold text-[#F4F1ED]">
              Gateway to Truthful ATS Optimization
            </h2>
            <p className="text-xs text-[#B9B2AF] mt-0.5 leading-relaxed">
              Only jobs saved here are eligible for ATS Keyword Analysis. Removing a job from Saved Jobs prevents new optimization sessions against it.
            </p>
          </div>
        </div>
        <div className="font-num text-sm font-bold text-[#F06B68] bg-[#19191B] border border-[#E44747]/30 rounded-full px-4 py-1.5">
          {saved.length} saved {saved.length === 1 ? 'target' : 'targets'}
        </div>
      </section>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {[1, 2, 3, 4].map((k) => (
            <div key={k} className="h-44 rounded-2xl bg-[#252426] animate-pulse border border-[#F4F1ED]/10" />
          ))}
        </div>
      ) : saved.length === 0 ? (
        <div className="empty-state !py-14">
          <div className="empty-icon !bg-[#E44747]/15 !border-[#E44747]/35 !text-[#F06B68]">
            <Heart size={20} />
          </div>
          <h3>No saved jobs yet</h3>
          <p>
            Click the heart icon on any job card inside Overview or Discover Jobs to save it here, review its full description, and run truthful ATS keyword optimization.
          </p>
          <div className="empty-action">
            <button type="button" onClick={onBrowseDiscover} className="jp-button primary">
              <Compass size={14} /> Explore Discover Jobs
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {saved.map((item, idx) => (
            <motion.article
              key={item.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.03 }}
              className="jp-card p-5 flex flex-col gap-4 hover:border-[#E44747]/55 transition"
            >
              <div className="flex items-start gap-3.5">
                <CompanyAvatar name={item.company} logoUrl={logoMap[item.company?.toLowerCase()]} size={44} />
                <button
                  type="button"
                  onClick={() =>
                    onOpenJob(item.job_id, {
                      id: item.job_id,
                      title: item.job,
                      company: item.company,
                      location: item.location,
                      workplace_type: item.workplace_type,
                      employment_type: item.employment_type,
                      salary: item.salary,
                      fresher_category: item.fresher_category,
                      is_fresher_friendly: item.is_fresher_friendly,
                      ats: item.ats,
                      url: item.url,
                      apply_url: item.apply_url,
                      posted: item.posted,
                    })
                  }
                  className="text-left min-w-0 flex-1 group"
                >
                  <div className="font-display text-base font-bold text-[#F4F1ED] group-hover:text-[#E44747] transition truncate">
                    {item.job || 'Untitled Role'}
                  </div>
                  <div className="text-xs text-[#B9B2AF] mt-0.5 flex flex-wrap items-center gap-x-2">
                    <span className="font-medium text-[#E6E0DC]">{item.company}</span>
                    {item.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={11} /> {item.location}
                      </span>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onUnsave(item.job_id)}
                  title="Remove from Saved Jobs"
                  aria-label="Remove from Saved Jobs"
                  className="h-9 w-9 rounded-full bg-[#E44747]/15 border border-[#E44747]/40 text-[#E44747] grid place-items-center hover:bg-[#E44747]/15 hover:border-rose-400/50 hover:text-[#F06B68] transition shrink-0"
                >
                  <Heart size={15} className="fill-current" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {item.is_fresher_friendly && (
                  <span className="job-tag !border-[#F06B68]/30 !text-[#F4B0AE]">
                    {formatFresherLabel(item.fresher_category)}
                  </span>
                )}
                {item.workplace_type && <span className="job-tag">{item.workplace_type}</span>}
                {item.ats && <span className="job-tag uppercase">{item.ats}</span>}
                {item.resume_name && (
                  <span className="job-tag !border-[#E44747]/30 !text-[#F4B0AE]">
                    Resume: {item.resume_name}
                  </span>
                )}
              </div>

              <div className="mt-auto pt-3 border-t border-[#393539] flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onOpenJob(item.job_id, {
                      id: item.job_id,
                      title: item.job,
                      company: item.company,
                      location: item.location,
                      url: item.url,
                      apply_url: item.apply_url,
                    })
                  }
                  className="jp-button primary !min-h-[34px] !px-4"
                >
                  <FileText size={13} /> View Job
                </button>
                <button
                  type="button"
                  onClick={() => onOptimize(item.job_id)}
                  className="jp-button secondary !min-h-[34px] !px-3.5"
                >
                  <Sparkles size={13} /> Optimize Resume
                </button>
                <button
                  type="button"
                  onClick={() => onMarkApplied(item.job_id, { title: item.job, company: item.company })}
                  className="jp-button secondary !min-h-[34px] !px-3.5"
                >
                  <CheckCircle2 size={13} /> Mark as Applied
                </button>
              </div>
            </motion.article>
          ))}
        </div>
      )}
    </div>
  );
}
