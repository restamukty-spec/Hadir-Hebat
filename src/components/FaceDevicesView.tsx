import React, { useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import { Cpu, KeyRound, Play, Plus, Trash2, X } from 'lucide-react';
import { generatePairingToken, sha256Hex } from '../lib/crypto';
import { getWibDateKey, getWibMonthKey, getWibTimeHHmm } from '../lib/wib';
import type {
  Account,
  AttendanceRecord,
  DeviceDirectionMode,
  DeviceProtocol,
  DeviceScanEvent,
  FaceDevice,
  SchoolConfig,
} from '../types/models';

interface FaceDevicesViewProps {
  schoolConfig: SchoolConfig;
  accounts: Account[];
  faceDevices: FaceDevice[];
  deviceScanEvents: DeviceScanEvent[];
  onSaveDevice: (data: Partial<FaceDevice>, existingId?: string) => Promise<void>;
  onDeleteDevice: (id: string) => Promise<void>;
  onSaveEvent: (data: Partial<DeviceScanEvent>, existingId?: string) => Promise<void>;
  onUpsertAttendance: (rec: Partial<AttendanceRecord>, existingId?: string) => Promise<void>;
  onSaveAccount: (data: Partial<Account>, existingId?: string) => Promise<void>;
  onBack?: () => void;
}

export const FaceDevicesView: React.FC<FaceDevicesViewProps> = ({
  schoolConfig,
  accounts,
  faceDevices,
  deviceScanEvents,
  onSaveDevice,
  onDeleteDevice,
  onSaveEvent,
  onUpsertAttendance,
  onSaveAccount,
  onBack,
}) => {
  const [editing, setEditing] = useState<Partial<FaceDevice> | null>(null);
  const [plainTokenNotice, setPlainTokenNotice] = useState<string | null>(null);
  const [eventFilter, setEventFilter] = useState<'ALL' | 'PENDING' | 'PROCESSED' | 'FAILED'>('ALL');
  const [saving, setSaving] = useState(false);

  const students = accounts.filter((a) => a.role === 'SISWA' && a.active !== false);

  const filteredEvents = deviceScanEvents
    .filter((ev) => eventFilter === 'ALL' || ev.processStatus === eventFilter)
    .sort((a, b) => (b.dateKey + b.eventTimeWib).localeCompare(a.dateKey + a.eventTimeWib));

  const handleSaveDeviceForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name || !editing.deviceCode) return;
    setSaving(true);
    try {
      let authTokenHash = editing.authTokenHash || '';
      let tokenHint = editing.tokenHint || '';
      if (!editing.id || !authTokenHash) {
        const raw = generatePairingToken();
        authTokenHash = await sha256Hex(raw);
        tokenHint = `${raw.slice(0, 10)}...${raw.slice(-4)}`;
        setPlainTokenNotice(`Token Pairing Mesin ${editing.deviceCode}: ${raw} (Simpan token ini, tidak ditampilkan lagi)`);
      }
      await onSaveDevice(
        {
          name: editing.name,
          deviceCode: editing.deviceCode,
          protocol: editing.protocol || 'CLOUD_BRIDGE',
          locationLabel: editing.locationLabel || 'Gerbang Utama',
          endpointUrl: editing.endpointUrl || '',
          authTokenHash,
          tokenHint,
          directionMode: editing.directionMode || 'AUTO_SCHEDULE',
          autoRecordAttendance: editing.autoRecordAttendance ?? true,
          autoEnrollFace: editing.autoEnrollFace ?? false,
          active: editing.active ?? true,
          onlineStatus: editing.onlineStatus || 'READY',
          lastHeartbeatWib: editing.lastHeartbeatWib || getWibTimeHHmm(),
          lastEventSummary: editing.lastEventSummary || 'Terhubung',
        },
        editing.id
      );
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateToken = async (device: FaceDevice) => {
    const raw = generatePairingToken();
    const authTokenHash = await sha256Hex(raw);
    const tokenHint = `${raw.slice(0, 10)}...${raw.slice(-4)}`;
    await onSaveDevice({ ...device, authTokenHash, tokenHint }, device.id);
    setPlainTokenNotice(`Token baru untuk ${device.deviceCode}: ${raw}`);
  };

  const handleProcessEvent = async (ev: DeviceScanEvent) => {
    const stu = students.find(
      (s) => s.id === ev.studentAccountId || s.identityNumber === ev.studentNisn
    );
    if (!stu) {
      await onSaveEvent(
        { ...ev, processStatus: 'FAILED', processMessage: 'NISN siswa tidak ditemukan.' },
        ev.id
      );
      return;
    }

    if (ev.eventType === 'FACE_ENROLL' && ev.faceEmbedding?.length) {
      await onSaveAccount(
        {
          ...stu,
          faceEnrolled: true,
          faceEmbedding: ev.faceEmbedding.slice(0, 128),
          facePhotoBase64: ev.facePhotoBase64 || stu.facePhotoBase64,
          faceUpdatedAt: serverTimestamp(),
        },
        stu.id
      );
      await onSaveEvent(
        { ...ev, processStatus: 'PROCESSED', processMessage: 'Wajah biometrik berhasil disinkronkan.' },
        ev.id
      );
      return;
    }

    const dateKey = ev.dateKey || getWibDateKey();
    await onUpsertAttendance({
      studentAccountId: stu.id,
      studentName: stu.fullName,
      studentEmail: stu.email,
      studentNisn: stu.identityNumber,
      className: stu.className,
      dateKey,
      monthKey: dateKey.slice(0, 7) || getWibMonthKey(),
      status: 'HADIR',
      checkInTimeWib: ev.direction === 'DATANG' ? ev.eventTimeWib : '',
      checkOutTimeWib: ev.direction === 'PULANG' ? ev.eventTimeWib : '',
      faceMatchScore: ev.confidenceScore || 0.95,
      latitude: schoolConfig.latitude,
      longitude: schoolConfig.longitude,
      distanceMeters: 0,
      withinRadius: true,
      recordedByUid: ev.deviceId,
      recordedByName: `Mesin ${ev.deviceName}`,
      notes: `Event ${ev.sourceProtocol} (${ev.direction})`,
      waliKelasEmail: stu.waliKelasEmail || '',
    });

    await onSaveEvent(
      { ...ev, processStatus: 'PROCESSED', processMessage: `Presensi ${ev.direction} dicatat.` },
      ev.id
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Alat Face Recognition & Bridge</h2>
          <p className="text-sm text-[#42524C] dark:text-[#A6B8B1]">
            Kelola mesin presensi eksternal (`CLOUD_BRIDGE`, `LOCAL_WEBHOOK`, `LAN_HTTP_POLL`, `WEBSOCKET`, `USB_HID`).
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() =>
              setEditing({
                protocol: 'CLOUD_BRIDGE',
                directionMode: 'AUTO_SCHEDULE',
                autoRecordAttendance: true,
                autoEnrollFace: false,
                active: true,
                onlineStatus: 'READY',
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0F6B5E] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tambah Mesin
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

      {plainTokenNotice && (
        <div className="rounded-2xl bg-[#FEF3C7] dark:bg-[#3B2804] text-[#78350F] dark:text-[#FDE68A] p-4 text-xs font-mono break-all">
          {plainTokenNotice}
        </div>
      )}

      {/* Devices Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {faceDevices.length === 0 && (
          <div className="md:col-span-2 lg:col-span-3 rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-8 text-center text-sm text-[#72827B]">
            Belum ada mesin Face Recognition terdaftar.
          </div>
        )}
        {faceDevices.map((dev) => (
          <div
            key={dev.id}
            className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#C8EFE6] dark:bg-[#005146] text-[#00201B] dark:text-[#C8EFE6] flex items-center justify-center">
                  <Cpu className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-sm">{dev.name}</h3>
                  <p className="text-xs font-mono text-[#42524C] dark:text-[#A6B8B1]">
                    {dev.deviceCode} · {dev.protocol}
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-bold ${
                  dev.onlineStatus === 'CONNECTED' || dev.onlineStatus === 'READY'
                    ? 'text-[#15803D]'
                    : 'text-[#B91C1C]'
                }`}
              >
                {dev.onlineStatus}
              </span>
            </div>

            <div className="text-xs text-[#42524C] dark:text-[#A6B8B1] space-y-1">
              <p>Lokasi: {dev.locationLabel} · Mode: {dev.directionMode}</p>
              <p className="font-mono">Token: {dev.tokenHint || '-'}</p>
              <p>Heartbeat: {dev.lastHeartbeatWib || '-'} WIB</p>
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E3ECE7] dark:border-[#253530]">
              <button
                onClick={() => onSaveDevice({ ...dev, active: !dev.active }, dev.id)}
                className="px-3 py-1.5 rounded-lg border border-[#E3ECE7] dark:border-[#253530] text-[11px] font-semibold cursor-pointer"
              >
                {dev.active ? 'Aktif' : 'Nonaktif'}
              </button>
              <button
                onClick={() => handleRegenerateToken(dev)}
                className="px-3 py-1.5 rounded-lg bg-[#D6E3FF] text-[#153563] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Token Baru
              </button>
              <button
                onClick={() => onDeleteDevice(dev.id)}
                className="p-1.5 rounded-lg bg-[#FEE2E2] text-[#B91C1C] cursor-pointer ml-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Real-time Device Scan Events */}
      <section className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E3ECE7] dark:border-[#253530] flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display font-bold text-base">Stream Event Pemindaian Mesin (Real-Time)</h3>
          <select
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value as 'ALL' | 'PENDING' | 'PROCESSED' | 'FAILED')}
            className="px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-semibold"
          >
            <option value="ALL">Semua Event ({deviceScanEvents.length})</option>
            <option value="PENDING">Pending</option>
            <option value="PROCESSED">Processed</option>
            <option value="FAILED">Failed</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F6F9F7] dark:bg-[#0D1614] text-[#42524C] dark:text-[#A6B8B1]">
              <tr>
                <th className="px-4 py-3 font-semibold">Waktu</th>
                <th className="px-4 py-3 font-semibold">Mesin</th>
                <th className="px-4 py-3 font-semibold">Event / Arah</th>
                <th className="px-4 py-3 font-semibold">Siswa / NISN</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3ECE7] dark:divide-[#253530]">
              {filteredEvents.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[#72827B]">
                    Belum ada event dari mesin face recognition.
                  </td>
                </tr>
              )}
              {filteredEvents.map((ev) => (
                <tr key={ev.id}>
                  <td className="px-4 py-3 font-mono tabular-nums">{ev.dateKey} {ev.eventTimeWib}</td>
                  <td className="px-4 py-3 font-semibold">{ev.deviceName}</td>
                  <td className="px-4 py-3">{ev.eventType} · {ev.direction}</td>
                  <td className="px-4 py-3">{ev.studentName || '-'} ({ev.studentNisn})</td>
                  <td className="px-4 py-3 font-semibold">
                    {ev.processStatus} {ev.processMessage ? `· ${ev.processMessage}` : ''}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {ev.processStatus === 'PENDING' && (
                      <button
                        onClick={() => handleProcessEvent(ev)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#0F6B5E] text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        Proses
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveDeviceForm}
            className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#13201D] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">Konfigurasi Mesin Face Recognition</h3>
              <button type="button" onClick={() => setEditing(null)} className="p-2 rounded-xl cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Nama Mesin *</label>
                <input
                  required
                  value={editing.name || ''}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="Kiosk Gerbang Depan"
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Kode Mesin *</label>
                <input
                  required
                  value={editing.deviceCode || ''}
                  onChange={(e) => setEditing({ ...editing, deviceCode: e.target.value })}
                  placeholder="FR-01"
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Protokol</label>
                <select
                  value={editing.protocol || 'CLOUD_BRIDGE'}
                  onChange={(e) => setEditing({ ...editing, protocol: e.target.value as DeviceProtocol })}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]"
                >
                  <option value="CLOUD_BRIDGE">CLOUD_BRIDGE</option>
                  <option value="LOCAL_WEBHOOK">LOCAL_WEBHOOK</option>
                  <option value="LAN_HTTP_POLL">LAN_HTTP_POLL</option>
                  <option value="WEBSOCKET">WEBSOCKET</option>
                  <option value="USB_HID">USB_HID</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Mode Arah</label>
                <select
                  value={editing.directionMode || 'AUTO_SCHEDULE'}
                  onChange={(e) => setEditing({ ...editing, directionMode: e.target.value as DeviceDirectionMode })}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]"
                >
                  <option value="AUTO_SCHEDULE">AUTO_SCHEDULE</option>
                  <option value="DATANG">DATANG</option>
                  <option value="PULANG">PULANG</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Lokasi Penempatan</label>
                <input
                  value={editing.locationLabel || ''}
                  onChange={(e) => setEditing({ ...editing, locationLabel: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Endpoint URL (Opsional)</label>
                <input
                  value={editing.endpointUrl || ''}
                  onChange={(e) => setEditing({ ...editing, endpointUrl: e.target.value })}
                  placeholder="http://192.168.1.50:8080/events"
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-[#0F6B5E] text-white text-xs font-semibold cursor-pointer"
              >
                {saving ? 'Menyimpan...' : 'Simpan Mesin'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
