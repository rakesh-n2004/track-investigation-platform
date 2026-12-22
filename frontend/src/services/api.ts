const API_BASE = 'http://localhost:8000';
const TOKEN_KEY = 'track_access_token';

export function getToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  else sessionStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) msg = String(err.detail);
    } catch {
      // keep default message
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  baseUrl: API_BASE,
  wsUrl: 'ws://localhost:8000/ws/events',

  health: () => request<{ status: string; mode: string; database: string }>('/api/health'),

  registerOfficer: (body: {
    badge_number: string;
    full_name: string;
    email: string;
    password: string;
    unit?: string;
    phone?: string;
  }) => request<{ officer: Record<string, unknown> }>('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),

  login: (identifier: string, password: string) =>
    request<{ accessToken: string; tokenType: string; officer: Record<string, unknown> }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),

  logout: () => request<{ message: string }>('/api/auth/logout', { method: 'POST' }),

  me: () => request<{ officer: Record<string, unknown> }>('/api/auth/me'),

  updateMe: (body: { full_name: string; email: string; phone: string; unit: string }) =>
    request<{ officer: Record<string, unknown> }>('/api/auth/me', { method: 'PUT', body: JSON.stringify(body) }),

  changePassword: (current_password: string, new_password: string) =>
    request<{ message: string }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password, new_password }),
    }),

  listMissingPersons: () => request<{ items: Record<string, unknown>[] }>('/api/missing-persons'),
  createMissingPerson: (body: Record<string, unknown>) =>
    request<{ caseCode: string; missingPersonId: string }>('/api/missing-persons', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  listCases: () => request<{ items: Record<string, unknown>[] }>('/api/cases'),
  updateCaseStatus: (caseCode: string, status: string) =>
    request<{ caseCode: string; status: string }>(`/api/cases/${encodeURIComponent(caseCode)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  listCameras: () => request<{ items: Record<string, unknown>[] }>('/api/cctv/live/cameras'),
  createCamera: (body: Record<string, unknown>) =>
    request<{ id: string; cameraCode: string }>('/api/cctv/live/cameras', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  listVideos: () => request<{ items: Record<string, unknown>[] }>('/api/cctv/historical'),
  uploadVideo: (file: File, caseCode: string, cameraCode: string) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('case_code', caseCode);
    fd.append('camera_code', cameraCode);
    return request<{ id: string; evidenceCode: string; sha256: string; stage: string }>('/api/cctv/historical/upload', {
      method: 'POST',
      body: fd,
    });
  },

  extractPdf: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{
      filename: string;
      sha256: string;
      ocrUsed: boolean;
      note: string;
      verificationRequired: boolean;
      missingFields: string[];
      extractedFields: Record<string, string>;
    }>('/api/registration-pdf/extract', { method: 'POST', body: fd });
  },

  listAlerts: () => request<{ items: Record<string, unknown>[] }>('/api/alerts'),
  reviewAlert: (alertId: string, status: string, notes = '') =>
    request<{ id: string; status: string }>(`/api/alerts/${encodeURIComponent(alertId)}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ status, notes }),
    }),

  listEvidence: () => request<{ items: Record<string, unknown>[] }>('/api/evidence'),
  listSightings: () => request<{ items: Record<string, unknown>[] }>('/api/sightings'),
  listMatches: () => request<{ items: Record<string, unknown>[] }>('/api/matching'),
  listLogs: () => request<{ items: Record<string, unknown>[] }>('/api/logs'),
};