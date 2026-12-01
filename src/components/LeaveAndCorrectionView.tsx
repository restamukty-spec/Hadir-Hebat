import React, { useMemo, useState } from 'react';
import { Check, Eye, X } from 'lucide-react';
import { normalizeImageSrc } from '../lib/face';
import { enumerateDateRange, formatIndonesianDate } from '../lib/wib';
import type {
  Account,
  ApprovalStatus,
  AttendanceRecord,
  LeaveRequest,
  NameCorrectionRequest,
  SchoolConfig,
} from '../types/models';

interface LeaveVerificationViewProps {
  schoolConfig: SchoolConfig;
  accounts: Account[];
  leaveRequests: LeaveRequest[];
  scopedClass?: string;
  reviewerName: string;
  reviewerUid: string;
  onSaveLeaveRequest: (data: Partial<LeaveRequest>, existingId?: string) => Promise<void>;
  onUpsertAttendance: (record: Partial<AttendanceRecord>, existingId?: string) => Promise<void>;
  onBack?: () => void;
}

export const LeaveVerificationView: React.FC<LeaveVerificationViewProps> = ({
  schoolConfig,
  accounts,
  leaveRequests,
  scopedClass,
  reviewerName,
  reviewerUid,
  onSaveLeaveRequest,
  onUpsertAttendance,
  onBack,
}) => {
  const [statusFilter, setStatusFilter] = useState<'MENUNGGU' | 'DISETUJUI' | 'DITOLAK' | 'ALL'>('MENUNGGU');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [photoModal, setPhotoModal] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return leaveRequests
      .filter((r) => {
        if (scopedClass && r.className !== scopedClass) return false;
        if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
        return true;
      })
      .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  }, [leaveRequests, scopedClass, statusFilter]);

  const handleDecision = async (req: LeaveRequest, decision: ApprovalStatus) => {
    setProcessingId(req.id);
    try {
      await onSaveLeaveRequest(
        {
          ...req,
          status: decision,
          reviewedByName: reviewerName,
          reviewNote: reviewNotes[req.id] || (decision === 'DISETUJUI' ? 'Disetujui' : 'Ditolak'),
        },
        req.id
      );

      if (decision === 'DISETUJUI') {
        const student = accounts.find(
          (a) => a.id === req.studentAccountId || a.email === req.studentEmail
        );
        const dates = enumerateDateRange(req.startDate, req.endDate || req.startDate);
        const mappedStatus = req.leaveType === 'SAKIT' ? 'SAKIT' : 'IZIN';
        for (const dateKey of dates) {
          await onUpsertAttendance({
            studentAccountId: req.studentAccountId,
            studentName: req.studentName,
            studentEmail: req.studentEmail,
            studentNisn: student?.identityNumber || '',
            className: req.className,
            dateKey,
            monthKey: dateKey.slice(0, 7),
            status: mappedStatus,
            checkInTimeWib: '',
            checkOutTimeWib: '',
            faceMatchScore: 0,
            latitude: schoolConfig.latitude,
            longitude: schoolConfig.longitude,
            distanceMeters: 0,
            withinRadius: true,
            recordedByUid: reviewerUid,
            recordedByName: reviewerName,
            notes: `Sinkron ${req.leaveType}: ${req.reason}`,
            waliKelasEmail: req.waliKelasEmail || student?.waliKelasEmail || '',
          });
        }
      }
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Verifikasi Izin & Sakit Siswa</h2>
          <p className="text-sm text-[#42524C] dark:text-[#A6B8B1]">
            Persetujuan otomatis mensinkronkan status ke daftar kehadiran siswa.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK' | 'ALL')}
            className="px-3.5 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] text-xs font-semibold"
          >
            <option value="MENUNGGU">Menunggu Persetujuan</option>
            <option value="DISETUJUI">Disetujui</option>
            <option value="DITOLAK">Ditolak</option>
            <option value="ALL">Semua Pengajuan</option>
          </select>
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filtered.length === 0 && (
          <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-10 text-center text-sm text-[#72827B]">
            Tidak ada pengajuan izin/sakit pada status ini.
          </div>
        )}
        {filtered.map((req) => (
          <div
            key={req.id}
            className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#D96B27]">{req.leaveType} · Kelas {req.className}</p>
                <h3 className="font-display font-bold text-base mt-0.5">{req.studentName}</h3>
                <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">
                  {formatIndonesianDate(req.startDate)}
                  {req.endDate && req.endDate !== req.startDate ? ` s.d. ${formatIndonesianDate(req.endDate)}` : ''}
                </p>
              </div>
              <span
                className={`text-xs font-bold ${
                  req.status === 'DISETUJUI'
                    ? 'text-[#15803D]'
                    : req.status === 'DITOLAK'
                      ? 'text-[#B91C1C]'
                      : 'text-[#B45309]'
                }`}
              >
                {req.status}
              </span>
            </div>

            <p className="text-sm text-[#141E1B] dark:text-[#E0ECE7] bg-[#F6F9F7] dark:bg-[#0D1614] p-3.5 rounded-xl">
              {req.reason}
            </p>

            {req.attachmentBase64 && (
              <button
                onClick={() => setPhotoModal(normalizeImageSrc(req.attachmentBase64))}
                className="inline-flex items-center gap-2 text-xs font-semibold text-[#2B4C7E] dark:text-[#A9C7FF] hover:underline cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                Lihat Lampiran Surat / Foto
              </button>
            )}

            {req.status === 'MENUNGGU' ? (
              <div className="space-y-3 pt-2 border-t border-[#E3ECE7] dark:border-[#253530]">
                <input
                  type="text"
                  value={reviewNotes[req.id] || ''}
                  onChange={(e) => setReviewNotes({ ...reviewNotes, [req.id]: e.target.value })}
                  placeholder="Catatan verifikator (opsional)..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs"
                />
                <div className="flex gap-2">
                  <button
                    disabled={processingId === req.id}
                    onClick={() => handleDecision(req, 'DISETUJUI')}
                    className="flex-1 py-2.5 rounded-xl bg-[#0F6B5E] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    Setujui & Sinkron Presensi
                  </button>
                  <button
                    disabled={processingId === req.id}
                    onClick={() => handleDecision(req, 'DITOLAK')}
                    className="px-4 py-2.5 rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <X className="w-4 h-4" />
                    Tolak
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">
                Ditinjau oleh {req.reviewedByName || '-'} · {req.reviewNote || '-'}
              </p>
            )}
          </div>
        ))}
      </div>

      {photoModal && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#13201D] rounded-2xl p-4 max-w-lg w-full space-y-3">
            <div className="flex justify-between items-center">
              <span className="font-display font-bold text-sm">Lampiran Izin/Sakit</span>
              <button onClick={() => setPhotoModal(null)} className="p-1.5 rounded-lg cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <img src={photoModal} alt="Lampiran" className="w-full max-h-[75vh] object-contain rounded-xl bg-black" />
          </div>
        </div>
      )}
    </div>
  );
};

