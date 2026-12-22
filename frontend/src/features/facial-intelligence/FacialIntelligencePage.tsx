import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../app/AppContext';
import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  Panel,
  formatDateTime,
  statusTone,
} from '../../components/ui';

export const FacialIntelligencePage: React.FC = () => {
  const { matches, activeCaseCode } = useApp();
  const [selectedMatchId, setSelectedMatchId] = useState<string>(matches[0]?.id ?? '');

  const scopedMatches = useMemo(
    () =>
      activeCaseCode === 'ALL'
        ? matches
        : matches.filter((m) => m.caseCode === activeCaseCode),
    [matches, activeCaseCode]
  );

  const selected = scopedMatches.find((m) => m.id === selectedMatchId) ?? scopedMatches[0] ?? null;

  return (
    <div>
      <PageHeader
        title="Face Comparison"
        subtitle="Side-by-side reference and detected face crops."
        actions={
          <Link to="/ai-matching">
            <Button variant="primary" size="sm">
              Open Match Review
            </Button>
          </Link>
        }
      />

      {scopedMatches.length === 0 ? (
        <EmptyState
          title="No comparisons yet"
          description="Run analysis on a CCTV recording or start live monitoring to generate face comparison leads."
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <Panel title={`Candidates (${scopedMatches.length})`} bodyClassName="p-0">
            <div className="divide-y divide-slate-100">
              {scopedMatches.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setSelectedMatchId(m.id)}
                  className={`w-full text-left px-4 py-3 hover:bg-slate-50 cursor-pointer border-l-2 ${
                    selected?.id === m.id ? 'bg-blue-50/50 border-[#2563EB]' : 'border-transparent'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-slate-900">{m.candidateCode}</span>
                    <span className="font-mono text-xs font-semibold text-[#2563EB]">
                      {m.factors.facialSimilarityPercent ?? '—'}%
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    {m.missingPersonName} • {m.caseCode}
                  </div>
                  <div className="mt-1.5">
                    <Badge tone={statusTone(m.reviewStatus)}>{m.reviewStatus}</Badge>
                  </div>
                </button>
              ))}
            </div>
          </Panel>

          {selected && (
            <Panel
              title={selected.candidateCode}
              subtitle={`${selected.caseCode} • ${selected.cameraCode || 'Camera'} • ${formatDateTime(selected.observedAt)}`}
              right={<Badge tone={statusTone(selected.reviewStatus)}>{selected.reviewStatus}</Badge>}
              className="xl:col-span-2"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                <div className="border border-slate-200 rounded overflow-hidden">
                  <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-600 flex items-center justify-between">
                    <span>Reference</span>
                    <span className="font-mono text-[10px] text-slate-400">ORIGINAL</span>
                  </div>
                  <img
                    src={selected.referencePhotoUrl}
                    alt="Reference"
                    className="w-full h-72 object-contain bg-[#0B1220]"
                  />
                </div>

                <div className="border border-slate-200 rounded overflow-hidden">
                  <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-600 flex items-center justify-between">
                    <span>Detected Crop</span>
                    <span className="font-mono text-[10px] text-slate-400">DERIVED</span>
                  </div>
                  <img
                    src={selected.candidatePhotoUrl}
                    alt="Detected crop"
                    className="w-full h-72 object-contain bg-[#0B1220]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded p-3 text-xs">
                <div>
                  <span className="text-slate-500 block">Similarity</span>
                  <strong className="text-base font-mono text-slate-900">
                    {selected.factors.facialSimilarityPercent ?? '—'}%
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Alignment</span>
                  <strong className="text-xs font-mono text-slate-900">{selected.poseAngle}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Camera</span>
                  <strong className="text-xs font-mono text-slate-900">{selected.cameraCode || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Location</span>
                  <strong className="text-xs text-slate-900 truncate block">{selected.cameraLocation || '—'}</strong>
                </div>
              </div>

              <p className="mt-3 text-[11px] text-slate-500">
                Scores measure embedding similarity for review and require manual confirmation.
              </p>
            </Panel>
          )}
        </div>
      )}
    </div>
  );
};