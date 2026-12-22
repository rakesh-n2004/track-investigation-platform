import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Bell,
  Briefcase,
  Camera,
  ChevronDown,
  FileText,
  FolderArchive,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Radio,
  ScanFace,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  User,
  UserSearch,
  X,
} from 'lucide-react';
import { useApp } from './AppContext';
import { api } from '../services/api';
import { formatDateTime } from '../components/ui';

const NAV_GROUPS = [
  {
    label: 'Workspace',
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/cases', label: 'Cases', icon: Briefcase },
      { to: '/missing-persons', label: 'Missing Persons', icon: UserSearch },
      { to: '/alerts', label: 'Alerts', icon: Bell },
    ],
  },
  {
    label: 'Surveillance',
    items: [
      { to: '/cctv-intelligence', label: 'CCTV Analysis', icon: Camera },
      { to: '/live-monitoring', label: 'Live Monitoring', icon: Radio },
      { to: '/facial-intelligence', label: 'Face Comparison', icon: ScanFace },
      { to: '/ai-matching', label: 'Match Review', icon: Sparkles },
      { to: '/geographical-intelligence', label: 'Sighting Map', icon: MapPin },
    ],
  },
  {
    label: 'Records',
    items: [
      { to: '/evidence', label: 'Evidence', icon: FolderArchive },
      { to: '/reports', label: 'Reports', icon: FileText },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export const AppLayout: React.FC = () => {
  const {
    officer,
    logout,
    globalSearch,
    setGlobalSearch,
    activeCaseCode,
    setActiveCaseCode,
    cases,
    alerts,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
  } = useApp();

  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    const check = () =>
      api
        .health()
        .then(() => active && setApiOnline(true))
        .catch(() => active && setApiOnline(false));
    check();
    const t = setInterval(check, 20000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, []);

  const unreadAlerts = alerts.filter((a) => a.status === 'unreviewed').length;
  const unreadNotifs = notifications.filter((n) => !n.read).length;

  return (
    <div className="flex h-screen overflow-hidden bg-[#F5F7FA]">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Navigation Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[236px] shrink-0 bg-[#0B1220] border-r border-[#1E293B] flex flex-col transition-transform duration-150 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-[#1E293B]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded bg-[#2563EB] flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-white" />
            </div>
            <span className="text-[14px] font-semibold tracking-wider text-white">TRACK</span>
          </div>
          <button
            className="lg:hidden text-slate-400 hover:text-white cursor-pointer"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto sidebar-scroll py-4 px-2.5 space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map(({ to, label, icon: Icon, end }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center justify-between px-3 py-2 rounded text-[13px] font-medium transition-colors ${
                        isActive
                          ? 'bg-[#172133] text-white'
                          : 'text-slate-400 hover:bg-[#111827] hover:text-slate-200'
                      }`
                    }
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{label}</span>
                    </span>
                    {to === '/alerts' && unreadAlerts > 0 && (
                      <span className="ml-2 px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded bg-[#DC2626] text-white leading-none">
                        {unreadAlerts}
                      </span>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="px-4 py-3 border-t border-[#1E293B]">
          <div className="text-[12px] font-medium text-slate-200 truncate">{officer.fullName}</div>
          <div className="text-[10px] text-slate-500 flex items-center justify-between mt-0.5 font-mono">
            <span>{officer.badgeNumber}</span>
            <span className="flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  apiOnline === true ? 'bg-emerald-500' : apiOnline === false ? 'bg-red-500' : 'bg-slate-500'
                }`}
              />
              {apiOnline === true ? 'Online' : apiOnline === false ? 'Offline' : '...'}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-5 flex items-center justify-between gap-4 z-20">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              className="lg:hidden p-1.5 rounded text-slate-600 hover:bg-slate-100 cursor-pointer"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="relative flex-1 max-w-sm hidden sm:block">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search cases, people, cameras, evidence..."
                className="w-full h-8 pl-8 pr-3 rounded border border-slate-200 bg-slate-50 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB] focus:bg-white"
              />
            </div>

            {cases.length > 0 && (
              <select
                value={activeCaseCode}
                onChange={(e) => setActiveCaseCode(e.target.value)}
                className="hidden md:block h-8 px-2.5 rounded border border-slate-200 bg-white text-xs font-mono text-slate-700 focus:outline-none focus:border-[#2563EB]"
                aria-label="Filter active case"
              >
                <option value="ALL">All Cases ({cases.length})</option>
                {cases.map((c) => (
                  <option key={c.id} value={c.caseCode}>
                    {c.caseCode} — {c.missingPersonName}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <button
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                className="relative p-1.5 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifs > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#DC2626] text-white text-[9px] font-mono flex items-center justify-center">
                    {unreadNotifs}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-md shadow-lg z-50">
                  <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-200">
                    <span className="text-xs font-semibold text-slate-900">Notifications</span>
                    <button
                      onClick={markAllNotificationsRead}
                      className="text-[11px] text-[#2563EB] hover:underline cursor-pointer"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 text-center">You&apos;re all caught up.</div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => {
                            markNotificationRead(n.id);
                            setNotifOpen(false);
                            navigate(n.linkTo);
                          }}
                          className={`w-full text-left px-3 py-2.5 hover:bg-slate-50 cursor-pointer ${
                            n.read ? 'opacity-70' : 'bg-blue-50/40'
                          }`}
                        >
                          <div className="text-xs font-medium text-slate-900">{n.title}</div>
                          <p className="text-[11px] text-slate-600 mt-0.5">{n.description}</p>
                          <p className="text-[10px] text-slate-400 mt-1 font-mono">{formatDateTime(n.timestamp)}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded hover:bg-slate-100 cursor-pointer"
              >
                <div className="w-7 h-7 rounded-full bg-[#0B1220] text-white text-[11px] font-semibold flex items-center justify-center">
                  {officer.fullName.slice(0, 2).toUpperCase()}
                </div>
                <span className="hidden sm:inline text-xs font-medium text-slate-800">{officer.fullName}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-52 bg-white border border-slate-200 rounded-md shadow-lg z-50 py-1">
                  <div className="px-3 py-2 border-b border-slate-100">
                    <div className="text-xs font-semibold text-slate-900">{officer.fullName}</div>
                    <div className="text-[10px] font-mono text-slate-500 mt-0.5">{officer.badgeNumber}</div>
                  </div>
                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      navigate('/settings');
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <User className="w-3.5 h-3.5 text-slate-400" /> Account Settings
                  </button>
                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      logout();
                      navigate('/login');
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[#DC2626] hover:bg-red-50 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-6 py-6">
          <div className="max-w-[1400px] mx-auto">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};