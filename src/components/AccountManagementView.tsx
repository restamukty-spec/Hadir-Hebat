import React, { useMemo, useRef, useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import {
  CreditCard,
  Download,
  Edit2,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  downloadStudentImportTemplate,
  exportStudentCardsPdf,
  parseStudentsExcel,
} from '../lib/export';
import { normalizeImageSrc } from '../lib/face';
import type { Account, SchoolConfig, UserRole } from '../types/models';
import { BarcodeCanvas } from './BarcodeCanvas';

interface AccountManagementViewProps {
  mode: 'akun_siswa' | 'akun_wali' | 'akun_bk' | 'akun_admin';
  schoolConfig: SchoolConfig;
  accounts: Account[];
  onSaveAccount: (data: Partial<Account>, existingId?: string) => Promise<void>;
  onDeleteAccount: (id: string) => Promise<void>;
  onUpdateSchoolConfig: (patch: Partial<SchoolConfig>) => Promise<void>;
  onBack?: () => void;
}

const ROLE_MAP: Record<AccountManagementViewProps['mode'], UserRole> = {
  akun_siswa: 'SISWA',
  akun_wali: 'WALI_KELAS',
  akun_bk: 'GURU_BK',
  akun_admin: 'ADMIN',
};

const TITLE_MAP: Record<AccountManagementViewProps['mode'], string> = {
  akun_siswa: 'Kelola Akun Siswa & Kartu Pelajar',
  akun_wali: 'Kelola Akun Guru Wali Kelas',
  akun_bk: 'Kelola Akun Guru BK',
  akun_admin: 'Kelola Akun Admin Sekolah',
};

export const AccountManagementView: React.FC<AccountManagementViewProps> = ({
  mode,
  schoolConfig,
  accounts,
  onSaveAccount,
  onDeleteAccount,
  onUpdateSchoolConfig,
  onBack,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const targetRole = ROLE_MAP[mode];

  const [selectedClass, setSelectedClass] = useState('ALL');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Partial<Account> | null>(null);
  const [cardPreview, setCardPreview] = useState<Account | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [newAdminEmail, setNewAdminEmail] = useState('');

  const roleAccounts = useMemo(
    () => accounts.filter((a) => a.role === targetRole).sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [accounts, targetRole]
  );

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    accounts.forEach((a) => a.className && set.add(a.className));
    return Array.from(set).sort();
  }, [accounts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roleAccounts.filter((a) => {
      if (mode === 'akun_siswa' && selectedClass !== 'ALL' && a.className !== selectedClass) return false;
      if (
        q &&
        !a.fullName.toLowerCase().includes(q) &&
        !a.email.toLowerCase().includes(q) &&
        !a.identityNumber.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [roleAccounts, mode, selectedClass, search]);

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.fullName || !editing.email) return;
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveAccount(
        {
          ...editing,
          role: targetRole,
          barcodeValue: editing.barcodeValue || editing.identityNumber || '',
        },
        editing.id
      );
      setEditing(null);
      setFeedback('Data akun berhasil disimpan & disinkronkan.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menyimpan akun.');
    } finally {
      setSaving(false);
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    setFeedback(null);
    try {
      const rows = await parseStudentsExcel(file);
      let imported = 0;
      for (const row of rows) {
        await onSaveAccount({
          fullName: row.fullName,
          identityNumber: row.identityNumber,
          barcodeValue: row.identityNumber,
          email: row.email,
          className: row.className,
          religion: row.religion,
          gender: row.gender,
          username: row.username || row.email.split('@')[0],
          role: 'SISWA',
          studentCardEnabled: true,
          active: true,
        });
        imported++;
      }
      setFeedback(`Berhasil mengimpor ${imported} akun siswa dari file Excel.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal membaca file Excel.');
    } finally {
      setSaving(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleAddAdminEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newAdminEmail.trim().toLowerCase();
    if (!clean) return;
    const next = Array.from(new Set([...(schoolConfig.adminEmails || []), clean]));
    await onUpdateSchoolConfig({ adminEmails: next });
    setNewAdminEmail('');
    setFeedback(`Email ${clean} ditambahkan ke daftar adminEmails.`);
  };

  const handleRemoveAdminEmail = async (emailToRemove: string) => {
    if (emailToRemove === 'smpnegeri3ponggok@gmail.com') return;
    const next = (schoolConfig.adminEmails || []).filter((e) => e.toLowerCase() !== emailToRemove.toLowerCase());
    await onUpdateSchoolConfig({ adminEmails: next });
  };

  const toggleStudentCard = async (student: Account) => {
    await onSaveAccount(
      {
        ...student,
        studentCardEnabled: student.studentCardEnabled === false,
        studentCardUpdatedAt: serverTimestamp(),
      },
      student.id
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">{TITLE_MAP[mode]}</h2>
          <p className="text-sm text-[#42524C] dark:text-[#A6B8B1]">
            Total {filtered.length} akun terdaftar · Sinkronisasi real-time Firestore
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {mode === 'akun_siswa' && (
            <>
              <button
                onClick={downloadStudentImportTemplate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] text-xs font-semibold cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#0F6B5E]" />
                Template Excel
              </button>
              <button
                onClick={() => fileRef.current?.click()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#D96B27] text-white text-xs font-semibold cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Impor Excel (.xlsx)
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls"
                onChange={handleImportExcel}
                className="hidden"
              />
              <button
                onClick={() => exportStudentCardsPdf(filtered.filter((s) => s.studentCardEnabled !== false), schoolConfig)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#2B4C7E] text-white text-xs font-semibold cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Cetak Kartu Pelajar PDF
              </button>
            </>
          )}
          <button
            onClick={() =>
              setEditing({
                role: targetRole,
                religion: 'Islam',
                gender: 'Laki-laki',
                active: true,
                studentCardEnabled: true,
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0F6B5E] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tambah Akun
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

      {feedback && (
        <div className="rounded-2xl bg-[#DCFCE7] dark:bg-[#063820] text-[#15803D] dark:text-[#86EFAC] px-4 py-3 text-xs font-semibold">
          {feedback}
        </div>
      )}

      {/* Admin Email List Panel */}
      {mode === 'akun_admin' && (
        <section className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-5 space-y-4">
          <div>
            <h3 className="font-display font-bold text-base">Daftar Email Admin (`school_config/main.adminEmails`)</h3>
            <p className="text-xs text-[#42524C] dark:text-[#A6B8B1]">
              Email yang tercantum di bawah ini otomatis memiliki hak akses Administrator penuh.
            </p>
          </div>
          <form onSubmit={handleAddAdminEmail} className="flex flex-wrap gap-2">
            <input
              type="email"
              required
              value={newAdminEmail}
              onChange={(e) => setNewAdminEmail(e.target.value)}
              placeholder="admin.baru@gmail.com"
              className="flex-1 min-w-[240px] px-3.5 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-[#0F6B5E] text-white text-xs font-semibold cursor-pointer"
            >
              Tambahkan Email Admin
            </button>
          </form>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {(schoolConfig.adminEmails || []).map((em) => (
              <div
                key={em}
                className="px-3.5 py-2.5 rounded-xl bg-[#F6F9F7] dark:bg-[#0D1614] flex items-center justify-between gap-2 text-xs font-medium"
              >
                <span className="truncate">{em}</span>
                {em !== 'smpnegeri3ponggok@gmail.com' && (
                  <button
                    onClick={() => handleRemoveAdminEmail(em)}
                    className="text-[#B91C1C] hover:underline cursor-pointer shrink-0"
                  >
                    Hapus
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filters */}
      <div className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-4 flex flex-wrap gap-3">
        {mode === 'akun_siswa' && (
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs font-semibold"
          >
            <option value="ALL">Semua Kelas</option>
            {classOptions.map((c) => (
              <option key={c} value={c}>Kelas {c}</option>
            ))}
          </select>
        )}
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 absolute left-3.5 top-3 text-[#72827B]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, email, atau NISN/NIP..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614] text-xs"
          />
        </div>
      </div>

      {/* Accounts Table */}
      <section className="rounded-2xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F6F9F7] dark:bg-[#0D1614] text-[#42524C] dark:text-[#A6B8B1]">
              <tr>
                <th className="px-4 py-3 font-semibold">Nama Lengkap</th>
                <th className="px-4 py-3 font-semibold">Email Google</th>
                <th className="px-4 py-3 font-semibold">{mode === 'akun_siswa' ? 'NISN' : 'NIP / ID'}</th>
                {(mode === 'akun_siswa' || mode === 'akun_wali') && <th className="px-4 py-3 font-semibold">Kelas</th>}
                {mode === 'akun_siswa' && <th className="px-4 py-3 font-semibold">Agama / Wajah</th>}
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3ECE7] dark:divide-[#253530]">
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#72827B]">
                    Belum ada data akun pada kategori ini.
                  </td>
                </tr>
              )}
              {filtered.map((acc) => (
                <tr key={acc.id} className="hover:bg-[#F6F9F7]/60 dark:hover:bg-[#0D1614]/50">
                  <td className="px-4 py-3 font-semibold">{acc.fullName}</td>
                  <td className="px-4 py-3 text-[#42524C] dark:text-[#A6B8B1]">{acc.email}</td>
                  <td className="px-4 py-3 font-mono tabular-nums">{acc.identityNumber || '-'}</td>
                  {(mode === 'akun_siswa' || mode === 'akun_wali') && (
                    <td className="px-4 py-3 font-semibold">{acc.className || '-'}</td>
                  )}
                  {mode === 'akun_siswa' && (
                    <td className="px-4 py-3">
                      {acc.religion} · {acc.faceEnrolled ? 'Wajah Terekam' : 'Belum Rekam'}
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <span className={acc.active !== false ? 'text-[#15803D] font-semibold' : 'text-[#B91C1C]'}>
                      {acc.active !== false ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      {mode === 'akun_siswa' && (
                        <>
                          <button
                            onClick={() => toggleStudentCard(acc)}
                            className="px-2 py-1 rounded-lg border border-[#E3ECE7] dark:border-[#253530] text-[11px] font-semibold cursor-pointer"
                            title="Aktif/Nonaktifkan Kartu Pelajar"
                          >
                            {acc.studentCardEnabled !== false ? 'Kartu On' : 'Kartu Off'}
                          </button>
                          <button
                            onClick={() => setCardPreview(acc)}
                            className="p-1.5 rounded-lg bg-[#D6E3FF] text-[#153563] cursor-pointer"
                            title="Lihat Kartu Pelajar & Barcode"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        onClick={() => setEditing(acc)}
                        className="p-1.5 rounded-lg bg-[#C8EFE6] text-[#00201B] cursor-pointer"
                        title="Edit"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onDeleteAccount(acc.id)}
                        className="p-1.5 rounded-lg bg-[#FEE2E2] text-[#B91C1C] cursor-pointer"
                        title="Hapus"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Edit / Create Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveForm}
            className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">
                {editing.id ? 'Edit Akun' : 'Tambah Akun Baru'}
              </h3>
              <button type="button" onClick={() => setEditing(null)} className="p-2 rounded-xl cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Nama Lengkap *</label>
                <input
                  required
                  value={editing.fullName || ''}
                  onChange={(e) => setEditing({ ...editing, fullName: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Email Google *</label>
                <input
                  type="email"
                  required
                  value={editing.email || ''}
                  onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{mode === 'akun_siswa' ? 'NISN' : 'NIP / Kode'}</label>
                <input
                  value={editing.identityNumber || ''}
                  onChange={(e) => setEditing({ ...editing, identityNumber: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]"
                />
              </div>
              {(mode === 'akun_siswa' || mode === 'akun_wali') && (
                <div>
                  <label className="block font-semibold mb-1">Kelas {mode === 'akun_wali' ? '(Binaan)' : ''}</label>
                  <input
                    value={editing.className || ''}
                    onChange={(e) => setEditing({ ...editing, className: e.target.value })}
                    placeholder="Contoh: 7A"
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]"
                  />
                </div>
              )}
              {mode === 'akun_siswa' && (
                <>
                  <div>
                    <label className="block font-semibold mb-1">Agama</label>
                    <select
                      value={editing.religion || 'Islam'}
                      onChange={(e) => setEditing({ ...editing, religion: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]"
                    >
                      <option value="Islam">Islam</option>
                      <option value="Kristen">Kristen</option>
                      <option value="Katolik">Katolik</option>
                      <option value="Hindu">Hindu</option>
                      <option value="Buddha">Buddha</option>
                      <option value="Konghucu">Konghucu</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Jenis Kelamin</label>
                    <select
                      value={editing.gender || 'Laki-laki'}
                      onChange={(e) => setEditing({ ...editing, gender: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]"
                    >
                      <option value="Laki-laki">Laki-laki</option>
                      <option value="Perempuan">Perempuan</option>
                    </select>
                  </div>
                </>
              )}
              <div>
                <label className="block font-semibold mb-1">Status Akun</label>
                <select
                  value={editing.active !== false ? 'true' : 'false'}
                  onChange={(e) => setEditing({ ...editing, active: e.target.value === 'true' })}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-[#F6F9F7] dark:bg-[#0D1614]"
                >
                  <option value="true">Aktif</option>
                  <option value="false">Nonaktif</option>
                </select>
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
                className="px-5 py-2.5 rounded-xl bg-[#0F6B5E] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Menyimpan...' : 'Simpan Akun'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Digital Student Card Preview Modal */}
      {cardPreview && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#13201D] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">Kartu Pelajar Digital</h3>
              <button onClick={() => setCardPreview(null)} className="p-2 rounded-xl cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden border-2 border-[#0F6B5E] bg-[#F6F9F7] text-[#141E1B]">
              <div className="bg-[#0F6B5E] text-white px-5 py-3.5">
                <p className="text-[11px] font-semibold tracking-wider uppercase text-[#C8EFE6]">
                  Kartu Pelajar Digital · Hadir Hebat
                </p>
                <p className="font-display font-bold text-base">{schoolConfig.schoolName}</p>
              </div>
              <div className="p-5 space-y-4">
                <div className="flex items-center gap-4">
                  {cardPreview.facePhotoBase64 ? (
                    <img
                      src={normalizeImageSrc(cardPreview.facePhotoBase64)}
                      alt={cardPreview.fullName}
                      className="w-16 h-20 rounded-xl object-cover border border-[#E3ECE7]"
                    />
                  ) : (
                    <div className="w-16 h-20 rounded-xl bg-[#E3ECE7] flex items-center justify-center text-xs text-[#42524C]">
                      Foto
                    </div>
                  )}
                  <div>
                    <p className="font-display font-bold text-base">{cardPreview.fullName}</p>
                    <p className="text-xs text-[#42524C] font-mono">NISN: {cardPreview.identityNumber || '-'}</p>
                    <p className="text-xs text-[#42524C]">Kelas {cardPreview.className} · {cardPreview.religion}</p>
                  </div>
                </div>
                <div className="flex justify-center">
                  <BarcodeCanvas value={cardPreview.barcodeValue || cardPreview.identityNumber || cardPreview.id} />
                </div>
              </div>
            </div>

            <button
              onClick={() => exportStudentCardsPdf([cardPreview], schoolConfig)}
              className="w-full py-3 rounded-xl bg-[#0F6B5E] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Unduh Kartu Pelajar PDF
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
