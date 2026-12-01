import React, { useEffect, useMemo, useRef, useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import { Camera, CheckCircle2, ScanFace, Search, Trash2, UserCheck, VideoOff } from 'lucide-react';
import { playFaceEnrollSound } from '../lib/audio';
import { captureFaceFromVideo, normalizeImageSrc } from '../lib/face';
import type { Account } from '../types/models';

interface FaceEnrollmentViewProps {
  accounts: Account[];
  onSaveAccount: (data: Partial<Account>, existingId?: string) => Promise<void>;
  onBack?: () => void;
}

export const FaceEnrollmentView: React.FC<FaceEnrollmentViewProps> = ({
  accounts,
  onSaveAccount,
  onBack,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [selectedClass, setSelectedClass] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ENROLLED' | 'UNENROLLED'>('ALL');
  const [search, setSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const students = useMemo(
    () => accounts.filter((a) => a.role === 'SISWA' && a.active !== false).sort((a, b) => a.fullName.localeCompare(b.fullName)),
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

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  };

  const startCamera = async () => {
    stopCamera();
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

  const handleCaptureAndEnroll = async () => {
    if (!selectedStudent || !videoRef.current || !cameraOn) return;
    setSaving(true);
    setFeedback(null);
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
      playFaceEnrollSound();
      setFeedback(`Wajah biometrik ${selectedStudent.fullName} (${selectedStudent.identityNumber}) berhasil direkam dan disinkronkan.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal merekam wajah.');
    } finally {
      setSaving(false);
    }
  };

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
      setFeedback(`Data wajah ${student.fullName} telah dihapus untuk mencegah tertukar.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Kelola Wajah Biometrik Siswa</h2>
          <p className="text-sm text-[#42524C] dark:text-[#A6B8B1]">
            Rekam embedding wajah 128-dimensi & foto anti-tertukar untuk presensi otomatis.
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
                  onClick={() => setSelectedStudentId(s.id)}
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

        {/* Right: Webcam Enrollment */}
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
              Pilih satu siswa di sebelah kiri sebelum merekam wajah biometrik.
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
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-48 h-60 rounded-[36px] border-2 border-[#7ADBC8]/80" />
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            {cameraOn ? (
              <>
                <button
                  onClick={handleCaptureAndEnroll}
                  disabled={!selectedStudent || saving}
                  className="flex-1 px-5 py-3 rounded-xl bg-[#0F6B5E] hover:bg-[#0c594e] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <ScanFace className="w-4 h-4" />
                  {saving ? 'Menyimpan...' : 'Rekam & Simpan Wajah'}
                </button>
                <button
                  onClick={stopCamera}
                  className="px-4 py-3 rounded-xl border border-[#E3ECE7] dark:border-[#253530] text-sm font-semibold cursor-pointer"
                >
                  Tutup
                </button>
              </>
            ) : (
              <button
                onClick={startCamera}
                className="w-full px-5 py-3 rounded-xl bg-[#0F6B5E] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                Buka Webcam Perekaman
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
