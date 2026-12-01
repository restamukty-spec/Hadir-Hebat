import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarCheck,
  Camera,
  CheckSquare,
  Cpu,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  MapPin,
  ScanFace,
  Settings,
  Shield,
  UserCog,
  Users,
} from 'lucide-react';
import { exportMonthlyReportExcel, exportMonthlyReportPdf } from '../lib/export';
import {
  formatIndonesianMonth,
  getPendingG7Habits,
  getWibDateKey,
  getWibDateTimeLabel,
  getWibMonthKey,
  getWibTimeHHmm,
} from '../lib/wib';
import type {
  Account,
  AdminMenuRoute,
  AttendanceRecord,
  G7kaihLog,
  SchoolConfig,
  UserRole,
} from '../types/models';

interface AdminDashboardProps {
  schoolConfig: SchoolConfig;
  accounts: Account[];
  attendanceRecords: AttendanceRecord[];
  g7Logs: G7kaihLog[];
  pendingLeaveCount: number;
  pendingNameCorrectionCount: number;
  onNavigate: (route: AdminMenuRoute) => void;
  onPreviewRole: (role: UserRole, previewClass?: string) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  schoolConfig,
  accounts,
  attendanceRecords,
  g7Logs,
  pendingLeaveCount,
  pendingNameCorrectionCount,
  onNavigate,
  onPreviewRole,
}) => {
  const [selectedClass, setSelectedClass] = useState('ALL');
  const [chartMode, setChartMode] = useState<'HARIAN' | 'BULANAN'>('HARIAN');
  const [reportMonth, setReportMonth] = useState(getWibMonthKey());
  const [previewWaliClass, setPreviewWaliClass] = useState('');
  const [clockLabel, setClockLabel] = useState(getWibDateTimeLabel());

  useEffect(() => {
    const timer = setInterval(() => setClockLabel(getWibDateTimeLabel()), 15000);
    return () => clearInterval(timer);
  }, []);

  const todayKey = getWibDateKey();
  const nowHHmm = getWibTimeHHmm();

  const allStudents = useMemo(
    () => accounts.filter((a) => a.role === 'SISWA' && a.active !== false),
    [accounts]
  );

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    allStudents.forEach((s) => s.className && set.add(s.className));
    accounts.filter((a) => a.role === 'WALI_KELAS' && a.className).forEach((w) => set.add(w.className));
    return Array.from(set).sort();
  }, [allStudents, accounts]);

  const monthOptions = useMemo(() => {
    const set = new Set<string>([getWibMonthKey()]);
    attendanceRecords.forEach((r) => r.monthKey && set.add(r.monthKey));
    g7Logs.forEach((g) => g.monthKey && set.add(g.monthKey));
    return Array.from(set).sort().reverse();
  }, [attendanceRecords, g7Logs]);

  const scopedStudents = useMemo(
    () => (selectedClass === 'ALL' ? allStudents : allStudents.filter((s) => s.className === selectedClass)),
    [allStudents, selectedClass]
  );

  const scopedStudentIds = useMemo(() => new Set(scopedStudents.map((s) => s.id)), [scopedStudents]);

  const todayPresentCount = useMemo(() => {
    return attendanceRecords.filter(
      (r) =>
        r.dateKey === todayKey &&
        r.status === 'HADIR' &&
        (selectedClass === 'ALL' || r.className === selectedClass || scopedStudentIds.has(r.studentAccountId))
    ).length;
  }, [attendanceRecords, todayKey, selectedClass, scopedStudentIds]);

  const enrolledFaceCount = useMemo(
    () => scopedStudents.filter((s) => s.faceEnrolled).length,
    [scopedStudents]
  );

  const todayG7ActiveCount = useMemo(() => {
    return g7Logs.filter(
      (g) =>
        g.dateKey === todayKey &&
        (g.completedCount || 0) > 0 &&
        (selectedClass === 'ALL' || g.className === selectedClass)
    ).length;
  }, [g7Logs, todayKey, selectedClass]);

  const g7OverdueStudents = useMemo(() => {
    return scopedStudents
      .map((student) => {
        const log = g7Logs.find(
          (g) => g.dateKey === todayKey && (g.studentAccountId === student.id || g.studentEmail === student.email)
        );
        const pending = getPendingG7Habits(log, nowHHmm, schoolConfig);
        return { student, log, pending };
      })
      .filter((item) => item.pending.length > 0 && (!item.log || item.log.completedCount < 7));
  }, [scopedStudents, g7Logs, todayKey, nowHHmm, schoolConfig]);

  // Chart Data (Last 7 days for HARIAN or last 6 months for BULANAN)
  const chartBars = useMemo(() => {
    if (chartMode === 'HARIAN') {
      const days: Array<{ label: string; hadir: number; izinSakit: number; alpha: number }> = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000);
        const key = getWibDateKey(d);
        const dayRecs = attendanceRecords.filter(
          (r) => r.dateKey === key && (selectedClass === 'ALL' || r.className === selectedClass)
        );
        days.push({
          label: key.slice(5),
          hadir: dayRecs.filter((r) => r.status === 'HADIR').length,
          izinSakit: dayRecs.filter((r) => r.status === 'IZIN' || r.status === 'SAKIT').length,
          alpha: dayRecs.filter((r) => r.status === 'ALPHA').length,
        });
      }
      return days;
    }
    return monthOptions.slice(0, 6).reverse().map((m) => {
      const mRecs = attendanceRecords.filter(
        (r) => r.monthKey === m && (selectedClass === 'ALL' || r.className === selectedClass)
      );
      return {
        label: m,
        hadir: mRecs.filter((r) => r.status === 'HADIR').length,
        izinSakit: mRecs.filter((r) => r.status === 'IZIN' || r.status === 'SAKIT').length,
        alpha: mRecs.filter((r) => r.status === 'ALPHA').length,
      };
    });
  }, [chartMode, attendanceRecords, selectedClass, monthOptions]);

  const maxBarValue = useMemo(
    () => Math.max(1, ...chartBars.map((b) => b.hadir + b.izinSakit + b.alpha)),
    [chartBars]
  );

  const menuCards: Array<{
    route: AdminMenuRoute;
    title: string;
    desc: string;
    icon: React.ReactNode;
    accent: string;
    badge?: number;
  }> = [
    {
      route: 'presensi',
      title: 'Presensi Wajah Otomatis',
      desc: 'Webcam biometrik, Barcode Code 128 & geofence.',
      icon: <Camera className="w-5 h-5" />,
      accent: 'bg-[#C8EFE6] text-[#00201B] dark:bg-[#005146] dark:text-[#C8EFE6]',
    },
    {
      route: 'wajah',
      title: 'Kelola Wajah Biometrik',
      desc: 'Rekam foto & embedding wajah siswa.',
      icon: <ScanFace className="w-5 h-5" />,
      accent: 'bg-[#D6E3FF] text-[#153563] dark:bg-[#153563] dark:text-[#D6E3FF]',
    },
    {
      route: 'riwayat',
      title: 'Riwayat Kehadiran Siswa',
      desc: 'Filter periode, terlambat, pulang cepat & ekspor.',
      icon: <CalendarCheck className="w-5 h-5" />,
      accent: 'bg-[#C8EFE6] text-[#00201B] dark:bg-[#005146] dark:text-[#C8EFE6]',
    },
    {
      route: 'akun_siswa',
      title: 'Akun Siswa',
      desc: 'CRUD, impor Excel (.xlsx) & Kartu Pelajar.',
      icon: <GraduationCap className="w-5 h-5" />,
      accent: 'bg-[#FFDCC7] text-[#5C2900] dark:bg-[#5C2900] dark:text-[#FFDCC7]',
    },
    {
      route: 'akun_wali',
      title: 'Akun Guru Wali',
      desc: 'Kelola Wali Kelas & penugasan kelas.',
      icon: <Users className="w-5 h-5" />,
      accent: 'bg-[#D6E3FF] text-[#153563] dark:bg-[#153563] dark:text-[#D6E3FF]',
    },
    {
      route: 'akun_bk',
      title: 'Akun Guru BK',
      desc: 'Akses konseling seluruh kelas.',
      icon: <UserCog className="w-5 h-5" />,
      accent: 'bg-[#E3ECE7] text-[#141E1B] dark:bg-[#253530] dark:text-[#E0ECE7]',
    },
    {
      route: 'akun_admin',
      title: 'Akun Admin',
      desc: 'Kelola daftar adminEmails sekolah.',
      icon: <Shield className="w-5 h-5" />,
      accent: 'bg-[#E3ECE7] text-[#141E1B] dark:bg-[#253530] dark:text-[#E0ECE7]',
    },
    {
      route: 'g7kaih',
      title: 'Pantau & Riwayat G7KAIH',
      desc: '7 Kebiasaan Anak Indonesia Hebat harian/bulanan.',
      icon: <CheckSquare className="w-5 h-5" />,
      accent: 'bg-[#C8EFE6] text-[#00201B] dark:bg-[#005146] dark:text-[#C8EFE6]',
    },
    {
      route: 'pesan_g7',
      title: 'Pesan Pengingat G7KAIH',
      desc: 'Kirim pesan pengingat pribadi atau massal.',
      icon: <Bell className="w-5 h-5" />,
      accent: 'bg-[#FFDCC7] text-[#5C2900] dark:bg-[#5C2900] dark:text-[#FFDCC7]',
    },
    {
      route: 'izin_sakit',
      title: 'Verifikasi Izin & Sakit',
      desc: 'Setujui pengajuan & sinkron ke presensi.',
      icon: <FileCheck2 className="w-5 h-5" />,
      accent: 'bg-[#FEF3C7] text-[#B45309] dark:bg-[#4A3206] dark:text-[#FDE68A]',
      badge: pendingLeaveCount,
    },
    {
      route: 'perbaikan_nama',
      title: 'Perbaikan Nama Siswa',
      desc: 'Tinjau scan KK/Akte dari siswa.',
      icon: <FileText className="w-5 h-5" />,
      accent: 'bg-[#D6E3FF] text-[#153563] dark:bg-[#153563] dark:text-[#D6E3FF]',
      badge: pendingNameCorrectionCount,
    },
    {
      route: 'alat_wajah',
      title: 'Alat Face Recognition',
      desc: 'Kelola mesin presensi & event real-time.',
      icon: <Cpu className="w-5 h-5" />,
      accent: 'bg-[#E3ECE7] text-[#141E1B] dark:bg-[#253530] dark:text-[#E0ECE7]',
    },
    {
      route: 'profil_pengaturan',
      title: 'Profil & Pengaturan Sekolah',
      desc: 'Geofence, jadwal shalat, jam presensi & notifikasi.',
      icon: <Settings className="w-5 h-5" />,
      accent: 'bg-[#C8EFE6] text-[#00201B] dark:bg-[#005146] dark:text-[#C8EFE6]',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="rounded-3xl bg-[#0F6B5E] dark:bg-[#005146] text-white p-6 lg:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#C8EFE6] tracking-wide uppercase">
            Dasbor Administrator · {clockLabel}
          </p>
          <h2 className="font-display text-2xl lg:text-3xl font-bold text-balance">
            {schoolConfig.schoolName || 'SMP Negeri 3 Ponggok'}
          </h2>
          <p className="text-sm text-[#E0ECE7]/90 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#7ADBC8]" />
              Wilayah Jadwal Shalat: {schoolConfig.regionName}
            </span>
            <span>
              Radius Geofence: {schoolConfig.geofenceEnabled ? `${schoolConfig.radiusMeters} m (Aktif)` : 'Nonaktif'}
            </span>
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
          <div className="bg-white/10 rounded-2xl px-4 py-2.5">
            <label className="block text-[11px] text-[#C8EFE6] mb-1">Filter Kelas</label>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="bg-transparent text-white text-sm font-semibold focus:outline-none cursor-pointer"
            >
              <option value="ALL" className="text-[#141E1B]">Semua Kelas</option>
              {classOptions.map((cls) => (
                <option key={cls} value={cls} className="text-[#141E1B]">
                  Kelas {cls}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={() => onNavigate('presensi')}
            className="px-5 py-3.5 rounded-2xl bg-[#D96B27] hover:bg-[#c55e1e] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <Camera className="w-4 h-4" />
            Mulai Presensi
          </button>
        </div>
      </section>

      {/* Real-time G7KAIH Alert Banner */}
      {g7OverdueStudents.length > 0 && (
        <section className="rounded-2xl bg-[#FEF3C7] dark:bg-[#3B2804] border border-[#F59E0B]/40 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-xl bg-[#B45309] text-white shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base text-[#78350F] dark:text-[#FDE68A]">
                Peringatan Real-Time G7KAIH ({g7OverdueStudents.length} Siswa Belum Lengkap)
              </h3>
              <p className="text-xs text-[#92400E] dark:text-[#FCD34D] mt-1">
                Melewati batas jam kegiatan hari ini:{' '}
                {g7OverdueStudents
                  .slice(0, 4)
                  .map((x) => `${x.student.fullName} (${x.student.className})`)
                  .join(', ')}
                {g7OverdueStudents.length > 4 ? ` dan ${g7OverdueStudents.length - 4} siswa lainnya.` : '.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={() => onNavigate('pesan_g7')}
              className="px-4 py-2 rounded-xl bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
            >
              Ingatkan
            </button>
            <button
              onClick={() => onNavigate('g7kaih')}
              className="px-4 py-2 rounded-xl bg-white dark:bg-[#13201D] text-[#78350F] dark:text-[#FDE68A] border border-[#F59E0B]/40 text-xs font-semibold hover:opacity-90 transition cursor-pointer whitespace-nowrap"
            >
              Lihat Detail
            </button>
          </div>
        </section>
      )}

      {/* 4 KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5">
          <p className="text-xs font-medium text-[#42524C] dark:text-[#A6B8B1]">Total Siswa</p>
          <p className="font-display text-3xl font-bold tabular-nums mt-2 text-[#141E1B] dark:text-[#E0ECE7]">
            {scopedStudents.length}
          </p>
          <p className="text-xs text-[#72827B] mt-1">
            {selectedClass === 'ALL' ? `${classOptions.length} Rombel aktif` : `Kelas ${selectedClass}`}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5">
          <p className="text-xs font-medium text-[#42524C] dark:text-[#A6B8B1]">Wajah Terekam</p>
          <p className="font-display text-3xl font-bold tabular-nums mt-2 text-[#2B4C7E] dark:text-[#A9C7FF]">
            {enrolledFaceCount}
          </p>
          <p className="text-xs text-[#72827B] mt-1 tabular-nums">
            {scopedStudents.length ? Math.round((enrolledFaceCount / scopedStudents.length) * 100) : 0}% siswa terdaftar
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5">
          <p className="text-xs font-medium text-[#42524C] dark:text-[#A6B8B1]">Hadir Hari Ini</p>
          <p className="font-display text-3xl font-bold tabular-nums mt-2 text-[#15803D] dark:text-[#7ADBC8]">
            {todayPresentCount}
          </p>
          <p className="text-xs text-[#72827B] mt-1 tabular-nums">
            {scopedStudents.length ? Math.round((todayPresentCount / scopedStudents.length) * 100) : 0}% kehadiran
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5">
          <p className="text-xs font-medium text-[#42524C] dark:text-[#A6B8B1]">G7KAIH Aktif</p>
          <p className="font-display text-3xl font-bold tabular-nums mt-2 text-[#D96B27] dark:text-[#FFB68B]">
            {todayG7ActiveCount}
          </p>
          <p className="text-xs text-[#72827B] mt-1">Mengisi log hari ini</p>
        </div>
      </section>

      {/* Chart + Monthly Export Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Bar Chart */}
        <div className="lg:col-span-8 rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div>
              <h3 className="font-display font-bold text-lg text-[#141E1B] dark:text-[#E0ECE7]">
                Grafik Kehadiran Siswa
              </h3>
              <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">
                Hadir (Hijau) · Izin/Sakit (Oranye) · Alpha (Merah)
              </p>
            </div>
            <select
              value={chartMode}
              onChange={(e) => setChartMode(e.target.value as 'HARIAN' | 'BULANAN')}
              className="px-3.5 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-semibold cursor-pointer"
            >
              <option value="HARIAN">Mode Harian (7 Hari)</option>
              <option value="BULANAN">Mode Bulanan</option>
            </select>
          </div>

          <div className="h-56 flex items-end justify-between gap-3 pt-4">
            {chartBars.map((bar) => {
              const total = bar.hadir + bar.izinSakit + bar.alpha;
              const hHadir = Math.round((bar.hadir / maxBarValue) * 165);
              const hIzin = Math.round((bar.izinSakit / maxBarValue) * 165);
              const hAlpha = Math.round((bar.alpha / maxBarValue) * 165);
              return (
                <div key={bar.label} className="flex-1 flex flex-col items-center gap-2 min-w-0">
                  <span className="text-[11px] font-semibold tabular-nums text-[#42524C] dark:text-[#A6B8B1]">
                    {total}
                  </span>
                  <div className="w-full max-w-[44px] h-[168px] flex flex-col justify-end rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614] p-1 gap-0.5">
                    {hAlpha > 0 && (
                      <div
                        style={{ height: `${Math.max(4, hAlpha)}px` }}
                        className="w-full rounded-sm bg-[#B91C1C]"
                        title={`Alpha: ${bar.alpha}`}
                      />
                    )}
                    {hIzin > 0 && (
                      <div
                        style={{ height: `${Math.max(4, hIzin)}px` }}
                        className="w-full rounded-sm bg-[#D96B27]"
                        title={`Izin/Sakit: ${bar.izinSakit}`}
                      />
                    )}
                    {hHadir > 0 && (
                      <div
                        style={{ height: `${Math.max(6, hHadir)}px` }}
                        className="w-full rounded-md bg-[#0F6B5E] dark:bg-[#7ADBC8]"
                        title={`Hadir: ${bar.hadir}`}
                      />
                    )}
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-[#42524C] dark:text-[#A6B8B1] truncate max-w-full">
                    {bar.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Monthly Export & Role Preview */}
        <div className="lg:col-span-4 space-y-6">
          <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6 space-y-4">
            <div>
              <h3 className="font-display font-bold text-base text-[#141E1B] dark:text-[#E0ECE7]">
                Unduh Laporan Bulanan
              </h3>
              <p className="text-xs text-[#42524C] dark:text-[#A6B8B1] mt-1">
                Rekapitulasi presensi & skor G7KAIH seluruh siswa.
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#42524C] dark:text-[#A6B8B1] mb-1.5">
                Pilih Bulan
              </label>
              <select
                value={reportMonth}
                onChange={(e) => setReportMonth(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-sm font-medium"
              >
                {monthOptions.map((m) => (
                  <option key={m} value={m}>
                    {formatIndonesianMonth(m)} ({m})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={() =>
                  exportMonthlyReportExcel(reportMonth, scopedStudents, attendanceRecords, g7Logs, schoolConfig)
                }
                className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#0F6B5E] hover:bg-[#0c594e] text-white text-xs font-semibold transition cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Excel (.xlsx)
              </button>
              <button
                onClick={() =>
                  exportMonthlyReportPdf(reportMonth, scopedStudents, attendanceRecords, g7Logs, schoolConfig)
                }
                className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#2B4C7E] hover:bg-[#223d66] text-white text-xs font-semibold transition cursor-pointer"
              >
                <Download className="w-4 h-4" />
                PDF
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6 space-y-3">
            <h3 className="font-display font-bold text-base">Pratinjau Peran Admin</h3>
            <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">
              Uji tampilan & alur fitur sebagai peran lain secara langsung.
            </p>
            {classOptions.length > 0 && (
              <select
                value={previewWaliClass}
                onChange={(e) => setPreviewWaliClass(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs"
              >
                <option value="">Kelas Pratinjau Wali (Default: {classOptions[0]})</option>
                {classOptions.map((c) => (
                  <option key={c} value={c}>
                    Pratinjau Wali Kelas {c}
                  </option>
                ))}
              </select>
            )}
            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={() => onPreviewRole('WALI_KELAS', previewWaliClass || classOptions[0] || '')}
                className="px-2.5 py-2 rounded-xl bg-[#D6E3FF] dark:bg-[#153563] text-[#153563] dark:text-[#D6E3FF] text-xs font-semibold hover:opacity-90 transition cursor-pointer"
              >
                Wali Kelas
              </button>
              <button
                onClick={() => onPreviewRole('GURU_BK')}
                className="px-2.5 py-2 rounded-xl bg-[#C8EFE6] dark:bg-[#005146] text-[#00201B] dark:text-[#C8EFE6] text-xs font-semibold hover:opacity-90 transition cursor-pointer"
              >
                Guru BK
              </button>
              <button
                onClick={() => onPreviewRole('SISWA')}
                className="px-2.5 py-2 rounded-xl bg-[#FFDCC7] dark:bg-[#5C2900] text-[#5C2900] dark:text-[#FFDCC7] text-xs font-semibold hover:opacity-90 transition cursor-pointer"
              >
                Siswa
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Grid Menu Utama Admin (13 Items) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-xl text-[#141E1B] dark:text-[#E0ECE7]">
            Menu Utama Administrator
          </h3>
          <span className="text-xs text-[#42524C] dark:text-[#A6B8B1]">13 Modul Terintegrasi</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {menuCards.map((card) => (
            <button
              key={card.route}
              onClick={() => onNavigate(card.route)}
              className="group text-left rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 hover:border-[#0F6B5E] dark:hover:border-[#7ADBC8] transition flex flex-col justify-between gap-4 cursor-pointer"
            >
              <div className="flex items-start justify-between gap-3">
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${card.accent}`}>
                  {card.icon}
                </div>
                {typeof card.badge === 'number' && card.badge > 0 ? (
                  <span className="px-2.5 py-1 rounded-full text-xs font-bold tabular-nums bg-[#D96B27] text-white">
                    {card.badge} menunggu
                  </span>
                ) : (
                  <ArrowRight className="w-4 h-4 text-[#72827B] group-hover:translate-x-0.5 transition-transform" />
                )}
              </div>
              <div>
                <h4 className="font-display font-bold text-sm text-[#141E1B] dark:text-[#E0ECE7]">
                  {card.title}
                </h4>
                <p className="text-xs text-[#42524C] dark:text-[#A6B8B1] mt-1 leading-relaxed">
                  {card.desc}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
