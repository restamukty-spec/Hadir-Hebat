import React, { useState } from 'react';
import {
  Bell,
  CalendarCheck,
  Camera,
  CheckSquare,
  ClipboardList,
  Download,
  FileCheck2,
  Home,
  LogOut,
  Menu,
  Moon,
  ScanFace,
  Settings,
  Sun,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { AdminMenuRoute, SchoolConfig, UserRole } from '../types/models';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

interface AppShellProps {
  schoolConfig: SchoolConfig;
  userName: string;
  userEmail: string;
  baseRole: UserRole;
  activeRole: UserRole;
  onChangePreviewRole: (role: UserRole) => void;
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  pendingNameCorrectionCount: number;
  onOpenAdminProfile: () => void;
  onLogout: () => Promise<void>;
  darkMode: boolean;
  onToggleDark: () => void;
  children: React.ReactNode;
}

const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Admin Sekolah',
  WALI_KELAS: 'Wali Kelas',
  GURU_BK: 'Guru BK',
  SISWA: 'Siswa',
};

export const AppShell: React.FC<AppShellProps> = ({
  schoolConfig,
  userName,
  userEmail,
  baseRole,
  activeRole,
  onChangePreviewRole,
  navItems,
  activeTab,
  onSelectTab,
  pendingNameCorrectionCount,
  onOpenAdminProfile,
  onLogout,
  darkMode,
  onToggleDark,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { isInstallable, install } = usePWAInstall();

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-5 py-5 border-b border-[#E3ECE7] dark:border-[#253530] flex items-center gap-3">
        <img src="/icon.svg" alt="Hadir Hebat" className="w-10 h-10 rounded-2xl shrink-0" />
        <div className="min-w-0">
          <p className="font-display font-bold text-base text-[#141E1B] dark:text-[#E0ECE7] truncate">
            Hadir Hebat
          </p>
          <p className="text-xs text-[#42524C] dark:text-[#A6B8B1] truncate">
            {ROLE_LABELS[activeRole]}
          </p>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onSelectTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl text-sm font-medium transition cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-[#C8EFE6] text-[#00201B] dark:bg-[#005146] dark:text-[#C8EFE6] font-semibold'
                  : 'text-[#42524C] dark:text-[#A6B8B1] hover:bg-[#E3ECE7]/60 dark:hover:bg-[#253530]/60'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="shrink-0">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums bg-[#D96B27] text-white">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}

        {baseRole === 'ADMIN' && activeRole === 'ADMIN' && (
          <div className="pt-4 mt-4 border-t border-[#E3ECE7] dark:border-[#253530] space-y-1">
            <p className="px-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#72827B]">
              Pintasan Admin
            </p>
            {(
              [
                { id: 'akun_siswa', label: 'Akun Siswa', icon: <Users className="w-4 h-4" /> },
                { id: 'izin_sakit', label: 'Izin & Sakit', icon: <FileCheck2 className="w-4 h-4" /> },
                { id: 'pesan_g7', label: 'Pesan G7KAIH', icon: <Bell className="w-4 h-4" /> },
                { id: 'alat_wajah', label: 'Alat Face Rec', icon: <ScanFace className="w-4 h-4" /> },
                { id: 'profil_pengaturan', label: 'Pengaturan', icon: <Settings className="w-4 h-4" /> },
              ] as Array<{ id: AdminMenuRoute; label: string; icon: React.ReactNode }>
            ).map((shortcut) => (
              <button
                key={shortcut.id}
                onClick={() => {
                  onSelectTab(shortcut.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                  activeTab === shortcut.id
                    ? 'bg-[#E3ECE7] dark:bg-[#253530] text-[#0F6B5E] dark:text-[#7ADBC8] font-semibold'
                    : 'text-[#42524C] dark:text-[#A6B8B1] hover:bg-[#E3ECE7]/50 dark:hover:bg-[#253530]/40'
                }`}
              >
                {shortcut.icon}
                <span>{shortcut.label}</span>
              </button>
            ))}
          </div>
        )}
      </nav>

      <div className="p-3 border-t border-[#E3ECE7] dark:border-[#253530] space-y-2">
        {isInstallable && (
          <button
            onClick={install}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#0F6B5E] text-white dark:bg-[#7ADBC8] dark:text-[#00382F] text-xs font-semibold hover:opacity-95 transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Install Hadir Hebat
          </button>
        )}
        <div className="flex items-center gap-2">
          <button
            onClick={onToggleDark}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] text-xs font-medium text-[#42524C] dark:text-[#A6B8B1] hover:bg-[#E3ECE7]/50 dark:hover:bg-[#253530] transition cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4 text-[#FFB68B]" /> : <Moon className="w-4 h-4" />}
            <span>{darkMode ? 'Terang' : 'Gelap'}</span>
          </button>
          <button
            onClick={onLogout}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#FEE2E2] dark:bg-[#451212] text-[#B91C1C] dark:text-[#FCA5A5] text-xs font-semibold hover:opacity-90 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F9F7] dark:bg-[#0D1614] text-[#141E1B] dark:text-[#E0ECE7]">
      {/* Desktop Fixed Navigation Rail / Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-[#13201D] border-r border-[#E3ECE7] dark:border-[#253530] z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-[#13201D] h-full shadow-xl z-10">
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-4 right-4 p-2 rounded-xl text-[#42524C] dark:text-[#A6B8B1]"
            >
              <X className="w-5 h-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 bg-white/95 dark:bg-[#13201D]/95 backdrop-blur border-b border-[#E3ECE7] dark:border-[#253530] px-4 lg:px-8 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530]"
                aria-label="Buka menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display font-bold text-base lg:text-lg text-[#141E1B] dark:text-[#E0ECE7] truncate">
                  {schoolConfig.schoolName || 'Hadir Hebat'}
                </h1>
                <p className="text-xs text-[#42524C] dark:text-[#A6B8B1] truncate">
                  {userName || userEmail} · {ROLE_LABELS[baseRole]}
                  {baseRole === 'ADMIN' && activeRole !== 'ADMIN' && (
                    <span className="ml-2 text-[#D96B27] dark:text-[#FFB68B] font-semibold">
                      (Pratinjau: {ROLE_LABELS[activeRole]})
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              {baseRole === 'ADMIN' && activeRole !== 'ADMIN' && (
                <button
                  onClick={() => onChangePreviewRole('ADMIN')}
                  className="px-3.5 py-2 rounded-xl bg-[#FFDCC7] dark:bg-[#5C2900] text-[#7A3509] dark:text-[#FFDCC7] text-xs font-semibold hover:opacity-90 transition cursor-pointer whitespace-nowrap"
                >
                  Kembali ke Mode Admin
                </button>
              )}

              {baseRole === 'ADMIN' && (
                <button
                  onClick={onOpenAdminProfile}
                  className="relative inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#E3ECE7]/70 dark:bg-[#253530] text-[#141E1B] dark:text-[#E0ECE7] text-xs font-semibold hover:bg-[#E3ECE7] dark:hover:bg-[#31453f] transition cursor-pointer whitespace-nowrap"
                >
                  <UserCheck className="w-4 h-4 text-[#0F6B5E] dark:text-[#7ADBC8]" />
                  <span>Profil Admin</span>
                  {pendingNameCorrectionCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums bg-[#D96B27] text-white">
                      {pendingNameCorrectionCount}
                    </span>
                  )}
                </button>
              )}

              <button
                onClick={onLogout}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5] hover:bg-[#FEE2E2]/50 dark:hover:bg-[#451212]/40 transition cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar
              </button>
            </div>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};

export function getNavItemsForRole(
  role: UserRole,
  unreadStudentMessages = 0,
  pendingAdminApprovals = 0
): NavItem[] {
  if (role === 'ADMIN') {
    return [
      { id: 'beranda', label: 'Beranda', icon: <Home className="w-4 h-4" /> },
      { id: 'presensi', label: 'Presensi', icon: <Camera className="w-4 h-4" /> },
      { id: 'wajah', label: 'Wajah', icon: <ScanFace className="w-4 h-4" /> },
      { id: 'riwayat', label: 'Riwayat', icon: <CalendarCheck className="w-4 h-4" /> },
      { id: 'g7kaih', label: 'G7KAIH', icon: <CheckSquare className="w-4 h-4" />, badge: pendingAdminApprovals > 0 ? pendingAdminApprovals : undefined },
    ];
  }
  if (role === 'WALI_KELAS' || role === 'GURU_BK') {
    return [
      { id: 'kehadiran', label: 'Kehadiran', icon: <CalendarCheck className="w-4 h-4" /> },
      { id: 'g7kaih', label: 'G7KAIH', icon: <CheckSquare className="w-4 h-4" /> },
      { id: 'izin_sakit', label: 'Izin/Sakit', icon: <FileCheck2 className="w-4 h-4" /> },
      { id: 'pesan', label: 'Pesan', icon: <Bell className="w-4 h-4" /> },
      { id: 'profil', label: 'Profil', icon: <UserCheck className="w-4 h-4" /> },
    ];
  }
  return [
    { id: 'g7kaih', label: 'G7KAIH', icon: <CheckSquare className="w-4 h-4" /> },
    { id: 'kehadiran', label: 'Kehadiran', icon: <CalendarCheck className="w-4 h-4" /> },
    { id: 'izin_sakit', label: 'Izin/Sakit', icon: <ClipboardList className="w-4 h-4" /> },
    { id: 'pesan', label: 'Pesan', icon: <Bell className="w-4 h-4" />, badge: unreadStudentMessages },
    { id: 'profil', label: 'Profil', icon: <UserCheck className="w-4 h-4" /> },
  ];
}
