import React, { useMemo, useState } from 'react';
import { Bell, CheckCheck, Send } from 'lucide-react';
import { getPendingG7Habits, getWibDateKey, getWibTimeHHmm } from '../lib/wib';
import type { Account, G7kaihLog, G7kaihMessage, SchoolConfig } from '../types/models';

interface TeacherMessagesViewProps {
  schoolConfig: SchoolConfig;
  accounts: Account[];
  g7Logs: G7kaihLog[];
  messages: G7kaihMessage[];
  senderUid: string;
  senderName: string;
  senderEmail: string;
  senderRole: 'ADMIN' | 'WALI_KELAS' | 'GURU_BK';
  scopedClass?: string;
  onSendMessage: (msg: Omit<G7kaihMessage, 'id' | 'createdAt' | 'updatedAt' | 'adminEmails' | 'bkEmails'>) => Promise<void>;
  onBack?: () => void;
}

export const TeacherMessagesView: React.FC<TeacherMessagesViewProps> = ({
  schoolConfig,
  accounts,
  g7Logs,
  messages,
  senderUid,
  senderName,
  senderEmail,
  senderRole,
  scopedClass,
  onSendMessage,
  onBack,
}) => {
  const [targetFilter, setTargetFilter] = useState<'ZERO_TODAY' | 'INCOMPLETE_TODAY' | 'ALL'>('ZERO_TODAY');
  const [messageTabFilter, setMessageTabFilter] = useState<'ALL' | 'UNREAD' | 'READ'>('ALL');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [title, setTitle] = useState('Pengingat G7KAIH Hari Ini');
  const [body, setBody] = useState('Mohon segera melengkapi catatan 7 Kebiasaan Anak Indonesia Hebat hari ini.');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const todayKey = getWibDateKey();
  const nowHHmm = getWibTimeHHmm();

  const students = useMemo(
    () =>
      accounts
        .filter((a) => a.role === 'SISWA' && a.active !== false && (!scopedClass || a.className === scopedClass))
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [accounts, scopedClass]
  );

  const targetStudents = useMemo(() => {
    return students.filter((s) => {
      const log = g7Logs.find((g) => g.dateKey === todayKey && (g.studentAccountId === s.id || g.studentEmail === s.email));
      const count = log?.completedCount || 0;
      if (targetFilter === 'ZERO_TODAY') return count === 0;
      if (targetFilter === 'INCOMPLETE_TODAY') return count < 7;
      return true;
    });
  }, [students, g7Logs, todayKey, targetFilter]);

  const sentMessages = useMemo(() => {
    return messages
      .filter((m) => {
        if (scopedClass && m.className !== scopedClass) return false;
        if (messageTabFilter === 'UNREAD' && m.readByStudent) return false;
        if (messageTabFilter === 'READ' && !m.readByStudent) return false;
        return true;
      })
      .sort((a, b) => (b.dateKey || '').localeCompare(a.dateKey || ''));
  }, [messages, scopedClass, messageTabFilter]);

  const sendToStudent = async (stu: Account) => {
    const log = g7Logs.find((g) => g.dateKey === todayKey && (g.studentAccountId === stu.id || g.studentEmail === stu.email));
    const pendingHabits = getPendingG7Habits(log, nowHHmm, schoolConfig);
    await onSendMessage({
      studentAccountId: stu.id,
      studentName: stu.fullName,
      studentEmail: stu.email,
      className: stu.className,
      dateKey: todayKey,
      senderUid,
      senderName,
      senderEmail,
      senderRole,
      title,
      body,
      pendingHabits,
      readByStudent: false,
      readAtTimeWib: '',
      waliKelasEmail: stu.waliKelasEmail || '',
    });
  };

  const handleSendSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === selectedStudentId);
    if (!stu) return;
    setSending(true);
    try {
      await sendToStudent(stu);
      setFeedback(`Pesan pengingat terkirim ke ${stu.fullName}.`);
    } finally {
      setSending(false);
    }
  };

  const handleSendMass = async () => {
    if (targetStudents.length === 0) return;
    setSending(true);
    try {
      for (const stu of targetStudents) {
        await sendToStudent(stu);
      }
      setFeedback(`Berhasil mengirim pengingat massal ke ${targetStudents.length} siswa.`);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Pesan Pengingat G7KAIH</h2>
          <p className="text-sm text-[#42524C] dark:text-[#A6B8B1]">
            Status notifikasi siswa: {schoolConfig.g7NotificationsEnabled ? 'Aktif' : 'Nonaktif'}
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSendSingle}
          className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6 space-y-4"
        >
          <h3 className="font-display font-bold text-base">Kirim Pengingat Baru</h3>
          <div>
            <label className="block text-xs font-semibold mb-1">Filter Daftar Siswa</label>
            <select
              value={targetFilter}
              onChange={(e) => setTargetFilter(e.target.value as 'ZERO_TODAY' | 'INCOMPLETE_TODAY' | 'ALL')}
              className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-semibold"
            >
              <option value="ZERO_TODAY">Siswa 0 Kegiatan Hari Ini ({students.filter((s) => !(g7Logs.find((g) => g.dateKey === todayKey && g.studentAccountId === s.id)?.completedCount)).length})</option>
              <option value="INCOMPLETE_TODAY">Siswa Belum Tuntas 7/7 Hari Ini</option>
              <option value="ALL">Semua Siswa</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Pilih Siswa (Untuk Kirim Pribadi)</label>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs"
            >
              <option value="">-- Pilih Siswa --</option>
              {targetStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.className})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Judul Pesan</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Isi Pengingat</label>
            <textarea
              required
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs"
            />
          </div>

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="submit"
              disabled={!selectedStudentId || sending}
              className="w-full py-2.5 rounded-xl bg-[#0F6B5E] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              Kirim ke Siswa Terpilih
            </button>
            <button
              type="button"
              onClick={handleSendMass}
              disabled={targetStudents.length === 0 || sending}
              className="w-full py-2.5 rounded-xl bg-[#D96B27] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Bell className="w-4 h-4" />
              Kirim Massal ke {targetStudents.length} Siswa Sesuai Filter
            </button>
          </div>
        </form>

        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display font-bold text-base">Riwayat Pesan Terkirim</h3>
            <select
              value={messageTabFilter}
              onChange={(e) => setMessageTabFilter(e.target.value as 'ALL' | 'UNREAD' | 'READ')}
              className="px-3 py-2 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-semibold"
            >
              <option value="ALL">Semua Pesan ({messages.length})</option>
              <option value="UNREAD">Belum Dibaca Siswa</option>
              <option value="READ">Sudah Dibaca Siswa</option>
            </select>
          </div>

          <div className="max-h-[480px] overflow-y-auto divide-y divide-[#E3ECE7] dark:divide-[#253530]">
            {sentMessages.length === 0 && (
              <p className="py-8 text-center text-xs text-[#72827B]">Belum ada pesan pada filter ini.</p>
            )}
            {sentMessages.map((m) => (
              <div key={m.id} className="py-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold">{m.studentName} ({m.className})</p>
                  <span className={`text-xs font-semibold ${m.readByStudent ? 'text-[#15803D]' : 'text-[#B45309]'}`}>
                    {m.readByStudent ? `Dibaca ${m.readAtTimeWib || ''}` : 'Belum Dibaca'}
                  </span>
                </div>
                <p className="text-xs font-semibold text-[#0F6B5E] dark:text-[#7ADBC8]">{m.title}</p>
                <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">{m.body}</p>
                <p className="text-[11px] text-[#72827B]">
                  {m.dateKey} · Pengirim: {m.senderName} ({m.senderRole})
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

interface StudentMessagesViewProps {
  messages: G7kaihMessage[];
  onMarkRead: (id: string, timeWib: string) => Promise<void>;
}

export const StudentMessagesView: React.FC<StudentMessagesViewProps> = ({
  messages,
  onMarkRead,
}) => {
  const [filter, setFilter] = useState<'ALL' | 'UNREAD' | 'READ'>('ALL');

  const sorted = useMemo(
    () =>
      messages
        .filter((m) => {
          if (filter === 'UNREAD') return !m.readByStudent;
          if (filter === 'READ') return m.readByStudent;
          return true;
        })
        .sort((a, b) => (b.dateKey || '').localeCompare(a.dateKey || '')),
    [messages, filter]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Kotak Pesan Pengingat Guru</h2>
          <p className="text-sm text-[#42524C] dark:text-[#A6B8B1]">
            Pesan pengingat G7KAIH dari Wali Kelas, Guru BK, atau Admin Sekolah.
          </p>
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as 'ALL' | 'UNREAD' | 'READ')}
          className="px-3.5 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] text-xs font-semibold"
        >
          <option value="ALL">Semua Pesan ({messages.length})</option>
          <option value="UNREAD">Belum Dibaca</option>
          <option value="READ">Sudah Dibaca</option>
        </select>
      </div>

      <div className="space-y-3">
        {sorted.length === 0 && (
          <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-10 text-center text-sm text-[#72827B]">
            Belum ada pesan pada filter ini.
          </div>
        )}
        {sorted.map((m) => (
          <div
            key={m.id}
            onClick={() => {
              if (!m.readByStudent) onMarkRead(m.id, getWibTimeHHmm());
            }}
            className={`rounded-2xl border p-5 space-y-2 transition cursor-pointer ${
              m.readByStudent
                ? 'bg-white dark:bg-[#13201D] border-[#E3ECE7] dark:border-[#253530]'
                : 'bg-[#C8EFE6]/35 dark:bg-[#005146]/40 border-[#0F6B5E]'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#0F6B5E] dark:text-[#7ADBC8]">
                  Dari: {m.senderName} ({m.senderRole}) · {m.dateKey}
                </p>
                <h3 className="font-display font-bold text-base mt-0.5">{m.title}</h3>
              </div>
              {m.readByStudent ? (
                <span className="text-xs text-[#15803D] inline-flex items-center gap-1 font-semibold">
                  <CheckCheck className="w-4 h-4" />
                  Dibaca {m.readAtTimeWib}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onMarkRead(m.id, getWibTimeHHmm());
                  }}
                  className="px-3 py-1 rounded-xl bg-[#0F6B5E] text-white text-xs font-semibold"
                >
                  Tandai Dibaca
                </button>
              )}
            </div>
            <p className="text-sm text-[#141E1B] dark:text-[#E0ECE7]">{m.body}</p>
            {m.pendingHabits && m.pendingHabits.length > 0 && (
              <p className="text-xs text-[#B45309] dark:text-[#FFB68B]">
                Kegiatan belum selesai saat pesan dikirim: {m.pendingHabits.join(', ')}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
