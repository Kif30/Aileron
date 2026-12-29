import type { ReactNode } from 'react';
import {
  ArrowUpRight,
  BriefcaseBusiness,
  CircleCheck,
  CircleDashed,
  Clock3,
  ShieldAlert,
  XCircle,
} from 'lucide-react';

export function StatCard({
  label,
  value,
  caption,
  icon: Icon,
  tone = 'violet',
}: {
  label: string;
  value: string | number;
  caption: string;
  icon: any;
  tone?: 'violet' | 'green' | 'blue' | 'amber' | 'rose';
}) {
  const toneCls =
    tone === 'rose'
      ? 'bg-[#fff0f1] text-[#b34750]'
      : '';
  return (
    <article className="stat-card">
      <div className="stat-card-top">
        <span>{label}</span>
        <span className={`stat-icon ${tone === 'rose' ? '' : tone} ${toneCls}`}>
          <Icon size={17} />
        </span>
      </div>
      <div className="stat-value">{value}</div>
      <div className="stat-caption">{caption}</div>
    </article>
  );
}

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`jp-card panel ${className}`}>
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({
  icon: Icon = BriefcaseBusiness,
  title,
  body,
  action,
}: {
  icon?: any;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Icon size={20} />
      </div>
      <h3>{title}</h3>
      <p>{body}</p>
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const n = (status || 'unknown').toLowerCase();
  const Icon =
    n === 'verified' || n === 'offer' || n === 'healthy' || n === 'completed'
      ? CircleCheck
      : n === 'failed' || n === 'error'
      ? XCircle
      : n.includes('review') || n === 'rejected' || n === 'degraded' || n.includes('errors')
      ? ShieldAlert
      : n === 'applied' || n.includes('interview') || n.includes('pending')
      ? Clock3
      : CircleDashed;
  const tone =
    n === 'verified' || n === 'offer' || n === 'healthy' || n === 'completed'
      ? 'success'
      : n === 'failed' || n === 'error'
      ? 'danger'
      : n.includes('review') || n === 'rejected' || n === 'degraded' || n.includes('errors')
      ? 'warning'
      : 'neutral';
  return (
    <span className={`status-badge ${tone}`}>
      <Icon size={12} />
      {status.replaceAll('_', ' ')}
    </span>
  );
}

export function CompanyAvatar({ name, logoUrl, size = 34 }: { name: string; logoUrl?: string; size?: number }) {
  const initial = (name || '?').slice(0, 1).toUpperCase();
  if (logoUrl) {
    return (
      <div
        className="job-logo overflow-hidden bg-white border border-[#e7eaf0]"
        style={{ width: size, height: size, flex: `0 0 ${size}px` }}
      >
        <img
          src={logoUrl}
          alt={name}
          className="h-full w-full object-contain p-1"
          onError={(e) => {
            const target = e.currentTarget;
            target.style.display = 'none';
            const parent = target.parentElement;
            if (parent) parent.textContent = initial;
          }}
        />
      </div>
    );
  }
  return (
    <div
      className="job-logo"
      style={{ width: size, height: size, flex: `0 0 ${size}px` }}
    >
      {initial}
    </div>
  );
}

export function Button({
  children,
  onClick,
  variant = 'secondary',
  disabled = false,
  className = '',
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'quiet';
  disabled?: boolean;
  className?: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`jp-button ${variant} ${className}`}
    >
      {children}
    </button>
  );
}

export function ExternalAction({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="jp-button secondary" href={href} target="_blank" rel="noreferrer">
      {children}
      <ArrowUpRight size={14} />
    </a>
  );
}
