import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  FileUp,
  ImagePlus,
  Pencil,
  Plus,
  Save,
  Trash2,
  User,
  UserPlus,
  X,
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
import type { MissingPersonPhoto, MissingPersonRecord } from '../../types/domain';

type Tab = 'directory' | 'pdf' | 'manual';

interface PendingPhoto {
  id: string;
  category: MissingPersonPhoto['category'];
  file: File;
  previewUrl: string;
}

interface SavedPhoto {
  id: string;
  category: string;
  filename: string;
  capturedDate: string;
}

const STEPS = [
  'Personal Details',
  'Physical Characteristics',
  'Last-Seen Information',
  'Photographs',
  'Reporting Person',
  'Additional Information',
  'Review & Submit',
];

function downloadBlankRegistrationPdf() {
  window.open(`${api.baseUrl}/api/registration-pdf/blank`, '_blank');
}

const emptyForm = () => ({
  fullName: '',
  age: '',
  gender: 'Male' as MissingPersonRecord['gender'],
  dateOfBirth: '',
  heightCm: '',
  weightKg: '',
  bloodGroup: '',
  languages: '',
  complexion: '',
  hairColor: '',
  hairStyle: '',
  eyeColor: '',
  identifyingMarks: '',
  scars: '',
  tattoos: '',
  additionalCharacteristics: '',
  lastSeenDate: '',
  lastSeenTime: '',
  lastSeenLocation: '',
  district: '',
  state: '',
  clothing: '',
  accompaniedBy: '',
  reportingName: '',
  reportingRelationship: '',
  reportingPhone: '',
  reportingAltPhone: '',
  reportingEmail: '',
  reportingAddress: '',
  circumstances: '',
  possibleLocations: '',
  policeComplaintStatus: 'pending' as MissingPersonRecord['policeComplaintStatus'],
  policeStation: '',
  firNumber: '',
});

const Field: React.FC<{
  label: string;
  required?: boolean;
  missing?: boolean;
  children: React.ReactNode;
}> = ({ label, required, missing, children }) => (
  <div>
    <label className="flex items-center gap-1 text-xs font-medium text-slate-700 mb-1">
      <span>{label}</span>
      {required && <span className="text-[#DC2626]">*</span>}
      {missing && <span className="text-[10px] font-medium text-amber-700">(missing)</span>}
    </label>
    {children}
  </div>
);

const inputCls = (missing?: boolean) =>
  `w-full h-9 px-3 rounded border text-[13px] text-slate-900 focus:outline-none focus:border-[#2563EB] ${
    missing ? 'border-amber-400 bg-amber-50/60' : 'border-slate-300 bg-white'
  }`;

