import type {
  CctvCamera,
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

export const DEFAULT_OFFICER: OfficerProfile = {
  id: 'off-001',
  badgeNumber: 'OFFICER',
  fullName: 'Investigation Officer',
  email: '',
  designation: 'Investigation Officer',
  unit: '',
  phone: '',
  lastLoginAt: '',
  sessionActiveSince: '',
};

export const INITIAL_MISSING_PERSONS: MissingPersonRecord[] = [];
export const INITIAL_CASES: InvestigationCase[] = [];
export const INITIAL_CAMERAS: CctvCamera[] = [];
export const INITIAL_VIDEOS: VideoRecord[] = [];
export const INITIAL_MATCHES: PotentialMatch[] = [];
export const INITIAL_SIGHTINGS: Sighting[] = [];
export const INITIAL_ALERTS: InvestigationAlert[] = [];
export const INITIAL_EVIDENCE: EvidenceItem[] = [];
export const INITIAL_LOGS: InvestigationLog[] = [];
export const INITIAL_NOTIFICATIONS: NotificationItem[] = [];