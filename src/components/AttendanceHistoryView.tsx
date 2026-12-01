import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Search } from 'lucide-react';
import { exportAttendanceExcel, exportAttendancePdf } from '../lib/export';
import {
  evaluateAttendancePunctuality,
  formatIndonesianDate,
  formatIndonesianMonth,
  getWibDateKey,
  getWibMonthKey,
} from '../lib/wib';
import type { Account, AttendanceRecord, AttendanceStatus, SchoolConfig } from '../types/models';

interface AttendanceHistoryViewProps {
  schoolConfig: SchoolConfig;
  accounts: Account[];
  attendanceRecords: AttendanceRecord[];
  scopedClass?: string; // If set (e.g. Wali Kelas), locks class filter
  recorderUid: string;
  recorderName: string;
  onUpsertAttendance: (record: Partial<AttendanceRecord>, existingId?: string) => Promise<void>;
  onBack?: () => void;
}

export const AttendanceHistoryView: React.FC<AttendanceHistoryViewProps> = ({
  schoolConfig,
  accounts,
  attendanceRecords,
  scopedClass,
  recorderUid,
  recorderName,
  onUpsertAttendance,
  onBack,
}) => {
  const [periodMode, setPeriodMode] = useState<'HARIAN' | 'BULANAN' | 'SEMUA'>('HARIAN');
  const [selectedDate, setSelectedDate] = useState(getWibDateKey());
  const [selectedMonth, setSelectedMonth] = useState(getWibMonthKey());
  const [selectedClass, setSelectedClass] = useState(scopedClass || 'ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [punctualityFilter, setPunctualityFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);

  const effectiveClass = scopedClass || selectedClass;

  const activeStudents = useMemo(
    () =>
      accounts
        .filter((a) => a.role === 'SISWA' && a.active !== false && (!scopedClass || a.className === scopedClass))
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [accounts, scopedClass]
  );

  const classOptions = useMemo(
    () => Array.from(new Set(activeStudents.map((s) => s.className).filter(Boolean))).sort(),
    [activeStudents]
  );

  const monthOptions = useMemo(() => {
    const set = new Set<string>([getWibMonthKey()]);
    attendanceRecords.forEach((r) => r.monthKey && set.add(r.monthKey));
    return Array.from(set).sort().reverse();
  }, [attendanceRecords]);

  const baseRecords = useMemo(() => {
    return attendanceRecords.filter((r) => {
      if (effectiveClass !== 'ALL' && r.className !== effectiveClass) return false;
      if (periodMode === 'HARIAN' && r.dateKey !== selectedDate) return false;
      if (periodMode === 'BULANAN' && r.monthKey !== selectedMonth) return false;
      return true;
    });
  }, [attendanceRecords, effectiveClass, periodMode, selectedDate, selectedMonth]);

  const studentsInScope = useMemo(
    () => (effectiveClass === 'ALL' ? activeStudents : activeStudents.filter((s) => s.className === effectiveClass)),
    [activeStudents, effectiveClass]
  );

  const unrecordedStudents = useMemo(() => {
    const targetDate = periodMode === 'HARIAN' ? selectedDate : getWibDateKey();
    const recordedIds = new Set(
      attendanceRecords.filter((r) => r.dateKey === targetDate).map((r) => r.studentAccountId)
    );
    const recordedEmails = new Set(
      attendanceRecords.filter((r) => r.dateKey === targetDate).map((r) => r.studentEmail)
    );
    const q = search.trim().toLowerCase();
    return studentsInScope.filter((s) => {
      if (recordedIds.has(s.id) || recordedEmails.has(s.email)) return false;
      if (q && !s.fullName.toLowerCase().includes(q) && !s.identityNumber.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [studentsInScope, attendanceRecords, periodMode, selectedDate, search]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseRecords
      .filter((r) => {
        if (q && !r.studentName.toLowerCase().includes(q) && !r.studentNisn.toLowerCase().includes(q)) return false;
        if (statusFilter === 'TIDAK_HADIR') {
          if (r.status === 'HADIR') return false;
        } else if (statusFilter !== 'ALL' && statusFilter !== 'BELUM_PRESENSI') {
          if (r.status !== statusFilter) return false;
        }
        const p = evaluateAttendancePunctuality(r, schoolConfig);
        if (punctualityFilter === 'TEPAT_WAKTU' && p.tag !== 'TEPAT_WAKTU') return false;
        if (punctualityFilter === 'TERLAMBAT' && !p.isLate) return false;
        if (punctualityFilter === 'PULANG_CEPAT' && !p.isEarlyLeave) return false;
        if (punctualityFilter === 'BELUM_PULANG' && !p.missingCheckOut) return false;
        return true;
      })
      .sort((a, b) => (b.dateKey + (b.checkInTimeWib || '')).localeCompare(a.dateKey + (a.checkInTimeWib || '')));
  }, [baseRecords, search, statusFilter, punctualityFilter, schoolConfig]);

  const stats = useMemo(() => {
    const hadir = baseRecords.filter((r) => r.status === 'HADIR').length;
    const izin = baseRecords.filter((r) => r.status === 'IZIN').length;
    const sakit = baseRecords.filter((r) => r.status === 'SAKIT').length;
    const alpha = baseRecords.filter((r) => r.status === 'ALPHA').length;
    const terlambat = baseRecords.filter((r) => evaluateAttendancePunctuality(r, schoolConfig).isLate).length;
    const pulangCepat = baseRecords.filter((r) => evaluateAttendancePunctuality(r, schoolConfig).isEarlyLeave).length;
    return { hadir, izin, sakit, alpha, terlambat, pulangCepat };
  }, [baseRecords, schoolConfig]);

  const handleQuickStatus = async (student: Account, status: AttendanceStatus) => {
    setSavingId(student.id);
    const targetDate = periodMode === 'HARIAN' ? selectedDate : getWibDateKey();
    try {
      await onUpsertAttendance({
        studentAccountId: student.id,
        studentName: student.fullName,
        studentEmail: student.email,
        studentNisn: student.identityNumber,
        className: student.className,
        dateKey: targetDate,
        monthKey: targetDate.slice(0, 7),
        status,
        checkInTimeWib: '',
        checkOutTimeWib: '',
        faceMatchScore: 0,
        latitude: schoolConfig.latitude,
        longitude: schoolConfig.longitude,
        distanceMeters: 0,
        withinRadius: true,
        recordedByUid: recorderUid,
        recordedByName: recorderName,
        notes: `Ditandai ${status} oleh ${recorderName}`,
        waliKelasEmail: student.waliKelasEmail || '',
      });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Riwayat Kehadiran Siswa</h2>
          <p className="text-sm text-[#42524C] dark:text-[#A6B8B1]">
            {scopedClass ? `Kelas Binaan: ${scopedClass}` : 'Pemantauan seluruh kelas'} · Filter & ekspor real-time
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => exportAttendanceExcel(filteredRecords, schoolConfig, periodMode === 'HARIAN' ? selectedDate : selectedMonth)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F6B5E] text-white text-xs font-semibold cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Excel (.xlsx)
          </button>
          <button
            onClick={() =>
              exportAttendancePdf(
                filteredRecords,
                schoolConfig,
                `Periode: ${periodMode === 'HARIAN' ? formatIndonesianDate(selectedDate) : periodMode === 'BULANAN' ? formatIndonesianMonth(selectedMonth) : 'Semua'}`,
                periodMode === 'HARIAN' ? selectedDate : selectedMonth
              )
            }
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2B4C7E] text-white text-xs font-semibold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            PDF
          </button>
          {onBack && (
            <button
              onClick={onBack}
              className="px-4 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] text-xs font-semibold cursor-pointer"
            >
              Kembali
            </button>
          )}
        </div>
      </div>

      {/* Dropdown Filters */}
      <section className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-[#42524C] dark:text-[#A6B8B1] mb-1">Periode</label>
          <select
            value={periodMode}
            onChange={(e) => setPeriodMode(e.target.value as 'HARIAN' | 'BULANAN' | 'SEMUA')}
            className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-semibold"
          >
            <option value="HARIAN">Harian</option>
            <option value="BULANAN">Bulanan</option>
            <option value="SEMUA">Semua Data</option>
          </select>
        </div>

        {periodMode === 'HARIAN' && (
          <div>
            <label className="block text-[11px] font-semibold text-[#42524C] dark:text-[#A6B8B1] mb-1">Tanggal</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-semibold"
            />
          </div>
        )}

        {periodMode === 'BULANAN' && (
          <div>
            <label className="block text-[11px] font-semibold text-[#42524C] dark:text-[#A6B8B1] mb-1">Bulan</label>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-semibold"
            >
              {monthOptions.map((m) => (
                <option key={m} value={m}>{formatIndonesianMonth(m)}</option>
              ))}
            </select>
          </div>
        )}

        {!scopedClass && (
          <div>
            <label className="block text-[11px] font-semibold text-[#42524C] dark:text-[#A6B8B1] mb-1">Kelas</label>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-semibold"
            >
              <option value="ALL">Semua Kelas</option>
              {classOptions.map((c) => (
                <option key={c} value={c}>Kelas {c}</option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-[11px] font-semibold text-[#42524C] dark:text-[#A6B8B1] mb-1">Status Kehadiran</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-semibold"
          >
            <option value="ALL">Semua Status</option>
            <option value="HADIR">Hadir</option>
            <option value="IZIN">Izin</option>
            <option value="SAKIT">Sakit</option>
            <option value="ALPHA">Alpha</option>
            <option value="TIDAK_HADIR">Tidak Hadir (Izin/Sakit/Alpha)</option>
            <option value="BELUM_PRESENSI">Belum Presensi</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#42524C] dark:text-[#A6B8B1] mb-1">Ketepatan Waktu</label>
          <select
            value={punctualityFilter}
            onChange={(e) => setPunctualityFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-semibold"
          >
            <option value="ALL">Semua Ketepatan</option>
            <option value="TEPAT_WAKTU">Tepat Waktu</option>
            <option value="TERLAMBAT">Terlambat</option>
            <option value="PULANG_CEPAT">Pulang Cepat</option>
            <option value="BELUM_PULANG">Belum Presensi Pulang</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#42524C] dark:text-[#A6B8B1] mb-1">Cari Siswa</label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#72827B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nama / NISN..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs"
            />
          </div>
        </div>
      </section>

      {/* Summary KPIs */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Hadir', value: stats.hadir, color: 'text-[#15803D] dark:text-[#7ADBC8]' },
          { label: 'Izin', value: stats.izin, color: 'text-[#2B4C7E] dark:text-[#A9C7FF]' },
          { label: 'Sakit', value: stats.sakit, color: 'text-[#B45309] dark:text-[#FFB68B]' },
          { label: 'Alpha', value: stats.alpha, color: 'text-[#B91C1C] dark:text-[#FCA5A5]' },
          { label: 'Terlambat / Pulang Cepat', value: stats.terlambat + stats.pulangCepat, color: 'text-[#D96B27]' },
          { label: 'Belum Presensi', value: unrecordedStudents.length, color: 'text-[#42524C] dark:text-[#A6B8B1]' },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-4">
            <p className="text-[11px] text-[#42524C] dark:text-[#A6B8B1]">{k.label}</p>
            <p className={`font-display text-2xl font-bold tabular-nums mt-1 ${k.color}`}>{k.value}</p>
          </div>
        ))}
      </section>

      {/* Main Records Table (hidden only when explicitly filtered to BELUM_PRESENSI) */}
      {statusFilter !== 'BELUM_PRESENSI' && (
        <section className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E3ECE7] dark:border-[#253530] flex items-center justify-between">
            <h3 className="font-display font-bold text-base">Catatan Kehadiran</h3>
            <span className="text-xs text-[#42524C] dark:text-[#A6B8B1] tabular-nums">{filteredRecords.length} baris</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F6F9F7] dark:bg-[#0D1614] text-[#42524C] dark:text-[#A6B8B1]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Tanggal</th>
                  <th className="px-4 py-3 font-semibold">NISN</th>
                  <th className="px-4 py-3 font-semibold">Nama Siswa</th>
                  <th className="px-4 py-3 font-semibold">Kelas</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Datang (WIB)</th>
                  <th className="px-4 py-3 font-semibold">Pulang (WIB)</th>
                  <th className="px-4 py-3 font-semibold">Ketepatan</th>
                  <th className="px-4 py-3 font-semibold">Jarak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3ECE7] dark:divide-[#253530]">
                {filteredRecords.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-[#72827B]">
                      Tidak ada data kehadiran yang cocok dengan filter.
                    </td>
                  </tr>
                )}
                {filteredRecords.map((r) => {
                  const p = evaluateAttendancePunctuality(r, schoolConfig);
                  return (
                    <tr key={r.id} className="hover:bg-[#F6F9F7]/60 dark:hover:bg-[#0D1614]/50">
                      <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">{r.dateKey}</td>
                      <td className="px-4 py-3 font-mono tabular-nums">{r.studentNisn}</td>
                      <td className="px-4 py-3 font-semibold">{r.studentName}</td>
                      <td className="px-4 py-3">{r.className}</td>
                      <td className="px-4 py-3 font-semibold">{r.status}</td>
                      <td className="px-4 py-3 font-mono tabular-nums">{r.checkInTimeWib || '-'}</td>
                      <td className="px-4 py-3 font-mono tabular-nums">{r.checkOutTimeWib || '-'}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-semibold ${
                            p.tag === 'TEPAT_WAKTU'
                              ? 'text-[#15803D] dark:text-[#7ADBC8]'
                              : p.tag === 'TERLAMBAT' || p.tag === 'PULANG_CEPAT'
                                ? 'text-[#B45309] dark:text-[#FFB68B]'
                                : 'text-[#42524C] dark:text-[#A6B8B1]'
                          }`}
                        >
                          {p.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">
                        {r.distanceMeters !== undefined ? `${r.distanceMeters} m` : '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Unrecorded Students List */}
      {(statusFilter === 'ALL' || statusFilter === 'BELUM_PRESENSI') && unrecordedStudents.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display font-bold text-base">
                Daftar Siswa Belum Presensi ({periodMode === 'HARIAN' ? selectedDate : getWibDateKey()})
              </h3>
              <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">
                Tandai status Izin, Sakit, atau Alpha secara langsung bila diperlukan.
              </p>
            </div>
            <span className="text-xs font-semibold tabular-nums text-[#B45309]">
              {unrecordedStudents.length} siswa
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {unrecordedStudents.map((s) => (
              <div
                key={s.id}
                className="p-3.5 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{s.fullName}</p>
                  <p className="text-xs text-[#42524C] dark:text-[#A6B8B1] font-mono">
                    {s.className} · {s.identityNumber}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {(['IZIN', 'SAKIT', 'ALPHA'] as AttendanceStatus[]).map((st) => (
                    <button
                      key={st}
                      disabled={savingId === s.id}
                      onClick={() => handleQuickStatus(s, st)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] text-[11px] font-semibold hover:border-[#0F6B5E] cursor-pointer disabled:opacity-50"
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
