import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_OFFICER } from '../data/demoData';
import { api, getToken, setToken } from '../services/api';
import type {
  CaseStatus,
  CctvCamera,
  EnvironmentMode,
  EvidenceItem,
  InvestigationAlert,
  InvestigationCase,
  InvestigationLog,
  MissingPersonRecord,
  NotificationItem,
  OfficerProfile,
  PotentialMatch,
  Sighting,
  VideoRecord,
} from '../types/domain';

interface AppContextValue {
  isAuthenticated: boolean;
  officer: OfficerProfile;
  login: (badgeOrEmail: string, password: string) => Promise<void>;
  logout: () => void;
  updateOfficerProfile: (patch: Partial<Pick<OfficerProfile, 'fullName' | 'email' | 'phone' | 'unit'>>) => void;

  environmentMode: EnvironmentMode;
  setEnvironmentMode: (mode: EnvironmentMode) => void;

  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  activeCaseCode: string;
  setActiveCaseCode: (code: string) => void;

  missingPersons: MissingPersonRecord[];
  cases: InvestigationCase[];
  cameras: CctvCamera[];
  videos: VideoRecord[];
  matches: PotentialMatch[];
  sightings: Sighting[];
  alerts: InvestigationAlert[];
  evidence: EvidenceItem[];
  logs: InvestigationLog[];
  notifications: NotificationItem[];

