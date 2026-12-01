import React, { useEffect, useMemo, useState } from 'react';
import { Bell, Camera, CheckCircle2, Download, FileEdit, Save, Upload } from 'lucide-react';
import { playG7ReminderAlarm } from '../lib/audio';
import { exportStudentCardsPdf } from '../lib/export';
import { fileToCompressedBase64, normalizeImageSrc } from '../lib/face';
import {
  computeCompletedG7Count,
  evaluateAttendancePunctuality,
  formatIndonesianDate,
  formatIndonesianMonth,
  getPendingG7Habits,
  getWibDateKey,
  getWibMonthKey,
  getWibTimeHHmm,
  isTimeInRange,
  toMinutes,
} from '../lib/wib';
import type {
  Account,
  AttendanceRecord,
  G7kaihLog,
  LeaveRequest,
  LeaveType,
  NameCorrectionRequest,
  SchoolConfig,
} from '../types/models';
import { BarcodeCanvas } from './BarcodeCanvas';

interface StudentG7KaihViewProps {
  student: Account;
  schoolConfig: SchoolConfig;
  g7Logs: G7kaihLog[];
  onSaveG7Log: (data: Partial<G7kaihLog>, existingId?: string) => Promise<void>;
}

export const StudentG7KaihView: React.FC<StudentG7KaihViewProps> = ({
  student,
  schoolConfig,
  g7Logs,
  onSaveG7Log,
}) => {
  const todayKey = getWibDateKey();
  const nowHHmm = getWibTimeHHmm();

  const existingToday = useMemo(
    () => g7Logs.find((g) => g.dateKey === todayKey && (g.studentAccountId === student.id || g.studentEmail === student.email)),
    [g7Logs, todayKey, student]
  );

  const [form, setForm] = useState<Partial<G7kaihLog>>({});
  const [historyMonth, setHistoryMonth] = useState(getWibMonthKey());
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  useEffect(() => {
    if (existingToday) {
      setForm(existingToday);
    } else {
      setForm({
        studentAccountId: student.id,
        studentName: student.fullName,
        studentEmail: student.email,
        className: student.className,
        religion: student.religion || 'Islam',
        dateKey: todayKey,
        monthKey: getWibMonthKey(),
        wakeUpDone: false,
        wakeUpTimeWib: '',
        wakeUpOnTime: true,
        worshipDone: false,
        worshipSubuhTime: '',
        worshipSubuhOnTime: true,
        worshipDzuhurTime: '',
        worshipDzuhurOnTime: true,
        worshipAsharTime: '',
        worshipAsharOnTime: true,
        worshipMaghribTime: '',
        worshipMaghribOnTime: true,
        worshipIsyaTime: '',
        worshipIsyaOnTime: true,
        worshipGeneralTime: '',
        worshipGeneralNote: '',
        exerciseDone: false,
        exerciseType: '',
        exerciseTimeWib: '',
        mealBreakfastDone: false,
        mealLunchDone: false,
        mealDinnerDone: false,
        mealMenuNote: '',
        studyDone: false,
        studyTimeWib: '',
        studySubject: '',
        studyOnTime: true,
        communityDone: false,
        communityActivity: '',
        communityPhotoBase64: '',
        communityTimeWib: '',
        sleepDone: false,
        sleepTimeWib: '',
        sleepOnTime: true,
        completedCount: 0,
      });
    }
  }, [existingToday, student, todayKey]);

  const pendingHabits = useMemo(
    () => getPendingG7Habits(form, nowHHmm, schoolConfig),
    [form, nowHHmm, schoolConfig]
  );

  // Student browser reminder & gentle alarm when schoolConfig.g7NotificationsEnabled == true
  useEffect(() => {
    if (!schoolConfig.g7NotificationsEnabled || pendingHabits.length === 0) return;
    playG7ReminderAlarm();
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('Pengingat G7KAIH Hadir Hebat', {
        body: `Segera lengkapi: ${pendingHabits.join(', ')}`,
        icon: '/pwa-192x192.png',
      });
    }
  }, [schoolConfig.g7NotificationsEnabled, pendingHabits.length]);

  const monthOptions = useMemo(() => {
    const set = new Set<string>([getWibMonthKey()]);
    g7Logs.forEach((g) => g.monthKey && set.add(g.monthKey));
    return Array.from(set).sort().reverse();
  }, [g7Logs]);

  const historyLogs = useMemo(
    () => g7Logs.filter((g) => g.monthKey === historyMonth).sort((a, b) => b.dateKey.localeCompare(a.dateKey)),
    [g7Logs, historyMonth]
  );

  const handleCommunityPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const b64 = await fileToCompressedBase64(file, 720, 0.76);
    setForm((prev) => ({
      ...prev,
      communityPhotoBase64: b64,
      communityDone: true,
      communityTimeWib: prev.communityTimeWib || getWibTimeHHmm(),
    }));
  };

  const handleSaveToday = async () => {
    setFeedback(null);
    const currentNow = getWibTimeHHmm();

    if (form.wakeUpDone && schoolConfig.wakeUpTimeLocked && !isTimeInRange(currentNow, schoolConfig.wakeUpStartTime, schoolConfig.wakeUpEndTime)) {
      setFeedback({ type: 'error', msg: `Bangun pagi terkunci antara ${schoolConfig.wakeUpStartTime}–${schoolConfig.wakeUpEndTime} WIB.` });
      return;
    }
    if (form.exerciseDone && !schoolConfig.exerciseFreeTime && !isTimeInRange(currentNow, schoolConfig.exerciseStartTime, schoolConfig.exerciseEndTime)) {
      setFeedback({ type: 'error', msg: `Olahraga terkunci antara ${schoolConfig.exerciseStartTime}–${schoolConfig.exerciseEndTime} WIB.` });
      return;
    }
    if (form.studyDone && schoolConfig.studyTimeLocked && !isTimeInRange(currentNow, schoolConfig.studyStartTime, schoolConfig.studyEndTime)) {
      setFeedback({ type: 'error', msg: `Jam belajar terkunci antara ${schoolConfig.studyStartTime}–${schoolConfig.studyEndTime} WIB.` });
      return;
    }
    if (form.sleepDone && schoolConfig.sleepTimeLocked && !isTimeInRange(currentNow, schoolConfig.sleepStartTime, schoolConfig.sleepEndTime)) {
      setFeedback({ type: 'error', msg: `Jam tidur cepat terkunci antara ${schoolConfig.sleepStartTime}–${schoolConfig.sleepEndTime} WIB.` });
      return;
    }
    if (form.communityDone && schoolConfig.communityPhotoRequired && !form.communityPhotoBase64) {
      setFeedback({ type: 'error', msg: 'Kebiasaan Bermasyarakat mewajibkan unggahan foto kegiatan.' });
      return;
    }

    const isIslam = (student.religion || 'Islam') === 'Islam';
    const worshipDone = isIslam
      ? Boolean(form.worshipSubuhTime || form.worshipDzuhurTime || form.worshipAsharTime || form.worshipMaghribTime || form.worshipIsyaTime)
      : Boolean(form.worshipDone);

    const nextPayload: Partial<G7kaihLog> = {
      ...form,
      studentAccountId: student.id,
      studentName: student.fullName,
      studentEmail: student.email,
      className: student.className,
      religion: student.religion || 'Islam',
      dateKey: todayKey,
      monthKey: getWibMonthKey(),
      worshipDone,
      wakeUpOnTime: form.wakeUpTimeWib ? toMinutes(form.wakeUpTimeWib) <= toMinutes(schoolConfig.wakeUpEndTime) : true,
      sleepOnTime: form.sleepTimeWib ? toMinutes(form.sleepTimeWib) <= toMinutes(schoolConfig.sleepEndTime) : true,
      waliKelasEmail: student.waliKelasEmail || '',
    };
    nextPayload.completedCount = computeCompletedG7Count(nextPayload);

    setSaving(true);
    try {
      await onSaveG7Log(nextPayload, existingToday?.id);
      setFeedback({ type: 'success', msg: `Catatan G7KAIH hari ini tersimpan (${nextPayload.completedCount}/7 kebiasaan).` });
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Gagal menyimpan.' });
    } finally {
      setSaving(false);
    }
  };

  const completedCount = computeCompletedG7Count(form);
  const isIslam = (student.religion || 'Islam') === 'Islam';

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-[#0F6B5E] dark:bg-[#005146] text-white p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#C8EFE6] uppercase">7 Kebiasaan Anak Indonesia Hebat</p>
          <h2 className="font-display text-2xl font-bold mt-1">{formatIndonesianDate(todayKey)}</h2>
          <p className="text-xs text-[#E0ECE7] mt-1">
            {student.fullName} · Kelas {student.className} · Agama {student.religion}
          </p>
        </div>
        <div className="text-right">
          <p className="font-display text-3xl font-bold tabular-nums">{completedCount}/7</p>
          <p className="text-xs text-[#C8EFE6]">Kebiasaan Selesai Hari Ini</p>
        </div>
      </div>

      {schoolConfig.g7NotificationsEnabled && pendingHabits.length > 0 && (
        <div className="rounded-2xl bg-[#FEF3C7] dark:bg-[#3B2804] border border-[#F59E0B]/40 p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Bell className="w-5 h-5 text-[#B45309] shrink-0" />
            <div>
              <p className="text-sm font-bold text-[#78350F] dark:text-[#FDE68A]">
                Pengingat G7KAIH Aktif
              </p>
              <p className="text-xs text-[#92400E] dark:text-[#FCD34D]">
                Segera lengkapi kebiasaan yang melewati jadwal: {pendingHabits.join(', ')}.
              </p>
            </div>
          </div>
          {'Notification' in window && Notification.permission === 'default' && (
            <button
              onClick={() => Notification.requestPermission()}
              className="px-3 py-1.5 rounded-xl bg-[#B45309] text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              Izinkan Notifikasi Browser
            </button>
          )}
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-2xl p-4 text-xs font-semibold ${
            feedback.type === 'success'
              ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#063820] dark:text-[#86EFAC]'
              : 'bg-[#FEE2E2] text-[#B91C1C] dark:bg-[#451212] dark:text-[#FCA5A5]'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* 7 Habits Form Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 1. Bangun Pagi */}
        <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base">1. Bangun Pagi</h3>
            <span className="text-xs text-[#42524C] dark:text-[#A6B8B1]">
              Target {schoolConfig.wakeUpStartTime}–{schoolConfig.wakeUpEndTime}
            </span>
          </div>
          <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.wakeUpDone)}
              onChange={(e) =>
                setForm({
                  ...form,
                  wakeUpDone: e.target.checked,
                  wakeUpTimeWib: e.target.checked ? form.wakeUpTimeWib || getWibTimeHHmm() : '',
                })
              }
              className="w-4 h-4 accent-[#0F6B5E]"
            />
            Sudah bangun pagi hari ini
          </label>
          {form.wakeUpDone && (
            <input
              type="time"
              value={form.wakeUpTimeWib || ''}
              onChange={(e) => setForm({ ...form, wakeUpTimeWib: e.target.value })}
              className="px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-mono"
            />
          )}
        </div>

        {/* 2. Beribadah */}
        <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base">2. Beribadah ({student.religion})</h3>
            <span className="text-xs text-[#42524C] dark:text-[#A6B8B1]">{schoolConfig.regionName}</span>
          </div>
          {isIslam ? (
            <div className="grid grid-cols-5 gap-2 text-xs">
              {(
                [
                  ['worshipSubuhTime', 'Subuh', schoolConfig.subuhTime],
                  ['worshipDzuhurTime', 'Dzuhur', schoolConfig.dzuhurTime],
                  ['worshipAsharTime', 'Ashar', schoolConfig.asharTime],
                  ['worshipMaghribTime', 'Maghrib', schoolConfig.maghribTime],
                  ['worshipIsyaTime', 'Isya', schoolConfig.isyaTime],
                ] as const
              ).map(([field, label, target]) => {
                const checked = Boolean(form[field]);
                return (
                  <button
                    key={field}
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        [field]: checked ? '' : getWibTimeHHmm(),
                        worshipDone: true,
                      })
                    }
                    className={`p-2 rounded-xl border text-center cursor-pointer transition ${
                      checked
                        ? 'bg-[#C8EFE6] border-[#0F6B5E] text-[#00201B] font-bold'
                        : 'bg-[#F6F9F7] dark:bg-[#0D1614] border-[#E3ECE7] dark:border-[#253530]'
                    }`}
                  >
                    <p>{label}</p>
                    <p className="font-mono text-[10px] opacity-75">{checked ? String(form[field]) : target}</p>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2">
              <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.worshipDone)}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      worshipDone: e.target.checked,
                      worshipGeneralTime: e.target.checked ? getWibTimeHHmm() : '',
                    })
                  }
                  className="w-4 h-4 accent-[#0F6B5E]"
                />
                Sudah melaksanakan ibadah hari ini
              </label>
              <input
                type="text"
                value={form.worshipGeneralNote || ''}
                onChange={(e) => setForm({ ...form, worshipGeneralNote: e.target.value })}
                placeholder="Catatan ibadah / doa..."
                className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs"
              />
            </div>
          )}
        </div>

        {/* 3. Berolahraga */}
        <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base">3. Berolahraga</h3>
            <span className="text-xs text-[#42524C] dark:text-[#A6B8B1]">
              {schoolConfig.exerciseFreeTime ? 'Waktu Bebas' : `${schoolConfig.exerciseStartTime}–${schoolConfig.exerciseEndTime}`}
            </span>
          </div>
          <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.exerciseDone)}
              onChange={(e) =>
                setForm({
                  ...form,
                  exerciseDone: e.target.checked,
                  exerciseTimeWib: e.target.checked ? form.exerciseTimeWib || getWibTimeHHmm() : '',
                })
              }
              className="w-4 h-4 accent-[#0F6B5E]"
            />
            Sudah berolahraga hari ini
          </label>
          <input
            type="text"
            value={form.exerciseType || ''}
            onChange={(e) => setForm({ ...form, exerciseType: e.target.value })}
            placeholder="Jenis olahraga (lari pagi, senam, bersepeda...)"
            className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs"
          />
        </div>

        {/* 4. Makan Sehat 3x */}
        <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 space-y-3">
          <h3 className="font-display font-bold text-base">4. Makan Sehat & Bergizi (3x)</h3>
          <div className="grid grid-cols-3 gap-2 text-xs">
            {(
              [
                ['mealBreakfastDone', 'Pagi'],
                ['mealLunchDone', 'Siang'],
                ['mealDinnerDone', 'Malam'],
              ] as const
            ).map(([field, label]) => (
              <label
                key={field}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={Boolean(form[field])}
                  onChange={(e) => setForm({ ...form, [field]: e.target.checked })}
                  className="w-4 h-4 accent-[#0F6B5E]"
                />
                <span className="font-semibold">{label}</span>
              </label>
            ))}
          </div>
          <input
            type="text"
            value={form.mealMenuNote || ''}
            onChange={(e) => setForm({ ...form, mealMenuNote: e.target.value })}
            placeholder="Menu makanan bergizi hari ini..."
            className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs"
          />
        </div>

        {/* 5. Gemar Belajar */}
        <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base">5. Gemar Belajar</h3>
            <span className="text-xs text-[#42524C] dark:text-[#A6B8B1]">
              {schoolConfig.studyStartTime}–{schoolConfig.studyEndTime}
            </span>
          </div>
          <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.studyDone)}
              onChange={(e) =>
                setForm({
                  ...form,
                  studyDone: e.target.checked,
                  studyTimeWib: e.target.checked ? form.studyTimeWib || getWibTimeHHmm() : '',
                })
              }
              className="w-4 h-4 accent-[#0F6B5E]"
            />
            Sudah belajar mandiri / mengerjakan tugas
          </label>
          <input
            type="text"
            value={form.studySubject || ''}
            onChange={(e) => setForm({ ...form, studySubject: e.target.value })}
            placeholder="Mata pelajaran / materi yang dipelajari..."
            className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs"
          />
        </div>

        {/* 6. Bermasyarakat */}
        <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base">6. Bermasyarakat</h3>
            <span className="text-xs text-[#D96B27] font-semibold">
              {schoolConfig.communityPhotoRequired ? 'Foto Wajib' : 'Foto Opsional'}
            </span>
          </div>
          <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.communityDone)}
              onChange={(e) =>
                setForm({
                  ...form,
                  communityDone: e.target.checked,
                  communityTimeWib: e.target.checked ? form.communityTimeWib || getWibTimeHHmm() : '',
                })
              }
              className="w-4 h-4 accent-[#0F6B5E]"
            />
            Melakukan kegiatan sosial / membantu keluarga & warga
          </label>
          <input
            type="text"
            value={form.communityActivity || ''}
            onChange={(e) => setForm({ ...form, communityActivity: e.target.value })}
            placeholder="Contoh: Kerja bakti, membantu orang tua..."
            className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs"
          />
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#D6E3FF] text-[#153563] text-xs font-semibold cursor-pointer">
              <Camera className="w-4 h-4" />
              Unggah Foto Kegiatan
              <input type="file" accept="image/*" onChange={handleCommunityPhoto} className="hidden" />
            </label>
            {form.communityPhotoBase64 && (
              <img
                src={normalizeImageSrc(form.communityPhotoBase64)}
                alt="Bukti kegiatan"
                className="w-12 h-12 rounded-xl object-cover border border-[#0F6B5E]"
              />
            )}
          </div>
        </div>

        {/* 7. Tidur Cepat */}
        <div className="md:col-span-2 rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <h3 className="font-display font-bold text-base">
              7. Tidur Cepat (Target {schoolConfig.sleepStartTime}–{schoolConfig.sleepEndTime} WIB)
            </h3>
            <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.sleepDone)}
                onChange={(e) =>
                  setForm({
                    ...form,
                    sleepDone: e.target.checked,
                    sleepTimeWib: e.target.checked ? form.sleepTimeWib || getWibTimeHHmm() : '',
                  })
                }
                className="w-4 h-4 accent-[#0F6B5E]"
              />
              Siap tidur cepat malam ini
            </label>
          </div>
          <div className="flex items-center gap-3">
            {form.sleepDone && (
              <input
                type="time"
                value={form.sleepTimeWib || ''}
                onChange={(e) => setForm({ ...form, sleepTimeWib: e.target.value })}
                className="px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-mono"
              />
            )}
            <button
              type="button"
              onClick={handleSaveToday}
              disabled={saving}
              className="px-6 py-3 rounded-xl bg-[#0F6B5E] hover:bg-[#0c594e] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan G7KAIH Hari Ini'}
            </button>
          </div>
        </div>
      </div>

      {/* Student Monthly G7KAIH History */}
      <section className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display font-bold text-base">Riwayat G7KAIH Bulanan</h3>
          <select
            value={historyMonth}
            onChange={(e) => setHistoryMonth(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-semibold"
          >
            {monthOptions.map((m) => (
              <option key={m} value={m}>{formatIndonesianMonth(m)}</option>
            ))}
          </select>
        </div>

        <div className="divide-y divide-[#E3ECE7] dark:divide-[#253530]">
          {historyLogs.length === 0 && (
            <p className="py-6 text-center text-xs text-[#72827B]">Belum ada riwayat G7KAIH pada bulan ini.</p>
          )}
          {historyLogs.map((log) => (
            <div key={log.id} className="py-3 flex items-center justify-between gap-4 text-xs">
              <div>
                <p className="font-semibold">{formatIndonesianDate(log.dateKey)}</p>
                <p className="text-[#42524C] dark:text-[#A6B8B1]">
                  Bangun: {log.wakeUpDone ? log.wakeUpTimeWib : '-'} · Belajar: {log.studyDone ? log.studySubject || 'Ya' : '-'} · Tidur: {log.sleepDone ? log.sleepTimeWib : '-'}
                </p>
              </div>
              <span className="font-mono font-bold tabular-nums text-sm text-[#0F6B5E] dark:text-[#7ADBC8]">
                {log.completedCount}/7
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

interface StudentAttendanceViewProps {
  attendanceRecords: AttendanceRecord[];
  schoolConfig: SchoolConfig;
}

export const StudentAttendanceView: React.FC<StudentAttendanceViewProps> = ({
  attendanceRecords,
  schoolConfig,
}) => {
  const [selectedMonth, setSelectedMonth] = useState(getWibMonthKey());

  const monthOptions = useMemo(() => {
    const set = new Set<string>([getWibMonthKey()]);
    attendanceRecords.forEach((r) => r.monthKey && set.add(r.monthKey));
    return Array.from(set).sort().reverse();
  }, [attendanceRecords]);

  const filtered = useMemo(
    () =>
      attendanceRecords
        .filter((r) => r.monthKey === selectedMonth)
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey)),
    [attendanceRecords, selectedMonth]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Riwayat Kehadiran Pribadi</h2>
          <p className="text-sm text-[#42524C] dark:text-[#A6B8B1]">
            Pantau jam datang, jam pulang, jarak lokasi, dan ketepatan waktu Anda.
          </p>
        </div>
        <select
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] text-xs font-semibold"
        >
          {monthOptions.map((m) => (
            <option key={m} value={m}>{formatIndonesianMonth(m)}</option>
          ))}
        </select>
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#F6F9F7] dark:bg-[#0D1614] text-[#42524C] dark:text-[#A6B8B1]">
            <tr>
              <th className="px-4 py-3 font-semibold">Tanggal</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Jam Datang</th>
              <th className="px-4 py-3 font-semibold">Jam Pulang</th>
              <th className="px-4 py-3 font-semibold">Ketepatan</th>
              <th className="px-4 py-3 font-semibold">Jarak</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E3ECE7] dark:divide-[#253530]">
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[#72827B]">
                  Belum ada catatan kehadiran pada bulan ini.
                </td>
              </tr>
            )}
            {filtered.map((r) => {
              const p = evaluateAttendancePunctuality(r, schoolConfig);
              return (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-semibold">{formatIndonesianDate(r.dateKey)}</td>
                  <td className="px-4 py-3 font-semibold">{r.status}</td>
                  <td className="px-4 py-3 font-mono tabular-nums">{r.checkInTimeWib || '-'}</td>
                  <td className="px-4 py-3 font-mono tabular-nums">{r.checkOutTimeWib || '-'}</td>
                  <td className="px-4 py-3 font-semibold">{p.label}</td>
                  <td className="px-4 py-3 font-mono tabular-nums">
                    {r.distanceMeters !== undefined ? `${r.distanceMeters} m` : '-'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

interface StudentLeaveViewProps {
  student: Account;
  leaveRequests: LeaveRequest[];
  onSaveLeaveRequest: (data: Partial<LeaveRequest>, existingId?: string) => Promise<void>;
}

export const StudentLeaveView: React.FC<StudentLeaveViewProps> = ({
  student,
  leaveRequests,
  onSaveLeaveRequest,
}) => {
  const [leaveType, setLeaveType] = useState<LeaveType>('IZIN');
  const [startDate, setStartDate] = useState(getWibDateKey());
  const [endDate, setEndDate] = useState(getWibDateKey());
  const [reason, setReason] = useState('');
  const [attachmentBase64, setAttachmentBase64] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK'>('ALL');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setAttachmentBase64(await fileToCompressedBase64(f, 800, 0.78));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return;
    setSaving(true);
    try {
      await onSaveLeaveRequest({
        studentAccountId: student.id,
        studentName: student.fullName,
        studentEmail: student.email,
        className: student.className,
        leaveType,
        startDate,
        endDate: endDate || startDate,
        reason: reason.trim(),
        attachmentBase64,
        status: 'MENUNGGU',
        reviewedByName: '',
        reviewNote: '',
        waliKelasEmail: student.waliKelasEmail || '',
      });
      setReason('');
      setAttachmentBase64('');
      setFeedback('Pengajuan Izin/Sakit berhasil dikirim untuk diverifikasi.');
    } finally {
      setSaving(false);
    }
  };

  const filtered = leaveRequests
    .filter((r) => statusFilter === 'ALL' || r.status === statusFilter)
    .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));

  return (
    <div className="space-y-6">
      <h2 className="font-display text-2xl font-bold">Pengajuan Izin & Sakit</h2>
      {feedback && (
        <div className="rounded-2xl bg-[#DCFCE7] text-[#15803D] p-4 text-xs font-semibold">{feedback}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6 space-y-4 text-xs"
        >
          <h3 className="font-display font-bold text-base">Buat Pengajuan Baru</h3>
          <div>
            <label className="block font-semibold mb-1">Jenis Pengajuan</label>
            <select
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value as LeaveType)}
              className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] font-semibold"
            >
              <option value="IZIN">IZIN</option>
              <option value="SAKIT">SAKIT</option>
              <option value="DISPENSASI">DISPENSASI</option>
              <option value="LAINNYA">LAINNYA</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Tanggal Mulai</label>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Tanggal Selesai</label>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]" />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Alasan Lengkap *</label>
            <textarea required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]" />
          </div>
          <div>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#D6E3FF] text-[#153563] font-semibold cursor-pointer">
              <Upload className="w-4 h-4" />
              Unggah Lampiran Surat / Foto
              <input type="file" accept="image/*" onChange={handleFile} className="hidden" />
            </label>
            {attachmentBase64 && (
              <p className="mt-1.5 text-[#15803D] font-semibold">Lampiran siap dikirim.</p>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-xl bg-[#0F6B5E] text-white font-semibold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Mengirim...' : 'Kirim Pengajuan'}
          </button>
        </form>

        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display font-bold text-base">Riwayat Pengajuan</h3>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK')}
              className="px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-semibold"
            >
              <option value="ALL">Semua Status</option>
              <option value="MENUNGGU">Menunggu</option>
              <option value="DISETUJUI">Disetujui</option>
              <option value="DITOLAK">Ditolak</option>
            </select>
          </div>
          <div className="divide-y divide-[#E3ECE7] dark:divide-[#253530]">
            {filtered.length === 0 && <p className="py-8 text-center text-xs text-[#72827B]">Belum ada pengajuan.</p>}
            {filtered.map((req) => (
              <div key={req.id} className="py-3.5 space-y-1 text-xs">
                <div className="flex justify-between font-bold">
                  <span>{req.leaveType} · {formatIndonesianDate(req.startDate)}</span>
                  <span className={req.status === 'DISETUJUI' ? 'text-[#15803D]' : req.status === 'DITOLAK' ? 'text-[#B91C1C]' : 'text-[#B45309]'}>
                    {req.status}
                  </span>
                </div>
                <p className="text-[#42524C] dark:text-[#A6B8B1]">{req.reason}</p>
                {req.reviewNote && <p className="text-[11px] text-[#72827B]">Catatan guru: {req.reviewNote}</p>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

interface StudentProfileViewProps {
  student: Account;
  schoolConfig: SchoolConfig;
  nameCorrectionRequests: NameCorrectionRequest[];
  onSaveNameCorrection: (data: Partial<NameCorrectionRequest>) => Promise<void>;
}

export const StudentProfileView: React.FC<StudentProfileViewProps> = ({
  student,
  schoolConfig,
  nameCorrectionRequests,
  onSaveNameCorrection,
}) => {
  const [requestedFullName, setRequestedFullName] = useState(student.fullName);
  const [documentType, setDocumentType] = useState('Kartu Keluarga (KK)');
  const [documentPhotoBase64, setDocumentPhotoBase64] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setDocumentPhotoBase64(await fileToCompressedBase64(f, 900, 0.8));
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestedFullName.trim()) return;
    setSaving(true);
    try {
      await onSaveNameCorrection({
        studentAccountId: student.id,
        currentFullName: student.fullName,
        requestedFullName: requestedFullName.trim(),
        studentEmail: student.email,
        studentNisn: student.identityNumber,
        className: student.className,
        documentType,
        documentPhotoBase64,
        status: 'MENUNGGU',
        reviewedByName: '',
        reviewNote: '',
      });
      setDocumentPhotoBase64('');
      setFeedback('Pengajuan perbaikan nama telah dikirim ke Admin Sekolah.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="font-display text-2xl font-bold">Profil & Kartu Pelajar Digital</h2>
      {feedback && (
        <div className="rounded-2xl bg-[#DCFCE7] text-[#15803D] p-4 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Digital Student Card */}
        <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base">Kartu Pelajar Digital</h3>
            {student.studentCardEnabled !== false && (
              <button
                onClick={() => exportStudentCardsPdf([student], schoolConfig)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0F6B5E] text-white text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh PDF
              </button>
            )}
          </div>

          {student.studentCardEnabled === false ? (
            <p className="text-xs text-[#72827B] p-6 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614] text-center">
              Kartu Pelajar Digital Anda sedang dinonaktifkan oleh Admin Sekolah.
            </p>
          ) : (
            <div className="rounded-2xl overflow-hidden border-2 border-[#0F6B5E] bg-[#F6F9F7] text-[#141E1B]">
              <div className="bg-[#0F6B5E] text-white px-5 py-3.5">
                <p className="text-[11px] font-semibold tracking-wider uppercase text-[#C8EFE6]">
                  Kartu Pelajar Digital · Hadir Hebat
                </p>
                <p className="font-display font-bold text-base">{schoolConfig.schoolName}</p>
              </div>
              <div className="p-5 space-y-4">
                <div className="flex items-center gap-4">
                  {student.facePhotoBase64 ? (
                    <img
                      src={normalizeImageSrc(student.facePhotoBase64)}
                      alt={student.fullName}
                      className="w-16 h-20 rounded-xl object-cover border border-[#E3ECE7]"
                    />
                  ) : (
                    <div className="w-16 h-20 rounded-xl bg-[#E3ECE7] flex items-center justify-center text-xs text-[#42524C]">
                      Foto
                    </div>
                  )}
                  <div>
                    <p className="font-display font-bold text-base">{student.fullName}</p>
                    <p className="text-xs text-[#42524C] font-mono">NISN: {student.identityNumber || '-'}</p>
                    <p className="text-xs text-[#42524C]">Kelas {student.className} · {student.religion}</p>
                    <p className="text-[11px] text-[#72827B] mt-0.5">{student.email}</p>
                  </div>
                </div>
                <div className="flex justify-center">
                  <BarcodeCanvas value={student.barcodeValue || student.identityNumber || student.id} />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Name Correction Request */}
        <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <FileEdit className="w-5 h-5 text-[#0F6B5E] dark:text-[#7ADBC8]" />
            <h3 className="font-display font-bold text-base">Ajukan Perbaikan Nama (KK / Akte)</h3>
          </div>
          <form onSubmit={handleSubmitCorrection} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Nama Sesuai Dokumen Resmi *</label>
              <input
                required
                value={requestedFullName}
                onChange={(e) => setRequestedFullName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Jenis Dokumen Pendukung</label>
              <select
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] font-semibold"
              >
                <option value="Kartu Keluarga (KK)">Kartu Keluarga (KK)</option>
                <option value="Akte Kelahiran">Akte Kelahiran</option>
                <option value="Ijazah Sebelumnya">Ijazah Sebelumnya</option>
              </select>
            </div>
            <div>
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#D6E3FF] text-[#153563] font-semibold cursor-pointer">
                <Upload className="w-4 h-4" />
                Unggah Foto Scan KK / Akte
                <input type="file" accept="image/*" onChange={handleDocUpload} className="hidden" />
              </label>
              {documentPhotoBase64 && <p className="mt-1 text-[#15803D] font-semibold">Foto dokumen terlampir.</p>}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-xl bg-[#0F6B5E] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Mengirim...' : 'Kirim Pengajuan Perbaikan Nama'}
            </button>
          </form>

          {nameCorrectionRequests.length > 0 && (
            <div className="pt-3 border-t border-[#E3ECE7] dark:border-[#253530] space-y-2">
              <p className="text-xs font-bold">Riwayat Pengajuan Anda</p>
              {nameCorrectionRequests.map((r) => (
                <div key={r.id} className="p-3 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614] text-xs flex justify-between">
                  <span>{r.requestedFullName} ({r.documentType})</span>
                  <span className="font-bold">{r.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
