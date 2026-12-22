import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Film,
  Play,
  RefreshCw,
  ScanFace,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { api, getToken } from '../../services/api';
import {
  Badge,
  Button,
  EmptyState,
  NoticeBanner,
  PageHeader,
  Panel,
  formatDateTime,
  formatDuration,
  statusTone,
} from '../../components/ui';
import type { VideoProcessingStage, VideoRecord } from '../../types/domain';

type ExtendedVideo = VideoRecord & {
  hasAnnotatedVideo?: boolean;
  referencePhotoCount?: number;
  errorMessage?: string;
};

interface RefPhotoItem {
  id: string;
  category: string;
  filename: string;
  capturedDate: string;
}

const PIPELINE_STAGES: { key: VideoProcessingStage; label: string }[] = [
  { key: 'validating', label: 'Video Validation' },
  { key: 'extracting_frames', label: 'Frame Extraction' },
  { key: 'detecting_persons', label: 'Person Detection' },
  { key: 'detecting_faces', label: 'Face Detection' },
  { key: 'extracting_features', label: 'Feature Extraction' },
  { key: 'matching', label: 'Face Matching' },
  { key: 'completed', label: 'Complete' },
];

function stageIndex(stage: VideoProcessingStage): number {
  if (stage === 'queued' || stage === 'failed') return -1;
  return PIPELINE_STAGES.findIndex((s) => s.key === stage);
}

