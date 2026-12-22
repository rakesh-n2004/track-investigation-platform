import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, LogOut, Save, ShieldCheck, User } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { api } from '../../services/api';
import {
  Button,
  NoticeBanner,
  PageHeader,
  Panel,
  formatDateTime,
} from '../../components/ui';

export const SettingsPage: React.FC = () => {
  const { officer, updateOfficerProfile, logout } = useApp();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(officer.fullName);
  const [email, setEmail] = useState(officer.email);
  const [phone, setPhone] = useState(officer.phone);
  const [unit, setUnit] = useState(officer.unit);
  const [profileSaved, setProfileSaved] = useState(false);

  const [currPwd, setCurrPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<{ tone: 'verified' | 'critical'; text: string } | null>(null);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updateOfficerProfile({ fullName, email, phone, unit });
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 3000);
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    if (!currPwd || newPwd.length < 8) {
      setPwdMsg({ tone: 'critical', text: 'Enter your current password and a new password of at least 8 characters.' });
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdMsg({ tone: 'critical', text: 'New password and confirmation do not match.' });
      return;
    }
    setPwdBusy(true);
    try {
      await api.changePassword(currPwd, newPwd);
      setPwdMsg({ tone: 'verified', text: 'Password updated successfully.' });
      setCurrPwd('');
      setNewPwd('');
      setConfirmPwd('');
    } catch (err) {
      setPwdMsg({ tone: 'critical', text: err instanceof Error ? err.message : 'Unable to update password.' });
    } finally {
      setPwdBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Settings" subtitle="Manage your officer profile, password, and active session." />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Panel
          title="Profile"
          subtitle={`Badge ${officer.badgeNumber}`}
          className="xl:col-span-2"
          right={<User className="w-4 h-4 text-slate-400" />}
        >
          <form onSubmit={handleSaveProfile} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input className="w-full h-9 px-3 rounded border border-slate-300 text-xs" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input type="email" className="w-full h-9 px-3 rounded border border-slate-300 text-xs" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input className="w-full h-9 px-3 rounded border border-slate-300 text-xs font-mono" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit</label>
              <input className="w-full h-9 px-3 rounded border border-slate-300 text-xs" value={unit} onChange={(e) => setUnit(e.target.value)} />
            </div>
            <div className="md:col-span-2 flex items-center justify-between pt-2">
              {profileSaved ? (
                <span className="text-xs text-emerald-700 font-medium">Saved.</span>
              ) : (
                <span />
              )}
              <Button variant="primary" size="sm" type="submit">
                <Save className="w-3.5 h-3.5" /> Save Changes
              </Button>
            </div>
          </form>
        </Panel>

        <Panel title="Session" right={<ShieldCheck className="w-4 h-4 text-emerald-600" />}>
          <dl className="space-y-2.5 text-xs mb-5">
            <div className="flex justify-between">
              <dt className="text-slate-500">Badge ID</dt>
              <dd className="font-mono font-semibold text-slate-900">{officer.badgeNumber}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Signed In</dt>
              <dd className="font-mono text-[11px] text-slate-700">{formatDateTime(officer.sessionActiveSince)}</dd>
            </div>
          </dl>
          <Button
            variant="danger"
            size="sm"
            className="w-full"
            onClick={() => {
              logout();
              navigate('/login');
            }}
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </Button>
        </Panel>

        <Panel title="Change Password" right={<KeyRound className="w-4 h-4 text-slate-400" />} className="xl:col-span-2">
          <form onSubmit={handlePasswordChange} className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input type="password" placeholder="Current password" value={currPwd} onChange={(e) => setCurrPwd(e.target.value)} className="h-9 px-3 rounded border border-slate-300 text-xs" />
            <input type="password" placeholder="New password (min 8 chars)" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} className="h-9 px-3 rounded border border-slate-300 text-xs" />
            <input type="password" placeholder="Confirm new password" value={confirmPwd} onChange={(e) => setConfirmPwd(e.target.value)} className="h-9 px-3 rounded border border-slate-300 text-xs" />
            {pwdMsg && (
              <div className="md:col-span-3">
                <NoticeBanner tone={pwdMsg.tone} title="Password" description={pwdMsg.text} />
              </div>
            )}
            <div className="md:col-span-3 flex justify-end">
              <Button variant="secondary" size="sm" type="submit" disabled={pwdBusy}>
                {pwdBusy ? 'Updating...' : 'Update Password'}
              </Button>
            </div>
          </form>
        </Panel>
      </div>
    </div>
  );
};