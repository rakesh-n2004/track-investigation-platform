import React, { useMemo, useState } from 'react';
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
  statusTone,
} from '../../components/ui';
import type { InvestigationAlert } from '../../types/domain';

function factorBadgeTone(value: string): 'verified' | 'warning' | 'critical' | 'neutral' {
  if (['compatible', 'strong', 'high'].includes(value)) return 'verified';
  if (['possible', 'partial', 'moderate', 'borderline'].includes(value)) return 'warning';
  if (['unlikely', 'no_match', 'incompatible', 'low'].includes(value)) return 'critical';
  return 'neutral';
}

export const AiMatchingPage: React.FC = () => {
  const { matches, alerts, activeCaseCode, reviewAlert } = useApp();
  const [selectedId, setSelectedId] = useState<string>(matches[0]?.id ?? '');
  const [notes, setNotes] = useState('');
  const [decisionMsg, setDecisionMsg] = useState('');

  const scopedMatches = useMemo(() => {
    const base =
      activeCaseCode === 'ALL'
        ? matches
        : matches.filter((m) => m.caseCode === activeCaseCode);
    return [...base].sort((a, b) => b.rankScore - a.rankScore);
  }, [matches, activeCaseCode]);

  const selected = scopedMatches.find((m) => m.id === selectedId) ?? scopedMatches[0] ?? null;
  const linkedAlert = selected
    ? alerts.find((a) => a.candidateCode === selected.candidateCode)
    : undefined;

  const applyDecision = (status: InvestigationAlert['status']) => {
    if (!selected || !linkedAlert) return;
    reviewAlert(linkedAlert.id, status, notes.trim() || undefined);
    setDecisionMsg(`Updated linked alert ${linkedAlert.alertCode} (${selected.candidateCode}) to "${status}". Logged in audit trail.`);
    setNotes('');
  };

  return (
    <div>
      <PageHeader
        title="AI Multimodal Matching"
        subtitle="Explainable candidate ranking combining facial similarity, age, clothing, location, and timestamp compatibility."
      />

      <NoticeBanner
        tone="info"
        title="Score Interpretation"
        description="Composite Rank Scores prioritise candidates for human review. They are NOT identity probabilities and never automatically confirm identity."
        className="mb-4"
      />

      {decisionMsg && (
        <NoticeBanner tone="verified" title="Review Decision Recorded" description={decisionMsg} className="mb-4" />
      )}

      {scopedMatches.length === 0 ? (
        <EmptyState
          title="No candidate matches available"
          description="No AI matching results exist for the current environment and active case filter."
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {/* Ranked Candidates Table */}
          <Panel title="Ranked Candidates" subtitle="Sorted by composite investigative priority" bodyClassName="p-0" className="xl:col-span-1">
            <div className="divide-y divide-slate-100">
              {scopedMatches.map((m, idx) => {
                const al = alerts.find((a) => a.candidateCode === m.candidateCode);
                const displayStatus = al?.status ?? m.reviewStatus;
                return (
                  <button
                    key={m.id}
                    onClick={() => {
                      setSelectedId(m.id);
                      setDecisionMsg('');
                    }}
                    className={`w-full text-left px-4 py-3 hover:bg-slate-50 cursor-pointer border-l-2 ${
                      selected?.id === m.id ? 'bg-blue-50/60 border-[#2563EB]' : 'border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900">
                        #{idx + 1} • {m.candidateCode}
                      </span>
                      <Badge tone={statusTone(displayStatus)}>{displayStatus}</Badge>
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      {m.missingPersonName} ({m.caseCode})
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-500">
                      <span>Face: {m.factors.facialSimilarityPercent ?? '—'}%</span>
                      <span className="text-slate-900 font-semibold">Rank: {m.rankScore}/100</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </Panel>

          {/* Explainable Matching Breakdown */}
          {selected && (
            <div className="xl:col-span-2 space-y-4">
              <Panel
                title={`Candidate ${selected.candidateCode} — Explainable Matching Report`}
                subtitle={`${selected.cameraCode} • ${selected.cameraLocation} • ${formatDateTime(selected.observedAt)}`}
                right={
                  <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded bg-[#0B1220] text-white">
                    Rank {selected.rankScore}/100
                  </span>
                }
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                  <div className="flex items-center gap-3 p-3 rounded border border-slate-200 bg-slate-50">
                    <img src={selected.referencePhotoUrl} alt="Reference" className="w-16 h-20 object-cover rounded bg-[#0B1220]" />
                    <img src={selected.candidatePhotoUrl} alt="Candidate" className="w-16 h-20 object-cover rounded bg-[#0B1220]" />
                    <div className="text-xs">
                      <div className="font-semibold text-slate-900">{selected.missingPersonName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{selected.caseCode}</div>
                      <div className="mt-1.5 text-[11px] text-slate-700 font-medium">{selected.assessmentLabel}</div>
                    </div>
                  </div>

                  <div className="p-3 rounded border border-slate-200 bg-white space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">Facial similarity (not probability)</span>
                      <strong className="font-mono text-slate-900">
                        {selected.factors.facialSimilarityPercent ?? '—'}%
                      </strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">Age compatibility</span>
                      <Badge tone={factorBadgeTone(selected.factors.ageCompatibility)}>
                        {selected.factors.ageCompatibility.replace('_', ' ')}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">Clothing characteristics</span>
                      <Badge tone={factorBadgeTone(selected.factors.clothingMatch)}>
                        {selected.factors.clothingMatch.replace('_', ' ')}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">Location relevance</span>
                      <Badge tone={factorBadgeTone(selected.factors.locationRelevance)}>
                        {selected.factors.locationRelevance}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">Time compatibility</span>
                      <Badge tone={factorBadgeTone(selected.factors.timeCompatibility)}>
                        {selected.factors.timeCompatibility}
                      </Badge>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded p-3.5 text-xs text-slate-700 leading-relaxed mb-4">
                  <div className="font-semibold text-slate-900 mb-1">Contributing Factors Explanation</div>
                  {selected.factors.summaryExplanation}
                </div>

                {/* Officer Decision Controls */}
                <div className="border-t border-slate-200 pt-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Officer Review Notes (recorded in audit log)
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Document verification reasoning before accepting, rejecting, or escalating..."
                    className="w-full p-2.5 rounded border border-slate-300 text-xs mb-3 focus:outline-none focus:border-[#2563EB]"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="primary" size="sm" disabled={!linkedAlert} onClick={() => applyDecision('accepted')}>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Accept for Further Investigation
                    </Button>
                    <Button variant="secondary" size="sm" disabled={!linkedAlert} onClick={() => applyDecision('pending')}>
                      <Clock className="w-3.5 h-3.5" />
                      Mark Pending
                    </Button>
                    <Button variant="danger" size="sm" disabled={!linkedAlert} onClick={() => applyDecision('escalated')}>
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Escalate
                    </Button>
                    <Button variant="secondary" size="sm" disabled={!linkedAlert} onClick={() => applyDecision('rejected')}>
                      <XCircle className="w-3.5 h-3.5" />
                      Reject Lead
                    </Button>
                  </div>
                  {!linkedAlert && (
                    <p className="text-[11px] text-slate-400 mt-2">No alert linked to this candidate.</p>
                  )}
                </div>
              </Panel>
            </div>
          )}
        </div>
      )}
    </div>
  );
};