import React, { Component, useEffect, useMemo, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { AlertTriangle } from 'lucide-react';
import { AccountManagementView } from './components/AccountManagementView';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminSettingsView } from './components/AdminSettingsView';
import { AppShell, getNavItemsForRole } from './components/AppShell';
import { AttendanceHistoryView } from './components/AttendanceHistoryView';
import { AttendanceScannerView } from './components/AttendanceScannerView';
import { LoginScreen, UnregisteredScreen } from './components/AuthViews';
import { FaceDevicesView } from './components/FaceDevicesView';
import { FaceEnrollmentView } from './components/FaceEnrollmentView';
import { G7MonitoringView } from './components/G7MonitoringView';
import { LeaveVerificationView, NameCorrectionView } from './components/LeaveAndCorrectionView';
import { StudentMessagesView, TeacherMessagesView } from './components/MessagesView';
import {
  StudentAttendanceView,
  StudentG7KaihView,
  StudentLeaveView,
  StudentProfileView,
} from './components/StudentViews';
import { useHadirData } from './hooks/useHadirData';
import { getPendingG7Habits, getWibDateKey, getWibTimeHHmm } from './lib/wib';
import type { Account, AdminMenuRoute, UserRole } from './types/models';

class AppErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F6F9F7] dark:bg-[#0D1614] text-[#141E1B] dark:text-[#E0ECE7]">
          <div className="max-w-md w-full rounded-3xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-8 text-center space-y-3">
            <h2 className="font-display text-xl font-bold">Terjadi Kesalahan Aplikasi</h2>
            <p className="text-xs text-[#42524C] dark:text-[#A6B8B1] break-words">{this.state.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-[#0F6B5E] text-white text-xs font-semibold cursor-pointer"
            >
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const data = useHadirData();

  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('hadir_hebat_theme') === 'dark';
  });

  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [previewClass, setPreviewClass] = useState<string>('');
  const [adminTab, setAdminTab] = useState<AdminMenuRoute>('beranda');
  const [teacherTab, setTeacherTab] = useState<'kehadiran' | 'g7kaih' | 'izin_sakit' | 'pesan' | 'profil'>('kehadiran');
  const [studentTab, setStudentTab] = useState<'g7kaih' | 'kehadiran' | 'izin_sakit' | 'pesan' | 'profil'>('g7kaih');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('hadir_hebat_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // Effective role (supports Admin Role Preview)
  const activeRole: UserRole =
    data.baseRole === 'ADMIN' && previewRole ? previewRole : data.baseRole || 'SISWA';

  const activeWaliClass = useMemo(() => {
    if (activeRole !== 'WALI_KELAS') return undefined;
    if (data.baseRole === 'ADMIN' && previewRole === 'WALI_KELAS') {
      return previewClass || data.accounts.find((a) => a.role === 'SISWA' && a.className)?.className || '';
    }
    return data.ownAccount?.className || '';
  }, [activeRole, data.baseRole, data.ownAccount, data.accounts, previewRole, previewClass]);

  const activeStudentAccount = useMemo<Account | null>(() => {
    if (activeRole !== 'SISWA') return null;
    if (data.ownAccount && data.ownAccount.role === 'SISWA') return data.ownAccount;
    const firstStudent = data.accounts.find((a) => a.role === 'SISWA' && a.active !== false);
    if (firstStudent) return firstStudent;
    return {
      id: data.user?.uid || 'preview-student',
      fullName: data.user?.displayName || 'Siswa Pratinjau',
      username: 'siswa',
      webPasswordHash: '',
      email: data.userEmail,
      role: 'SISWA',
      identityNumber: '0000000000',
      className: '7A',
      religion: 'Islam',
      gender: 'Laki-laki',
      faceEnrolled: false,
      faceEmbedding: [],
      facePhotoBase64: '',
      barcodeValue: '0000000000',
      studentCardEnabled: true,
      active: true,
      waliKelasEmail: '',
      bkEmails: [],
      adminEmails: [],
      createdByUid: '',
    };
  }, [activeRole, data.ownAccount, data.accounts, data.user, data.userEmail]);

  const pendingLeaveCount = useMemo(
    () => data.leaveRequests.filter((r) => r.status === 'MENUNGGU').length,
    [data.leaveRequests]
  );

  const pendingNameCorrectionCount = useMemo(
    () => data.nameCorrectionRequests.filter((r) => r.status === 'MENUNGGU').length,
    [data.nameCorrectionRequests]
  );

  const unreadStudentMessages = useMemo(() => {
    if (!activeStudentAccount) return 0;
    return data.g7Messages.filter(
      (m) =>
        (m.studentAccountId === activeStudentAccount.id || m.studentEmail === activeStudentAccount.email) &&
        !m.readByStudent
    ).length;
  }, [data.g7Messages, activeStudentAccount]);

  // Wali Kelas & Guru BK: Desktop Web Notification (no alarm) if g7NotificationsEnabled == true
  const teacherOverdueG7 = useMemo(() => {
    if (activeRole !== 'WALI_KELAS' && activeRole !== 'GURU_BK') return [];
    const todayKey = getWibDateKey();
    const nowHHmm = getWibTimeHHmm();
    return data.accounts
      .filter(
        (a) =>
          a.role === 'SISWA' &&
          a.active !== false &&
          (!activeWaliClass || a.className === activeWaliClass)
      )
      .map((student) => {
        const log = data.g7Logs.find(
          (g) => g.dateKey === todayKey && (g.studentAccountId === student.id || g.studentEmail === student.email)
        );
        const pending = getPendingG7Habits(log, nowHHmm, data.schoolConfig);
        return { student, log, pending };
      })
      .filter((x) => x.pending.length > 0 && (!x.log || x.log.completedCount < 7));
  }, [activeRole, data.accounts, data.g7Logs, data.schoolConfig, activeWaliClass]);

  useEffect(() => {
    if (
      (activeRole === 'WALI_KELAS' || activeRole === 'GURU_BK') &&
      data.schoolConfig.g7NotificationsEnabled &&
      teacherOverdueG7.length > 0 &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      new Notification('Pantauan G7KAIH — Hadir Hebat', {
        body: `${teacherOverdueG7.length} siswa belum menyelesaikan G7KAIH melewati batas waktu.`,
        icon: '/pwa-192x192.png',
      });
    }
  }, [activeRole, data.schoolConfig.g7NotificationsEnabled, teacherOverdueG7.length]);

  if (data.authLoading || data.dataLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F9F7] dark:bg-[#0D1614] text-[#141E1B] dark:text-[#E0ECE7]">
        <div className="text-center space-y-3">
          <img src="/icon.svg" alt="Hadir Hebat" className="w-12 h-12 mx-auto rounded-2xl animate-pulse" />
          <p className="font-display font-semibold text-sm">Menghubungkan ke Firestore Hadir Hebat...</p>
        </div>
      </div>
    );
  }

  if (!data.user) {
    return (
      <LoginScreen
        onLogin={data.loginWithGoogle}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        errorMsg={data.firestoreError}
      />
    );
  }

  if (!data.isAuthorized || !data.baseRole) {
    return <UnregisteredScreen email={data.userEmail} onLogout={data.logout} />;
  }

  const activeTab =
    activeRole === 'ADMIN' ? adminTab : activeRole === 'SISWA' ? studentTab : teacherTab;

  const handleSelectTab = (id: string) => {
    if (activeRole === 'ADMIN') setAdminTab(id as AdminMenuRoute);
    else if (activeRole === 'SISWA') setStudentTab(id as typeof studentTab);
    else setTeacherTab(id as typeof teacherTab);
  };

  const navItems = getNavItemsForRole(
    activeRole,
    unreadStudentMessages,
    pendingLeaveCount + pendingNameCorrectionCount
  );

  const userDisplayName = data.ownAccount?.fullName || data.user.displayName || data.userEmail;

  return (
    <AppErrorBoundary>
      <AppShell
        schoolConfig={data.schoolConfig}
        userName={userDisplayName}
        userEmail={data.userEmail}
        baseRole={data.baseRole}
        activeRole={activeRole}
        onChangePreviewRole={(role) => {
          setPreviewRole(role === 'ADMIN' ? null : role);
        }}
        navItems={navItems}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        pendingNameCorrectionCount={pendingNameCorrectionCount}
        onOpenAdminProfile={() => {
          setPreviewRole(null);
          setAdminTab('profil_pengaturan');
        }}
        onLogout={data.logout}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
      >
        {/* ADMIN VIEWS */}
        {activeRole === 'ADMIN' && (
          <>
            {adminTab === 'beranda' && (
              <AdminDashboard
                schoolConfig={data.schoolConfig}
                accounts={data.accounts}
                attendanceRecords={data.attendanceRecords}
                g7Logs={data.g7Logs}
                pendingLeaveCount={pendingLeaveCount}
                pendingNameCorrectionCount={pendingNameCorrectionCount}
                onNavigate={setAdminTab}
                onPreviewRole={(r, cls) => {
                  if (cls) setPreviewClass(cls);
                  setPreviewRole(r === 'ADMIN' ? null : r);
                }}
              />
            )}
            {adminTab === 'presensi' && (
              <AttendanceScannerView
                schoolConfig={data.schoolConfig}
                accounts={data.accounts}
                attendanceRecords={data.attendanceRecords}
                recorderUid={data.user.uid}
                recorderName={userDisplayName}
                onUpsertAttendance={data.upsertAttendanceRecord}
                onBack={() => setAdminTab('beranda')}
              />
            )}
            {adminTab === 'wajah' && (
              <FaceEnrollmentView
                accounts={data.accounts}
                onSaveAccount={data.saveAccount}
                onBack={() => setAdminTab('beranda')}
              />
            )}
            {adminTab === 'riwayat' && (
              <AttendanceHistoryView
                schoolConfig={data.schoolConfig}
                accounts={data.accounts}
                attendanceRecords={data.attendanceRecords}
                recorderUid={data.user.uid}
                recorderName={userDisplayName}
                onUpsertAttendance={data.upsertAttendanceRecord}
                onBack={() => setAdminTab('beranda')}
              />
            )}
            {adminTab === 'g7kaih' && (
              <G7MonitoringView
                schoolConfig={data.schoolConfig}
                accounts={data.accounts}
                g7Logs={data.g7Logs}
                onBack={() => setAdminTab('beranda')}
              />
            )}
            {(adminTab === 'akun_siswa' ||
              adminTab === 'akun_wali' ||
              adminTab === 'akun_bk' ||
              adminTab === 'akun_admin') && (
              <AccountManagementView
                mode={adminTab}
                schoolConfig={data.schoolConfig}
                accounts={data.accounts}
                onSaveAccount={data.saveAccount}
                onDeleteAccount={data.deleteAccount}
                onUpdateSchoolConfig={data.updateSchoolConfig}
                onBack={() => setAdminTab('beranda')}
              />
            )}
            {adminTab === 'pesan_g7' && (
              <TeacherMessagesView
                schoolConfig={data.schoolConfig}
                accounts={data.accounts}
                g7Logs={data.g7Logs}
                messages={data.g7Messages}
                senderUid={data.user.uid}
                senderName={userDisplayName}
                senderEmail={data.userEmail}
                senderRole="ADMIN"
                onSendMessage={data.sendG7Message}
                onBack={() => setAdminTab('beranda')}
              />
            )}
            {adminTab === 'izin_sakit' && (
              <LeaveVerificationView
                schoolConfig={data.schoolConfig}
                accounts={data.accounts}
                leaveRequests={data.leaveRequests}
                reviewerName={userDisplayName}
                reviewerUid={data.user.uid}
                onSaveLeaveRequest={data.saveLeaveRequest}
                onUpsertAttendance={data.upsertAttendanceRecord}
                onBack={() => setAdminTab('beranda')}
              />
            )}
            {adminTab === 'perbaikan_nama' && (
              <NameCorrectionView
                accounts={data.accounts}
                requests={data.nameCorrectionRequests}
                reviewerName={userDisplayName}
                onSaveRequest={data.saveNameCorrectionRequest}
                onSaveAccount={data.saveAccount}
                onBack={() => setAdminTab('beranda')}
              />
            )}
            {adminTab === 'alat_wajah' && (
              <FaceDevicesView
                schoolConfig={data.schoolConfig}
                accounts={data.accounts}
                faceDevices={data.faceDevices}
                deviceScanEvents={data.deviceScanEvents}
                onSaveDevice={data.saveFaceDevice}
                onDeleteDevice={data.deleteFaceDevice}
                onSaveEvent={data.saveDeviceScanEvent}
                onUpsertAttendance={data.upsertAttendanceRecord}
                onSaveAccount={data.saveAccount}
                onBack={() => setAdminTab('beranda')}
              />
            )}
            {adminTab === 'profil_pengaturan' && (
              <AdminSettingsView
                role="ADMIN"
                userName={userDisplayName}
                userEmail={data.userEmail}
                ownAccount={data.ownAccount}
                schoolConfig={data.schoolConfig}
                pendingNameCorrectionCount={pendingNameCorrectionCount}
                onOpenNameCorrections={() => setAdminTab('perbaikan_nama')}
                onUpdateSchoolConfig={data.updateSchoolConfig}
                onBack={() => setAdminTab('beranda')}
              />
            )}
          </>
        )}

        {/* WALI KELAS & GURU BK VIEWS */}
        {(activeRole === 'WALI_KELAS' || activeRole === 'GURU_BK') && (
          <div className="space-y-5">
            {data.schoolConfig.g7NotificationsEnabled && teacherOverdueG7.length > 0 && (
              <div className="rounded-2xl bg-[#FEF3C7] dark:bg-[#3B2804] border border-[#F59E0B]/40 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0" />
                  <p className="text-xs font-semibold text-[#78350F] dark:text-[#FDE68A]">
                    {teacherOverdueG7.length} siswa belum menyelesaikan G7KAIH melewati jadwal hari ini.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {'Notification' in window && Notification.permission === 'default' && (
                    <button
                      onClick={() => Notification.requestPermission()}
                      className="px-3 py-1.5 rounded-xl bg-white text-[#78350F] text-xs font-semibold cursor-pointer"
                    >
                      Aktifkan Notifikasi Desktop
                    </button>
                  )}
                  <button
                    onClick={() => setTeacherTab('pesan')}
                    className="px-3 py-1.5 rounded-xl bg-[#B45309] text-white text-xs font-semibold cursor-pointer"
                  >
                    Ingatkan Siswa
                  </button>
                </div>
              </div>
            )}

            {teacherTab === 'kehadiran' && (
              <AttendanceHistoryView
                schoolConfig={data.schoolConfig}
                accounts={data.accounts}
                attendanceRecords={data.attendanceRecords}
                scopedClass={activeWaliClass}
                recorderUid={data.user.uid}
                recorderName={userDisplayName}
                onUpsertAttendance={data.upsertAttendanceRecord}
              />
            )}
            {teacherTab === 'g7kaih' && (
              <G7MonitoringView
                schoolConfig={data.schoolConfig}
                accounts={data.accounts}
                g7Logs={data.g7Logs}
                scopedClass={activeWaliClass}
              />
            )}
            {teacherTab === 'izin_sakit' && (
              <LeaveVerificationView
                schoolConfig={data.schoolConfig}
                accounts={data.accounts}
                leaveRequests={data.leaveRequests}
                scopedClass={activeWaliClass}
                reviewerName={userDisplayName}
                reviewerUid={data.user.uid}
                onSaveLeaveRequest={data.saveLeaveRequest}
                onUpsertAttendance={data.upsertAttendanceRecord}
              />
            )}
            {teacherTab === 'pesan' && (
              <TeacherMessagesView
                schoolConfig={data.schoolConfig}
                accounts={data.accounts}
                g7Logs={data.g7Logs}
                messages={data.g7Messages}
                senderUid={data.user.uid}
                senderName={userDisplayName}
                senderEmail={data.userEmail}
                senderRole={activeRole}
                scopedClass={activeWaliClass}
                onSendMessage={data.sendG7Message}
              />
            )}
            {teacherTab === 'profil' && (
              <AdminSettingsView
                role={activeRole}
                userName={userDisplayName}
                userEmail={data.userEmail}
                ownAccount={data.ownAccount}
                schoolConfig={data.schoolConfig}
                onUpdateSchoolConfig={data.updateSchoolConfig}
              />
            )}
          </div>
        )}

        {/* SISWA VIEWS */}
        {activeRole === 'SISWA' && activeStudentAccount && (
          <>
            {studentTab === 'g7kaih' && (
              <StudentG7KaihView
                student={activeStudentAccount}
                schoolConfig={data.schoolConfig}
                g7Logs={data.g7Logs.filter(
                  (g) => g.studentAccountId === activeStudentAccount.id || g.studentEmail === activeStudentAccount.email
                )}
                onSaveG7Log={data.saveG7Log}
              />
            )}
            {studentTab === 'kehadiran' && (
              <StudentAttendanceView
                attendanceRecords={data.attendanceRecords.filter(
                  (r) => r.studentAccountId === activeStudentAccount.id || r.studentEmail === activeStudentAccount.email
                )}
                schoolConfig={data.schoolConfig}
              />
            )}
            {studentTab === 'izin_sakit' && (
              <StudentLeaveView
                student={activeStudentAccount}
                leaveRequests={data.leaveRequests.filter(
                  (r) => r.studentAccountId === activeStudentAccount.id || r.studentEmail === activeStudentAccount.email
                )}
                onSaveLeaveRequest={data.saveLeaveRequest}
              />
            )}
            {studentTab === 'pesan' && (
              <StudentMessagesView
                messages={data.g7Messages.filter(
                  (m) => m.studentAccountId === activeStudentAccount.id || m.studentEmail === activeStudentAccount.email
                )}
                onMarkRead={data.markG7MessageRead}
              />
            )}
            {studentTab === 'profil' && (
              <StudentProfileView
                student={activeStudentAccount}
                schoolConfig={data.schoolConfig}
                nameCorrectionRequests={data.nameCorrectionRequests.filter(
                  (n) => n.studentAccountId === activeStudentAccount.id || n.studentEmail === activeStudentAccount.email
                )}
                onSaveNameCorrection={data.saveNameCorrectionRequest}
              />
            )}
          </>
        )}
      </AppShell>
      <Analytics />
    </AppErrorBoundary>
  );
}