interface NameCorrectionViewProps {
  accounts: Account[];
  requests: NameCorrectionRequest[];
  reviewerName: string;
  onSaveRequest: (data: Partial<NameCorrectionRequest>, existingId?: string) => Promise<void>;
  onSaveAccount: (data: Partial<Account>, existingId?: string) => Promise<void>;
  onBack?: () => void;
}

export const NameCorrectionView: React.FC<NameCorrectionViewProps> = ({
  accounts,
  requests,
  reviewerName,
  onSaveRequest,
  onSaveAccount,
  onBack,
}) => {
  const [statusFilter, setStatusFilter] = useState<'MENUNGGU' | 'DISETUJUI' | 'DITOLAK' | 'ALL'>('MENUNGGU');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [docPreview, setDocPreview] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const filtered = useMemo(
    () => requests.filter((r) => statusFilter === 'ALL' || r.status === statusFilter),
    [requests, statusFilter]
  );

  const handleAction = async (req: NameCorrectionRequest, decision: ApprovalStatus) => {
    setSavingId(req.id);
    try {
      await onSaveRequest(
        {
          ...req,
          status: decision,
          reviewedByName: reviewerName,
          reviewNote: notes[req.id] || (decision === 'DISETUJUI' ? 'Nama diperbarui sesuai dokumen' : 'Dokumen kurang jelas'),
        },
        req.id
      );
      if (decision === 'DISETUJUI') {
        const stu = accounts.find((a) => a.id === req.studentAccountId || a.email === req.studentEmail);
        if (stu) {
          await onSaveAccount({ ...stu, fullName: req.requestedFullName }, stu.id);
        }
      }
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Pengajuan Perbaikan Nama Siswa</h2>
          <p className="text-sm text-[#42524C] dark:text-[#A6B8B1]">
            Verifikasi berkas KK / Akte Kelahiran siswa sebelum mengubah nama pada akun.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK' | 'ALL')}
            className="px-3.5 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] text-xs font-semibold"
          >
            <option value="MENUNGGU">Menunggu Review</option>
            <option value="DISETUJUI">Disetujui</option>
            <option value="DITOLAK">Ditolak</option>
            <option value="ALL">Semua Pengajuan</option>
          </select>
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filtered.length === 0 && (
          <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-10 text-center text-sm text-[#72827B]">
            Tidak ada pengajuan perbaikan nama pada status ini.
          </div>
        )}
        {filtered.map((req) => (
          <div
            key={req.id}
            className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">
                  Kelas {req.className} · NISN {req.studentNisn} · {req.documentType}
                </p>
                <p className="text-xs line-through text-[#72827B] mt-1">{req.currentFullName}</p>
                <h3 className="font-display font-bold text-lg text-[#0F6B5E] dark:text-[#7ADBC8]">
                  {req.requestedFullName}
                </h3>
              </div>
              <span className="text-xs font-bold">{req.status}</span>
            </div>

            {req.documentPhotoBase64 && (
              <button
                onClick={() => setDocPreview(normalizeImageSrc(req.documentPhotoBase64))}
                className="inline-flex items-center gap-2 text-xs font-semibold text-[#2B4C7E] dark:text-[#A9C7FF] hover:underline cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                Periksa Foto Dokumen ({req.documentType})
              </button>
            )}

            {req.status === 'MENUNGGU' ? (
              <div className="space-y-3 pt-2 border-t border-[#E3ECE7] dark:border-[#253530]">
                <input
                  type="text"
                  value={notes[req.id] || ''}
                  onChange={(e) => setNotes({ ...notes, [req.id]: e.target.value })}
                  placeholder="Catatan review..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs"
                />
                <div className="flex gap-2">
                  <button
                    disabled={savingId === req.id}
                    onClick={() => handleAction(req, 'DISETUJUI')}
                    className="flex-1 py-2.5 rounded-xl bg-[#0F6B5E] text-white text-xs font-semibold cursor-pointer"
                  >
                    Setujui & Perbarui Nama
                  </button>
                  <button
                    disabled={savingId === req.id}
                    onClick={() => handleAction(req, 'DITOLAK')}
                    className="px-4 py-2.5 rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-xs font-semibold cursor-pointer"
                  >
                    Tolak
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">
                Ditinjau oleh {req.reviewedByName} · {req.reviewNote}
              </p>
            )}
          </div>
        ))}
      </div>

      {docPreview && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#13201D] rounded-2xl p-4 max-w-lg w-full space-y-3">
            <div className="flex justify-between items-center">
              <span className="font-display font-bold text-sm">Scan Dokumen Identitas</span>
              <button onClick={() => setDocPreview(null)} className="p-1.5 rounded-lg cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <img src={docPreview} alt="Dokumen" className="w-full max-h-[75vh] object-contain rounded-xl bg-black" />
          </div>
        </div>
      )}
    </div>
  );
};
