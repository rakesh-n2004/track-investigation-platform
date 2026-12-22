import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ScanFace, SlidersHorizontal } from 'lucide-react';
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

export const FacialIntelligencePage: React.FC = () => {
  const { matches, missingPersons, cases, activeCaseCode } = useApp();
  const [selectedMatchId, setSelectedMatchId] = useState<string>(matches[0]?.id ?? '');
  const [targetAgeOffset, setTargetAgeOffset] = useState<number>(0);

  const scopedMatches = useMemo(
    () =>
      activeCaseCode === 'ALL'
        ? matches
        : matches.filter((m) => m.caseCode === activeCaseCode),
    [matches, activeCaseCode]
  );

  const selected = scopedMatches.find((m) => m.id === selectedMatchId) ?? scopedMatches[0] ?? null;
  const linkedCase = selected ? cases.find((c) => c.caseCode === selected.caseCode) : null;
  const linkedPerson = linkedCase
    ? missingPersons.find((p) => p.id === linkedCase.missingPersonId)
    : null;

  return (
    <div>
      <PageHeader
        title="Facial Intelligence"
        subtitle="RetinaFace detection, ArcFace embedding similarity, image-quality metrics, and experimental age-progression assistance."
        actions={
          <Link to="/ai-matching">
            <Button variant="primary" size="sm">
              Open Multimodal Matching
            </Button>
          </Link>
        }
      />

      <NoticeBanner
        tone="warning"
        title="Investigative Lead Policy"
        description="Facial similarity scores measure mathematical embedding proximity — they are NOT probabilities of identity. All comparisons require authorised human verification. Real RetinaFace + ArcFace + OpenCV inference connects in Phase 3."
        className="mb-4"
      />

      {scopedMatches.length === 0 ? (
        <EmptyState
          title="No facial comparison records available"
          description="Facial comparison candidates appear here once historical or live CCTV analysis produces detected faces for the active case."
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {/* Candidate Selector List */}
          <Panel title={`Comparison Queue (${scopedMatches.length})`} bodyClassName="p-0">
            <div className="divide-y divide-slate-100">
              {scopedMatches.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setSelectedMatchId(m.id)}
                  className={`w-full text-left px-4 py-3 hover:bg-slate-50 cursor-pointer border-l-2 ${
                    selected?.id === m.id ? 'bg-blue-50/60 border-[#2563EB]' : 'border-transparent'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-slate-900">{m.candidateCode}</span>
                    <span className="font-mono text-xs font-semibold text-[#2563EB]">
                      {m.factors.facialSimilarityPercent ?? '—'}%
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5">{m.missingPersonName} • {m.caseCode}</div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Badge tone={m.imageQuality === 'high' ? 'verified' : m.imageQuality === 'medium' ? 'warning' : 'critical'}>
                      Quality: {m.imageQuality}
                    </Badge>
                    <Badge tone={statusTone(m.reviewStatus)}>{m.reviewStatus}</Badge>
                  </div>
                </button>
              ))}
            </div>
          </Panel>

          {/* Reference vs Candidate Inspector */}
          {selected && (
            <div className="xl:col-span-2 space-y-4">
              <Panel
                title={`Comparison Inspector — ${selected.candidateCode}`}
                subtitle={`${selected.caseCode} • ${selected.cameraCode} • ${formatDateTime(selected.observedAt)}`}
                right={
                  <Badge tone={statusTone(selected.reviewStatus)}>
                    {selected.reviewStatus.toUpperCase()}
                  </Badge>
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                  <div className="border border-slate-200 rounded overflow-hidden bg-slate-50">
                    <div className="px-3 py-1.5 border-b border-slate-200 text-[11px] font-medium text-slate-700 flex items-center justify-between">
                      <span>Reference Photograph</span>
                      <span className="font-mono text-slate-400">ORIGINAL</span>
                    </div>
                    <img
                      src={selected.referencePhotoUrl}
                      alt="Reference"
                      className="w-full h-64 object-contain bg-[#0B1220]"
                    />
                  </div>

                  <div className="border border-slate-200 rounded overflow-hidden bg-slate-50">
                    <div className="px-3 py-1.5 border-b border-slate-200 text-[11px] font-medium text-slate-700 flex items-center justify-between">
                      <span>Candidate Observation</span>
                      <span className="font-mono text-amber-700">DERIVED COPY</span>
                    </div>
                    <img
                      src={selected.candidatePhotoUrl}
                      alt="Candidate"
                      className="w-full h-64 object-contain bg-[#0B1220]"
                    />
                  </div>
                </div>

                {/* Metrics Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded p-3 text-xs">
                  <div>
                    <span className="text-slate-500 block">Similarity Score*</span>
                    <strong className="text-lg font-mono text-slate-900">
                      {selected.factors.facialSimilarityPercent ?? '—'}%
                    </strong>
                    <span className="block text-[10px] text-slate-400">Not identity probability</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Image Quality</span>
                    <strong className="text-sm capitalize text-slate-900">{selected.imageQuality}</strong>
                    <span className="block text-[10px] font-mono text-slate-400">Blur: {selected.blurScore.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Pose / Angle</span>
                    <strong className="text-xs font-mono text-slate-900">{selected.poseAngle}</strong>
                    <span className="block text-[10px] text-slate-400">Alignment check</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Model Stack</span>
                    <strong className="text-xs font-mono text-slate-900">RetinaFace + ArcFace</strong>
                    <span className="block text-[10px] text-slate-400">OpenCV preprocess</span>
                  </div>
                </div>
              </Panel>

              {/* Multiple Reference Angles */}
              <Panel
                title="Multiple Reference Photographs"
                subtitle="Cross-angle comparison set attached to the missing person profile"
              >
                {linkedPerson && linkedPerson.photos.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {linkedPerson.photos.map((ph) => (
                      <div key={ph.id} className="border border-slate-200 rounded overflow-hidden">
                        <img src={ph.url} alt={ph.category} className="w-full h-28 object-cover bg-[#0B1220]" />
                        <div className="p-2 text-[11px] bg-white">
                          <div className="font-medium capitalize text-slate-800">{ph.category.replace('_', ' ')}</div>
                          <div className="font-mono text-[10px] text-slate-400">{ph.capturedDate ?? '—'}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 flex items-center gap-2">
                    <ScanFace className="w-4 h-4 text-slate-400" />
                    No additional reference photos attached.
                  </div>
                )}
              </Panel>

              {/* Age-Progression Experimental Assistance */}
              <Panel
                title="Age-Progression Assistance (Experimental)"
                subtitle="Strictly non-evidentiary visual aid for long-term missing person searches"
                right={<Badge tone="warning">EXPERIMENTAL</Badge>}
              >
                <div className="flex items-start gap-2 text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-3 py-2 mb-3">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Synthetic age-progressed renders must <strong>never</strong> be presented as
                    proof of identity or substituted for original reference photographs.
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className="flex-1">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                      Target Age Offset: <span className="font-mono">+{targetAgeOffset} yrs</span>
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={20}
                      value={targetAgeOffset}
                      onChange={(e) => setTargetAgeOffset(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                  <Button variant="secondary" size="sm" disabled>
                    Generate Experimental Preview (Phase 3)
                  </Button>
                </div>
              </Panel>
            </div>
          )}
        </div>
      )}
    </div>
  );
};