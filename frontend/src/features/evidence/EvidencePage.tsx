import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileCheck2,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { api, getToken } from '../../services/api';
import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  Panel,
  formatDateTime,
  statusTone,
} from '../../components/ui';
import type { EvidenceItem } from '../../types/domain';

interface VerifyResult {
  evidenceCode: string;
  storedHash: string;
  computedHash: string | null;
  status: 'verified' | 'mismatch';
  message: string;
}

export const EvidencePage: React.FC = () => {
  const { evidence, activeCaseCode, globalSearch, refreshAll } = useApp();
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [originFilter, setOriginFilter] = useState<'ALL' | 'ORIGINAL' | 'DERIVED'>('ALL');
  const [selectedId, setSelectedId] = useState<string>(evidence[0]?.id ?? '');
  const [previewItem, setPreviewItem] = useState<EvidenceItem | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);

  const token = getToken() ?? '';

  const filtered = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return evidence
      .filter((e) => (activeCaseCode === 'ALL' ? true : e.caseCode === activeCaseCode))
      .filter((e) => (typeFilter === 'ALL' ? true : e.type === typeFilter))
      .filter((e) =>
        originFilter === 'ALL' ? true : originFilter === 'ORIGINAL' ? e.isOriginal : !e.isOriginal
      )
      .filter((e) =>
        q
          ? e.evidenceCode.toLowerCase().includes(q) ||
            e.title.toLowerCase().includes(q) ||
            e.caseCode.toLowerCase().includes(q) ||
            e.sha256.toLowerCase().includes(q)
          : true
      );
  }, [evidence, activeCaseCode, typeFilter, originFilter, globalSearch]);

  const selected = filtered.find((e) => e.id === selectedId) ?? filtered[0] ?? null;

  const fileUrl = (item: EvidenceItem) =>
    `${api.baseUrl}/api/evidence/${encodeURIComponent(item.id)}/file?token=${encodeURIComponent(token)}`;

  const handleVerify = async (item: EvidenceItem) => {
    setVerifying(true);
    setVerifyResult(null);
    try {
      const res = await fetch(`${api.baseUrl}/api/evidence/${encodeURIComponent(item.id)}/verify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Verification request failed.');
      const data: VerifyResult = await res.json();
      setVerifyResult(data);
      await refreshAll();
    } catch (err) {
      setVerifyResult({
        evidenceCode: item.evidenceCode,
        storedHash: item.sha256,
        computedHash: null,
        status: 'mismatch',
        message: err instanceof Error ? err.message : 'Unable to verify file.',
      });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div>
      <PageHeader title="Evidence" subtitle="Stored files, derived copies, previews, and SHA-256 checksum checks." />

      <Panel className="mb-4" bodyClassName="p-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="h-8 px-2.5 rounded border border-slate-300 bg-white">
            <option value="ALL">All Types</option>
            <option value="video">Original Video</option>
            <option value="annotated_video">Annotated Video</option>
            <option value="reference_photo">Reference Photo</option>
            <option value="detection_frame">Detection Frame</option>
            <option value="document">Document</option>
          </select>
          <select value={originFilter} onChange={(e) => setOriginFilter(e.target.value as 'ALL' | 'ORIGINAL' | 'DERIVED')} className="h-8 px-2.5 rounded border border-slate-300 bg-white">
            <option value="ALL">Originals &amp; Copies</option>
            <option value="ORIGINAL">Original Only</option>
            <option value="DERIVED">Derived Only</option>
          </select>
          <span className="ml-auto font-mono text-[11px] text-slate-500">{filtered.length} items</span>
        </div>
      </Panel>

      {filtered.length === 0 ? (
        <EmptyState title="No evidence records" description="Files are added when you register profiles, upload recordings, or run matching." />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <Panel bodyClassName="p-0" className="xl:col-span-2">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">ID</th>
                    <th className="px-4 py-2.5 font-medium">Case</th>
                    <th className="px-4 py-2.5 font-medium">Title</th>
                    <th className="px-4 py-2.5 font-medium">Origin</th>
                    <th className="px-4 py-2.5 font-medium">Integrity</th>
                    <th className="px-4 py-2.5 font-medium">Views</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => {
                        setSelectedId(item.id);
                        setVerifyResult(null);
                      }}
                      className={`cursor-pointer hover:bg-slate-50 ${selected?.id === item.id ? 'bg-blue-50/50' : ''}`}
                    >
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">{item.evidenceCode}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-700">{item.caseCode || '—'}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">{item.title}</div>
                        <div className="text-[10px] font-mono text-slate-400 uppercase">{item.type.replace('_', ' ')} • {item.fileSize}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={item.isOriginal ? 'verified' : 'warning'}>{item.isOriginal ? 'original' : 'derived'}</Badge>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={statusTone(item.integrityStatus)}>{item.integrityStatus.replace('_', ' ')}</Badge>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-700">{item.accessCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          {selected && (
            <Panel
              title={selected.evidenceCode}
              subtitle={selected.caseCode}
              right={selected.integrityStatus === 'mismatch' ? <ShieldAlert className="w-4 h-4 text-red-600" /> : <ShieldCheck className="w-4 h-4 text-emerald-600" />}
            >
              <dl className="space-y-2.5 text-xs mb-4">
                <div>
                  <dt className="text-slate-500">Title</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{selected.title}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Type</dt>
                  <dd className="font-mono text-slate-800">{selected.mimeType} • {selected.fileSize}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Uploaded</dt>
                  <dd className="font-mono text-slate-800">{formatDateTime(selected.uploadedAt)}</dd>
                </div>
                <div className="pt-2 border-t border-slate-200">
                  <dt className="text-slate-500 flex items-center gap-1 mb-1">
                    <FileCheck2 className="w-3.5 h-3.5 text-emerald-600" /> SHA-256
                  </dt>
                  <dd className="font-mono text-[10px] break-all bg-slate-50 border border-slate-200 rounded p-2 text-slate-700 flex items-start justify-between gap-2">
                    <span>{selected.sha256}</span>
                    <button onClick={() => navigator.clipboard?.writeText(selected.sha256)} className="text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer" title="Copy hash">
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </dd>
                </div>
              </dl>

              <div className="space-y-2">
                {selected.mimeType !== 'application/json' && (
                  <Button variant="primary" size="sm" className="w-full" onClick={() => { setPreviewItem(selected); setTimeout(() => refreshAll().catch(() => {}), 500); }}>
                    <Eye className="w-3.5 h-3.5" /> Preview File
                  </Button>
                )}
                <Button variant="secondary" size="sm" className="w-full" disabled={verifying} onClick={() => handleVerify(selected)}>
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  {verifying ? 'Verifying...' : 'Verify SHA-256'}
                </Button>
              </div>

              {verifyResult && verifyResult.evidenceCode === selected.evidenceCode && (
                <div className={`mt-3 rounded border p-2.5 text-[11px] ${verifyResult.status === 'verified' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-900'}`}>
                  <div className="flex items-center gap-1 font-semibold mb-0.5">
                    {verifyResult.status === 'verified' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <ShieldAlert className="w-3.5 h-3.5 text-red-600" />}
                    {verifyResult.status === 'verified' ? 'Checksum Matched' : 'Checksum Mismatch'}
                  </div>
                  <p>{verifyResult.message}</p>
                </div>
              )}
            </Panel>
          )}
        </div>
      )}

      {previewItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4" onClick={() => setPreviewItem(null)}>
          <div className="bg-white rounded-md border border-slate-200 max-w-3xl w-full overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <div>
                <div className="text-xs font-semibold text-slate-900">{previewItem.title}</div>
                <div className="text-[11px] font-mono text-slate-500">{previewItem.evidenceCode}</div>
              </div>
              <div className="flex items-center gap-2">
                <a href={fileUrl(previewItem)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-[#2563EB] hover:underline">
                  Open <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button onClick={() => setPreviewItem(null)} className="p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-[#0B1220] flex items-center justify-center min-h-[300px]">
              {previewItem.mimeType.startsWith('image/') ? (
                <img src={fileUrl(previewItem)} alt={previewItem.title} className="max-h-[70vh] w-auto object-contain rounded" />
              ) : previewItem.mimeType.startsWith('video/') ? (
                <video src={fileUrl(previewItem)} controls autoPlay className="max-h-[70vh] w-full rounded bg-black" />
              ) : (
                <a href={fileUrl(previewItem)} target="_blank" rel="noreferrer" className="text-sm text-white underline">
                  Open {previewItem.mimeType}
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};