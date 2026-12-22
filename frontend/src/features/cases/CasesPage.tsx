import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Briefcase, Eye, Film, MapPin } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  Panel,
  formatDateTime,
  priorityTone,
  statusTone,
} from '../../components/ui';
import type { CaseStatus } from '../../types/domain';

export const CasesPage: React.FC = () => {
  const {
    cases,
    missingPersons,
    sightings,
    videos,
    alerts,
    logs,
    globalSearch,
    updateCaseStatus,
    setActiveCaseCode,
  } = useApp();

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [selectedCaseCode, setSelectedCaseCode] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return cases
      .filter((c) => (statusFilter === 'ALL' ? true : c.status === statusFilter))
      .filter((c) => (priorityFilter === 'ALL' ? true : c.priority === priorityFilter))
      .filter((c) =>
        q
          ? c.caseCode.toLowerCase().includes(q) ||
            c.missingPersonName.toLowerCase().includes(q) ||
            c.district.toLowerCase().includes(q) ||
            c.lastSeenLocation.toLowerCase().includes(q)
          : true
      );
  }, [cases, statusFilter, priorityFilter, globalSearch]);

  const selectedCase = selectedCaseCode
    ? cases.find((c) => c.caseCode === selectedCaseCode) ?? null
    : null;

  if (selectedCase) {
    const person = missingPersons.find((m) => m.id === selectedCase.missingPersonId);
    const caseSightings = sightings.filter((s) => s.caseCode === selectedCase.caseCode);
    const caseVideos = videos.filter((v) => v.caseCode === selectedCase.caseCode);
    const caseAlerts = alerts.filter((a) => a.caseCode === selectedCase.caseCode);
    const caseLogs = logs.filter((l) => l.entityCode === selectedCase.caseCode || l.details.includes(selectedCase.caseCode));

    return (
      <div>
        <PageHeader
          title={`Case File — ${selectedCase.caseCode}`}
          subtitle={`${selectedCase.missingPersonName} • Assigned to ${selectedCase.assignedOfficer}`}
          actions={
            <>
              <Button variant="secondary" size="sm" onClick={() => setSelectedCaseCode(null)}>
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Cases
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setActiveCaseCode(selectedCase.caseCode)}
              >
                Set as Active Case Filter
              </Button>
              <select
                value={selectedCase.status}
                onChange={(e) => updateCaseStatus(selectedCase.caseCode, e.target.value as CaseStatus)}
                className="h-8 px-2.5 rounded border border-slate-300 bg-white text-xs font-medium text-slate-800"
              >
                <option value="open">Open</option>
                <option value="under_investigation">Under Investigation</option>
                <option value="pending_review">Pending Review</option>
                <option value="escalated">Escalated</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </select>
            </>
          }
        />

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {/* Missing Person Summary */}
          <Panel
            title="Missing Person Profile"
            right={<Badge tone={priorityTone(selectedCase.priority)}>{selectedCase.priority.toUpperCase()}</Badge>}
            className="xl:col-span-2"
          >
            {person ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Personal</div>
                  <div><strong>Name:</strong> {person.fullName}</div>
                  <div><strong>Age / Gender:</strong> {person.age} yrs • {person.gender}</div>
                  <div><strong>DOB:</strong> <span className="font-mono">{person.dateOfBirth || '—'}</span></div>
                  <div><strong>Height / Weight:</strong> {person.heightCm || '—'} cm / {person.weightKg || '—'} kg</div>
                  <div><strong>Blood Group:</strong> {person.bloodGroup || '—'}</div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Physical & Last Seen</div>
                  <div><strong>Marks / Scars:</strong> {person.identifyingMarks || '—'}</div>
                  <div><strong>Clothing:</strong> {person.clothing || '—'}</div>
                  <div><strong>Location:</strong> {person.lastSeenLocation}</div>
                  <div><strong>Date / Time:</strong> <span className="font-mono">{person.lastSeenDate} {person.lastSeenTime}</span></div>
                  <div><strong>FIR No:</strong> <span className="font-mono">{person.firNumber}</span></div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Reporting Person</div>
                  <div><strong>Name:</strong> {person.reportingPerson.fullName || '—'}</div>
                  <div><strong>Relation:</strong> {person.reportingPerson.relationship || '—'}</div>
                  <div><strong>Phone:</strong> <span className="font-mono">{person.reportingPerson.contactNumber || '—'}</span></div>
                  <div><strong>Email:</strong> {person.reportingPerson.email || '—'}</div>
                  <div><strong>Station:</strong> {person.policeStation || '—'}</div>
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500">Profile record unavailable.</div>
            )}
          </Panel>

          {/* Linked Counts */}
          <Panel title="Linked Investigation Assets">
            <div className="space-y-2.5 text-xs">
              <Link to="/cctv-intelligence" className="flex items-center justify-between p-2.5 rounded border border-slate-200 hover:bg-slate-50">
                <span className="flex items-center gap-2 text-slate-700"><Film className="w-4 h-4 text-slate-400" /> CCTV Recordings</span>
                <span className="font-mono font-semibold text-slate-900">{caseVideos.length}</span>
              </Link>
              <Link to="/geographical-intelligence" className="flex items-center justify-between p-2.5 rounded border border-slate-200 hover:bg-slate-50">
                <span className="flex items-center gap-2 text-slate-700"><MapPin className="w-4 h-4 text-slate-400" /> Potential Sightings</span>
                <span className="font-mono font-semibold text-slate-900">{caseSightings.length}</span>
              </Link>
              <Link to="/alerts" className="flex items-center justify-between p-2.5 rounded border border-slate-200 hover:bg-slate-50">
                <span className="flex items-center gap-2 text-slate-700"><Eye className="w-4 h-4 text-slate-400" /> Linked Alerts</span>
                <span className="font-mono font-semibold text-slate-900">{caseAlerts.length}</span>
              </Link>
              <Link to="/reports" className="flex items-center justify-between p-2.5 rounded border border-slate-200 hover:bg-slate-50">
                <span className="flex items-center gap-2 text-slate-700"><Briefcase className="w-4 h-4 text-slate-400" /> Export Case Report</span>
                <span className="text-[#2563EB] font-medium">Open →</span>
              </Link>
            </div>
          </Panel>

          {/* Case Sightings */}
          <Panel title={`Associated Sightings (${caseSightings.length})`} bodyClassName="p-0" className="xl:col-span-2">
            {caseSightings.length === 0 ? (
              <div className="p-5 text-xs text-slate-500">No potential sightings linked to this case yet.</div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2 font-medium">Sighting ID</th>
                    <th className="px-4 py-2 font-medium">Camera</th>
                    <th className="px-4 py-2 font-medium">Location</th>
                    <th className="px-4 py-2 font-medium">Timestamp</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {caseSightings.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-2.5 font-mono font-medium">{s.sightingCode}</td>
                      <td className="px-4 py-2.5 font-mono">{s.cameraCode}</td>
                      <td className="px-4 py-2.5">{s.location}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">{formatDateTime(s.observedAt)}</td>
                      <td className="px-4 py-2.5"><Badge tone={statusTone(s.verificationStatus)}>{s.verificationStatus}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>

          {/* Case History */}
          <Panel title="Case Investigation History" bodyClassName="p-0">
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {caseLogs.length === 0 ? (
                <div className="p-4 text-xs text-slate-500">No audit history entries for this case yet.</div>
              ) : (
                caseLogs.map((l) => (
                  <div key={l.id} className="px-4 py-2.5 text-[11px]">
                    <div className="font-mono font-semibold text-slate-800">{l.action}</div>
                    <div className="text-slate-600 mt-0.5">{l.details}</div>
                    <div className="font-mono text-[10px] text-slate-400 mt-1">
                      {l.actor} • {formatDateTime(l.timestamp)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Panel>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Investigation Cases"
        subtitle="Unified case management across missing person profiles, CCTV footage, sightings, and audit history."
        actions={
          <Link to="/missing-persons">
            <Button variant="primary" size="sm">Register New Case</Button>
          </Link>
        }
      />

      <Panel className="mb-4" bodyClassName="p-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-600 font-medium">Status:</span>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8 px-2.5 rounded border border-slate-300 bg-white">
              <option value="ALL">All Statuses</option>
              <option value="open">Open</option>
              <option value="under_investigation">Under Investigation</option>
              <option value="pending_review">Pending Review</option>
              <option value="escalated">Escalated</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-600 font-medium">Priority:</span>
            <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="h-8 px-2.5 rounded border border-slate-300 bg-white">
              <option value="ALL">All Priorities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <span className="ml-auto font-mono text-[11px] text-slate-500">
            {filtered.length} of {cases.length} cases
          </span>
        </div>
      </Panel>

      <Panel bodyClassName="p-0">
        {filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No investigation cases found"
              description="Register a missing person to generate a new case ID, or adjust the active filters."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Case ID</th>
                  <th className="px-4 py-2.5 font-medium">Missing Person</th>
                  <th className="px-4 py-2.5 font-medium">Last Seen</th>
                  <th className="px-4 py-2.5 font-medium">Priority</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Updated</th>
                  <th className="px-4 py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">{c.caseCode}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">{c.missingPersonName}</div>
                      <div className="text-[11px] text-slate-500">{c.age} yrs • {c.district}</div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      <div>{c.lastSeenLocation}</div>
                      <div className="font-mono text-[10px] text-slate-400">{c.lastSeenDate}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={priorityTone(c.priority)}>{c.priority.toUpperCase()}</Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={statusTone(c.status)}>{c.status.replace('_', ' ')}</Badge>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                      {formatDateTime(c.updatedAt)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button variant="secondary" size="sm" onClick={() => setSelectedCaseCode(c.caseCode)}>
                        Open File
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
};