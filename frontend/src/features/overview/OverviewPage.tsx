import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowRight,
  Briefcase,
  Camera,
  Clock,
  Eye,
  FolderOpen,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  Panel,
  StatTile,
  formatDateTime,
  priorityTone,
  statusTone,
} from '../../components/ui';

export const OverviewPage: React.FC = () => {
  const {
    cases,
    alerts,
    sightings,
    cameras,
    logs,
    activeCaseCode,
    environmentMode,
  } = useApp();

  const scopedCases = useMemo(
    () => (activeCaseCode === 'ALL' ? cases : cases.filter((c) => c.caseCode === activeCaseCode)),
    [cases, activeCaseCode]
  );
  const scopedAlerts = useMemo(
    () => (activeCaseCode === 'ALL' ? alerts : alerts.filter((a) => a.caseCode === activeCaseCode)),
    [alerts, activeCaseCode]
  );
  const scopedSightings = useMemo(
    () =>
      activeCaseCode === 'ALL'
        ? sightings
        : sightings.filter((s) => s.caseCode === activeCaseCode),
    [sightings, activeCaseCode]
  );

  const activeInvestigations = scopedCases.filter((c) =>
    ['open', 'under_investigation', 'escalated'].includes(c.status)
  ).length;
  const pendingReviews = scopedCases.filter((c) => c.status === 'pending_review').length;
  const unreviewedAlerts = scopedAlerts.filter((a) => a.status === 'unreviewed').length;
  const onlineCameras = cameras.filter((c) => c.status === 'online').length;

  return (
    <div>
      <PageHeader
        title="Investigation Overview"
        subtitle={
          activeCaseCode === 'ALL'
            ? `Live summary derived from active ${environmentMode === 'demo' ? 'Demo Mode' : 'Operational Mode'} records.`
            : `Filtered to active case ${activeCaseCode}.`
        }
        actions={
          <>
            <Link to="/missing-persons">
              <Button variant="primary" size="sm">
                Register Missing Person
              </Button>
            </Link>
            <Link to="/alerts">
              <Button variant="secondary" size="sm">
                Review Alerts ({unreviewedAlerts})
              </Button>
            </Link>
          </>
        }
      />

      {/* Database-Derived KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5 mb-5">
        <StatTile
          label="Total Cases"
          value={scopedCases.length}
          meta="Registered in active mode"
          icon={<FolderOpen className="w-4 h-4" />}
        />
        <StatTile
          label="Active Investigations"
          value={activeInvestigations}
          meta="Open / investigating / escalated"
          icon={<Briefcase className="w-4 h-4" />}
        />
        <StatTile
          label="Pending Reviews"
          value={pendingReviews}
          meta="Awaiting officer verification"
          tone="warning"
          icon={<Clock className="w-4 h-4" />}
        />
        <StatTile
          label="Potential Sightings"
          value={scopedSightings.length}
          meta="Unconfirmed leads only"
          icon={<Eye className="w-4 h-4" />}
        />
        <StatTile
          label="Unreviewed Alerts"
          value={unreviewedAlerts}
          meta="Requires human triage"
          tone={unreviewedAlerts > 0 ? 'critical' : 'default'}
          icon={<AlertOctagon className="w-4 h-4" />}
        />
        <StatTile
          label="CCTV Connectivity"
          value={`${onlineCameras}/${cameras.length}`}
          meta="Online cameras"
          tone={onlineCameras > 0 ? 'verified' : 'warning'}
          icon={<Camera className="w-4 h-4" />}
        />
      </div>

      {scopedCases.length === 0 && cameras.length === 0 ? (
        <EmptyState
          title="No records yet"
          description="Register a missing person case or camera to start tracking live investigation metrics."
          action={
            <Link to="/missing-persons">
              <Button variant="primary" size="sm">
                Register Missing Person
              </Button>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <Panel
            title="Priority Alerts Awaiting Triage"
            subtitle="AI-generated leads — human verification mandatory"
            className="xl:col-span-2"
            bodyClassName="p-0"
            right={
              <Link to="/alerts" className="text-xs font-medium text-[#2563EB] hover:underline flex items-center gap-1">
                Open Alerts <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Alert ID</th>
                    <th className="px-4 py-2.5 font-medium">Case</th>
                    <th className="px-4 py-2.5 font-medium">Camera / Location</th>
                    <th className="px-4 py-2.5 font-medium">Similarity</th>
                    <th className="px-4 py-2.5 font-medium">Priority</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scopedAlerts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No alerts match the current filter.
                      </td>
                    </tr>
                  ) : (
                    scopedAlerts.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-mono font-medium text-slate-900">{a.alertCode}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-700">{a.caseCode}</td>
                        <td className="px-4 py-2.5 text-slate-700">
                          <span className="font-mono text-[11px] text-slate-500 mr-1.5">{a.cameraCode}</span>
                          {a.location}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-900">{a.similarityScore}%</td>
                        <td className="px-4 py-2.5">
                          <Badge tone={priorityTone(a.priority)}>{a.priority.toUpperCase()}</Badge>
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge tone={statusTone(a.status)}>{a.status.replace('_', ' ')}</Badge>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title="Recent Audit Log" subtitle="Append-only investigation activity" bodyClassName="p-0">
            <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
              {logs.length === 0 ? (
                <div className="px-4 py-8 text-xs text-center text-slate-500">
                  No activity recorded yet.
                </div>
              ) : (
                logs.slice(0, 10).map((log) => (
                  <div key={log.id} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-slate-800">{log.action}</span>
                      <span className="font-mono text-[10px] text-slate-400">{log.entityCode}</span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">{log.details}</p>
                    <p className="text-[10px] text-slate-400 mt-1 font-mono">
                      {log.actor} • {formatDateTime(log.timestamp)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
};