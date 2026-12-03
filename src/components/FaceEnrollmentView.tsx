import React, { useEffect, useMemo, useRef, useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import { Camera, CheckCircle2, RefreshCw, Search, Trash2, UserCheck, VideoOff } from 'lucide-react';
import { playFaceEnrollSound } from '../lib/audio';
import {
  captureFaceFromVideo,
  cosineSimilarity,
  detectLiveFaceInVideo,
  normalizeImageSrc,
} from '../lib/face';
import type { Account } from '../types/models';

interface FaceEnrollmentViewProps {
  accounts: Account[];
  onSaveAccount: (data: Partial<Account>, existingId?: string) => Promise<void>;
  onBack?: () => void;
}

const REQUIRED_STABLE_FRAMES = 3;

export const FaceEnrollmentView: React.FC<FaceEnrollmentViewProps> = ({
  accounts,
  onSaveAccount,
  onBack,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const prevDescriptorRef = useRef<number[]>([]);
  const stableCountRef = useRef(0);
  const savingRef = useRef(false);

  const [selectedClass, setSelectedClass] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ENROLLED' | 'UNENROLLED'>('ALL');
  const [search, setSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [autoArmed, setAutoArmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [liveHint, setLiveHint] = useState('Pilih siswa untuk memulai perekaman otomatis');
  const [stabilityStep, setStabilityStep] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);

  const students = useMemo(
    () =>
      accounts
        .filter((a) => a.role === 'SISWA' && a.active !== false)
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [accounts]
  );

  const classOptions = useMemo(
    () => Array.from(new Set(students.map((s) => s.className).filter(Boolean))).sort(),
    [students]
  );

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (selectedClass !== 'ALL' && s.className !== selectedClass) return false;
      if (statusFilter === 'ENROLLED' && !s.faceEnrolled) return false;
      if (statusFilter === 'UNENROLLED' && s.faceEnrolled) return false;
      if (q && !s.fullName.toLowerCase().includes(q) && !s.identityNumber.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [students, selectedClass, statusFilter, search]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) || null,
    [students, selectedStudentId]
  );

  const resetStability = () => {
    prevDescriptorRef.current = [];
    stableCountRef.current = 0;
    setStabilityStep(0);
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
    setAutoArmed(false);
    resetStability();
  };

  const startCamera = async () => {
    if (streamRef.current) {
      setCameraOn(true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOn(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal membuka webcam.');
    }
  };

  useEffect(() => () => stopCamera(), []);

  // Automatically arm & open camera when selecting a student without enrolled face
  const handleSelectStudent = (student: Account) => {
    setSelectedStudentId(student.id);
    setFeedback(null);
    resetStability();
    if (!student.faceEnrolled) {
      setAutoArmed(true);
      setLiveHint('Mendeteksi wajah otomatis...');
      if (!cameraOn) {
        startCamera();
      }
    } else {
      setAutoArmed(false);
      setLiveHint('Wajah siswa ini sudah terekam (Mode Anti-Tertukar).');
    }
  };

  // Automatic hands-free face capture loop (no manual capture/scan button)
  useEffect(() => {
    if (!cameraOn || !autoArmed || !selectedStudent) return;

    let cancelled = false;
    const interval = setInterval(async () => {
      if (cancelled || savingRef.current || !videoRef.current) return;

      const detection = await detectLiveFaceInVideo(videoRef.current);
      if (cancelled) return;

      if (!detection.detected || !detection.centered) {
        resetStability();
        setLiveHint(detection.reason);
        return;
      }

      const prev = prevDescriptorRef.current;
      const isSteady =
        prev.length === 0 || cosineSimilarity(prev, detection.descriptor) >= 0.93;

      prevDescriptorRef.current = detection.descriptor;

      if (!isSteady) {
        stableCountRef.current = 1;
        setStabilityStep(1);
        setLiveHint('Wajah terdeteksi — harap diam sebentar (1/3)...');
        return;
      }

      stableCountRef.current += 1;
      const step = Math.min(REQUIRED_STABLE_FRAMES, stableCountRef.current);
      setStabilityStep(step);

      if (step < REQUIRED_STABLE_FRAMES) {
        setLiveHint(`Wajah stabil — merekam otomatis (${step}/${REQUIRED_STABLE_FRAMES})...`);
        return;
      }

      // Trigger automatic capture & save
      savingRef.current = true;
      setSaving(true);
      setLiveHint('Menyimpan data biometrik wajah...');
      try {
        const { facePhotoBase64, faceEmbedding } = await captureFaceFromVideo(videoRef.current);
        await onSaveAccount(
          {
            ...selectedStudent,
            faceEnrolled: true,
            faceEmbedding: faceEmbedding.slice(0, 128),
            facePhotoBase64,
            faceUpdatedAt: serverTimestamp(),
          },
          selectedStudent.id
        );
        if (!cancelled) {
          playFaceEnrollSound();
          setAutoArmed(false);
          resetStability();
          setLiveHint('Perekaman otomatis selesai.');
          setFeedback(
            `Wajah biometrik ${selectedStudent.fullName} (${selectedStudent.identityNumber}) berhasil direkam otomatis.`
          );
        }
      } catch (err) {
        if (!cancelled) {
          resetStability();
          setFeedback(err instanceof Error ? err.message : 'Gagal merekam wajah.');
        }
      } finally {
        savingRef.current = false;
        if (!cancelled) setSaving(false);
      }
    }, 450);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [cameraOn, autoArmed, selectedStudent, onSaveAccount]);

  const handleDeleteFace = async (student: Account) => {
    setSaving(true);
    try {
      await onSaveAccount(
        {
          ...student,
          faceEnrolled: false,
          faceEmbedding: [],
          facePhotoBase64: '',
          faceUpdatedAt: serverTimestamp(),
        },
        student.id
      );
      setFeedback(`Data wajah ${student.fullName} telah dihapus. Pilih siswa untuk merekam ulang otomatis.`);
      if (selectedStudent?.id === student.id) {
        resetStability();
        setAutoArmed(true);
        if (!cameraOn) startCamera();
      }
    } finally {
      setSaving(false);
    }
  };

  const selectNextUnenrolled = () => {
    const next = filteredStudents.find((s) => !s.faceEnrolled && s.id !== selectedStudentId);
    if (next) {
      handleSelectStudent(next);
    } else {
      setFeedback('Semua siswa pada daftar ini sudah memiliki data wajah terekam.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Kelola Wajah Biometrik Siswa</h2>
          <p className="text-sm text-[#42524C] dark:text-[#A6B8B1]">
            Perekaman wajah otomatis tanpa tombol pindai — arahkan wajah siswa ke bingkai oval kamera.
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
        {/* Left: Student Selector */}
        <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-semibold"
            >
              <option value="ALL">Semua Kelas</option>
              {classOptions.map((c) => (
                <option key={c} value={c}>Kelas {c}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ENROLLED' | 'UNENROLLED')}
              className="px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-semibold"
            >
              <option value="ALL">Semua Status Wajah</option>
              <option value="ENROLLED">Sudah Terekam</option>
              <option value="UNENROLLED">Belum Terekam</option>
            </select>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-3 text-[#72827B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama atau NISN siswa..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-sm"
            />
          </div>

          <div className="max-h-[480px] overflow-y-auto divide-y divide-[#E3ECE7] dark:divide-[#253530]">
            {filteredStudents.map((s) => {
              const isSelected = s.id === selectedStudentId;
              return (
                <div
                  key={s.id}
                  onClick={() => handleSelectStudent(s)}
                  className={`py-3 px-3 rounded-xl flex items-center justify-between gap-3 cursor-pointer transition ${
                    isSelected ? 'bg-[#C8EFE6]/60 dark:bg-[#005146]/60' : 'hover:bg-[#F6F9F7] dark:hover:bg-[#0D1614]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {s.facePhotoBase64 ? (
                      <img
                        src={normalizeImageSrc(s.facePhotoBase64)}
                        alt={s.fullName}
                        className="w-10 h-10 rounded-xl object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-[#E3ECE7] dark:bg-[#253530] flex items-center justify-center shrink-0">
                        <UserCheck className="w-4 h-4 text-[#42524C]" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{s.fullName}</p>
                      <p className="text-xs text-[#42524C] dark:text-[#A6B8B1] font-mono tabular-nums">
                        {s.className} · {s.identityNumber}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-xs font-semibold ${
                        s.faceEnrolled ? 'text-[#15803D] dark:text-[#7ADBC8]' : 'text-[#B45309] dark:text-[#FFB68B]'
                      }`}
                    >
                      {s.faceEnrolled ? 'Terekam' : 'Belum'}
                    </span>
                    {s.faceEnrolled && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteFace(s);
                        }}
                        title="Hapus Data Wajah"
                        className="p-2 rounded-lg text-[#B91C1C] hover:bg-[#FEE2E2] dark:hover:bg-[#451212] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Automatic Hands-Free Webcam Enrollment */}
        <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6 space-y-5">
          {selectedStudent ? (
            <div className="rounded-2xl bg-[#C8EFE6]/50 dark:bg-[#005146]/50 p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#0F6B5E] dark:text-[#7ADBC8]">
                  Target Perekaman Anti-Tertukar
                </p>
                <p className="font-display text-lg font-bold">{selectedStudent.fullName}</p>
                <p className="text-xs text-[#42524C] dark:text-[#A6B8B1] font-mono">
                  NISN: {selectedStudent.identityNumber} · Kelas {selectedStudent.className}
                </p>
              </div>
              {selectedStudent.facePhotoBase64 && (
                <img
                  src={normalizeImageSrc(selectedStudent.facePhotoBase64)}
                  alt={selectedStudent.fullName}
                  className="w-14 h-14 rounded-2xl object-cover border border-[#0F6B5E]"
                />
              )}
            </div>
          ) : (
            <div className="rounded-2xl bg-[#F6F9F7] dark:bg-[#0D1614] p-4 text-sm text-[#42524C] dark:text-[#A6B8B1]">
              Klik salah satu siswa di sebelah kiri — kamera akan menyala dan merekam wajah secara otomatis saat wajah berada di bingkai.
            </div>
          )}

          <div className="relative rounded-2xl overflow-hidden bg-[#0D1614] aspect-video flex items-center justify-center">
            <video
              ref={videoRef}
              muted
              playsInline
              className={`w-full h-full object-cover ${cameraOn ? 'block' : 'hidden'}`}
            />
            {!cameraOn && (
              <div className="text-center p-6 space-y-3 text-[#A6B8B1]">
                <VideoOff className="w-10 h-10 mx-auto text-[#7ADBC8]" />
                <p className="text-sm">Kamera perekaman belum dinyalakan</p>
                <button
                  onClick={startCamera}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F6B5E] text-white text-xs font-semibold cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Nyalakan Webcam
                </button>
              </div>
            )}
            {cameraOn && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-between p-4">
                <div className="px-3.5 py-1.5 rounded-xl bg-black/65 text-white text-xs font-medium backdrop-blur-sm">
                  {saving ? 'Menyimpan wajah...' : liveHint}
                </div>
                <div
                  className={`w-48 h-60 rounded-[36px] border-2 transition-colors ${
                    stabilityStep > 0
                      ? 'border-[#15803D] shadow-[0_0_0_4px_rgba(21,128,61,0.25)]'
                      : autoArmed
                        ? 'border-[#7ADBC8]/85'
                        : 'border-white/40'
                  }`}
                />
                {autoArmed ? (
                  <div className="w-48 h-1.5 rounded-full bg-white/20 overflow-hidden">
                    <div
                      className="h-full bg-[#7ADBC8] transition-all duration-300"
                      style={{ width: `${(stabilityStep / REQUIRED_STABLE_FRAMES) * 100}%` }}
                    />
                  </div>
                ) : (
                  <div className="h-1.5" />
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {selectedStudent?.faceEnrolled && !autoArmed && (
              <button
                type="button"
                onClick={() => {
                  resetStability();
                  setAutoArmed(true);
                  setLiveHint('Mendeteksi wajah untuk rekam ulang otomatis...');
                  if (!cameraOn) startCamera();
                }}
                className="flex-1 px-4 py-3 rounded-xl bg-[#D96B27] hover:bg-[#c55e1e] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Rekam Ulang Otomatis
              </button>
            )}

            <button
              type="button"
              onClick={selectNextUnenrolled}
              className="flex-1 px-4 py-3 rounded-xl bg-[#0F6B5E] hover:bg-[#0c594e] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <UserCheck className="w-4 h-4" />
              Siswa Belum Terekam Berikutnya
            </button>

            {cameraOn ? (
              <button
                type="button"
                onClick={stopCamera}
                className="px-4 py-3 rounded-xl border border-[#E3ECE7] dark:border-[#253530] text-xs font-semibold cursor-pointer"
              >
                Matikan Kamera
              </button>
            ) : (
              <button
                type="button"
                onClick={startCamera}
                className="px-4 py-3 rounded-xl border border-[#E3ECE7] dark:border-[#253530] text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Camera className="w-4 h-4" />
                Buka Kamera
              </button>
            )}
          </div>

          {feedback && (
            <div className="rounded-2xl bg-[#DCFCE7] dark:bg-[#063820] text-[#15803D] dark:text-[#86EFAC] p-4 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
