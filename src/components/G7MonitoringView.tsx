import React, { useMemo, useState } from 'react';
import { Download, Eye, FileSpreadsheet, Search, X } from 'lucide-react';
import { exportG7kaihExcel, exportG7kaihPdf } from '../lib/export';
import { normalizeImageSrc } from '../lib/face';
import { formatIndonesianDate, formatIndonesianMonth, getWibDateKey, getWibMonthKey } from '../lib/wib';
import type { Account, G7kaihLog, SchoolConfig } from '../types/models';

interface G7MonitoringViewProps {
  schoolConfig: SchoolConfig;
  accounts: Account[];
  g7Logs: G7kaihLog[];
  scopedClass?: string;
  onBack?: () => void;
}

export const G7MonitoringView: React.FC<G7MonitoringViewProps> = ({
  schoolConfig,
  accounts,
  g7Logs,
  scopedClass,
  onBack,
}) => {
  const [periodMode, setPeriodMode] = useState<'HARIAN' | 'BULANAN' | 'SEMUA'>('HARIAN');
  const [selectedDate, setSelectedDate] = useState(getWibDateKey());
  const [selectedMonth, setSelectedMonth] = useState(getWibMonthKey());
  const [selectedClass, setSelectedClass] = useState(scopedClass || 'ALL');
  const [execStatus, setExecStatus] = useState<'ALL' | 'COMPLETE' | 'PARTIAL' | 'ZERO'>('ALL');
  const [search, setSearch] = useState('');
  const [photoPreview, setPhotoPreview] = useState<{ name: string; src: string; activity: string } | null>(null);

  const effectiveClass = scopedClass || selectedClass;

  const students = useMemo(
    () =>
      accounts
        .filter((a) => a.role === 'SISWA' && a.active !== false && (!scopedClass || a.className === scopedClass))
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [accounts, scopedClass]
  );

  const classOptions = useMemo(
    () => Array.from(new Set(students.map((s) => s.className).filter(Boolean))).sort(),
    [students]
  );

  const monthOptions = useMemo(() => {
    const set = new Set<string>([getWibMonthKey()]);
    g7Logs.forEach((g) => g.monthKey && set.add(g.monthKey));
    return Array.from(set).sort().reverse();
  }, [g7Logs]);

  const scopedStudents = useMemo(
    () => (effectiveClass === 'ALL' ? students : students.filter((s) => s.className === effectiveClass)),
    [students, effectiveClass]
  );

  const periodLogs = useMemo(() => {
    return g7Logs.filter((g) => {
      if (effectiveClass !== 'ALL' && g.className !== effectiveClass) return false;
      if (periodMode === 'HARIAN' && g.dateKey !== selectedDate) return false;
      if (periodMode === 'BULANAN' && g.monthKey !== selectedMonth) return false;
      return true;
    });
  }, [g7Logs, effectiveClass, periodMode, selectedDate, selectedMonth]);

  const notStartedStudents = useMemo(() => {
    const targetDate = periodMode === 'HARIAN' ? selectedDate : getWibDateKey();
    const q = search.trim().toLowerCase();
    return scopedStudents.filter((s) => {
      const log = g7Logs.find(
        (g) => g.dateKey === targetDate && (g.studentAccountId === s.id || g.studentEmail === s.email)
      );
      if (log && (log.completedCount || 0) > 0) return false;
      if (q && !s.fullName.toLowerCase().includes(q) && !s.identityNumber.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [scopedStudents, g7Logs, periodMode, selectedDate, search]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodLogs
      .filter((g) => {
        if (q && !g.studentName.toLowerCase().includes(q)) {
          const stu = students.find((s) => s.id === g.studentAccountId);
          if (!stu || !stu.identityNumber.toLowerCase().includes(q)) return false;
        }
        const count = g.completedCount || 0;
        if (execStatus === 'COMPLETE' && count < 7) return false;
        if (execStatus === 'PARTIAL' && (count === 0 || count >= 7)) return false;
        if (execStatus === 'ZERO' && count > 0) return false;
        return true;
      })
      .sort((a, b) => (b.dateKey + b.completedCount).localeCompare(a.dateKey + a.completedCount));
  }, [periodLogs, students, search, execStatus]);

  const completeCount = periodLogs.filter((g) => (g.completedCount || 0) >= 7).length;
  const partialCount = periodLogs.filter((g) => (g.completedCount || 0) > 0 && g.completedCount < 7).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Pantau & Riwayat G7KAIH</h2>
          <p className="text-sm text-[#42524C] dark:text-[#A6B8B1]">
            7 Kebiasaan Anak Indonesia Hebat · {scopedClass ? `Kelas ${scopedClass}` : 'Semua Kelas'}
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => exportG7kaihExcel(filteredLogs, periodMode === 'HARIAN' ? selectedDate : selectedMonth)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F6B5E] text-white text-xs font-semibold cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Excel (.xlsx)
          </button>
          <button
            onClick={() =>
              exportG7kaihPdf(
                filteredLogs,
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
      <section className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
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
          <label className="block text-[11px] font-semibold text-[#42524C] dark:text-[#A6B8B1] mb-1">Status Pelaksanaan</label>
          <select
            value={execStatus}
            onChange={(e) => setExecStatus(e.target.value as 'ALL' | 'COMPLETE' | 'PARTIAL' | 'ZERO')}
            className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-semibold"
          >
            <option value="ALL">Semua Status</option>
            <option value="COMPLETE">Sudah 7/7</option>
            <option value="PARTIAL">Sebagian (1–6)</option>
            <option value="ZERO">Belum Melaksanakan</option>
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

      {/* Summary KPI */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-4">
          <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">Total Siswa</p>
          <p className="font-display text-2xl font-bold tabular-nums mt-1">{scopedStudents.length}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-4">
          <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">Tuntas 7/7</p>
          <p className="font-display text-2xl font-bold tabular-nums mt-1 text-[#15803D] dark:text-[#7ADBC8]">{completeCount}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-4">
          <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">Sebagian (1–6)</p>
          <p className="font-display text-2xl font-bold tabular-nums mt-1 text-[#D96B27]">{partialCount}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-4">
          <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">Belum Melaksanakan</p>
          <p className="font-display text-2xl font-bold tabular-nums mt-1 text-[#B91C1C] dark:text-[#FCA5A5]">{notStartedStudents.length}</p>
        </div>
      </section>

      {/* 7-Habit Detailed Table */}
      {execStatus !== 'ZERO' && (
        <section className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E3ECE7] dark:border-[#253530] flex items-center justify-between">
            <h3 className="font-display font-bold text-base">Rincian 7 Kebiasaan per Siswa</h3>
            <span className="text-xs text-[#42524C] dark:text-[#A6B8B1] tabular-nums">{filteredLogs.length} catatan</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F6F9F7] dark:bg-[#0D1614] text-[#42524C] dark:text-[#A6B8B1]">
                <tr>
                  <th className="px-3.5 py-3 font-semibold">Tanggal</th>
                  <th className="px-3.5 py-3 font-semibold">Siswa</th>
                  <th className="px-3.5 py-3 font-semibold">Bangun</th>
                  <th className="px-3.5 py-3 font-semibold">Ibadah</th>
                  <th className="px-3.5 py-3 font-semibold">Olahraga</th>
                  <th className="px-3.5 py-3 font-semibold">Makan</th>
                  <th className="px-3.5 py-3 font-semibold">Belajar</th>
                  <th className="px-3.5 py-3 font-semibold">Masyarakat</th>
                  <th className="px-3.5 py-3 font-semibold">Tidur</th>
                  <th className="px-3.5 py-3 font-semibold">Skor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3ECE7] dark:divide-[#253530]">
                {filteredLogs.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-[#72827B]">
                      Belum ada catatan G7KAIH pada filter ini.
                    </td>
                  </tr>
                )}
                {filteredLogs.map((g) => (
                  <tr key={g.id} className="hover:bg-[#F6F9F7]/50 dark:hover:bg-[#0D1614]/50">
                    <td className="px-3.5 py-3 font-mono tabular-nums whitespace-nowrap">{g.dateKey}</td>
                    <td className="px-3.5 py-3">
                      <p className="font-semibold">{g.studentName}</p>
                      <p className="text-[11px] text-[#42524C] dark:text-[#A6B8B1]">{g.className} · {g.religion}</p>
                    </td>
                    <td className="px-3.5 py-3 font-mono tabular-nums">
                      {g.wakeUpDone ? (
                        <span className={g.wakeUpOnTime ? 'text-[#15803D]' : 'text-[#B45309]'}>{g.wakeUpTimeWib || 'Ya'}</span>
                      ) : '-'}
                    </td>
                    <td className="px-3.5 py-3">
                      {g.worshipDone ? (
                        <span className="text-[#15803D] font-semibold">
                          {g.religion === 'Islam'
                            ? [
                                g.worshipSubuhTime && 'S',
                                g.worshipDzuhurTime && 'D',
                                g.worshipAsharTime && 'A',
                                g.worshipMaghribTime && 'M',
                                g.worshipIsyaTime && 'I',
                              ]
                                .filter(Boolean)
                                .join('/') || 'Ya'
                            : g.worshipGeneralTime || 'Ya'}
                        </span>
                      ) : '-'}
                    </td>
                    <td className="px-3.5 py-3">
                      {g.exerciseDone ? `${g.exerciseType || 'Ya'} (${g.exerciseTimeWib || '-'})` : '-'}
                    </td>
                    <td className="px-3.5 py-3">
                      {[g.mealBreakfastDone && 'Pagi', g.mealLunchDone && 'Siang', g.mealDinnerDone && 'Malam']
                        .filter(Boolean)
                        .join(', ') || '-'}
                    </td>
                    <td className="px-3.5 py-3">
                      {g.studyDone ? `${g.studySubject || 'Ya'} (${g.studyTimeWib || '-'})` : '-'}
                    </td>
                    <td className="px-3.5 py-3">
                      {g.communityDone ? (
                        <div className="flex items-center gap-1.5">
                          <span>{g.communityActivity || 'Ya'}</span>
                          {g.communityPhotoBase64 && (
                            <button
                              type="button"
                              onClick={() =>
                                setPhotoPreview({
                                  name: g.studentName,
                                  src: normalizeImageSrc(g.communityPhotoBase64),
                                  activity: g.communityActivity || 'Kegiatan Bermasyarakat',
                                })
                              }
                              className="p-1 rounded-lg bg-[#D6E3FF] text-[#153563] cursor-pointer"
                              title="Lihat Foto Kegiatan"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ) : '-'}
                    </td>
                    <td className="px-3.5 py-3 font-mono tabular-nums">
                      {g.sleepDone ? (
                        <span className={g.sleepOnTime ? 'text-[#15803D]' : 'text-[#B45309]'}>{g.sleepTimeWib || 'Ya'}</span>
                      ) : '-'}
                    </td>
                    <td className="px-3.5 py-3 font-mono font-bold tabular-nums">
                      <span className={g.completedCount >= 7 ? 'text-[#15803D]' : 'text-[#D96B27]'}>
                        {g.completedCount}/7
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* List of Students Not Yet Started */}
      {(execStatus === 'ALL' || execStatus === 'ZERO') && notStartedStudents.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 space-y-3">
          <h3 className="font-display font-bold text-base">
            Daftar Siswa Belum Melaksanakan G7KAIH ({periodMode === 'HARIAN' ? selectedDate : getWibDateKey()})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {notStartedStudents.map((s) => (
              <div key={s.id} className="p-3 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614] flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{s.fullName}</p>
                  <p className="text-xs text-[#42524C] dark:text-[#A6B8B1] font-mono">
                    {s.className} · {s.identityNumber}
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#B91C1C]">0/7</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Photo Preview Modal */}
      {photoPreview && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#13201D] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-display font-bold text-base">{photoPreview.name}</h4>
                <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">{photoPreview.activity}</p>
              </div>
              <button onClick={() => setPhotoPreview(null)} className="p-2 rounded-xl hover:bg-[#E3ECE7] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <img src={photoPreview.src} alt={photoPreview.activity} className="w-full rounded-xl max-h-96 object-contain bg-black" />
          </div>
        </div>
      )}
    </div>
  );
};
