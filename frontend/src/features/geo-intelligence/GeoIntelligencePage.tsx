import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Link } from 'react-router-dom';
import { Camera, MapPin } from 'lucide-react';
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

export const GeoIntelligencePage: React.FC = () => {
  const { cameras, sightings, cases, activeCaseCode } = useApp();
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [caseFilter, setCaseFilter] = useState<string>(activeCaseCode);
  const [locationQuery, setLocationQuery] = useState('');
  const [showCameras, setShowCameras] = useState(true);
  const [showSightings, setShowSightings] = useState(true);

  useEffect(() => {
    setCaseFilter(activeCaseCode);
  }, [activeCaseCode]);

  const filteredSightings = useMemo(() => {
    const q = locationQuery.trim().toLowerCase();
    return sightings
      .filter((s) => (caseFilter === 'ALL' ? true : s.caseCode === caseFilter))
      .filter((s) =>
        q
          ? s.location.toLowerCase().includes(q) ||
            s.cameraCode.toLowerCase().includes(q) ||
            s.sightingCode.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => new Date(a.observedAt).getTime() - new Date(b.observedAt).getTime());
  }, [sightings, caseFilter, locationQuery]);

  const filteredCameras = useMemo(() => {
    const q = locationQuery.trim().toLowerCase();
    return cameras.filter((c) =>
      q
        ? c.location.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.cameraCode.toLowerCase().includes(q)
        : true
    );
  }, [cameras, locationQuery]);

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;

    const map = L.map(mapElRef.current, {
      center: [20.5937, 78.9629],
      zoom: 5,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    group.clearLayers();
    const bounds: L.LatLngExpression[] = [];

    if (showCameras) {
      filteredCameras.forEach((cam) => {
        const color =
          cam.status === 'online' ? '#059669' : cam.status === 'degraded' ? '#D97706' : '#DC2626';
        L.circleMarker([cam.lat, cam.lng], {
          radius: 7,
          fillColor: color,
          color: '#0B1220',
          weight: 2,
          opacity: 1,
          fillOpacity: 0.9,
        })
          .bindPopup(
            `<div style="font-family:Inter,sans-serif;font-size:12px;line-height:1.45;min-width:190px">
              <div style="font-weight:600;color:#0F172A">${cam.cameraCode} — ${cam.name}</div>
              <div style="color:#475569">${cam.location}</div>
              <div style="margin-top:4px;font-family:monospace;font-size:11px">Status: <b>${cam.status.toUpperCase()}</b></div>
            </div>`
          )
          .addTo(group);
        bounds.push([cam.lat, cam.lng]);
      });
    }

    if (showSightings) {
      filteredSightings.forEach((s) => {
        L.circleMarker([s.lat, s.lng], {
          radius: 12,
          fillColor: '#2563EB',
          color: '#1D4ED8',
          weight: 2,
          opacity: 0.95,
          fillOpacity: 0.25,
        })
          .bindPopup(
            `<div style="font-family:Inter,sans-serif;font-size:12px;line-height:1.45;min-width:210px">
              <div style="font-weight:600;color:#1D4ED8">${s.sightingCode}</div>
              <div style="font-family:monospace;font-size:11px">Case: <b>${s.caseCode}</b> • ${s.cameraCode}</div>
              <div style="color:#334155;margin-top:2px">${s.location}</div>
              <div style="font-family:monospace;font-size:11px;margin-top:2px">${formatDateTime(s.observedAt)}</div>
              <div style="margin-top:4px;font-size:11px;color:#475569">
                Match: <b>${s.matchCode}</b> (${s.similarityScore}%) • Evidence: <b>${s.evidenceCode}</b>
              </div>
            </div>`
          )
          .addTo(group);
        bounds.push([s.lat, s.lng]);
      });
    }

    if (bounds.length > 0) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [48, 48], maxZoom: 14 });
    }
  }, [filteredCameras, filteredSightings, showCameras, showSightings]);

  return (
    <div>
      <PageHeader
        title="Sighting Map"
        subtitle="Camera locations and chronological observation leads."
        actions={
          <Link to="/evidence">
            <Button variant="secondary" size="sm">View Evidence</Button>
          </Link>
        }
      />

      <Panel className="mb-4" bodyClassName="p-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <select
            value={caseFilter}
            onChange={(e) => setCaseFilter(e.target.value)}
            className="h-8 px-2.5 rounded border border-slate-300 bg-white font-mono"
          >
            <option value="ALL">All Cases</option>
            {cases.map((c) => (
              <option key={c.id} value={c.caseCode}>{c.caseCode} — {c.missingPersonName}</option>
            ))}
          </select>

          <input
            type="text"
            value={locationQuery}
            onChange={(e) => setLocationQuery(e.target.value)}
            placeholder="Filter location, camera, or sighting ID..."
            className="h-8 px-3 rounded border border-slate-300 flex-1 min-w-[200px]"
          />

          <label className="flex items-center gap-1.5 text-slate-700 cursor-pointer">
            <input type="checkbox" checked={showCameras} onChange={(e) => setShowCameras(e.target.checked)} />
            <Camera className="w-3.5 h-3.5 text-emerald-600" /> Cameras ({filteredCameras.length})
          </label>

          <label className="flex items-center gap-1.5 text-slate-700 cursor-pointer">
            <input type="checkbox" checked={showSightings} onChange={(e) => setShowSightings(e.target.checked)} />
            <MapPin className="w-3.5 h-3.5 text-[#2563EB]" /> Sightings ({filteredSightings.length})
          </label>
        </div>
      </Panel>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Panel className="xl:col-span-2" bodyClassName="p-0">
          <div ref={mapElRef} className="w-full h-[500px] rounded-t-md" />
          <div className="px-4 py-2 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-600 border border-[#0B1220]" /> Online</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-600 border border-[#0B1220]" /> Degraded</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-red-600 border border-[#0B1220]" /> Offline</span>
              <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-blue-600/30 border-2 border-blue-600" /> Sighting Lead</span>
            </div>
            <span className="text-slate-400">Markers represent discrete observations</span>
          </div>
        </Panel>

        <Panel title="Timeline" bodyClassName="p-0">
          {filteredSightings.length === 0 ? (
            <div className="p-4">
              <EmptyState title="No sightings" description="Observations appear here once matches are recorded." />
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
              {filteredSightings.map((s) => (
                <button
                  key={s.id}
                  onClick={() => mapRef.current?.setView([s.lat, s.lng], 15, { animate: true })}
                  className="w-full text-left px-4 py-3 hover:bg-slate-50 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900">{s.sightingCode}</span>
                    <Badge tone={statusTone(s.verificationStatus)}>{s.verificationStatus}</Badge>
                  </div>
                  <div className="text-[11px] font-mono text-[#2563EB] mt-0.5">{s.caseCode} • {s.cameraCode}</div>
                  <div className="text-xs text-slate-700 mt-1">{s.location}</div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1">{formatDateTime(s.observedAt)}</div>
                </button>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
};