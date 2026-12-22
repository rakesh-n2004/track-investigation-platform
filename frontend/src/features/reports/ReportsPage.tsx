import React, { useMemo, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { api, getToken } from '../../services/api';
import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  Panel,
  formatDateTime,
  statusTone,
} from '../../components/ui';

export const ReportsPage: React.FC = () => {
  const {
    cases,
    missingPersons,
    videos,
    matches,
    sightings,
    alerts,
    officer,
    activeCaseCode,
    refreshAll,
  } = useApp();

  const [selectedCode, setSelectedCode] = useState<string>(
    activeCaseCode !== 'ALL' ? activeCaseCode : cases[0]?.caseCode ?? ''
  );

  const selectedCase = cases.find((c) => c.caseCode === selectedCode) ?? cases[0] ?? null;

  const bundle = useMemo(() => {
    if (!selectedCase) return null;
    return {
      person: missingPersons.find((p) => p.id === selectedCase.missingPersonId) ?? null,
      videos: videos.filter((v) => v.caseCode === selectedCase.caseCode),
      matches: matches.filter((m) => m.caseCode === selectedCase.caseCode),
      sightings: sightings.filter((s) => s.caseCode === selectedCase.caseCode),
      alerts: alerts.filter((a) => a.caseCode === selectedCase.caseCode),
    };
  }, [selectedCase, missingPersons, videos, matches, sightings, alerts]);

  const handleExportPdf = () => {
    if (!selectedCase) return;
    const token = getToken() ?? '';
    const url = `${api.baseUrl}/api/reports/${encodeURIComponent(selectedCase.caseCode)}/pdf?token=${encodeURIComponent(token)}`;
    window.open(url, '_blank');
    setTimeout(() => refreshAll().catch(() => {}), 800);
  };

  return (
    <div>
      <PageHeader
        title="Reports"
        subtitle="Generate case reports as PDF with embedded reference photos and match crops."
        actions={
          <Button variant="primary" size="sm" disabled={!selectedCase} onClick={handleExportPdf}>
            <Download className="w-3.5 h-3.5" /> Export PDF
          </Button>
        }
      />

      {!selectedCase || !bundle ? (
        <EmptyState title="No cases to report" description="Register a case to preview and export a PDF report." />
      ) : (
        <div className="space-y-4">
          <Panel bodyClassName="p-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <FileText className="w-4 h-4 text-slate-500" />
              <select
                value={selectedCase.caseCode}
                onChange={(e) => setSelectedCode(e.target.value)}
                className="h-8 px-2.5 rounded border border-slate-300 bg-white font-mono"
              >
                {cases.map((c) => (
                  <option key={c.id} value={c.caseCode}>{c.caseCode} — {c.missingPersonName}</option>
                ))}
              </select>
            </div>
          </Panel>

          <div className="bg-white border border-slate-200 rounded-md p-6 space-y-5">
            <div className="border-b border-slate-200 pb-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
              <div>
                <div className="text-[11px] font-mono text-slate-400 uppercase">{selectedCase.caseCode}</div>
                <h2 className="text-lg font-semibold text-slate-900 mt-0.5">{selectedCase.missingPersonName}</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Prepared by {officer.fullName} ({officer.badgeNumber})
                </p>
              </div>
              <Badge tone={statusTone(selectedCase.status)}>{selectedCase.status.replace('_', ' ')}</Badge>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs bg-slate-50 border border-slate-200 rounded p-3.5">
              <div><span className="text-slate-500 block">Age / Gender</span><strong>{bundle.person?.age ?? '—'} / {bundle.person?.gender ?? '—'}</strong></div>
              <div><span className="text-slate-500 block">Last Seen</span><strong>{selectedCase.lastSeenLocation} ({selectedCase.lastSeenDate})</strong></div>
              <div><span className="text-slate-500 block">FIR / District</span><strong className="font-mono">{bundle.person?.firNumber ?? 'PENDING'} • {bundle.person?.district ?? '—'}</strong></div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="border border-slate-200 rounded p-3">
                <span className="text-slate-500 block">Recordings Processed</span>
                <span className="font-mono text-base font-semibold text-slate-900">
                  {bundle.videos.filter((v) => v.stage === 'completed').length} / {bundle.videos.length}
                </span>
              </div>
              <div className="border border-slate-200 rounded p-3">
                <span className="text-slate-500 block">Match Leads</span>
                <span className="font-mono text-base font-semibold text-slate-900">{bundle.matches.length}</span>
              </div>
              <div className="border border-slate-200 rounded p-3">
                <span className="text-slate-500 block">Sightings</span>
                <span className="font-mono text-base font-semibold text-slate-900">{bundle.sightings.length}</span>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-800 mb-2">Alert Review History</h3>
              {bundle.alerts.length === 0 ? (
                <p className="text-xs text-slate-500">No alerts recorded for this case.</p>
              ) : (
                <table className="w-full text-left text-xs border border-slate-200">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-medium">Alert ID</th>
                      <th className="px-3 py-2 font-medium">Candidate</th>
                      <th className="px-3 py-2 font-medium">Similarity</th>
                      <th className="px-3 py-2 font-medium">Decision</th>
                      <th className="px-3 py-2 font-medium">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bundle.alerts.map((a) => (
                      <tr key={a.id}>
                        <td className="px-3 py-2 font-mono font-medium">{a.alertCode}</td>
                        <td className="px-3 py-2 font-mono">{a.candidateCode}</td>
                        <td className="px-3 py-2 font-mono">{a.similarityScore}%</td>
                        <td className="px-3 py-2"><Badge tone={statusTone(a.status)}>{a.status}</Badge></td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-500">{formatDateTime(a.observedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};