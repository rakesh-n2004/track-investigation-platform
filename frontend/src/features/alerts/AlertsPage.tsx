import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import {
  Badge,
  Button,
  EmptyState,
  NoticeBanner,
  PageHeader,
  Panel,
  formatDateTime,
  priorityTone,
  statusTone,
} from '../../components/ui';
import type { InvestigationAlert } from '../../types/domain';

export const AlertsPage: React.FC = () => {
  const { alerts, activeCaseCode, globalSearch, reviewAlert } = useApp();
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [selectedId, setSelectedId] = useState<string>(alerts[0]?.id ?? '');
  const [notes, setNotes] = useState('');

  const filtered = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return alerts
      .filter((a) => (activeCaseCode === 'ALL' ? true : a.caseCode === activeCaseCode))
      .filter((a) => (statusFilter === 'ALL' ? true : a.status === statusFilter))
      .filter((a) => (priorityFilter === 'ALL' ? true : a.priority === priorityFilter))
      .filter((a) =>
        q
          ? a.alertCode.toLowerCase().includes(q) ||
            a.caseCode.toLowerCase().includes(q) ||
            a.location.toLowerCase().includes(q) ||
            a.cameraCode.toLowerCase().includes(q)
          : true
      );
  }, [alerts, activeCaseCode, statusFilter, priorityFilter, globalSearch]);

  const selected = filtered.find((a) => a.id === selectedId) ?? filtered[0] ?? null;

  const handleDecision = (status: InvestigationAlert['status']) => {
    if (!selected) return;
    reviewAlert(selected.id, status, notes.trim() || undefined);
    setNotes('');
  };

  return (
    <div>
      <PageHeader
        title="Alert Management"
        subtitle="Triage AI-generated candidate alerts. Identity is never confirmed automatically."
        actions={
          <Link to="/ai-matching">
            <Button variant="secondary" size="sm">
              Open Matching Breakdown
            </Button>
          </Link>
        }
      />

      <NoticeBanner
        tone="info"
        title="Human Verification Protocol"
        description="Accepting an alert advances it for further field investigation — it does not constitute automated identity confirmation."
        className="mb-4"
      />

      {/* Filter Bar */}
      <Panel className="mb-4" bodyClassName="p-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-600 font-medium">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 px-2.5 rounded border border-slate-300 bg-white"
            >
              <option value="ALL">All Statuses</option>
              <option value="unreviewed">Unreviewed</option>
              <option value="pending">Pending</option>
              <option value="accepted">Accepted</option>
              <option value="escalated">Escalated</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-600 font-medium">Priority:</span>
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="h-8 px-2.5 rounded border border-slate-300 bg-white"
            >
              <option value="ALL">All Priorities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <span className="ml-auto font-mono text-[11px] text-slate-500">
            Showing {filtered.length} of {alerts.length} alerts
          </span>
        </div>
      </Panel>

      {filtered.length === 0 ? (
        <EmptyState
          title="No alerts match the current filters"
          description="Change the status, priority, or active case filter to view other alerts."
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {/* Alert Queue Table */}
          <Panel title="Alert Queue" bodyClassName="p-0" className="xl:col-span-2">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Alert ID</th>
                    <th className="px-4 py-2.5 font-medium">Case / Candidate</th>
                    <th className="px-4 py-2.5 font-medium">Camera & Location</th>
                    <th className="px-4 py-2.5 font-medium">Timestamp</th>
                    <th className="px-4 py-2.5 font-medium">Similarity</th>
                    <th className="px-4 py-2.5 font-medium">Priority</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((a) => (
                    <tr
                      key={a.id}
                      onClick={() => setSelectedId(a.id)}
                      className={`cursor-pointer hover:bg-slate-50 ${
                        selected?.id === a.id ? 'bg-blue-50/60' : ''
                      }`}
                    >
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">{a.alertCode}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-700">
                        <div>{a.caseCode}</div>
                        <div className="text-[10px] text-slate-400">{a.candidateCode}</div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">
                        <div className="font-mono text-[11px] text-slate-500">{a.cameraCode}</div>
                        <div>{a.location}</div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                        {formatDateTime(a.observedAt)}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-medium text-slate-900">{a.similarityScore}%</td>
                      <td className="px-4 py-2.5">
                        <Badge tone={priorityTone(a.priority)}>{a.priority.toUpperCase()}</Badge>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={statusTone(a.status)}>{a.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          {/* Review Action Panel */}
          {selected && (
            <Panel
              title={`Review ${selected.alertCode}`}
              subtitle={`${selected.caseCode} • ${selected.candidateCode}`}
              right={<Badge tone={statusTone(selected.status)}>{selected.status.toUpperCase()}</Badge>}
            >
              <dl className="space-y-2 text-xs mb-4">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Priority</dt>
                  <dd><Badge tone={priorityTone(selected.priority)}>{selected.priority.toUpperCase()}</Badge></dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Camera</dt>
                  <dd className="font-mono text-slate-900">{selected.cameraCode}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Location</dt>
                  <dd className="text-right text-slate-800">{selected.location}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Observed</dt>
                  <dd className="font-mono text-slate-800">{formatDateTime(selected.observedAt)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Similarity Score*</dt>
                  <dd className="font-mono font-semibold text-slate-900">{selected.similarityScore}%</dd>
                </div>
                {selected.reviewedBy && (
                  <div className="pt-2 border-t border-slate-100">
                    <dt className="text-slate-500 mb-0.5">Last Reviewed</dt>
                    <dd className="text-[11px] font-mono text-slate-700">
                      {selected.reviewedBy} • {formatDateTime(selected.reviewedAt)}
                    </dd>
                    {selected.reviewerNotes && (
                      <dd className="mt-1 p-2 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-700">
                        {selected.reviewerNotes}
                      </dd>
                    )}
                  </div>
                )}
              </dl>

              <label className="block text-xs font-medium text-slate-700 mb-1">Review Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Enter justification or follow-up action..."
                className="w-full p-2.5 rounded border border-slate-300 text-xs mb-3 focus:outline-none focus:border-[#2563EB]"
              />

              <div className="grid grid-cols-1 gap-2">
                <Button variant="primary" size="sm" onClick={() => handleDecision('accepted')}>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Accept for Investigation
                </Button>
                <Button variant="danger" size="sm" onClick={() => handleDecision('escalated')}>
                  <ShieldAlert className="w-3.5 h-3.5" /> Escalate Alert
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="secondary" size="sm" onClick={() => handleDecision('pending')}>
                    <Clock className="w-3.5 h-3.5" /> Pending
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => handleDecision('rejected')}>
                    <XCircle className="w-3.5 h-3.5" /> Reject
                  </Button>
                </div>
              </div>
            </Panel>
          )}
        </div>
      )}
    </div>
  );
};