export const MissingPersonsPage: React.FC = () => {
  const { missingPersons, cases, globalSearch, refreshAll, logAction } = useApp();
  const [tab, setTab] = useState<Tab>('directory');
  const [actionNotice, setActionNotice] = useState<{ tone: 'verified' | 'critical'; title: string; desc: string } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [uploadingRowCode, setUploadingRowCode] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [photoMap, setPhotoMap] = useState<Record<string, { caseCode: string; photoId: string }>>({});
  const [zoomPhoto, setZoomPhoto] = useState<{ url: string; name: string } | null>(null);
  const [cacheBust, setCacheBust] = useState<number>(Date.now());

  // Full Edit Profile state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingCaseCode, setEditingCaseCode] = useState<string>('');
  const [editForm, setEditForm] = useState(emptyForm());
  const [editPhotos, setEditPhotos] = useState<SavedPhoto[]>([]);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState('');

  // Manual 7-step state
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(emptyForm());
  const [pendingPhotos, setPendingPhotos] = useState<PendingPhoto[]>([]);
  const [photoCat, setPhotoCat] = useState<MissingPersonPhoto['category']>('recent');
  const [manualError, setManualError] = useState('');

  // PDF intake state
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfExtracted, setPdfExtracted] = useState<ReturnType<typeof emptyForm> | null>(null);
  const [pdfVerified, setPdfVerified] = useState(false);

  const token = getToken() ?? '';

  const loadPrimaryPhotos = useCallback(async () => {
    if (!token) return;
    try {
      const res = await api.listMissingPersons();
      const next: Record<string, { caseCode: string; photoId: string }> = {};
      for (const item of res.items) {
        if (item.id && item.caseCode && item.primaryPhotoId) {
          next[String(item.id)] = {
            caseCode: String(item.caseCode),
            photoId: String(item.primaryPhotoId),
          };
        }
      }
      setPhotoMap(next);
      setCacheBust(Date.now());
    } catch {
      // ignore transient error
    }
  }, [token]);

  useEffect(() => {
    loadPrimaryPhotos();
  }, [missingPersons.length, tab, loadPrimaryPhotos]);

  const filtered = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return missingPersons;
    return missingPersons.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.district.toLowerCase().includes(q) ||
        m.firNumber.toLowerCase().includes(q)
    );
  }, [missingPersons, globalSearch]);

  const set = <K extends keyof ReturnType<typeof emptyForm>>(k: K, v: ReturnType<typeof emptyForm>[K]) =>
    setForm((prev) => ({ ...prev, [k]: v }));
  const setEdit = <K extends keyof ReturnType<typeof emptyForm>>(k: K, v: ReturnType<typeof emptyForm>[K]) =>
    setEditForm((prev) => ({ ...prev, [k]: v }));

  const handleAddPendingPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPendingPhotos((prev) => [
      ...prev,
      {
        id: `up-${Date.now()}`,
        category: photoCat,
        file,
        previewUrl: URL.createObjectURL(file),
      },
    ]);
    e.target.value = '';
  };

  const uploadPhotoToCase = async (caseCode: string, file: File, category: string) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', category);
    const res = await fetch(`${api.baseUrl}/api/missing-persons/${encodeURIComponent(caseCode)}/photos`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.detail ?? `Failed to upload photo ${file.name}`);
    }
  };

  const toApiPayload = (data: ReturnType<typeof emptyForm>, source: 'pdf' | 'manual', verified: boolean) => ({
    registration_source: source,
    verification_status: verified ? 'verified' : 'pending_review',
    human_verified: verified,
    full_name: data.fullName.trim(),
    age: Number(data.age) || 0,
    gender: data.gender,
    date_of_birth: data.dateOfBirth,
    height_cm: Number(data.heightCm) || 0,
    weight_kg: Number(data.weightKg) || 0,
    blood_group: data.bloodGroup,
    languages: data.languages.split(',').map((s) => s.trim()).filter(Boolean),
    complexion: data.complexion,
    hair_color: data.hairColor,
    hair_style: data.hairStyle,
    eye_color: data.eyeColor,
    identifying_marks: data.identifyingMarks,
    scars: data.scars,
    tattoos: data.tattoos,
    additional_characteristics: data.additionalCharacteristics,
    last_seen_date: data.lastSeenDate,
    last_seen_time: data.lastSeenTime,
    last_seen_location: data.lastSeenLocation.trim(),
    district: data.district,
    state: data.state,
    clothing: data.clothing,
    accompanied_by: data.accompaniedBy,
    reporting_name: data.reportingName,
    reporting_relationship: data.reportingRelationship,
    reporting_phone: data.reportingPhone,
    reporting_alt_phone: data.reportingAltPhone,
    reporting_email: data.reportingEmail,
    reporting_address: data.reportingAddress,
    circumstances: data.circumstances,
    possible_locations: data.possibleLocations.split(',').map((s) => s.trim()).filter(Boolean),
    police_complaint_status: data.policeComplaintStatus,
    police_station: data.policeStation,
    fir_number: data.firNumber || 'PENDING',
  });

  const handleManualSubmit = async () => {
    if (!form.fullName.trim() || !form.lastSeenDate || !form.lastSeenLocation.trim()) {
      setManualError('Full name, last-seen date, and last-seen location are required.');
      return;
    }
    setSubmitting(true);
    setManualError('');
    setActionNotice(null);
    try {
      const created = await api.createMissingPerson(toApiPayload(form, 'manual', true));
      let uploadedCount = 0;
      const uploadErrors: string[] = [];
      for (const p of pendingPhotos) {
        try {
          await uploadPhotoToCase(created.caseCode, p.file, p.category);
          uploadedCount += 1;
        } catch (e) {
          uploadErrors.push(e instanceof Error ? e.message : p.file.name);
        }
      }
      setForm(emptyForm());
      setPendingPhotos([]);
      setStep(0);
      setTab('directory');
      await refreshAll();
      await loadPrimaryPhotos();
      if (uploadErrors.length > 0) {
        setActionNotice({
          tone: 'critical',
          title: `Profile ${created.caseCode} Saved, But Photo Upload Failed`,
          desc: `${uploadErrors.join('; ')} — open Edit to re-upload the photo.`,
        });
      } else {
        setActionNotice({
          tone: 'verified',
          title: 'Profile & Photos Saved',
          desc: `Created ${created.caseCode} with ${uploadedCount} reference photo${uploadedCount === 1 ? '' : 's'}. CCTV Intelligence & Live Monitoring fetch these automatically.`,
        });
      }
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'Failed to save missing person profile.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = async (mpId: string) => {
    setEditError('');
    setEditingId(mpId);
    setEditBusy(true);
    try {
      const res = await fetch(`${api.baseUrl}/api/missing-persons/${encodeURIComponent(mpId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to load profile details.');
      const d = await res.json();
      setEditingCaseCode(d.caseCode ?? '');
      setEditPhotos(d.photos ?? []);
      setEditForm({
        fullName: d.full_name ?? '',
        age: d.age ? String(d.age) : '',
        gender: (d.gender as MissingPersonRecord['gender']) ?? 'Unknown',
        dateOfBirth: d.date_of_birth ?? '',
        heightCm: d.height_cm ? String(d.height_cm) : '',
        weightKg: d.weight_kg ? String(d.weight_kg) : '',
        bloodGroup: d.blood_group ?? '',
        languages: Array.isArray(d.languages) ? d.languages.join(', ') : '',
        complexion: d.complexion ?? '',
        hairColor: d.hair_color ?? '',
        hairStyle: d.hair_style ?? '',
        eyeColor: d.eye_color ?? '',
        identifyingMarks: d.identifying_marks ?? '',
        scars: d.scars ?? '',
        tattoos: d.tattoos ?? '',
        additionalCharacteristics: d.additional_characteristics ?? '',
        lastSeenDate: d.last_seen_date ?? '',
        lastSeenTime: d.last_seen_time ?? '',
        lastSeenLocation: d.last_seen_location ?? '',
        district: d.district ?? '',
        state: d.state ?? '',
        clothing: d.clothing ?? '',
        accompaniedBy: d.accompanied_by ?? '',
        reportingName: d.reporting_name ?? '',
        reportingRelationship: d.reporting_relationship ?? '',
        reportingPhone: d.reporting_phone ?? '',
        reportingAltPhone: d.reporting_alt_phone ?? '',
        reportingEmail: d.reporting_email ?? '',
        reportingAddress: d.reporting_address ?? '',
        circumstances: d.circumstances ?? '',
        possibleLocations: Array.isArray(d.possible_locations) ? d.possible_locations.join(', ') : '',
        policeComplaintStatus: (d.police_complaint_status as MissingPersonRecord['policeComplaintStatus']) ?? 'pending',
        policeStation: d.police_station ?? '',
        firNumber: d.fir_number ?? 'PENDING',
      });
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to load profile.');
    } finally {
      setEditBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId) return;
    if (!editForm.fullName.trim() || !editForm.lastSeenLocation.trim()) {
      setEditError('Full name and last-seen location are required.');
      return;
    }
    setEditBusy(true);
    setEditError('');
    try {
      const res = await fetch(`${api.baseUrl}/api/missing-persons/${encodeURIComponent(editingId)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(toApiPayload(editForm, 'manual', true)),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.detail ?? 'Failed to update profile.');
      }
      setActionNotice({
        tone: 'verified',
        title: 'Profile Updated',
        desc: `Saved changes to "${editForm.fullName}" (${editingCaseCode}).`,
      });
      setEditingId(null);
      await refreshAll();
      await loadPrimaryPhotos();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setEditBusy(false);
    }
  };

  const handleEditPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingId || !editingCaseCode) return;
    setEditBusy(true);
    setEditError('');
    try {
      await uploadPhotoToCase(editingCaseCode, file, 'recent');
      await openEditModal(editingId);
      await loadPrimaryPhotos();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setEditBusy(false);
      e.target.value = '';
    }
  };

  const handleEditPhotoDelete = async (photo: SavedPhoto) => {
    if (!editingId || !editingCaseCode) return;
    if (!window.confirm(`Remove photo "${photo.filename}"?`)) return;
    try {
      const res = await fetch(
        `${api.baseUrl}/api/missing-persons/${encodeURIComponent(editingCaseCode)}/photos/${encodeURIComponent(photo.id)}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) throw new Error('Failed to remove photo.');
      await openEditModal(editingId);
      await loadPrimaryPhotos();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Remove failed.');
    }
  };

  const handleRowPhotoUpload = async (caseCode: string, fullName: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingRowCode(caseCode);
    setActionNotice(null);
    try {
      await uploadPhotoToCase(caseCode, file, 'recent');
      setActionNotice({
        tone: 'verified',
        title: 'Reference Photo Uploaded',
        desc: `Saved "${file.name}" to ${fullName} (${caseCode}). Available automatically in CCTV Intelligence & Live Monitoring.`,
      });
      await refreshAll();
      await loadPrimaryPhotos();
    } catch (err) {
      setActionNotice({
        tone: 'critical',
        title: 'Photo Upload Failed',
        desc: err instanceof Error ? err.message : 'Could not upload photo.',
      });
    } finally {
      setUploadingRowCode(null);
      e.target.value = '';
    }
  };

  const handlePdfSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPdfFile(file);
    setPdfVerified(false);
    try {
      const res = await api.extractPdf(file);
      const ef = res.extractedFields;
      setPdfExtracted({
        ...emptyForm(),
        fullName: ef.full_name || '',
        age: ef.age || '',
        gender: (ef.gender as MissingPersonRecord['gender']) || 'Unknown',
        dateOfBirth: ef.date_of_birth || '',
        heightCm: ef.height_cm || '',
        weightKg: ef.weight_kg || '',
        bloodGroup: ef.blood_group || '',
        languages: ef.languages || '',
        complexion: ef.complexion || '',
        hairColor: ef.hair_color || '',
        hairStyle: ef.hair_style || '',
        eyeColor: ef.eye_color || '',
        identifyingMarks: ef.identifying_marks || '',
        scars: ef.scars || '',
        tattoos: ef.tattoos || '',
        lastSeenDate: ef.last_seen_date || '',
        lastSeenLocation: ef.last_seen_location || '',
        district: ef.district || '',
        state: ef.state || '',
        clothing: ef.clothing || '',
        reportingName: ef.reporting_name || '',
        reportingRelationship: ef.reporting_relationship || '',
        reportingPhone: ef.reporting_phone || '',
        reportingEmail: ef.reporting_email || '',
        policeStation: ef.police_station || '',
        firNumber: ef.fir_number || '',
      });
    } catch {
      setPdfExtracted(emptyForm());
    }
  };

  const handlePdfSave = async () => {
    if (!pdfExtracted || !pdfVerified) return;
    if (!pdfExtracted.fullName.trim() || !pdfExtracted.lastSeenLocation.trim()) return;
    setSubmitting(true);
    setActionNotice(null);
    try {
      const created = await api.createMissingPerson(toApiPayload(pdfExtracted, 'pdf', true));
      setActionNotice({
        tone: 'verified',
        title: 'Verified PDF Profile Saved',
        desc: `Created ${created.caseCode}. Click "+ Photo" or "Edit" on the row to attach reference photo(s).`,
      });
      setPdfFile(null);
      setPdfExtracted(null);
      setPdfVerified(false);
      setTab('directory');
      await refreshAll();
      await loadPrimaryPhotos();
    } catch (err) {
      setActionNotice({
        tone: 'critical',
        title: 'Save Failed',
        desc: err instanceof Error ? err.message : 'Unable to save PDF profile.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeletePerson = async (m: MissingPersonRecord, caseCode: string | undefined) => {
    const confirmed = window.confirm(
      `Delete missing person "${m.fullName}"${caseCode ? ` (${caseCode})` : ''} along with all linked videos, photos, evidence, matches, sightings, and alerts? This cannot be undone.`
    );
    if (!confirmed) return;

    setDeletingId(m.id);
    setActionNotice(null);
    try {
      const res = await fetch(`${api.baseUrl}/api/missing-persons/${encodeURIComponent(m.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.detail ?? 'Failed to delete missing person profile.');
      }
      setActionNotice({
        tone: 'verified',
        title: 'Profile Deleted',
        desc: `Deleted "${m.fullName}"${caseCode ? ` (${caseCode})` : ''} and all linked case records. Logged in audit trail.`,
      });
      await refreshAll();
      await loadPrimaryPhotos();
    } catch (err) {
      setActionNotice({
        tone: 'critical',
        title: 'Delete Failed',
        desc: err instanceof Error ? err.message : 'Unable to delete profile.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const missingKeyFields = pdfExtracted
    ? (['fullName', 'age', 'dateOfBirth', 'lastSeenDate', 'lastSeenLocation', 'district', 'reportingName', 'reportingPhone'] as const)
    : [];

  return (
    <div>
      <PageHeader
        title="Missing Persons Registration"
        subtitle="Single source of truth for missing person profiles and reference photographs."
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                downloadBlankRegistrationPdf();
                logAction('BLANK_PDF_DOWNLOADED', 'document', 'FORM-A-F', 'Downloaded blank registration PDF.');
              }}
            >
              <Download className="w-3.5 h-3.5" />
              Download Missing Person Registration Form
            </Button>
            <Button variant="primary" size="sm" onClick={() => setTab('manual')}>
              <UserPlus className="w-3.5 h-3.5" />
              Manual Registration
            </Button>
          </>
        }
      />

      {actionNotice && (
        <NoticeBanner tone={actionNotice.tone} title={actionNotice.title} description={actionNotice.desc} className="mb-4" />
      )}

      <div className="flex items-center gap-1 border-b border-slate-200 mb-5">
        {[
          { id: 'directory' as Tab, label: `Registered Profiles (${missingPersons.length})` },
          { id: 'pdf' as Tab, label: 'Method A: PDF Intake & Verification' },
          { id: 'manual' as Tab, label: 'Method B: Manual 7-Step Form' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2.5 text-[13px] font-medium border-b-2 -mb-px transition-colors cursor-pointer ${
              tab === t.id
                ? 'border-[#2563EB] text-[#2563EB]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'directory' && (
        <Panel title="Registered Missing Person Profiles" subtitle="Reference photos uploaded here are fetched automatically by CCTV Intelligence & Live Monitoring" bodyClassName="p-0">
          {filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No missing person profiles registered"
                description="Use Method A (PDF Intake) or Method B (Manual 7-Step Form) to create a profile."
                action={
                  <Button variant="primary" size="sm" onClick={() => setTab('manual')}>
                    <Plus className="w-3.5 h-3.5" /> New Registration
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Photo</th>
                    <th className="px-4 py-2.5 font-medium">Case ID</th>
                    <th className="px-4 py-2.5 font-medium">Full Name</th>
                    <th className="px-4 py-2.5 font-medium">Age / Gender</th>
                    <th className="px-4 py-2.5 font-medium">Last Seen</th>
                    <th className="px-4 py-2.5 font-medium">Source</th>
                    <th className="px-4 py-2.5 font-medium">FIR / Complaint</th>
                    <th className="px-4 py-2.5 font-medium">Verification</th>
                    <th className="px-4 py-2.5 font-medium">Registered</th>
                    <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((m) => {
                    const linkedCase = cases.find((c) => c.missingPersonId === m.id);
                    const meta = photoMap[m.id];
                    const photoUrl =
                      meta && token
                        ? `${api.baseUrl}/api/missing-persons/${encodeURIComponent(meta.caseCode)}/photos/${encodeURIComponent(meta.photoId)}/image?token=${encodeURIComponent(token)}&v=${cacheBust}`
                        : null;
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2">
                          {photoUrl ? (
                            <button
                              type="button"
                              onClick={() => setZoomPhoto({ url: photoUrl, name: m.fullName })}
                              className="block w-12 h-12 rounded overflow-hidden border border-slate-300 hover:border-[#2563EB] cursor-pointer bg-slate-100"
                              title={`View photo of ${m.fullName}`}
                            >
                              <img src={photoUrl} alt={m.fullName} className="w-full h-full object-cover" />
                            </button>
                          ) : (
                            <div className="w-12 h-12 rounded border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-slate-400">
                              <User className="w-4 h-4" />
                              <span className="text-[8px] leading-none mt-0.5">No Photo</span>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-medium text-slate-900">{linkedCase?.caseCode ?? '—'}</td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">{m.fullName}</td>
                        <td className="px-4 py-2.5 text-slate-600">{m.age} yrs • {m.gender}</td>
                        <td className="px-4 py-2.5 text-slate-700">
                          <div>{m.lastSeenLocation}</div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {m.lastSeenDate} {m.lastSeenTime} • {m.district}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 uppercase font-mono text-[11px] text-slate-600">{m.registrationSource}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-700">{m.firNumber}</td>
                        <td className="px-4 py-2.5">
                          <Badge tone={statusTone(m.verificationStatus)}>
                            {m.verificationStatus.replace('_', ' ')}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">{formatDateTime(m.createdAt)}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center justify-end gap-1.5">
                            {linkedCase && (
                              <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                                <ImagePlus className="w-3.5 h-3.5 text-[#2563EB]" />
                                {uploadingRowCode === linkedCase.caseCode ? 'Uploading...' : '+ Photo'}
                                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleRowPhotoUpload(linkedCase.caseCode, m.fullName, e)} />
                              </label>
                            )}
                            <Button variant="secondary" size="sm" onClick={() => openEditModal(m.id)}>
                              <Pencil className="w-3.5 h-3.5" /> Edit
                            </Button>
                            <Button variant="danger" size="sm" disabled={deletingId === m.id} onClick={() => handleDeletePerson(m, linkedCase?.caseCode)}>
                              <Trash2 className="w-3.5 h-3.5" />
                              {deletingId === m.id ? 'Deleting...' : 'Delete'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {/* Full Edit Profile Modal */}
      {editingId && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-md border border-slate-200 max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Edit Missing Person Profile — {editingCaseCode}</h2>
                <p className="text-[11px] text-slate-500">Update personal/physical/last-seen details and manage reference photographs.</p>
              </div>
              <button type="button" onClick={() => setEditingId(null)} className="p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="overflow-y-auto p-5 space-y-5 flex-1">
              {editError && <NoticeBanner tone="critical" title="Error" description={editError} />}

              {/* Reference Photo Manager */}
              <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <span className="text-xs font-semibold text-slate-800">Reference Photographs ({editPhotos.length})</span>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5 text-[#2563EB]" /> Upload Photo
                    <input type="file" accept="image/*" className="hidden" onChange={handleEditPhotoUpload} />
                  </label>
                </div>
                {editPhotos.length === 0 ? (
                  <p className="text-xs text-slate-500">No photos attached yet. Upload a clear front-facing photo above.</p>
                ) : (
                  <div className="flex flex-wrap gap-3">
                    {editPhotos.map((ph) => (
                      <div key={ph.id} className="relative w-28 border border-emerald-300 bg-white rounded overflow-hidden">
                        <img
                          src={`${api.baseUrl}/api/missing-persons/${encodeURIComponent(editingCaseCode)}/photos/${encodeURIComponent(ph.id)}/image?token=${encodeURIComponent(token)}&v=${cacheBust}`}
                          alt={ph.filename}
                          className="w-full h-24 object-cover"
                        />
                        <div className="p-1.5 text-[10px] truncate text-slate-700" title={ph.filename}>{ph.filename}</div>
                        <button
                          type="button"
                          onClick={() => handleEditPhotoDelete(ph)}
                          className="absolute top-1 right-1 bg-black/70 text-white rounded p-0.5 hover:bg-red-600 cursor-pointer"
                          title="Remove photo"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Section A–C Fields */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Field label="Full Name" required><input className={inputCls()} value={editForm.fullName} onChange={(e) => setEdit('fullName', e.target.value)} /></Field>
                <Field label="Age"><input type="number" className={inputCls()} value={editForm.age} onChange={(e) => setEdit('age', e.target.value)} /></Field>
                <Field label="Gender">
                  <select className={inputCls()} value={editForm.gender} onChange={(e) => setEdit('gender', e.target.value as MissingPersonRecord['gender'])}>
                    <option>Male</option><option>Female</option><option>Other</option><option>Unknown</option>
                  </select>
                </Field>
                <Field label="Date of Birth"><input type="date" className={inputCls()} value={editForm.dateOfBirth} onChange={(e) => setEdit('dateOfBirth', e.target.value)} /></Field>
                <Field label="Height (cm)"><input type="number" className={inputCls()} value={editForm.heightCm} onChange={(e) => setEdit('heightCm', e.target.value)} /></Field>
                <Field label="Weight (kg)"><input type="number" className={inputCls()} value={editForm.weightKg} onChange={(e) => setEdit('weightKg', e.target.value)} /></Field>
                <Field label="Blood Group"><input className={inputCls()} value={editForm.bloodGroup} onChange={(e) => setEdit('bloodGroup', e.target.value)} /></Field>
                <Field label="Last-Seen Date"><input type="date" className={inputCls()} value={editForm.lastSeenDate} onChange={(e) => setEdit('lastSeenDate', e.target.value)} /></Field>
                <Field label="Last-Seen Time"><input type="time" className={inputCls()} value={editForm.lastSeenTime} onChange={(e) => setEdit('lastSeenTime', e.target.value)} /></Field>
                <Field label="Last-Seen Location" required><input className={inputCls()} value={editForm.lastSeenLocation} onChange={(e) => setEdit('lastSeenLocation', e.target.value)} /></Field>
                <Field label="District"><input className={inputCls()} value={editForm.district} onChange={(e) => setEdit('district', e.target.value)} /></Field>
                <Field label="State"><input className={inputCls()} value={editForm.state} onChange={(e) => setEdit('state', e.target.value)} /></Field>
                <Field label="Clothing"><input className={inputCls()} value={editForm.clothing} onChange={(e) => setEdit('clothing', e.target.value)} /></Field>
                <Field label="Identifying Marks"><input className={inputCls()} value={editForm.identifyingMarks} onChange={(e) => setEdit('identifyingMarks', e.target.value)} /></Field>
                <Field label="Scars / Tattoos"><input className={inputCls()} value={editForm.scars} onChange={(e) => setEdit('scars', e.target.value)} /></Field>
                <Field label="Reporting Name"><input className={inputCls()} value={editForm.reportingName} onChange={(e) => setEdit('reportingName', e.target.value)} /></Field>
                <Field label="Reporting Phone"><input className={inputCls()} value={editForm.reportingPhone} onChange={(e) => setEdit('reportingPhone', e.target.value)} /></Field>
                <Field label="FIR Number"><input className={inputCls()} value={editForm.firNumber} onChange={(e) => setEdit('firNumber', e.target.value)} /></Field>
                <Field label="Police Station"><input className={inputCls()} value={editForm.policeStation} onChange={(e) => setEdit('policeStation', e.target.value)} /></Field>
                <div className="md:col-span-2">
                  <Field label="Circumstances"><input className={inputCls()} value={editForm.circumstances} onChange={(e) => setEdit('circumstances', e.target.value)} /></Field>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <Button type="button" variant="secondary" size="sm" onClick={() => setEditingId(null)}>Cancel</Button>
                <Button type="submit" variant="primary" size="sm" disabled={editBusy}>
                  <Save className="w-3.5 h-3.5" /> {editBusy ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {zoomPhoto && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4" onClick={() => setZoomPhoto(null)}>
          <div className="bg-white rounded-md border border-slate-200 max-w-lg w-full overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200">
              <span className="text-xs font-semibold text-slate-900">Reference Photo — {zoomPhoto.name}</span>
              <button type="button" onClick={() => setZoomPhoto(null)} className="p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#0B1220] flex justify-center">
              <img src={zoomPhoto.url} alt={zoomPhoto.name} className="max-h-[70vh] w-auto object-contain rounded" />
            </div>
          </div>
        </div>
      )}

      {tab === 'pdf' && (
        <div className="space-y-4">
          <NoticeBanner tone="info" title="Human Verification Required" description="PDF text is extracted server-side with PyMuPDF. No extracted data is ever accepted without manual officer verification." />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Panel title="1. Download Official Form" subtitle="Sections A through F">
              <p className="text-xs text-slate-600 leading-relaxed mb-4">Generate the structured two-page PDF from FastAPI ReportLab containing Sections A–F.</p>
              <Button variant="secondary" className="w-full" onClick={downloadBlankRegistrationPdf}>
                <Download className="w-4 h-4" /> Download Registration PDF
              </Button>
            </Panel>
            <Panel title="2. Upload Completed PDF" subtitle="Extracts text via PyMuPDF for review" className="lg:col-span-2">
              <label className="flex flex-col items-center justify-center border border-dashed border-slate-300 rounded-md py-8 px-4 bg-slate-50 hover:bg-slate-100/70 cursor-pointer transition-colors">
                <FileUp className="w-6 h-6 text-slate-400 mb-2" />
                <span className="text-xs font-medium text-slate-800">{pdfFile ? pdfFile.name : 'Select a completed PDF file to upload'}</span>
                <span className="text-[11px] text-slate-500 mt-1">{pdfFile ? `${(pdfFile.size / 1024).toFixed(1)} KB • Extracted for manual review` : 'Accepted format: .pdf'}</span>
                <input type="file" accept="application/pdf" className="hidden" onChange={handlePdfSelect} />
              </label>
            </Panel>
          </div>
          {pdfExtracted && (
            <Panel title="3. Structured Field Extraction Review (JSON Preview & Manual Correction)" subtitle="Fields highlighted in amber are missing and require officer input before saving.">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                <Field label="Full Name" required missing={!pdfExtracted.fullName}><input className={inputCls(!pdfExtracted.fullName)} value={pdfExtracted.fullName} onChange={(e) => setPdfExtracted({ ...pdfExtracted, fullName: e.target.value })} /></Field>
                <Field label="Age" missing={!pdfExtracted.age}><input type="number" className={inputCls(!pdfExtracted.age)} value={pdfExtracted.age} onChange={(e) => setPdfExtracted({ ...pdfExtracted, age: e.target.value })} /></Field>
                <Field label="Date of Birth" missing={!pdfExtracted.dateOfBirth}><input type="date" className={inputCls(!pdfExtracted.dateOfBirth)} value={pdfExtracted.dateOfBirth} onChange={(e) => setPdfExtracted({ ...pdfExtracted, dateOfBirth: e.target.value })} /></Field>
                <Field label="Last-Seen Date" required missing={!pdfExtracted.lastSeenDate}><input type="date" className={inputCls(!pdfExtracted.lastSeenDate)} value={pdfExtracted.lastSeenDate} onChange={(e) => setPdfExtracted({ ...pdfExtracted, lastSeenDate: e.target.value })} /></Field>
                <Field label="Last-Seen Location" required missing={!pdfExtracted.lastSeenLocation}><input className={inputCls(!pdfExtracted.lastSeenLocation)} value={pdfExtracted.lastSeenLocation} onChange={(e) => setPdfExtracted({ ...pdfExtracted, lastSeenLocation: e.target.value })} /></Field>
                <Field label="District" missing={!pdfExtracted.district}><input className={inputCls(!pdfExtracted.district)} value={pdfExtracted.district} onChange={(e) => setPdfExtracted({ ...pdfExtracted, district: e.target.value })} /></Field>
                <Field label="Reporting Person Name" missing={!pdfExtracted.reportingName}><input className={inputCls(!pdfExtracted.reportingName)} value={pdfExtracted.reportingName} onChange={(e) => setPdfExtracted({ ...pdfExtracted, reportingName: e.target.value })} /></Field>
                <Field label="Reporting Contact" missing={!pdfExtracted.reportingPhone}><input className={inputCls(!pdfExtracted.reportingPhone)} value={pdfExtracted.reportingPhone} onChange={(e) => setPdfExtracted({ ...pdfExtracted, reportingPhone: e.target.value })} /></Field>
                <Field label="FIR / Complaint Ref"><input className={inputCls()} value={pdfExtracted.firNumber} onChange={(e) => setPdfExtracted({ ...pdfExtracted, firNumber: e.target.value })} /></Field>
              </div>
              <div className="mb-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-medium text-slate-600 flex items-center gap-1"><FileText className="w-3.5 h-3.5" /> Structured JSON Output</span>
                  <span className="text-[11px] font-mono text-amber-700 flex items-center gap-1"><AlertTriangle className="w-3 h-3" />{missingKeyFields.filter((k) => !pdfExtracted[k]).length} missing required/key fields</span>
                </div>
                <pre className="bg-[#0B1220] text-slate-200 text-[11px] font-mono p-3 rounded overflow-x-auto max-h-40">
                  {JSON.stringify({ extraction_engine: 'pymupdf', verification_required: true, fields: { full_name: pdfExtracted.fullName || null, age: pdfExtracted.age || null, date_of_birth: pdfExtracted.dateOfBirth || null, last_seen_date: pdfExtracted.lastSeenDate || null, last_seen_location: pdfExtracted.lastSeenLocation || null, district: pdfExtracted.district || null, reporting_person: pdfExtracted.reportingName || null, reporting_phone: pdfExtracted.reportingPhone || null, fir_number: pdfExtracted.firNumber || null } }, null, 2)}
                </pre>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-slate-200">
                <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                  <input type="checkbox" checked={pdfVerified} onChange={(e) => setPdfVerified(e.target.checked)} className="rounded border-slate-300" />
                  I confirm I have manually reviewed and verified all fields against the source PDF.
                </label>
                <Button variant="primary" disabled={submitting || !pdfVerified || !pdfExtracted.fullName.trim() || !pdfExtracted.lastSeenLocation.trim()} onClick={handlePdfSave}>
                  <CheckCircle2 className="w-4 h-4" /> {submitting ? 'Saving...' : 'Save Verified Profile'}
                </Button>
              </div>
            </Panel>
          )}
        </div>
      )}

      {tab === 'manual' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-md p-3 overflow-x-auto">
            <div className="flex items-center gap-2 min-w-max">
              {STEPS.map((label, idx) => (
                <button
                  key={label}
                  onClick={() => setStep(idx)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors ${
                    idx === step
                      ? 'bg-[#0B1220] text-white'
                      : idx < step
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span className="font-mono text-[10px]">{idx + 1}</span>
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <Panel title={`Step ${step + 1} of 7: ${STEPS[step]}`}>
            {step === 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Field label="Full Name" required><input className={inputCls()} value={form.fullName} onChange={(e) => set('fullName', e.target.value)} /></Field>
                <Field label="Age"><input type="number" className={inputCls()} value={form.age} onChange={(e) => set('age', e.target.value)} /></Field>
                <Field label="Gender">
                  <select className={inputCls()} value={form.gender} onChange={(e) => set('gender', e.target.value as MissingPersonRecord['gender'])}>
                    <option>Male</option><option>Female</option><option>Other</option><option>Unknown</option>
                  </select>
                </Field>
                <Field label="Date of Birth"><input type="date" className={inputCls()} value={form.dateOfBirth} onChange={(e) => set('dateOfBirth', e.target.value)} /></Field>
                <Field label="Height (cm)"><input type="number" className={inputCls()} value={form.heightCm} onChange={(e) => set('heightCm', e.target.value)} /></Field>
                <Field label="Weight (kg)"><input type="number" className={inputCls()} value={form.weightKg} onChange={(e) => set('weightKg', e.target.value)} /></Field>
                <Field label="Blood Group"><input className={inputCls()} placeholder="e.g. O+" value={form.bloodGroup} onChange={(e) => set('bloodGroup', e.target.value)} /></Field>
                <Field label="Languages (comma-separated)"><input className={inputCls()} placeholder="English, Hindi" value={form.languages} onChange={(e) => set('languages', e.target.value)} /></Field>
              </div>
            )}
            {step === 1 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Complexion"><input className={inputCls()} value={form.complexion} onChange={(e) => set('complexion', e.target.value)} /></Field>
                <Field label="Eye Colour"><input className={inputCls()} value={form.eyeColor} onChange={(e) => set('eyeColor', e.target.value)} /></Field>
                <Field label="Hair Colour"><input className={inputCls()} value={form.hairColor} onChange={(e) => set('hairColor', e.target.value)} /></Field>
                <Field label="Hair Style"><input className={inputCls()} value={form.hairStyle} onChange={(e) => set('hairStyle', e.target.value)} /></Field>
                <Field label="Identifying Marks"><input className={inputCls()} value={form.identifyingMarks} onChange={(e) => set('identifyingMarks', e.target.value)} /></Field>
                <Field label="Scars"><input className={inputCls()} value={form.scars} onChange={(e) => set('scars', e.target.value)} /></Field>
                <Field label="Tattoos"><input className={inputCls()} value={form.tattoos} onChange={(e) => set('tattoos', e.target.value)} /></Field>
                <Field label="Additional Characteristics"><input className={inputCls()} value={form.additionalCharacteristics} onChange={(e) => set('additionalCharacteristics', e.target.value)} /></Field>
              </div>
            )}
            {step === 2 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Last-Seen Date" required><input type="date" className={inputCls()} value={form.lastSeenDate} onChange={(e) => set('lastSeenDate', e.target.value)} /></Field>
                <Field label="Last-Seen Time"><input type="time" className={inputCls()} value={form.lastSeenTime} onChange={(e) => set('lastSeenTime', e.target.value)} /></Field>
                <Field label="Last-Seen Location" required><input className={inputCls()} value={form.lastSeenLocation} onChange={(e) => set('lastSeenLocation', e.target.value)} /></Field>
                <Field label="District"><input className={inputCls()} value={form.district} onChange={(e) => set('district', e.target.value)} /></Field>
                <Field label="State"><input className={inputCls()} value={form.state} onChange={(e) => set('state', e.target.value)} /></Field>
                <Field label="Accompanied By"><input className={inputCls()} value={form.accompaniedBy} onChange={(e) => set('accompaniedBy', e.target.value)} /></Field>
                <div className="md:col-span-2">
                  <Field label="Clothing Description"><textarea rows={2} className="w-full p-2.5 rounded border border-slate-300 text-[13px]" value={form.clothing} onChange={(e) => set('clothing', e.target.value)} /></Field>
                </div>
              </div>
            )}
            {step === 3 && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <select className="h-9 px-3 rounded border border-slate-300 text-xs" value={photoCat} onChange={(e) => setPhotoCat(e.target.value as MissingPersonPhoto['category'])}>
                    <option value="recent">Recent Photograph</option>
                    <option value="older">Older Photograph</option>
                    <option value="full_body">Full-Body Photograph</option>
                    <option value="identification">Additional Identification</option>
                  </select>
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer">
                    <Plus className="w-3.5 h-3.5" /> Add Photograph
                    <input type="file" accept="image/*" className="hidden" onChange={handleAddPendingPhoto} />
                  </label>
                </div>
                {pendingPhotos.length === 0 ? (
                  <EmptyState title="No photographs attached yet" description="Attach a clear front-facing photo here. It will be stored in PostgreSQL & used automatically by CCTV Intelligence and Live Monitoring." />
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {pendingPhotos.map((p) => (
                      <div key={p.id} className="border border-emerald-300 rounded overflow-hidden bg-emerald-50/40">
                        <img src={p.previewUrl} alt={p.file.name} className="w-full h-36 object-cover" />
                        <div className="p-2 flex items-center justify-between text-[11px]">
                          <span className="capitalize font-medium text-slate-800 truncate">{p.category.replace('_', ' ')}</span>
                          <button onClick={() => setPendingPhotos((prev) => prev.filter((x) => x.id !== p.id))} className="text-red-600 cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {step === 4 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Reporting Person Full Name"><input className={inputCls()} value={form.reportingName} onChange={(e) => set('reportingName', e.target.value)} /></Field>
                <Field label="Relationship"><input className={inputCls()} value={form.reportingRelationship} onChange={(e) => set('reportingRelationship', e.target.value)} /></Field>
                <Field label="Contact Number"><input className={inputCls()} value={form.reportingPhone} onChange={(e) => set('reportingPhone', e.target.value)} /></Field>
                <Field label="Alternative Number"><input className={inputCls()} value={form.reportingAltPhone} onChange={(e) => set('reportingAltPhone', e.target.value)} /></Field>
                <Field label="Email"><input type="email" className={inputCls()} value={form.reportingEmail} onChange={(e) => set('reportingEmail', e.target.value)} /></Field>
                <Field label="Address"><input className={inputCls()} value={form.reportingAddress} onChange={(e) => set('reportingAddress', e.target.value)} /></Field>
              </div>
            )}
            {step === 5 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <Field label="Circumstances of Disappearance"><textarea rows={3} className="w-full p-2.5 rounded border border-slate-300 text-[13px]" value={form.circumstances} onChange={(e) => set('circumstances', e.target.value)} /></Field>
                </div>
                <Field label="Possible Locations (comma-separated)"><input className={inputCls()} value={form.possibleLocations} onChange={(e) => set('possibleLocations', e.target.value)} /></Field>
                <Field label="Police Complaint Status">
                  <select className={inputCls()} value={form.policeComplaintStatus} onChange={(e) => set('policeComplaintStatus', e.target.value as MissingPersonRecord['policeComplaintStatus'])}>
                    <option value="filed">Filed</option><option value="pending">Pending</option><option value="not_filed">Not Filed</option>
                  </select>
                </Field>
                <Field label="Police Station"><input className={inputCls()} value={form.policeStation} onChange={(e) => set('policeStation', e.target.value)} /></Field>
                <Field label="FIR / Complaint Reference Number"><input className={inputCls()} value={form.firNumber} onChange={(e) => set('firNumber', e.target.value)} /></Field>
              </div>
            )}
            {step === 6 && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded p-4">
                  <div><span className="text-slate-500 block">Full Name</span><strong className="text-slate-900">{form.fullName || '—'}</strong></div>
                  <div><span className="text-slate-500 block">Age / Gender</span><strong className="text-slate-900">{form.age || '—'} / {form.gender}</strong></div>
                  <div><span className="text-slate-500 block">Last Seen</span><strong className="text-slate-900">{form.lastSeenLocation || '—'} ({form.lastSeenDate || '—'})</strong></div>
                  <div><span className="text-slate-500 block">District / State</span><strong className="text-slate-900">{form.district || '—'}, {form.state || '—'}</strong></div>
                  <div><span className="text-slate-500 block">Reporting Person</span><strong className="text-slate-900">{form.reportingName || '—'} ({form.reportingPhone || '—'})</strong></div>
                  <div><span className="text-slate-500 block">Photos / FIR</span><strong className="text-slate-900">{pendingPhotos.length} attached • {form.firNumber || 'PENDING'}</strong></div>
                </div>
                {manualError && <NoticeBanner tone="critical" title="Validation Error" description={manualError} />}
              </div>
            )}
            <div className="flex items-center justify-between pt-4 mt-5 border-t border-slate-200">
              <Button variant="secondary" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>Previous</Button>
              {step < STEPS.length - 1 ? (
                <Button variant="primary" onClick={() => setStep((s) => s + 1)}>Next Step</Button>
              ) : (
                <Button variant="primary" disabled={submitting} onClick={handleManualSubmit}>
                  <CheckCircle2 className="w-4 h-4" />
                  {submitting ? 'Saving Profile & Photos...' : 'Submit & Generate Case ID'}
                </Button>
              )}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
};