export const CctvHistoricalPage: React.FC = () => {
  const { videos, cases, cameras, matches, activeCaseCode, refreshAll } = useApp();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const extVideos = videos as ExtendedVideo[];
  const [selectedId, setSelectedId] = useState<string>(extVideos[0]?.id ?? '');
  const [localVideoUrls, setLocalVideoUrls] = useState<Record<string, string>>({});
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadCase, setUploadCase] = useState<string>(cases[0]?.caseCode ?? '');
  const [uploadCamera, setUploadCamera] = useState<string>(cameras[0]?.cameraCode ?? '');
  const [uploading, setUploading] = useState(false);
  const [matchingBusy, setMatchingBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [refPhotos, setRefPhotos] = useState<RefPhotoItem[]>([]);
  const [notice, setNotice] = useState<{ tone: 'info' | 'verified' | 'critical'; title: string; desc: string } | null>(null);
  const [cacheBust, setCacheBust] = useState<number>(Date.now());

  const token = getToken() ?? '';

  useEffect(() => {
    if (!uploadCase && cases[0]) setUploadCase(cases[0].caseCode);
    if (!uploadCamera && cameras[0]) setUploadCamera(cameras[0].cameraCode);
  }, [cases, cameras, uploadCase, uploadCamera]);

  useEffect(() => {
    const busy = extVideos.some((v) => !['completed', 'failed'].includes(v.stage));
    if (!busy) return;
    const t = setInterval(() => {
      refreshAll()
        .then(() => setCacheBust(Date.now()))
        .catch(() => {});
    }, 2000);
    return () => clearInterval(t);
  }, [extVideos, refreshAll]);

  const scopedVideos = useMemo(
    () => (activeCaseCode === 'ALL' ? extVideos : extVideos.filter((v) => v.caseCode === activeCaseCode)),
    [extVideos, activeCaseCode]
  );

  const selected = scopedVideos.find((v) => v.id === selectedId) ?? scopedVideos[0] ?? null;

  const loadRefPhotos = useCallback(
    async (caseCode: string) => {
      if (!caseCode || !token) {
        setRefPhotos([]);
        return;
      }
      try {
        const res = await fetch(`${api.baseUrl}/api/missing-persons/${encodeURIComponent(caseCode)}/photos`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        setRefPhotos(data.items ?? []);
      } catch {
        // ignore transient error
      }
    },
    [token]
  );

  useEffect(() => {
    if (selected?.caseCode) loadRefPhotos(selected.caseCode);
    else setRefPhotos([]);
  }, [selected?.caseCode, loadRefPhotos]);

  const linkedMatches = useMemo(
    () => (selected ? matches.filter((m) => m.videoId === selected.id) : []),
    [matches, selected]
  );

  const annotatedUrl =
    selected && selected.hasAnnotatedVideo && token
      ? `${api.baseUrl}/api/cctv/historical/${selected.id}/annotated?token=${encodeURIComponent(token)}&v=${cacheBust}`
      : null;

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile || !uploadCase || !uploadCamera) return;
    setUploading(true);
    setNotice(null);
    try {
      const localUrl = URL.createObjectURL(uploadFile);
      const res = await api.uploadVideo(uploadFile, uploadCase, uploadCamera);
      setLocalVideoUrls((prev) => ({
        ...prev,
        [uploadFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')]: localUrl,
      }));
      setSelectedId(res.id);
      setNotice({
        tone: 'verified',
        title: 'Video Uploaded',
        desc: `Saved ${res.evidenceCode}. Reference photo(s) are fetched automatically from case ${uploadCase}.`,
      });
      setUploadFile(null);
      await refreshAll();
    } catch (err) {
      setNotice({
        tone: 'critical',
        title: 'Upload Failed',
        desc: err instanceof Error ? err.message : 'Unable to upload video.',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleRunMatch = async () => {
    if (!selected) return;
    setMatchingBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`${api.baseUrl}/api/cctv/historical/${encodeURIComponent(selected.id)}/match`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.detail ?? 'Unable to start face matching.');
      }
      setNotice({
        tone: 'info',
        title: 'YuNet + SFace Matching Started',
        desc: 'Using reference photo(s) from the Missing Person profile. Rendering GREEN square box ONLY on the identified person...',
      });
      await refreshAll();
    } catch (err) {
      setNotice({
        tone: 'critical',
        title: 'Face Matching Error',
        desc: err instanceof Error ? err.message : 'Could not run matching.',
      });
    } finally {
      setMatchingBusy(false);
    }
  };

  const handleDeleteVideo = async () => {
    if (!selected) return;
    if (
      !window.confirm(
        `Delete "${selected.filename}" and all its derived annotated videos, crops, and linked alerts? This cannot be undone.`
      )
    )
      return;

    setDeleting(true);
    setNotice(null);
    try {
      const res = await fetch(`${api.baseUrl}/api/cctv/historical/${encodeURIComponent(selected.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.detail ?? 'Failed to delete recording.');
      }
      setNotice({
        tone: 'verified',
        title: 'Recording Deleted',
        desc: `Deleted "${selected.filename}", its derived outputs, and linked leads. Logged in audit trail.`,
      });
      setSelectedId('');
      await refreshAll();
    } catch (err) {
      setNotice({
        tone: 'critical',
        title: 'Delete Failed',
        desc: err instanceof Error ? err.message : 'Could not delete recording.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const seekTo = (seconds: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = seconds;
      videoRef.current.play().catch(() => {});
    }
  };

  const hasRefPhoto = refPhotos.length > 0;

  return (
    <div>
      <PageHeader
        title="Historical CCTV Analysis"
        subtitle="Automatically uses reference photos from the Missing Person profile and renders a GREEN square box ONLY on the identified person."
      />

      {notice && (
        <NoticeBanner tone={notice.tone} title={notice.title} description={notice.desc} className="mb-4" />
      )}

      <Panel title="Upload CCTV Recording" className="mb-5">
        <form onSubmit={handleUpload} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Video File (.mp4, .avi, .mkv)</label>
            <label className="flex items-center gap-2 h-9 px-3 rounded border border-slate-300 bg-slate-50 text-xs text-slate-700 cursor-pointer hover:bg-slate-100 truncate">
              <Upload className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="truncate">{uploadFile ? uploadFile.name : 'Choose recording...'}</span>
              <input
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Associated Case</label>
            <select value={uploadCase} onChange={(e) => setUploadCase(e.target.value)} className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white text-xs font-mono">
              {cases.length === 0 && <option value="">No cases available</option>}
              {cases.map((c) => (
                <option key={c.id} value={c.caseCode}>{c.caseCode} — {c.missingPersonName}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Camera Location</label>
            <select value={uploadCamera} onChange={(e) => setUploadCamera(e.target.value)} className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white text-xs">
              {cameras.length === 0 && <option value="">No cameras registered</option>}
              {cameras.map((cam) => (
                <option key={cam.id} value={cam.cameraCode}>{cam.cameraCode} — {cam.name}</option>
              ))}
            </select>
          </div>
          <Button type="submit" variant="primary" className="h-9" disabled={uploading || !uploadFile || !uploadCase || !uploadCamera}>
            <Upload className="w-3.5 h-3.5" />
            {uploading ? 'Uploading...' : 'Upload Recording'}
          </Button>
        </form>
      </Panel>

      {scopedVideos.length === 0 ? (
        <EmptyState
          title="No CCTV recordings uploaded yet"
          description="Upload a video above linked to a case and camera to begin analysis."
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <Panel title={`Recordings (${scopedVideos.length})`} bodyClassName="p-0" className="xl:col-span-1">
            <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
              {scopedVideos.map((v) => (
                <button
                  key={v.id}
                  onClick={() => setSelectedId(v.id)}
                  className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                    selected?.id === v.id ? 'bg-blue-50/60 border-l-2 border-[#2563EB]' : 'border-l-2 border-transparent'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-slate-900 truncate">{v.filename}</span>
                    <Badge tone={statusTone(v.stage)}>{v.stage.replace('_', ' ')}</Badge>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 font-mono">
                    {v.caseCode} • {v.cameraCode}
                  </div>
                  <div className="mt-2 w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${v.stage === 'completed' ? 'bg-[#059669]' : v.stage === 'failed' ? 'bg-[#DC2626]' : 'bg-[#2563EB]'}`}
                      style={{ width: `${v.progressPercent}%` }}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500 font-mono">
                    <span>{v.candidateCount > 0 ? 'LEAD IDENTIFIED' : 'No match lead yet'}</span>
                    <span>{v.facesDetected} faces</span>
                  </div>
                </button>
              ))}
            </div>
          </Panel>

          {selected && (
            <div className="xl:col-span-2 space-y-4">
              <Panel
                title="Face Identification Controls"
                subtitle={`Reference photo(s) fetched automatically from Missing Person profile (${selected.caseCode})`}
                right={
                  selected.candidateCount > 0 ? (
                    <Badge tone="verified">MATCH LEAD DETECTED</Badge>
                  ) : hasRefPhoto ? (
                    <Badge tone="verified">PROFILE PHOTO LINKED</Badge>
                  ) : (
                    <Badge tone="warning">NO PROFILE PHOTO</Badge>
                  )
                }
              >
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={matchingBusy || !hasRefPhoto}
                    onClick={handleRunMatch}
                  >
                    <ScanFace className="w-3.5 h-3.5" />
                    Run Face Match &amp; Render Green-Box Video
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      refreshAll();
                      loadRefPhotos(selected.caseCode);
                      setCacheBust(Date.now());
                    }}
                  >
                    <RefreshCw className="w-3 h-3" /> Refresh
                  </Button>

                  <Button variant="danger" size="sm" disabled={deleting} onClick={handleDeleteVideo} className="ml-auto">
                    <Trash2 className="w-3.5 h-3.5" />
                    {deleting ? 'Deleting...' : 'Delete Recording'}
                  </Button>
                </div>

                {/* Read-only auto-fetched reference photo(s) from Missing Person profile */}
                <div className="mt-4 pt-3 border-t border-slate-200">
                  {hasRefPhoto ? (
                    <>
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 mb-2">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Loaded from Missing Person Profile ({refPhotos.length})
                      </div>
                      <div className="flex flex-wrap gap-3">
                        {refPhotos.map((ph) => (
                          <div
                            key={ph.id}
                            className="flex items-center gap-2.5 pr-3 pl-1.5 py-1.5 rounded border border-emerald-300 bg-emerald-50/70"
                          >
                            <img
                              src={`${api.baseUrl}/api/missing-persons/${encodeURIComponent(selected.caseCode)}/photos/${encodeURIComponent(ph.id)}/image?token=${encodeURIComponent(token)}&v=${cacheBust}`}
                              alt={ph.filename}
                              className="w-11 h-11 rounded object-cover border border-emerald-400 bg-white"
                            />
                            <div className="text-[11px] max-w-[180px]">
                              <div className="font-medium text-slate-900 truncate" title={ph.filename}>
                                {ph.filename}
                              </div>
                              <div className="text-[10px] font-mono text-emerald-800 capitalize mt-0.5">
                                {ph.category.replace('_', ' ')} • {ph.capturedDate}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded px-3 py-2.5">
                      <span>
                        No reference photo is attached to profile <strong>{selected.caseCode}</strong> yet. Add it in <strong>Missing Persons</strong>.
                      </span>
                      <Link to="/missing-persons">
                        <Button variant="secondary" size="sm">Open Missing Persons</Button>
                      </Link>
                    </div>
                  )}
                </div>

                {selected.errorMessage && (
                  <p className="mt-2.5 text-xs text-[#DC2626] bg-red-50 border border-red-200 rounded px-3 py-2">
                    {selected.errorMessage}
                  </p>
                )}
              </Panel>

              <Panel
                title={annotatedUrl ? 'Annotated Video Viewer (GREEN box = Match Lead only)' : 'Video Evidence Viewer'}
                subtitle={`${selected.filename} • ${selected.cameraLocation}`}
                right={<Badge tone={statusTone(selected.stage)}>{selected.stage.replace('_', ' ')}</Badge>}
              >
                {annotatedUrl ? (
                  <video
                    key={annotatedUrl}
                    ref={videoRef}
                    src={annotatedUrl}
                    controls
                    className="w-full max-h-[420px] rounded bg-black mb-4 border border-slate-800"
                  />
                ) : localVideoUrls[selected.filename] ? (
                  <video
                    ref={videoRef}
                    src={localVideoUrls[selected.filename]}
                    controls
                    className="w-full max-h-80 rounded bg-black mb-4"
                  />
                ) : (
                  <div className="w-full h-48 rounded bg-[#0B1220] border border-slate-800 flex flex-col items-center justify-center text-center px-6 mb-4">
                    <Film className="w-7 h-7 text-slate-500 mb-2" />
                    <div className="text-xs font-medium text-slate-200">No Annotated Video Rendered Yet</div>
                    <p className="text-[11px] text-slate-400 mt-1 max-w-md">
                      Click &ldquo;Run Face Match &amp; Render Green-Box Video&rdquo; to scan using the linked Missing Person profile photo.
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 border border-slate-200 rounded p-3 mb-4">
                  <div>
                    <span className="text-slate-500 block">Resolution / FPS</span>
                    <strong className="font-mono text-slate-900">{selected.resolution} • {selected.fps} fps</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Duration / Size</span>
                    <strong className="font-mono text-slate-900">
                      {selected.durationSec ? formatDuration(selected.durationSec) : '—'} • {selected.fileSizeMb} MB
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Faces Scanned</span>
                    <strong className="font-mono text-slate-900">{selected.facesDetected}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Match Leads</span>
                    <strong className={`font-mono ${selected.candidateCount > 0 ? 'text-emerald-700' : 'text-slate-900'}`}>
                      {selected.candidateCount}
                    </strong>
                  </div>
                </div>

                <div className="mb-3">
                  <div className="text-xs font-semibold text-slate-800 mb-2">Processing Pipeline Status</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                    {PIPELINE_STAGES.map((st, idx) => {
                      const activeIdx = stageIndex(selected.stage);
                      const done = selected.stage === 'completed' || (activeIdx >= 0 && idx < activeIdx);
                      const current = activeIdx === idx && selected.stage !== 'completed';
                      return (
                        <div
                          key={st.key}
                          className={`rounded border px-2 py-2 text-[10px] leading-tight ${
                            done
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : current
                              ? 'bg-blue-50 border-blue-300 text-blue-800'
                              : 'bg-slate-50 border-slate-200 text-slate-500'
                          }`}
                        >
                          <div className="flex items-center gap-1 font-semibold mb-0.5">
                            {done ? <CheckCircle2 className="w-3 h-3 shrink-0" /> : <Clock className="w-3 h-3 shrink-0" />}
                            <span>{idx + 1}</span>
                          </div>
                          <div>{st.label}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="text-[11px] font-mono text-slate-500 truncate">
                  SHA-256: {selected.sha256} • Uploaded: {formatDateTime(selected.uploadedAt)}
                </div>
              </Panel>

              <Panel
                title="Identified Match Leads from This Recording"
                subtitle="Every lead also appears in Facial Intelligence, AI Matching, Alerts, and Geographical Intelligence"
                bodyClassName="p-4"
              >
                {linkedMatches.length === 0 ? (
                  <div className="text-xs text-slate-600">
                    {selected.hasAnnotatedVideo
                      ? 'Matching finished — no face crossed the SFace similarity threshold.'
                      : 'Run Face Match above to compare the profile photo against this recording.'}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {linkedMatches.map((m) => (
                      <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 border border-emerald-200 bg-emerald-50/50 rounded p-3">
                        <div className="flex items-center gap-3">
                          <img src={m.candidatePhotoUrl} alt={m.candidateCode} className="w-12 h-14 object-cover rounded border border-emerald-400" />
                          <div className="text-xs">
                            <div className="font-mono font-semibold text-slate-900">
                              {m.candidateCode} • {m.factors.facialSimilarityPercent}% similarity
                            </div>
                            <div className="text-[11px] text-slate-600">{m.factors.summaryExplanation}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {m.timestampSec !== undefined && annotatedUrl && (
                            <Button variant="secondary" size="sm" onClick={() => seekTo(m.timestampSec!)}>
                              <Play className="w-3 h-3" /> {formatDuration(m.timestampSec)}
                            </Button>
                          )}
                          <Link to="/ai-matching">
                            <Button variant="primary" size="sm">Review Lead</Button>
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
            </div>
          )}
        </div>
      )}
    </div>
  );
};