  refreshAll: () => Promise<void>;
  registerMissingPerson: (record: Omit<MissingPersonRecord, 'id' | 'environmentMode' | 'createdAt'>) => string;
  updateCaseStatus: (caseCode: string, status: CaseStatus) => void;
  reviewAlert: (alertId: string, status: InvestigationAlert['status'], notes?: string) => void;
  addCamera: (cam: Omit<CctvCamera, 'id' | 'environmentMode'>) => void;
  addVideoRecord: (vid: Omit<VideoRecord, 'id' | 'environmentMode'>) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  logAction: (action: string, entityType: string, entityCode: string, details: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function mapOfficer(raw: Record<string, unknown>): OfficerProfile {
  return {
    id: String(raw.id ?? ''),
    badgeNumber: String(raw.badgeNumber ?? ''),
    fullName: String(raw.fullName ?? 'Investigation Officer'),
    email: String(raw.email ?? ''),
    designation: 'Investigation Officer',
    unit: String(raw.unit ?? ''),
    phone: String(raw.phone ?? ''),
    lastLoginAt: String(raw.lastLoginAt ?? ''),
    sessionActiveSince: String(raw.lastLoginAt ?? new Date().toISOString()),
  };
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(Boolean(getToken()));
  const [officer, setOfficer] = useState<OfficerProfile>(DEFAULT_OFFICER);
  const [environmentMode, setEnvironmentModeState] = useState<EnvironmentMode>('operational');
  const [globalSearch, setGlobalSearch] = useState('');
  const [activeCaseCode, setActiveCaseCode] = useState('ALL');

  const [missingPersons, setMissingPersons] = useState<MissingPersonRecord[]>([]);
  const [cases, setCases] = useState<InvestigationCase[]>([]);
  const [cameras, setCameras] = useState<CctvCamera[]>([]);
  const [videos, setVideos] = useState<VideoRecord[]>([]);
  const [matches, setMatches] = useState<PotentialMatch[]>([]);
  const [sightings, setSightings] = useState<Sighting[]>([]);
  const [alerts, setAlerts] = useState<InvestigationAlert[]>([]);
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [logs, setLogs] = useState<InvestigationLog[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const refreshAll = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    const [meRes, mpRes, caseRes, camRes, vidRes, matchRes, sgtRes, altRes, evdRes, logRes] = await Promise.all([
      api.me(),
      api.listMissingPersons(),
      api.listCases(),
      api.listCameras(),
      api.listVideos(),
      api.listMatches(),
      api.listSightings(),
      api.listAlerts(),
      api.listEvidence(),
      api.listLogs(),
    ]);

    setOfficer(mapOfficer(meRes.officer));
    setMissingPersons(
      mpRes.items.map((m) => ({
        id: String(m.id),
        environmentMode: (m.environmentMode as EnvironmentMode) ?? 'operational',
        registrationSource: (m.registrationSource as 'pdf' | 'manual') ?? 'manual',
        verificationStatus: (m.verificationStatus as 'pending_review' | 'verified') ?? 'verified',
        fullName: String(m.fullName ?? ''),
        age: Number(m.age ?? 0),
        gender: (m.gender as MissingPersonRecord['gender']) ?? 'Unknown',
        dateOfBirth: String(m.dateOfBirth ?? ''),
        heightCm: 0,
        weightKg: 0,
        bloodGroup: '',
        languages: [],
        complexion: '',
        hairColor: '',
        hairStyle: '',
        eyeColor: '',
        identifyingMarks: '',
        scars: '',
        tattoos: '',
        additionalCharacteristics: '',
        lastSeenDate: String(m.lastSeenDate ?? ''),
        lastSeenTime: String(m.lastSeenTime ?? ''),
        lastSeenLocation: String(m.lastSeenLocation ?? ''),
        district: String(m.district ?? ''),
        state: String(m.state ?? ''),
        clothing: '',
        accompaniedBy: '',
        photos: [],
        reportingPerson: { fullName: '', relationship: '', contactNumber: '', address: '' },
        circumstances: '',
        possibleLocations: [],
        policeComplaintStatus: 'pending',
        policeStation: '',
        firNumber: String(m.firNumber ?? 'PENDING'),
        createdAt: String(m.createdAt ?? ''),
      }))
    );
    setCases(caseRes.items as unknown as InvestigationCase[]);
    setCameras(camRes.items as unknown as CctvCamera[]);
    setVideos(vidRes.items as unknown as VideoRecord[]);
    setMatches(
      matchRes.items.map((m) => ({
        ...(m as unknown as PotentialMatch),
        referencePhotoUrl: `${api.baseUrl}/api/matching/${String(m.id)}/image/reference?token=${encodeURIComponent(token)}`,
        candidatePhotoUrl: `${api.baseUrl}/api/matching/${String(m.id)}/image/candidate?token=${encodeURIComponent(token)}`,
      }))
    );
    setSightings(sgtRes.items as unknown as Sighting[]);
    setAlerts(altRes.items as unknown as InvestigationAlert[]);
    setEvidence(evdRes.items as unknown as EvidenceItem[]);
    setLogs(logRes.items as unknown as InvestigationLog[]);
  }, []);

  useEffect(() => {
    if (!getToken()) return;
    refreshAll().catch(() => {
      setToken(null);
      setIsAuthenticated(false);
    });

    const ws = new WebSocket(api.wsUrl);
    ws.onmessage = () => {
      refreshAll().catch(() => {});
    };
    return () => ws.close();
  }, [isAuthenticated, refreshAll]);

  const login = async (badgeOrEmail: string, password: string) => {
    const res = await api.login(badgeOrEmail, password);
    setToken(res.accessToken);
    setOfficer(mapOfficer(res.officer));
    setIsAuthenticated(true);
    await refreshAll();
  };

  const logout = () => {
    api.logout().catch(() => {});
    setToken(null);
    setIsAuthenticated(false);
    setMissingPersons([]);
    setCases([]);
    setCameras([]);
    setVideos([]);
    setMatches([]);
    setSightings([]);
    setAlerts([]);
    setEvidence([]);
    setLogs([]);
  };

  const updateOfficerProfile: AppContextValue['updateOfficerProfile'] = (patch) => {
    const next = { ...officer, ...patch };
    setOfficer(next);
    api
      .updateMe({
        full_name: next.fullName,
        email: next.email,
        phone: next.phone,
        unit: next.unit,
      })
      .then(() => refreshAll())
      .catch(() => {});
  };

  const setEnvironmentMode = (mode: EnvironmentMode) => {
    setEnvironmentModeState(mode);
    setActiveCaseCode('ALL');
  };

  const logAction = (action: string, entityType: string, entityCode: string, details: string) => {
    setLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        timestamp: new Date().toISOString(),
        actor: `${officer.fullName} (${officer.badgeNumber})`,
        action,
        entityType,
        entityCode,
        details,
      },
      ...prev,
    ]);
  };

  const registerMissingPerson: AppContextValue['registerMissingPerson'] = (record) => {
    const tempCode = `MP-${new Date().getFullYear()}-SYNC`;
    api
      .createMissingPerson({
        registration_source: record.registrationSource,
        verification_status: record.verificationStatus,
        human_verified: record.verificationStatus === 'verified',
        full_name: record.fullName,
        age: record.age,
        gender: record.gender,
        date_of_birth: record.dateOfBirth,
        height_cm: record.heightCm,
        weight_kg: record.weightKg,
        blood_group: record.bloodGroup,
        languages: record.languages,
        complexion: record.complexion,
        hair_color: record.hairColor,
        hair_style: record.hairStyle,
        eye_color: record.eyeColor,
        identifying_marks: record.identifyingMarks,
        scars: record.scars,
        tattoos: record.tattoos,
        additional_characteristics: record.additionalCharacteristics,
        last_seen_date: record.lastSeenDate,
        last_seen_time: record.lastSeenTime,
        last_seen_location: record.lastSeenLocation,
        district: record.district,
        state: record.state,
        clothing: record.clothing,
        accompanied_by: record.accompaniedBy,
        reporting_name: record.reportingPerson.fullName,
        reporting_relationship: record.reportingPerson.relationship,
        reporting_phone: record.reportingPerson.contactNumber,
        reporting_alt_phone: record.reportingPerson.alternativeNumber ?? '',
        reporting_email: record.reportingPerson.email ?? '',
        reporting_address: record.reportingPerson.address,
        circumstances: record.circumstances,
        possible_locations: record.possibleLocations,
        police_complaint_status: record.policeComplaintStatus,
        police_station: record.policeStation,
        fir_number: record.firNumber || 'PENDING',
      })
      .then(() => refreshAll())
      .catch(() => {});
    return tempCode;
  };

  const updateCaseStatus = (caseCode: string, status: CaseStatus) => {
    setCases((prev) => prev.map((c) => (c.caseCode === caseCode ? { ...c, status } : c)));
    api.updateCaseStatus(caseCode, status).then(() => refreshAll()).catch(() => {});
  };

  const reviewAlert: AppContextValue['reviewAlert'] = (alertId, status, notes) => {
    api.reviewAlert(alertId, status, notes ?? '').then(() => refreshAll()).catch(() => {});
  };

  const addCamera: AppContextValue['addCamera'] = (cam) => {
    api
      .createCamera({
        camera_code: cam.cameraCode,
        name: cam.name,
        location: cam.location,
        zone: cam.zone,
        lat: cam.lat,
        lng: cam.lng,
        stream_type: cam.streamType,
      })
      .then(() => refreshAll())
      .catch(() => {});
  };

  const addVideoRecord: AppContextValue['addVideoRecord'] = (vid) => {
    setVideos((prev) => [{ ...vid, id: `vid-${Date.now()}`, environmentMode }, ...prev]);
  };

  const markNotificationRead = (id: string) =>
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));

  const markAllNotificationsRead = () =>
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));

  const value = useMemo<AppContextValue>(
    () => ({
      isAuthenticated,
      officer,
      login,
      logout,
      updateOfficerProfile,
      environmentMode,
      setEnvironmentMode,
      globalSearch,
      setGlobalSearch,
      activeCaseCode,
      setActiveCaseCode,
      missingPersons,
      cases,
      cameras,
      videos,
      matches,
      sightings,
      alerts,
      evidence,
      logs,
      notifications,
      refreshAll,
      registerMissingPerson,
      updateCaseStatus,
      reviewAlert,
      addCamera,
      addVideoRecord,
      markNotificationRead,
      markAllNotificationsRead,
      logAction,
    }),
    [
      isAuthenticated,
      officer,
      environmentMode,
      globalSearch,
      activeCaseCode,
      missingPersons,
      cases,
      cameras,
      videos,
      matches,
      sightings,
      alerts,
      evidence,
      logs,
      notifications,
      refreshAll,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}