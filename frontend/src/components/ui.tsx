import React from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';

export type BadgeTone = 'neutral' | 'info' | 'verified' | 'warning' | 'critical';

const BADGE_STYLES: Record<BadgeTone, string> = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  info: 'bg-blue-50 text-blue-700 border-blue-200',
  verified: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  critical: 'bg-red-50 text-red-700 border-red-200',
};

export const Badge: React.FC<{
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}> = ({ tone = 'neutral', children, className = '' }) => (
  <span
    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium border whitespace-nowrap ${BADGE_STYLES[tone]} ${className}`}
  >
    {children}
  </span>
);

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
    size?: 'sm' | 'md';
  }
> = ({ variant = 'secondary', size = 'md', className = '', ...props }) => {
  const styles = {
    primary: 'bg-[#2563EB] text-white border border-[#2563EB] hover:bg-[#1D4ED8]',
    secondary: 'bg-white text-slate-800 border border-slate-300 hover:bg-slate-50',
    danger: 'bg-[#DC2626] text-white border border-[#DC2626] hover:bg-red-700',
    ghost: 'bg-transparent text-slate-600 border border-transparent hover:bg-slate-100',
  }[variant];
  const sizes = {
    sm: 'px-2.5 py-1.5 text-xs',
    md: 'px-3.5 py-2 text-[13px]',
  }[size];
  return (
    <button
      className={`inline-flex items-center justify-center gap-1.5 rounded font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${styles} ${sizes} ${className}`}
      {...props}
    />
  );
};

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}> = ({ title, subtitle, actions }) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-4 mb-5">
    <div>
      <h1 className="text-[19px] font-semibold tracking-tight text-slate-900">{title}</h1>
      {subtitle && <p className="mt-0.5 text-[13px] text-slate-500">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

export const Panel: React.FC<{
  title?: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}> = ({ title, subtitle, right, children, className = '', bodyClassName = 'p-4' }) => (
  <section className={`bg-white border border-slate-200 rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${className}`}>
    {(title || right) && (
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200">
        <div>
          {title && <h2 className="text-[13px] font-semibold text-slate-900">{title}</h2>}
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {right && <div className="flex items-center gap-2">{right}</div>}
      </div>
    )}
    <div className={bodyClassName}>{children}</div>
  </section>
);

export const StatTile: React.FC<{
  label: string;
  value: string | number;
  meta?: string;
  tone?: 'default' | 'critical' | 'warning' | 'verified';
  icon?: React.ReactNode;
}> = ({ label, value, meta, tone = 'default', icon }) => {
  const accent = {
    default: 'border-l-[#2563EB]',
    critical: 'border-l-[#DC2626]',
    warning: 'border-l-[#D97706]',
    verified: 'border-l-[#059669]',
  }[tone];
  return (
    <div className={`bg-white border border-slate-200 border-l-2 ${accent} rounded-md px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]`}>
      <div className="flex items-center justify-between text-xs font-medium text-slate-500">
        <span>{label}</span>
        {icon && <span className="text-slate-400">{icon}</span>}
      </div>
      <div className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 font-mono">{value}</div>
      {meta && <div className="mt-1 text-[11px] text-slate-500">{meta}</div>}
    </div>
  );
};

export const NoticeBanner: React.FC<{
  tone: 'info' | 'warning' | 'critical' | 'verified';
  title: string;
  description: string;
  className?: string;
}> = ({ tone, title, description, className = '' }) => {
  const map = {
    info: { cls: 'bg-blue-50 border-blue-200 text-blue-900', icon: <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" /> },
    warning: { cls: 'bg-amber-50 border-amber-200 text-amber-900', icon: <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" /> },
    critical: { cls: 'bg-red-50 border-red-200 text-red-900', icon: <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" /> },
    verified: { cls: 'bg-emerald-50 border-emerald-200 text-emerald-900', icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" /> },
  }[tone];
  return (
    <div className={`flex items-start gap-2.5 rounded-md border px-3.5 py-2.5 text-xs ${map.cls} ${className}`}>
      {map.icon}
      <div>
        <span className="font-semibold">{title}: </span>
        <span>{description}</span>
      </div>
    </div>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-4 border border-dashed border-slate-300 rounded-md bg-slate-50/70">
    <p className="text-sm font-medium text-slate-800">{title}</p>
    <p className="mt-1 text-xs text-slate-500 max-w-md">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function priorityTone(p: string): BadgeTone {
  if (p === 'critical') return 'critical';
  if (p === 'high') return 'warning';
  if (p === 'medium') return 'info';
  return 'neutral';
}

export function statusTone(s: string): BadgeTone {
  if (['online', 'verified', 'completed', 'accepted', 'resolved', 'active'].includes(s)) return 'verified';
  if (['offline', 'failed', 'rejected', 'escalated', 'mismatch', 'critical'].includes(s)) return 'critical';
  if (['pending', 'pending_review', 'degraded', 'paused', 'queued', 'unreviewed'].includes(s)) return 'warning';
  if (['under_investigation', 'open', 'detecting_faces', 'validating', 'extracting_frames', 'detecting_persons', 'matching'].includes(s)) return 'info';
  return 'neutral';
}