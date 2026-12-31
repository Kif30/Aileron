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
  tone = 'cobalt',
}: {
  label: string;
  value: string | number;
  caption: string;
  icon: any;
  tone?: 'cobalt' | 'cyan' | 'violet' | 'green' | 'blue' | 'amber' | 'rose' | 'lime';
}) {
  const iconCls =
    tone === 'cyan'
      ? 'bg-[#F06B68]/15 text-[#F06B68]'
      : tone === 'violet'
      ? 'bg-[#E44747]/15 text-[#E44747]'
      : tone === 'amber'
      ? 'bg-[#E44747]/15 text-[#F4B0AE]'
      : tone === 'rose'
      ? 'bg-[#E44747]/15 text-[#F06B68]'
      : 'bg-[#E44747]/15 text-[#E44747]';

  return (
    <article className="stat-card">
      <div className="stat-card-top">
        <span>{label}</span>
        <span className={`grid h-7 w-7 place-items-center rounded-lg ${iconCls}`}>
          <Icon size={14} />
        </span>
      </div>
      <div className="stat-value font-num">{value}</div>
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
        <Icon size={19} />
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
    n === 'verified' || n === 'offer' || n === 'healthy' || n === 'completed' || n === 'connected' || n === 'accepted'
      ? CircleCheck
      : n === 'failed' || n === 'error' || n === 'rejected'
      ? XCircle
      : n.includes('review') || n === 'degraded' || n.includes('errors') || n === 'restricted' || n === 'unsupported'
      ? ShieldAlert
      : n === 'applied' || n.includes('interview') || n.includes('pending')
      ? Clock3
      : CircleDashed;
  const tone =
    n === 'verified' || n === 'offer' || n === 'healthy' || n === 'completed' || n === 'connected' || n === 'accepted'
      ? 'success'
      : n === 'failed' || n === 'error'
      ? 'danger'
      : n.includes('review') || n === 'rejected' || n === 'degraded' || n.includes('errors') || n === 'restricted' || n === 'unsupported'
      ? 'warning'
      : 'neutral';
  return (
    <span className={`status-badge ${tone}`}>
      <Icon size={11} />
      {status.replaceAll('_', ' ')}
    </span>
  );
}

export function CompanyAvatar({ name, logoUrl, size = 36 }: { name: string; logoUrl?: string; size?: number }) {
  const initial = (name || '?').slice(0, 1).toUpperCase();
  if (logoUrl) {
    return (
      <div
        className="job-logo overflow-hidden bg-white border border-[#F4F1ED]/16"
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
            if (parent) {
              parent.style.background = '#302D30';
              parent.style.color = '#F06B68';
              parent.textContent = initial;
            }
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
  type = 'button',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'quiet' | 'ink' | 'lime' | 'ivory';
  disabled?: boolean;
  className?: string;
  title?: string;
  type?: 'button' | 'submit' | 'reset';
}) {
  const mappedVariant = variant === 'ivory' || variant === 'lime' ? 'primary' : variant;
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`jp-button ${mappedVariant} ${className}`}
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
