import React, { useEffect, useState } from 'react';
import { Bell, MapPin, Save, ShieldCheck } from 'lucide-react';
import { getCurrentGeoLocation } from '../lib/geo';
import { PRAYER_REGION_PRESETS } from '../lib/wib';
import type { Account, SchoolConfig, UserRole } from '../types/models';

interface AdminSettingsViewProps {
  role: UserRole;
  userName: string;
  userEmail: string;
  ownAccount: Account | null;
  schoolConfig: SchoolConfig;
  pendingNameCorrectionCount?: number;
  onOpenNameCorrections?: () => void;
  onUpdateSchoolConfig: (patch: Partial<SchoolConfig>) => Promise<void>;
  onBack?: () => void;
}

export const AdminSettingsView: React.FC<AdminSettingsViewProps> = ({
  role,
  userName,
  userEmail,
  ownAccount,
  schoolConfig,
  pendingNameCorrectionCount = 0,
  onOpenNameCorrections,
  onUpdateSchoolConfig,
  onBack,
}) => {
  const [form, setForm] = useState<SchoolConfig>(schoolConfig);
  const [saving, setSaving] = useState(false);
  const [locLoading, setLocLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setForm(schoolConfig);
  }, [schoolConfig]);

  const handleToggleG7Notifications = async () => {
    const nextVal = !schoolConfig.g7NotificationsEnabled;
    setForm((prev) => ({ ...prev, g7NotificationsEnabled: nextVal }));
    await onUpdateSchoolConfig({ g7NotificationsEnabled: nextVal });
    setFeedback(
      nextVal
        ? 'Notifikasi & pengingat G7KAIH siswa diaktifkan.'
        : 'Notifikasi & pengingat G7KAIH siswa dinonaktifkan.'
    );
  };

  const handleUseCurrentGeo = async () => {
    setLocLoading(true);
    setFeedback(null);
    try {
      const pos = await getCurrentGeoLocation();
      setForm((prev) => ({ ...prev, latitude: pos.latitude, longitude: pos.longitude }));
      setFeedback(`Koordinat perangkat diambil (${pos.latitude}, ${pos.longitude}). Klik Simpan Pengaturan untuk menerapkan.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal membaca koordinat.');
    } finally {
      setLocLoading(false);
    }
  };

  const handleApplyRegionPreset = (regionName: string) => {
    const preset = PRAYER_REGION_PRESETS.find((p) => p.regionName === regionName);
    if (!preset) return;
    setForm((prev) => ({
      ...prev,
      regionName: preset.regionName,
      subuhTime: preset.subuhTime,
      dzuhurTime: preset.dzuhurTime,
      asharTime: preset.asharTime,
      maghribTime: preset.maghribTime,
      isyaTime: preset.isyaTime,
    }));
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await onUpdateSchoolConfig(form);
      setFeedback('Seluruh pengaturan sekolah berhasil disimpan & disinkronkan ke Android.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">
            {role === 'ADMIN' ? 'Profil & Pengaturan Sekolah' : 'Profil & Kontrol Notifikasi'}
          </h2>
          <p className="text-sm text-[#42524C] dark:text-[#A6B8B1]">
            {userName} ({userEmail}) · {role}
          </p>
        </div>
        {onBack && (
          <button
            onClick={onBack}
            className="px-4 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] text-xs font-semibold cursor-pointer"
          >
            Kembali
          </button>
        )}
      </div>

      {feedback && (
        <div className="rounded-2xl bg-[#DCFCE7] dark:bg-[#063820] text-[#15803D] dark:text-[#86EFAC] px-4 py-3 text-xs font-semibold">
          {feedback}
        </div>
      )}

      {/* Own Profile + Notification Toggle (Allowed for ADMIN, WALI_KELAS, GURU_BK) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#C8EFE6] dark:bg-[#005146] text-[#00201B] dark:text-[#C8EFE6] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base">{ownAccount?.fullName || userName}</h3>
              <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">{userEmail}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
            <div className="p-3 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614]">
              <p className="text-[#42524C] dark:text-[#A6B8B1]">Peran Akun</p>
              <p className="font-semibold mt-0.5">{role}</p>
            </div>
            <div className="p-3 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614]">
              <p className="text-[#42524C] dark:text-[#A6B8B1]">Kelas Binaan / NIP</p>
              <p className="font-semibold mt-0.5">{ownAccount?.className || ownAccount?.identityNumber || '-'}</p>
            </div>
          </div>

          {role === 'ADMIN' && onOpenNameCorrections && (
            <button
              type="button"
              onClick={onOpenNameCorrections}
              className="w-full mt-2 py-2.5 px-4 rounded-xl bg-[#D6E3FF] dark:bg-[#153563] text-[#153563] dark:text-[#D6E3FF] text-xs font-semibold flex items-center justify-between cursor-pointer"
            >
              <span>Tinjau Pengajuan Perbaikan Nama Siswa</span>
              <span className="px-2 py-0.5 rounded-full bg-[#D96B27] text-white tabular-nums">
                {pendingNameCorrectionCount}
              </span>
            </button>
          )}
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#FFDCC7] dark:bg-[#5C2900] text-[#5C2900] dark:text-[#FFDCC7] flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base">Notifikasi & Alarm G7KAIH Siswa</h3>
              <p className="text-xs text-[#42524C] dark:text-[#A6B8B1] mt-1 leading-relaxed">
                Hanya Admin, Wali Kelas, dan Guru BK yang dapat mengaktifkan atau menonaktifkan pengingat G7KAIH (`g7NotificationsEnabled`). Siswa tidak memiliki tombol untuk mematikan notifikasi ini.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between p-4 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614]">
            <span className="text-sm font-semibold">
              Status: {schoolConfig.g7NotificationsEnabled ? 'Aktif' : 'Nonaktif'}
            </span>
            <button
              type="button"
              onClick={handleToggleG7Notifications}
              className={`w-14 h-8 rounded-full p-1 transition cursor-pointer ${
                schoolConfig.g7NotificationsEnabled ? 'bg-[#0F6B5E]' : 'bg-[#72827B]/40'
              }`}
              aria-label="Toggle Notifikasi G7KAIH"
            >
              <div
                className={`w-6 h-6 rounded-full bg-white transition-transform ${
                  schoolConfig.g7NotificationsEnabled ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </section>

      {/* Full School Settings (Admin Only) */}
      {role === 'ADMIN' && (
        <form onSubmit={handleSaveAll} className="space-y-6">
          {/* Geofence & Prayer Schedule */}
          <section className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-lg">Identitas Sekolah, Geofence & Jadwal Shalat</h3>
                <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">
                  Koordinat pusat sekolah untuk verifikasi presensi lokasi dan preset waktu shalat daerah.
                </p>
              </div>
              <button
                type="button"
                onClick={handleUseCurrentGeo}
                disabled={locLoading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C8EFE6] dark:bg-[#005146] text-[#00201B] dark:text-[#C8EFE6] text-xs font-semibold cursor-pointer"
              >
                <MapPin className="w-4 h-4" />
                {locLoading ? 'Mengambil GPS...' : 'Gunakan Lokasi Saat Ini'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Nama Sekolah</label>
                <input
                  value={form.schoolName}
                  onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Latitude</label>
                <input
                  type="number"
                  step="any"
                  value={form.latitude}
                  onChange={(e) => setForm({ ...form, latitude: Number(e.target.value) })}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Longitude</label>
                <input
                  type="number"
                  step="any"
                  value={form.longitude}
                  onChange={(e) => setForm({ ...form, longitude: Number(e.target.value) })}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Radius Geofence (meter)</label>
                <input
                  type="number"
                  min={20}
                  value={form.radiusMeters}
                  onChange={(e) => setForm({ ...form, radiusMeters: Number(e.target.value) })}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Status Geofence</label>
                <select
                  value={form.geofenceEnabled ? 'true' : 'false'}
                  onChange={(e) => setForm({ ...form, geofenceEnabled: e.target.value === 'true' })}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] font-semibold"
                >
                  <option value="true">Aktif (Wajib Dalam Radius)</option>
                  <option value="false">Nonaktif</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Preset Wilayah Jadwal Shalat</label>
                <select
                  value={form.regionName}
                  onChange={(e) => handleApplyRegionPreset(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] font-semibold"
                >
                  {!PRAYER_REGION_PRESETS.some((p) => p.regionName === form.regionName) && (
                    <option value={form.regionName}>{form.regionName}</option>
                  )}
                  {PRAYER_REGION_PRESETS.map((p) => (
                    <option key={p.regionName} value={p.regionName}>
                      {p.regionName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs pt-2">
              {(
                [
                  ['subuhTime', 'Subuh'],
                  ['dzuhurTime', 'Dzuhur'],
                  ['asharTime', 'Ashar'],
                  ['maghribTime', 'Maghrib'],
                  ['isyaTime', 'Isya'],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="block font-semibold mb-1">{label} (WIB)</label>
                  <input
                    type="time"
                    value={form[field]}
                    onChange={(e) => setForm({ ...form, [field]: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] font-mono"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Attendance Times */}
          <section className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6 space-y-4">
            <h3 className="font-display font-bold text-lg">Pengaturan Jam Presensi Datang & Pulang</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Datang Mulai</label>
                <input
                  type="time"
                  value={form.attendanceCheckInStartTime}
                  onChange={(e) => setForm({ ...form, attendanceCheckInStartTime: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Datang Batas Tepat</label>
                <input
                  type="time"
                  value={form.attendanceCheckInEndTime}
                  onChange={(e) => setForm({ ...form, attendanceCheckInEndTime: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Pulang Mulai</label>
                <input
                  type="time"
                  value={form.attendanceCheckOutStartTime}
                  onChange={(e) => setForm({ ...form, attendanceCheckOutStartTime: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Pulang Selesai</label>
                <input
                  type="time"
                  value={form.attendanceCheckOutEndTime}
                  onChange={(e) => setForm({ ...form, attendanceCheckOutEndTime: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Kunci Jam Presensi</label>
                <select
                  value={form.attendanceTimeLocked ? 'true' : 'false'}
                  onChange={(e) => setForm({ ...form, attendanceTimeLocked: e.target.value === 'true' })}
                  className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] font-semibold"
                >
                  <option value="false">Fleksibel (Catat Terlambat)</option>
                  <option value="true">Terkunci Ketat Sesuai Jam</option>
                </select>
              </div>
            </div>
          </section>

          {/* G7KAIH Schedule & Locks */}
          <section className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6 space-y-5">
            <h3 className="font-display font-bold text-lg">Pengaturan Jadwal & Kunci 7 Kegiatan G7KAIH</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              {/* Wake Up */}
              <div className="p-4 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614] space-y-2.5">
                <div className="flex justify-between items-center font-bold">
                  <span>1. Bangun Pagi</span>
                  <select
                    value={form.wakeUpTimeLocked ? 'true' : 'false'}
                    onChange={(e) => setForm({ ...form, wakeUpTimeLocked: e.target.value === 'true' })}
                    className="px-2 py-1 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D]"
                  >
                    <option value="false">Bebas</option>
                    <option value="true">Kunci Jam</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input type="time" value={form.wakeUpStartTime} onChange={(e) => setForm({ ...form, wakeUpStartTime: e.target.value })} className="px-2 py-1.5 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] font-mono" />
                  <input type="time" value={form.wakeUpEndTime} onChange={(e) => setForm({ ...form, wakeUpEndTime: e.target.value })} className="px-2 py-1.5 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] font-mono" />
                </div>
              </div>

              {/* Exercise */}
              <div className="p-4 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614] space-y-2.5">
                <div className="flex justify-between items-center font-bold">
                  <span>3. Berolahraga</span>
                  <select
                    value={form.exerciseFreeTime ? 'true' : 'false'}
                    onChange={(e) => setForm({ ...form, exerciseFreeTime: e.target.value === 'true' })}
                    className="px-2 py-1 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D]"
                  >
                    <option value="true">Bebas Jam</option>
                    <option value="false">Kunci Jam</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input type="time" value={form.exerciseStartTime} onChange={(e) => setForm({ ...form, exerciseStartTime: e.target.value })} className="px-2 py-1.5 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] font-mono" />
                  <input type="time" value={form.exerciseEndTime} onChange={(e) => setForm({ ...form, exerciseEndTime: e.target.value })} className="px-2 py-1.5 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] font-mono" />
                </div>
              </div>

              {/* Study */}
              <div className="p-4 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614] space-y-2.5">
                <div className="flex justify-between items-center font-bold">
                  <span>5. Gemar Belajar</span>
                  <select
                    value={form.studyTimeLocked ? 'true' : 'false'}
                    onChange={(e) => setForm({ ...form, studyTimeLocked: e.target.value === 'true' })}
                    className="px-2 py-1 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D]"
                  >
                    <option value="false">Bebas</option>
                    <option value="true">Kunci Jam</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input type="time" value={form.studyStartTime} onChange={(e) => setForm({ ...form, studyStartTime: e.target.value })} className="px-2 py-1.5 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] font-mono" />
                  <input type="time" value={form.studyEndTime} onChange={(e) => setForm({ ...form, studyEndTime: e.target.value })} className="px-2 py-1.5 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] font-mono" />
                </div>
              </div>

              {/* Community & Sleep */}
              <div className="p-4 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614] space-y-2.5">
                <div className="flex justify-between items-center font-bold">
                  <span>6. Bermasyarakat</span>
                  <select
                    value={form.communityPhotoRequired ? 'true' : 'false'}
                    onChange={(e) => setForm({ ...form, communityPhotoRequired: e.target.value === 'true' })}
                    className="px-2 py-1 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D]"
                  >
                    <option value="true">Wajib Foto</option>
                    <option value="false">Foto Opsional</option>
                  </select>
                </div>
                <p className="text-[11px] text-[#42524C] dark:text-[#A6B8B1]">
                  Siswa wajib mengunggah bukti foto kegiatan jika diaktifkan.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614] space-y-2.5">
                <div className="flex justify-between items-center font-bold">
                  <span>7. Tidur Cepat</span>
                  <select
                    value={form.sleepTimeLocked ? 'true' : 'false'}
                    onChange={(e) => setForm({ ...form, sleepTimeLocked: e.target.value === 'true' })}
                    className="px-2 py-1 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D]"
                  >
                    <option value="false">Bebas</option>
                    <option value="true">Kunci Jam</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input type="time" value={form.sleepStartTime} onChange={(e) => setForm({ ...form, sleepStartTime: e.target.value })} className="px-2 py-1.5 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] font-mono" />
                  <input type="time" value={form.sleepEndTime} onChange={(e) => setForm({ ...form, sleepEndTime: e.target.value })} className="px-2 py-1.5 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] font-mono" />
                </div>
              </div>

              {/* Meal */}
              <div className="p-4 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614] space-y-2">
                <div className="flex justify-between items-center font-bold">
                  <span>4. Makan Sehat 3x</span>
                  <select
                    value={form.mealTimeLocked ? 'true' : 'false'}
                    onChange={(e) => setForm({ ...form, mealTimeLocked: e.target.value === 'true' })}
                    className="px-2 py-1 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D]"
                  >
                    <option value="false">Bebas</option>
                    <option value="true">Kunci Jam</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <input type="time" value={form.breakfastStartTime} onChange={(e) => setForm({ ...form, breakfastStartTime: e.target.value })} className="px-2 py-1 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] font-mono" />
                  <input type="time" value={form.breakfastEndTime} onChange={(e) => setForm({ ...form, breakfastEndTime: e.target.value })} className="px-2 py-1 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] font-mono" />
                  <input type="time" value={form.lunchStartTime} onChange={(e) => setForm({ ...form, lunchStartTime: e.target.value })} className="px-2 py-1 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] font-mono" />
                  <input type="time" value={form.lunchEndTime} onChange={(e) => setForm({ ...form, lunchEndTime: e.target.value })} className="px-2 py-1 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] font-mono" />
                  <input type="time" value={form.dinnerStartTime} onChange={(e) => setForm({ ...form, dinnerStartTime: e.target.value })} className="px-2 py-1 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] font-mono" />
                  <input type="time" value={form.dinnerEndTime} onChange={(e) => setForm({ ...form, dinnerEndTime: e.target.value })} className="px-2 py-1 rounded-lg border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] font-mono" />
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#0F6B5E] hover:bg-[#0c594e] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Menyimpan...' : 'Simpan Pengaturan Sekolah'}
              </button>
            </div>
          </section>
        </form>
      )}
    </div>
  );
};
