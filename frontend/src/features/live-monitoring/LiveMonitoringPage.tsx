import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Crosshair,
  Plus,
  Radio,
  ScanFace,
  Square,
  Trash2,
  Video,
  VideoOff,
  WifiOff,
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
  statusTone,
} from '../../components/ui';
import type { CctvCamera } from '../../types/domain';
import { CameraLocationPicker } from './CameraLocationPicker';

interface LiveMatchBox {
  x: number;
  y: number;
  w: number;
  h: number;
  caseCode: string;
  personName: string;
  cosine: number;
  similarityPct: number;
}

export const LiveMonitoringPage: React.FC = () => {
  const { cameras, cases, addCamera, refreshAll } = useApp();
  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const matchingLoopRef = useRef<boolean>(false);
  const inFlightRef = useRef<boolean>(false);

  const [webcamActive, setWebcamActive] = useState(false);
  const [webcamError, setWebcamError] = useState('');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [activeDeviceLabel, setActiveDeviceLabel] = useState<string>('');

  const [aiMatching, setAiMatching] = useState(false);
  const [targetCaseCode, setTargetCaseCode] = useState<string>('ALL');
  const [targetCamCode, setTargetCamCode] = useState<string>(cameras[0]?.cameraCode ?? '');
  const [liveStatus, setLiveStatus] = useState<string>('Idle');
  const [watchlistCount, setWatchlistCount] = useState<number>(0);
  const [lastLatency, setLastLatency] = useState<number | null>(null);
  const [liveError, setLiveError] = useState<string>('');
  const [matchAlertBanner, setMatchAlertBanner] = useState<string>('');

  const [showAddForm, setShowAddForm] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'verified' | 'critical' | 'warning'; title: string; desc: string } | null>(null);

  const [camCode, setCamCode] = useState('');
  const [camName, setCamName] = useState('');
  const [camLocation, setCamLocation] = useState('');
  const [camZone, setCamZone] = useState('');
  const [camLat, setCamLat] = useState<number>(12.9716);
  const [camLng, setCamLng] = useState<number>(77.5946);
  const [streamType, setStreamType] = useState<CctvCamera['streamType']>('webcam');
  const [rtspUrl, setRtspUrl] = useState('');

  useEffect(() => {
    if (!targetCamCode && cameras[0]) setTargetCamCode(cameras[0].cameraCode);
  }, [cameras, targetCamCode]);

  const loadVideoDevices = async () => {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const cams = list.filter((d) => d.kind === 'videoinput');
      setDevices(cams);
      if (!selectedDeviceId && cams.length > 0) {
        const ivcam = cams.find((c) => c.label.toLowerCase().includes('ivcam'));
        setSelectedDeviceId((ivcam ?? cams[0]).deviceId);
      }
    } catch {
      // ignore
    }
  };

  const clearOverlay = () => {
    const c = overlayCanvasRef.current;
    if (c) {
      const ctx = c.getContext('2d');
      ctx?.clearRect(0, 0, c.width, c.height);
    }
  };

  const stopAiMatching = () => {
    matchingLoopRef.current = false;
    setAiMatching(false);
    setLiveStatus('Idle');
    clearOverlay();
  };

  const stopWebcam = () => {
    stopAiMatching();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (webcamVideoRef.current) webcamVideoRef.current.srcObject = null;
    setWebcamActive(false);
    setActiveDeviceLabel('');
  };

  const startWebcam = async (deviceIdOverride?: string) => {
    setWebcamError('');
    stopWebcam();
    try {
      const devId = deviceIdOverride ?? selectedDeviceId;
      const constraints: MediaStreamConstraints = {
        video: devId ? { deviceId: { exact: devId } } : true,
        audio: false,
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      setActiveDeviceLabel(track?.label || 'Active Camera');
      setWebcamActive(true);
      await loadVideoDevices();
    } catch {
      setWebcamError(
        'Unable to open the selected camera. Check that iVCam is open and showing video on your PC, and that Chrome/Edge has camera permission allowed.'
      );
    }
  };

  useEffect(() => {
    if (webcamActive && webcamVideoRef.current && streamRef.current) {
      webcamVideoRef.current.srcObject = streamRef.current;
      webcamVideoRef.current.play().catch(() => {});
    }
  }, [webcamActive, activeDeviceLabel]);

  useEffect(() => {
    loadVideoDevices();
    return () => stopWebcam();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!aiMatching || !webcamActive || !targetCaseCode) return;

    matchingLoopRef.current = true;
    setLiveError('');

    const runOnce = async () => {
      if (!matchingLoopRef.current || inFlightRef.current) return;
      const video = webcamVideoRef.current;
      const overlay = overlayCanvasRef.current;
      if (!video || !overlay || video.videoWidth === 0 || video.videoHeight === 0) return;

      const scale = video.videoWidth > 640 ? 640 / video.videoWidth : 1;
      const cw = Math.round(video.videoWidth * scale);
      const ch = Math.round(video.videoHeight * scale);

      if (!captureCanvasRef.current) {
        captureCanvasRef.current = document.createElement('canvas');
      }
      const capCanvas = captureCanvasRef.current;
      capCanvas.width = cw;
      capCanvas.height = ch;
      const capCtx = capCanvas.getContext('2d');
      if (!capCtx) return;
      capCtx.drawImage(video, 0, 0, cw, ch);

      const blob: Blob | null = await new Promise((resolve) =>
        capCanvas.toBlob(resolve, 'image/jpeg', 0.82)
      );
      if (!blob || !matchingLoopRef.current) return;

      inFlightRef.current = true;
      try {
        const fd = new FormData();
        fd.append('file', blob, 'live_frame.jpg');
        fd.append('case_code', targetCaseCode);
        fd.append('camera_code', targetCamCode);

        const res = await fetch(`${api.baseUrl}/api/cctv/live/detect-frame`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${getToken() ?? ''}` },
          body: fd,
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err?.detail ?? `Live matching failed (${res.status})`);
        }
        const data = await res.json();
        setLastLatency(data.latencyMs);
        setWatchlistCount(data.watchlistCount ?? 0);

        overlay.width = video.videoWidth;
        overlay.height = video.videoHeight;
        const ctx = overlay.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, overlay.width, overlay.height);
          const sx = overlay.width / data.frameWidth;
          const sy = overlay.height / data.frameHeight;
          const matches: LiveMatchBox[] = data.matches ?? [];
          for (const m of matches) {
            const x = m.x * sx;
            const y = m.y * sy;
            const w = m.w * sx;
            const h = m.h * sy;
            ctx.strokeStyle = '#00DC3C';
            ctx.lineWidth = 4;
            ctx.strokeRect(x, y, w, h);

            const label = `${m.personName} (${m.caseCode}) • ${Math.round(m.similarityPct)}%`;
            ctx.font = 'bold 13px Inter, sans-serif';
            const tw = ctx.measureText(label).width;
            const ly = Math.max(24, y - 6);
            ctx.fillStyle = '#00DC3C';
            ctx.fillRect(x, ly - 18, tw + 12, 22);
            ctx.fillStyle = '#000000';
            ctx.fillText(label, x + 6, ly - 2);
          }

          if (matches.length > 0) {
            setLiveStatus(`MATCHED: ${matches.map((m) => m.personName).join(', ')}`);
          } else {
            setLiveStatus(`Scanning against ${data.watchlistCount ?? 0} profile(s) — no match`);
          }
        }

        if (data.alertCreated && data.alertCode) {
          setMatchAlertBanner(`Saved real alert(s): ${data.alertCode} (with Sighting & Face Crop Evidence).`);
          refreshAll().catch(() => {});
        }
      } catch (err) {
        setLiveError(err instanceof Error ? err.message : 'Live frame analysis error.');
        stopAiMatching();
      } finally {
        inFlightRef.current = false;
      }
    };

    const timer = setInterval(runOnce, 350);
    return () => {
      clearInterval(timer);
      matchingLoopRef.current = false;
    };
  }, [aiMatching, webcamActive, targetCaseCode, targetCamCode, refreshAll]);

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setNotice({ tone: 'warning', title: 'GPS Unavailable', desc: 'Your browser does not support geolocation. Click directly on the map instead.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCamLat(Number(pos.coords.latitude.toFixed(6)));
        setCamLng(Number(pos.coords.longitude.toFixed(6)));
      },
      () => {
        setNotice({ tone: 'warning', title: 'Location Denied', desc: 'Allow location access or click directly on the map to place the camera pin.' });
      }
    );
  };

  const handleDeviceChange = async (newDeviceId: string) => {
    setSelectedDeviceId(newDeviceId);
    if (webcamActive) {
      await startWebcam(newDeviceId);
    }
  };

  const handleAddCamera = (e: React.FormEvent) => {
    e.preventDefault();
    if (!camCode.trim() || !camName.trim() || !camLocation.trim()) return;
    addCamera({
      cameraCode: camCode.trim().toUpperCase(),
      name: camName.trim(),
      location: camLocation.trim(),
      zone: camZone.trim() || 'Unassigned Zone',
      lat: camLat,
      lng: camLng,
      streamType,
      status: streamType === 'webcam' && webcamActive ? 'online' : 'offline',
      resolution: '1920x1080',
      fps: 0,
      lastProcessedAt: null,
      detectionStatus: 'idle',
    });
    setNotice({
      tone: 'verified',
      title: 'Camera Registered',
      desc: `Saved ${camCode.trim().toUpperCase()} at coordinates (${camLat}, ${camLng}). It now appears on Geographical Intelligence.`,
    });
    setCamCode('');
    setCamName('');
    setCamLocation('');
    setCamZone('');
    setRtspUrl('');
    setShowAddForm(false);
  };

  const handleDeleteCamera = async (cam: CctvCamera) => {
    const confirmed = window.confirm(
      `Delete camera "${cam.cameraCode} — ${cam.name}"? Historical recordings and case evidence linked to it will be preserved.`
    );
    if (!confirmed) return;

    setDeletingId(cam.id);
    setNotice(null);
    try {
      const token = getToken() ?? '';
      const res = await fetch(`${api.baseUrl}/api/cctv/live/cameras/${encodeURIComponent(cam.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.detail ?? 'Failed to delete camera.');
      }
      setNotice({
        tone: 'verified',
        title: 'Camera Deleted',
        desc: `Removed "${cam.cameraCode} — ${cam.name}". Logged in audit trail.`,
      });
      await refreshAll();
    } catch (err) {
      setNotice({
        tone: 'critical',
        title: 'Delete Failed',
        desc: err instanceof Error ? err.message : 'Unable to delete camera.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Live CCTV Monitoring"
        subtitle="Multi-person real-time YuNet + SFace matching with GREEN square boxes labeled by Name & Case ID."
        actions={
          <>
            {devices.length > 0 && (
              <select
                value={selectedDeviceId}
                onChange={(e) => handleDeviceChange(e.target.value)}
                className="h-8 px-2.5 rounded border border-slate-300 bg-white text-xs text-slate-800 max-w-[220px]"
              >
                {devices.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Camera ${i + 1}`}
                  </option>
                ))}
              </select>
            )}
            {webcamActive ? (
              <Button variant="danger" size="sm" onClick={stopWebcam}>
                <VideoOff className="w-3.5 h-3.5" /> Stop Live Camera
              </Button>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => startWebcam()}>
                <Video className="w-3.5 h-3.5" /> Start Live Camera
              </Button>
            )}
            <Button variant="primary" size="sm" onClick={() => setShowAddForm((s) => !s)}>
              <Plus className="w-3.5 h-3.5" /> Register Camera
            </Button>
          </>
        }
      />

      {notice && <NoticeBanner tone={notice.tone} title={notice.title} description={notice.desc} className="mb-4" />}
      {webcamError && <NoticeBanner tone="critical" title="Camera Error" description={webcamError} className="mb-4" />}
      {liveError && <NoticeBanner tone="critical" title="Live AI Matching Error" description={liveError} className="mb-4" />}
      {matchAlertBanner && <NoticeBanner tone="verified" title="Alert Recorded" description={matchAlertBanner} className="mb-4" />}

      {webcamActive && (
        <Panel
          title={`Live Feed — ${activeDeviceLabel}`}
          subtitle={`${liveStatus}${lastLatency !== null ? ` • ${lastLatency} ms/frame` : ''}`}
          right={
            <div className="flex items-center gap-2">
              {aiMatching && <Badge tone="verified">WATCHLIST: {watchlistCount}</Badge>}
              <Badge tone="verified">LIVE</Badge>
            </div>
          }
          className="mb-5"
        >
          <div className="flex flex-wrap items-center gap-3 pb-3 mb-3 border-b border-slate-200 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-slate-600">Scan Mode:</span>
              <select
                value={targetCaseCode}
                onChange={(e) => setTargetCaseCode(e.target.value)}
                disabled={aiMatching}
                className="h-8 px-2.5 rounded border border-slate-300 bg-white font-mono"
              >
                <option value="ALL">ALL Active Cases (Multi-Person)</option>
                {cases.map((c) => (
                  <option key={c.id} value={c.caseCode}>
                    {c.caseCode} — {c.missingPersonName}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-medium text-slate-600">Camera Tag:</span>
              <select
                value={targetCamCode}
                onChange={(e) => setTargetCamCode(e.target.value)}
                disabled={aiMatching}
                className="h-8 px-2.5 rounded border border-slate-300 bg-white font-mono"
              >
                <option value="">Unassigned Webcam</option>
                {cameras.map((cam) => (
                  <option key={cam.id} value={cam.cameraCode}>
                    {cam.cameraCode} — {cam.name}
                  </option>
                ))}
              </select>
            </div>

            {aiMatching ? (
              <Button variant="danger" size="sm" onClick={stopAiMatching}>
                <Square className="w-3.5 h-3.5" /> Stop AI Matching
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                disabled={cases.length === 0}
                onClick={() => {
                  setLiveError('');
                  setMatchAlertBanner('');
                  setAiMatching(true);
                }}
              >
                <ScanFace className="w-3.5 h-3.5" /> Start Live AI Matching
              </Button>
            )}
          </div>

          <div className="relative inline-block max-w-full bg-black rounded overflow-hidden border border-slate-300">
            <video ref={webcamVideoRef} autoPlay playsInline muted className="block max-w-full max-h-[520px] w-auto h-auto" />
            <canvas ref={overlayCanvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Simultaneously compares detected faces against every active profile with a reference photo (30-second cooldown per case). Draws a <strong>GREEN square box ONLY</strong> for matched persons.
          </p>
        </Panel>
      )}

      {showAddForm && (
        <Panel title="Register Authorised Camera Endpoint" subtitle="Click on the map below (or use GPS) to pin the camera's exact real coordinates" className="mb-5">
          <form onSubmit={handleAddCamera} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Camera ID *</label>
                <input className="w-full h-9 px-3 rounded border border-slate-300 text-xs font-mono" placeholder="CAM-MOB-01" value={camCode} onChange={(e) => setCamCode(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Camera Name *</label>
                <input className="w-full h-9 px-3 rounded border border-slate-300 text-xs" placeholder="iVCam Mobile" value={camName} onChange={(e) => setCamName(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Location Name *</label>
                <input className="w-full h-9 px-3 rounded border border-slate-300 text-xs" placeholder="e.g. Main Gate" value={camLocation} onChange={(e) => setCamLocation(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Zone / Corridor</label>
                <input className="w-full h-9 px-3 rounded border border-slate-300 text-xs" placeholder="Optional" value={camZone} onChange={(e) => setCamZone(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Stream Type</label>
                <select className="w-full h-9 px-2.5 rounded border border-slate-300 text-xs" value={streamType} onChange={(e) => setStreamType(e.target.value as CctvCamera['streamType'])}>
                  <option value="webcam">Local Webcam / iVCam</option>
                  <option value="rtsp">Authorised RTSP</option>
                  <option value="simulated_dev">Simulated Dev Endpoint</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">RTSP Stream URL (optional)</label>
                <input className="w-full h-9 px-3 rounded border border-slate-300 text-xs font-mono" placeholder="rtsp://authorised-host:554/stream" value={rtspUrl} onChange={(e) => setRtspUrl(e.target.value)} disabled={streamType !== 'rtsp'} />
              </div>
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="flex items-center gap-1.5">
                    <span className="font-medium text-slate-600">Latitude:</span>
                    <input type="number" step="0.000001" value={camLat} onChange={(e) => setCamLat(Number(e.target.value))} className="w-32 h-8 px-2 rounded border border-slate-300 font-mono text-xs" />
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span className="font-medium text-slate-600">Longitude:</span>
                    <input type="number" step="0.000001" value={camLng} onChange={(e) => setCamLng(Number(e.target.value))} className="w-32 h-8 px-2 rounded border border-slate-300 font-mono text-xs" />
                  </label>
                </div>
                <Button variant="secondary" size="sm" type="button" onClick={handleUseMyLocation}>
                  <Crosshair className="w-3.5 h-3.5" /> Use My Location
                </Button>
              </div>
              <CameraLocationPicker lat={camLat} lng={camLng} onChange={(nLat, nLng) => { setCamLat(nLat); setCamLng(nLng); }} />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" size="sm" type="button" onClick={() => setShowAddForm(false)}>Cancel</Button>
              <Button variant="primary" size="sm" type="submit">Add Camera</Button>
            </div>
          </form>
        </Panel>
      )}

      {cameras.length === 0 ? (
        <EmptyState title="No cameras registered" description="Register a camera above or click Start Live Camera to view your webcam / iVCam stream." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {cameras.map((cam) => {
            const isLiveWebcamCard = cam.streamType === 'webcam' && webcamActive;
            return (
              <div key={cam.id} className="bg-white border border-slate-200 rounded-md overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <div className="relative h-48 bg-[#0B1220] flex flex-col items-center justify-center text-center px-4">
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded bg-black/70 border border-slate-700 font-mono text-[10px] text-white">{cam.cameraCode}</span>
                    <Badge tone={isLiveWebcamCard ? 'verified' : statusTone(cam.status)}>
                      {isLiveWebcamCard ? 'LIVE ACTIVE' : cam.status.toUpperCase()}
                    </Badge>
                  </div>
                  <div className="absolute top-2.5 right-2.5">
                    <span className="px-2 py-0.5 rounded bg-slate-900/90 border border-slate-700 font-mono text-[10px] text-slate-300 uppercase">
                      {cam.streamType.replace('_', ' ')}
                    </span>
                  </div>
                  {isLiveWebcamCard ? (
                    <>
                      <Video className="w-7 h-7 text-emerald-400 mb-2" />
                      <div className="text-xs font-medium text-emerald-300">Streaming in Live Feed Panel Above</div>
                      <div className="text-[11px] font-mono text-slate-400 mt-1">{activeDeviceLabel}</div>
                    </>
                  ) : cam.status === 'offline' ? (
                    <>
                      <WifiOff className="w-7 h-7 text-red-400 mb-2" />
                      <div className="text-xs font-medium text-slate-200">
                        {cam.streamType === 'webcam' ? 'Click "Start Live Camera" Above' : 'Stream Offline'}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {cam.streamType === 'webcam' ? 'Local webcam / iVCam is not active yet.' : 'No frames received from endpoint.'}
                      </div>
                    </>
                  ) : (
                    <>
                      <Radio className={`w-7 h-7 mb-2 ${cam.status === 'online' ? 'text-emerald-400' : 'text-amber-400'}`} />
                      <div className="text-xs font-medium text-slate-200">
                        {cam.streamType === 'simulated_dev' ? 'SIMULATED DEV ENDPOINT — NOT LIVE CCTV' : 'Awaiting Backend RTSP Bridge'}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 mt-1">{cam.resolution} • {cam.fps} fps</div>
                    </>
                  )}
                </div>

                <div className="p-3.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-slate-900 flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{cam.name}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">{cam.location}</div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">Coords: {cam.lat.toFixed(4)}, {cam.lng.toFixed(4)}</div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">Last processed: {formatDateTime(cam.lastProcessedAt)}</div>
                  </div>
                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <Badge tone={isLiveWebcamCard ? 'verified' : statusTone(cam.detectionStatus)}>
                      {isLiveWebcamCard ? 'active' : cam.detectionStatus}
                    </Badge>
                    <Button variant="danger" size="sm" disabled={deletingId === cam.id} onClick={() => handleDeleteCamera(cam)}>
                      <Trash2 className="w-3 h-3" /> {deletingId === cam.id ? 'Deleting...' : 'Delete'}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};