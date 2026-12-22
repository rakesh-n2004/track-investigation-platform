export type EnvironmentMode = 'demo' | 'operational';

export interface OfficerProfile {
  id: string;
  badgeNumber: string;
  fullName: string;
  email: string;
  designation: 'Investigation Officer';
  unit: string;
  phone: string;
  lastLoginAt: string;
  sessionActiveSince: string;
}

export type CaseStatus =
  | 'open'
  | 'under_investigation'
  | 'pending_review'
  | 'escalated'
  | 'resolved'
  | 'closed';

export type PriorityLevel = 'critical' | 'high' | 'medium' | 'low';

export interface MissingPersonPhoto {
  id: string;
  category: 'recent' | 'older' | 'full_body' | 'identification';
  url: string;
  capturedDate?: string;
  notes?: string;
}

export interface MissingPersonRecord {
  id: string;
  environmentMode: EnvironmentMode;
  registrationSource: 'pdf' | 'manual';
  verificationStatus: 'pending_review' | 'verified';
  // Section A: Personal Details
  fullName: string;
  age: number;
  gender: 'Male' | 'Female' | 'Other' | 'Unknown';
  dateOfBirth: string;
  heightCm: number;
  weightKg: number;
  bloodGroup: string;
  languages: string[];
  // Section B: Physical Identification
  complexion: string;
  hairColor: string;
  hairStyle: string;
  eyeColor: string;
  identifyingMarks: string;
  scars: string;
  tattoos: string;
  additionalCharacteristics: string;
  // Section C: Last-Seen Information
  lastSeenDate: string;
  lastSeenTime: string;
  lastSeenLocation: string;
  district: string;
  state: string;
  clothing: string;
  accompaniedBy: string;
  // Section D: Photographs
  photos: MissingPersonPhoto[];
  // Section E: Reporting Person
  reportingPerson: {
    fullName: string;
    relationship: string;
    contactNumber: string;
    alternativeNumber?: string;
    email?: string;
    address: string;
  };
  // Section F: Additional Information
  circumstances: string;
  possibleLocations: string[];
  policeComplaintStatus: 'filed' | 'pending' | 'not_filed';
  policeStation: string;
  firNumber: string;
  createdAt: string;
}

export interface InvestigationCase {
  id: string;
  caseCode: string;
  environmentMode: EnvironmentMode;
  missingPersonId: string;
  missingPersonName: string;
  age: number;
  lastSeenLocation: string;
  district: string;
  lastSeenDate: string;
  status: CaseStatus;
  priority: PriorityLevel;
  assignedOfficer: string;
  sightingsCount: number;
  unreviewedAlertsCount: number;
  videosCount: number;
  updatedAt: string;
}

export interface CctvCamera {
  id: string;
  cameraCode: string;
  environmentMode: EnvironmentMode;
  name: string;
  location: string;
  zone: string;
  lat: number;
  lng: number;
  streamType: 'rtsp' | 'webcam' | 'simulated_dev';
  status: 'online' | 'degraded' | 'offline';
  resolution: string;
  fps: number;
  lastProcessedAt: string | null;
  detectionStatus: 'active' | 'idle' | 'paused' | 'offline';
}

export type VideoProcessingStage =
  | 'queued'
  | 'validating'
  | 'extracting_frames'
  | 'detecting_persons'
  | 'detecting_faces'
  | 'extracting_features'
  | 'matching'
  | 'completed'
  | 'failed';

export interface VideoRecord {
  id: string;
  environmentMode: EnvironmentMode;
  caseCode: string;
  cameraCode: string;
  cameraLocation: string;
  filename: string;
  durationSec: number;
  resolution: string;
  fps: number;
  fileSizeMb: number;
  recordedAt: string;
  uploadedAt: string;
  stage: VideoProcessingStage;
  progressPercent: number;
  framesExtracted: number;
  personsDetected: number;
  facesDetected: number;
  candidateCount: number;
  sha256: string;
}

export interface MatchingFactorBreakdown {
  facialSimilarityPercent: number | null;
  ageCompatibility: 'compatible' | 'possible' | 'unlikely' | 'insufficient_data';
  clothingMatch: 'strong' | 'partial' | 'no_match' | 'unknown';
  locationRelevance: 'high' | 'moderate' | 'low';
  timeCompatibility: 'compatible' | 'borderline' | 'incompatible';
  summaryExplanation: string;
}

export interface PotentialMatch {
  id: string;
  candidateCode: string;
  environmentMode: EnvironmentMode;
  caseCode: string;
  missingPersonName: string;
  cameraCode: string;
  cameraLocation: string;
  observedAt: string;
  videoId?: string;
  timestampSec?: number;
  rankScore: number; // Composite investigative ranking, NOT identity probability
  imageQuality: 'high' | 'medium' | 'low';
  blurScore: number;
  poseAngle: string;
  assessmentLabel: string;
  factors: MatchingFactorBreakdown;
  reviewStatus: 'unreviewed' | 'accepted' | 'rejected' | 'pending' | 'escalated';
  referencePhotoUrl: string;
  candidatePhotoUrl: string;
}

export interface Sighting {
  id: string;
  sightingCode: string;
  environmentMode: EnvironmentMode;
  caseCode: string;
  cameraCode: string;
  location: string;
  lat: number;
  lng: number;
  observedAt: string;
  matchCode: string;
  evidenceCode: string;
  verificationStatus: 'unreviewed' | 'accepted' | 'rejected' | 'pending';
  similarityScore: number;
}

export interface InvestigationAlert {
  id: string;
  alertCode: string;
  environmentMode: EnvironmentMode;
  caseCode: string;
  candidateCode: string;
  cameraCode: string;
  location: string;
  observedAt: string;
  similarityScore: number;
  priority: PriorityLevel;
  status: 'unreviewed' | 'accepted' | 'rejected' | 'pending' | 'escalated';
  reviewedBy?: string;
  reviewedAt?: string;
  reviewerNotes?: string;
}

export interface EvidenceItem {
  id: string;
  evidenceCode: string;
  environmentMode: EnvironmentMode;
  caseCode: string;
  title: string;
  type: 'video' | 'image' | 'reference_photo' | 'detection_frame' | 'document' | 'report';
  isOriginal: boolean;
  parentEvidenceCode?: string;
  capturedAt: string;
  uploadedAt: string;
  uploadedBy: string;
  fileSize: string;
  mimeType: string;
  sha256: string;
  integrityStatus: 'verified' | 'pending_check' | 'mismatch';
  accessCount: number;
}

export interface InvestigationLog {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  entityType: string;
  entityCode: string;
  details: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  timestamp: string;
  severity: 'critical' | 'warning' | 'info';
  read: boolean;
  linkTo: string;
}