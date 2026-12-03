import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import {
  Camera,
  CheckCircle2,
  MapPin,
  QrCode,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  VideoOff,
} from 'lucide-react';
import { playAttendanceSuccessSound, playWarningSound } from '../lib/audio';
import {
  captureFaceFromVideo,
  detectLiveFaceInVideo,
  findBestFaceMatch,
  normalizeImageSrc,
} from '../lib/face';
import { calculateDistanceMeters, getCurrentGeoLocation } from '../lib/geo';
import {
  evaluateAttendancePunctuality,
  getWibDateKey,
  getWibMonthKey,
  getWibTimeHHmm,
  isTimeInRange,
  toMinutes,
} from '../lib/wib';
import type { Account, AttendanceRecord, SchoolConfig } from '../types/models';

interface AttendanceScannerViewProps {
  schoolConfig: SchoolConfig;
  accounts: Account[];
  attendanceRecords: AttendanceRecord[];
  recorderUid: string;
  recorderName: string;
  onUpsertAttendance: (record: Partial<AttendanceRecord>, existingId?: string) => Promise<void>;
  onBack?: () => void;
}

export const AttendanceScannerView: React.FC<AttendanceScannerViewProps> = ({
  schoolConfig,
  accounts,
  attendanceRecords,
  recorderUid,
  recorderName,
  onUpsertAttendance,
  onBack,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const zxingControlsRef = useRef<{ stop: () => void } | null>(null);
  const scanCooldownRef = useRef<Map<string, number>>(new Map());
  const processingRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [scanMode, setScanMode] = useState<'FACE' | 'BARCODE'>('FACE');
  const [directionMode, setDirectionMode] = useState<'AUTO' | 'DATANG' | 'PULANG'>('AUTO');
  const [manualStudentId, setManualStudentId] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [liveStatus, setLiveStatus] = useState('Arahkan wajah ke bingkai oval untuk presensi otomatis');
  const [geoState, setGeoState] = useState<{
    lat: number;
    lng: number;
    distance: number;
    withinRadius: boolean;
    error?: string;
    loading: boolean;
  }>({
    lat: schoolConfig.latitude,
    lng: schoolConfig.longitude,
    distance: 0,
    withinRadius: true,
    loading: false,
  });

  const [processing, setProcessing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const todayKey = getWibDateKey();
  const monthKey = getWibMonthKey();

  const activeStudents = useMemo(
    () => accounts.filter((a) => a.role === 'SISWA' && a.active !== false).sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [accounts]
  );

  const enrolledStudents = useMemo(
    () => activeStudents.filter((s) => s.faceEnrolled),
    [activeStudents]
  );

  const todayRecords = useMemo(
    () =>
      attendanceRecords
        .filter((r) => r.dateKey === todayKey)
        .sort((a, b) => (b.checkOutTimeWib || b.checkInTimeWib || '').localeCompare(a.checkOutTimeWib || a.checkInTimeWib || '')),
    [attendanceRecords, todayKey]
  );

  const refreshLocation = async () => {
    setGeoState((prev) => ({ ...prev, loading: true, error: undefined }));
    try {
      const pos = await getCurrentGeoLocation();
      const dist = calculateDistanceMeters(
        pos.latitude,
        pos.longitude,
        schoolConfig.latitude,
        schoolConfig.longitude
      );
      const within = !schoolConfig.geofenceEnabled || dist <= (schoolConfig.radiusMeters || 150);
      setGeoState({
        lat: pos.latitude,
        lng: pos.longitude,
        distance: dist,
        withinRadius: within,
        loading: false,
      });
    } catch (err) {
      setGeoState((prev) => ({
        ...prev,
        loading: false,
        withinRadius: !schoolConfig.geofenceEnabled,
        error: err instanceof Error ? err.message : 'Gagal membaca GPS.',
      }));
    }
  };

  useEffect(() => {
    refreshLocation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolConfig.latitude, schoolConfig.longitude, schoolConfig.radiusMeters, schoolConfig.geofenceEnabled]);

  const stopCamera = () => {
    if (zxingControlsRef.current) {
      try {
        zxingControlsRef.current.stop();
      } catch {
        // ignore
      }
      zxingControlsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    stopCamera();
    setFeedback(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      if (scanMode === 'BARCODE' && videoRef.current) {
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromVideoElement(videoRef.current, (result) => {
          if (result && !processing) {
            const text = result.getText().trim();
            if (text) {
              handleBarcodeMatch(text);
            }
          }
        });
        zxingControlsRef.current = controls;
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? `Kamera tidak dapat diakses: ${err.message}` : 'Kamera gagal dibuka.',
      });
      setCameraActive(false);
    }
  };

  useEffect(() => {
    if (cameraActive) {
      startCamera();
    }
    return () => stopCamera();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanMode]);

  useEffect(() => {
    startCamera();
    return () => stopCamera();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resolveEffectiveDirection = (existing?: AttendanceRecord): 'DATANG' | 'PULANG' => {
    if (directionMode === 'DATANG' || directionMode === 'PULANG') return directionMode;
    const nowHHmm = getWibTimeHHmm();
    const outStartMin = toMinutes(schoolConfig.attendanceCheckOutStartTime || '13:00');
    const nowMin = toMinutes(nowHHmm);
    if (existing?.checkInTimeWib && !existing?.checkOutTimeWib) {
      return 'PULANG';
    }
    if (nowMin >= outStartMin && outStartMin >= 0) return 'PULANG';
    return 'DATANG';
  };

  const recordAttendanceForStudent = async (student: Account, matchScore: number, methodLabel: string) => {
    if (processing) return;
    setProcessing(true);
    try {
      if (schoolConfig.geofenceEnabled && !geoState.withinRadius) {
        playWarningSound();
        setFeedback({
          type: 'error',
          message: `Lokasi di luar radius sekolah (${geoState.distance} m > batas ${schoolConfig.radiusMeters} m). Presensi ditolak oleh aturan geofence.`,
        });
        return;
      }

      const nowHHmm = getWibTimeHHmm();
      const existing = attendanceRecords.find(
        (r) => r.dateKey === todayKey && (r.studentAccountId === student.id || r.studentEmail === student.email)
      );
      const dir = resolveEffectiveDirection(existing);

      if (schoolConfig.attendanceTimeLocked) {
        if (dir === 'DATANG' && !isTimeInRange(nowHHmm, schoolConfig.attendanceCheckInStartTime, schoolConfig.attendanceCheckInEndTime)) {
          playWarningSound();
          setFeedback({
            type: 'error',
            message: `Jam presensi datang terkunci (${schoolConfig.attendanceCheckInStartTime}–${schoolConfig.attendanceCheckInEndTime} WIB). Sekarang ${nowHHmm} WIB.`,
          });
          return;
        }
        if (dir === 'PULANG' && !isTimeInRange(nowHHmm, schoolConfig.attendanceCheckOutStartTime, schoolConfig.attendanceCheckOutEndTime)) {
          playWarningSound();
          setFeedback({
            type: 'error',
            message: `Jam presensi pulang terkunci (${schoolConfig.attendanceCheckOutStartTime}–${schoolConfig.attendanceCheckOutEndTime} WIB). Sekarang ${nowHHmm} WIB.`,
          });
          return;
        }
      }

      const nextCheckIn = dir === 'DATANG' ? existing?.checkInTimeWib || nowHHmm : existing?.checkInTimeWib || '';
      const nextCheckOut = dir === 'PULANG' ? nowHHmm : existing?.checkOutTimeWib || '';

      const simulatedRec: AttendanceRecord = {
        id: existing?.id || '',
        studentAccountId: student.id,
        studentName: student.fullName,
        studentEmail: student.email,
        studentNisn: student.identityNumber,
        className: student.className,
        dateKey: todayKey,
        monthKey,
        status: 'HADIR',
        checkInTimeWib: nextCheckIn,
        checkOutTimeWib: nextCheckOut,
        faceMatchScore: matchScore,
        latitude: geoState.lat,
        longitude: geoState.lng,
        distanceMeters: geoState.distance,
        withinRadius: geoState.withinRadius,
        recordedByUid: recorderUid,
        recordedByName: recorderName,
        notes: `${methodLabel} (${dir})`,
        waliKelasEmail: student.waliKelasEmail || '',
        bkEmails: student.bkEmails || [],
        adminEmails: student.adminEmails || [],
      };

      const punctuality = evaluateAttendancePunctuality(simulatedRec, schoolConfig);

      await onUpsertAttendance(
        {
          studentAccountId: student.id,
          studentName: student.fullName,
          studentEmail: student.email,
          studentNisn: student.identityNumber,
          className: student.className,
          dateKey: todayKey,
          monthKey,
          status: 'HADIR',
          checkInTimeWib: nextCheckIn,
          checkOutTimeWib: nextCheckOut,
          faceMatchScore: matchScore,
          latitude: geoState.lat,
          longitude: geoState.lng,
          distanceMeters: geoState.distance,
          withinRadius: geoState.withinRadius,
          recordedByUid: recorderUid,
          recordedByName: recorderName,
          notes: `${methodLabel} · ${dir} · ${punctuality.label}`,
          waliKelasEmail: student.waliKelasEmail || '',
        },
        existing?.id
      );

      playAttendanceSuccessSound();
      setFeedback({
        type: 'success',
        message: `Presensi ${dir} berhasil: ${student.fullName} (${student.className}) pukul ${nowHHmm} WIB — ${punctuality.label}.`,
      });
    } catch (err) {
      playWarningSound();
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyimpan presensi.',
      });
    } finally {
      setProcessing(false);
    }
  };

  // Continuous automatic face detection & matching loop (no manual scan button)
  useEffect(() => {
    if (!cameraActive || scanMode !== 'FACE') return;

    let cancelled = false;
    const interval = setInterval(async () => {
      if (cancelled || processingRef.current || !videoRef.current) return;
      if (enrolledStudents.length === 0) {
        setLiveStatus('Belum ada wajah siswa terekam di database');
        return;
      }

      const detection = await detectLiveFaceInVideo(videoRef.current);
      if (cancelled) return;

      if (!detection.detected || !detection.centered) {
        setLiveStatus(detection.reason);
        return;
      }

      processingRef.current = true;
      setLiveStatus('Wajah terdeteksi — mencocokkan otomatis...');
      try {
        const { faceEmbedding } = await captureFaceFromVideo(videoRef.current);
        const match = await findBestFaceMatch(faceEmbedding, enrolledStudents, 0.78);
        if (cancelled) return;

        if (!match) {
          setLiveStatus('Wajah belum cocok — posisikan wajah lebih jelas');
          return;
        }

        const lastScanAt = scanCooldownRef.current.get(match.student.id) || 0;
        if (Date.now() - lastScanAt < 15000) {
          setLiveStatus(`${match.student.fullName} baru saja dipindai`);
          return;
        }

        scanCooldownRef.current.set(match.student.id, Date.now());
        await recordAttendanceForStudent(
          match.student,
          match.score,
          `Webcam Face Otomatis (${Math.round(match.score * 100)}%)`
        );
        if (!cancelled) {
          setLiveStatus(`Tercatat: ${match.student.fullName} (${match.student.className})`);
        }
      } catch {
        // Ignore transient frame errors during continuous scanning
      } finally {
        processingRef.current = false;
      }
    }, 750);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraActive, scanMode, enrolledStudents, directionMode, geoState.withinRadius, geoState.distance, attendanceRecords]);

  const handleBarcodeMatch = async (code: string) => {
    const clean = code.trim();
    const student = activeStudents.find(
      (s) => s.barcodeValue === clean || s.identityNumber === clean || s.id === clean
    );
    if (!student) {
      playWarningSound();
      setFeedback({ type: 'error', message: `Barcode "${clean}" tidak ditemukan pada akun siswa aktif.` });
      return;
    }
    await recordAttendanceForStudent(student, 1, 'Barcode Code 128');
    setBarcodeInput('');
  };

  const handleManualSubmit = async () => {
    const student = activeStudents.find((s) => s.id === manualStudentId);
    if (!student) return;
    await recordAttendanceForStudent(student, 1, 'Presensi Manual Operator');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#141E1B] dark:text-[#E0ECE7]">
            Presensi Wajah Otomatis & Barcode
          </h2>
          <p className="text-sm text-[#42524C] dark:text-[#A6B8B1]">
            Jadwal Datang {schoolConfig.attendanceCheckInStartTime}–{schoolConfig.attendanceCheckInEndTime} WIB · Pulang {schoolConfig.attendanceCheckOutStartTime}–{schoolConfig.attendanceCheckOutEndTime} WIB
          </p>
        </div>
        {onBack && (
          <button
            onClick={onBack}
            className="px-4 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] text-xs font-semibold cursor-pointer"
          >
            Kembali ke Beranda
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Scanner & Controls */}
        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-3xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6 space-y-5">
            {/* Dropdown Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#42524C] dark:text-[#A6B8B1] mb-1.5">
                  Metode Pemindaian
                </label>
                <select
                  value={scanMode}
                  onChange={(e) => setScanMode(e.target.value as 'FACE' | 'BARCODE')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-sm font-semibold"
                >
                  <option value="FACE">Pengenalan Wajah (Webcam)</option>
                  <option value="BARCODE">Scan Barcode Code 128 / QR</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#42524C] dark:text-[#A6B8B1] mb-1.5">
                  Mode Presensi
                </label>
                <select
                  value={directionMode}
                  onChange={(e) => setDirectionMode(e.target.value as 'AUTO' | 'DATANG' | 'PULANG')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-sm font-semibold"
                >
                  <option value="AUTO">Otomatis Sesuai Jam WIB</option>
                  <option value="DATANG">Datang (Masuk)</option>
                  <option value="PULANG">Pulang (Keluar)</option>
                </select>
              </div>
            </div>

            {/* Webcam Viewport */}
            <div className="relative rounded-2xl overflow-hidden bg-[#0D1614] aspect-video flex items-center justify-center border border-[#E3ECE7] dark:border-[#253530]">
              <video
                ref={videoRef}
                muted
                playsInline
                className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
              />
              {!cameraActive && (
                <div className="text-center p-6 space-y-3 text-[#A6B8B1]">
                  <VideoOff className="w-10 h-10 mx-auto text-[#7ADBC8]" />
                  <p className="text-sm font-medium">Webcam belum aktif</p>
                  <button
                    onClick={startCamera}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F6B5E] text-white text-xs font-semibold hover:bg-[#0c594e] transition cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    Aktifkan Webcam
                  </button>
                </div>
              )}
              {cameraActive && scanMode === 'FACE' && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-between p-4">
                  <div className="px-3.5 py-1.5 rounded-xl bg-black/65 text-white text-xs font-medium backdrop-blur-sm">
                    {liveStatus}
                  </div>
                  <div className="w-52 h-64 rounded-[36px] border-2 border-[#7ADBC8]/85" />
                  <div className="text-[11px] text-white/80 bg-black/50 px-3 py-1 rounded-lg">
                    Pemindaian wajah otomatis aktif
                  </div>
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-3">
              {!cameraActive ? (
                <button
                  onClick={startCamera}
                  className="px-5 py-3 rounded-xl bg-[#0F6B5E] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Buka Kamera
                </button>
              ) : (
                <button
                  onClick={stopCamera}
                  className="px-4 py-3 rounded-xl border border-[#E3ECE7] dark:border-[#253530] text-sm font-semibold cursor-pointer"
                >
                  Matikan Kamera
                </button>
              )}
            </div>

            {/* Barcode USB Scanner / Manual Input + Manual Student Fallback */}
            <div className="pt-4 border-t border-[#E3ECE7] dark:border-[#253530] grid grid-cols-1 sm:grid-cols-2 gap-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (barcodeInput.trim()) handleBarcodeMatch(barcodeInput);
                }}
                className="space-y-1.5"
              >
                <label className="block text-xs font-semibold text-[#42524C] dark:text-[#A6B8B1]">
                  Scanner USB / Input NISN Barcode
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                    placeholder="Ketik atau tembak barcode..."
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-sm font-mono"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-[#2B4C7E] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <QrCode className="w-4 h-4" />
                    Proses
                  </button>
                </div>
              </form>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#42524C] dark:text-[#A6B8B1]">
                  Pilih Siswa Manual (Cadangan)
                </label>
                <div className="flex gap-2">
                  <select
                    value={manualStudentId}
                    onChange={(e) => setManualStudentId(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-sm"
                  >
                    <option value="">-- Pilih Siswa --</option>
                    {activeStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.className} · {s.identityNumber})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleManualSubmit}
                    disabled={!manualStudentId || processing}
                    className="px-3.5 py-2 rounded-xl bg-[#D96B27] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    Catat
                  </button>
                </div>
              </div>
            </div>

            {feedback && (
              <div
                className={`rounded-2xl p-4 text-sm font-medium flex items-start gap-2.5 ${
                  feedback.type === 'success'
                    ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#063820] dark:text-[#86EFAC]'
                    : feedback.type === 'error'
                      ? 'bg-[#FEE2E2] text-[#B91C1C] dark:bg-[#451212] dark:text-[#FCA5A5]'
                      : 'bg-[#D6E3FF] text-[#153563] dark:bg-[#153563] dark:text-[#D6E3FF]'
                }`}
              >
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{feedback.message}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Geofence & Today's Live Feed */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#0F6B5E] dark:text-[#7ADBC8]" />
                <h3 className="font-display font-bold text-sm">Verifikasi Lokasi & Geofence</h3>
              </div>
              <button
                onClick={refreshLocation}
                disabled={geoState.loading}
                className="text-xs font-semibold text-[#0F6B5E] dark:text-[#7ADBC8] inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${geoState.loading ? 'animate-spin' : ''}`} />
                Perbarui GPS
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614]">
                <p className="text-[#42524C] dark:text-[#A6B8B1]">Koordinat Perangkat</p>
                <p className="font-mono font-semibold tabular-nums mt-1">
                  {geoState.lat}, {geoState.lng}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614]">
                <p className="text-[#42524C] dark:text-[#A6B8B1]">Jarak dari Sekolah</p>
                <p className="font-mono font-semibold tabular-nums mt-1">
                  {geoState.distance} m · {geoState.withinRadius ? 'Dalam Radius' : 'Luar Radius'}
                </p>
              </div>
            </div>
            {geoState.error && <p className="text-xs text-[#B45309]">{geoState.error}</p>}
            <p className="text-xs text-[#42524C] dark:text-[#A6B8B1] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#15803D]" />
              {enrolledStudents.length} wajah biometrik siap dicocokkan real-time.
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Log Presensi Hari Ini ({todayKey})</h3>
              <span className="text-xs font-semibold tabular-nums text-[#0F6B5E] dark:text-[#7ADBC8]">
                {todayRecords.length} tercatat
              </span>
            </div>

            <div className="max-h-[420px] overflow-y-auto divide-y divide-[#E3ECE7] dark:divide-[#253530]">
              {todayRecords.length === 0 && (
                <p className="py-8 text-center text-xs text-[#72827B]">
                  Belum ada presensi tercatat hari ini.
                </p>
              )}
              {todayRecords.map((rec) => {
                const p = evaluateAttendancePunctuality(rec, schoolConfig);
                const stu = activeStudents.find((s) => s.id === rec.studentAccountId);
                return (
                  <div key={rec.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {stu?.facePhotoBase64 ? (
                        <img
                          src={normalizeImageSrc(stu.facePhotoBase64)}
                          alt={rec.studentName}
                          className="w-9 h-9 rounded-xl object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-xl bg-[#E3ECE7] dark:bg-[#253530] flex items-center justify-center shrink-0">
                          <UserCheck className="w-4 h-4 text-[#0F6B5E]" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{rec.studentName}</p>
                        <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">
                          {rec.className} · {p.label}
                        </p>
                      </div>
                    </div>
                    <div className="text-right font-mono text-xs tabular-nums shrink-0">
                      <p className="font-semibold text-[#15803D] dark:text-[#7ADBC8]">
                        D: {rec.checkInTimeWib || '-'}
                      </p>
                      <p className="text-[#42524C] dark:text-[#A6B8B1]">
                        P: {rec.checkOutTimeWib || '-'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
