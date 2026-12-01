import React, { useState } from 'react';
import { Download, LogIn, LogOut, Moon, ShieldAlert, Sun } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface LoginScreenProps {
  onLogin: () => Promise<void>;
  darkMode: boolean;
  onToggleDark: () => void;
  errorMsg?: string | null;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onLogin,
  darkMode,
  onToggleDark,
  errorMsg,
}) => {
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const { isInstallable, install } = usePWAInstall();

  const handleSignIn = async () => {
    setLoading(true);
    setLocalError(null);
    try {
      await onLogin();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
      setLocalError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F9F7] dark:bg-[#0D1614] text-[#141E1B] dark:text-[#E0ECE7]">
      <header className="flex items-center justify-between px-6 lg:px-12 py-4 border-b border-[#E3ECE7] dark:border-[#253530] bg-white/80 dark:bg-[#13201D]/80 backdrop-blur">
        <div className="flex items-center gap-3">
          <img src="/icon.svg" alt="Logo Hadir Hebat" className="w-9 h-9 rounded-xl" />
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
            Hadir Hebat
          </span>
        </div>
        <div className="flex items-center gap-3">
          {isInstallable && (
            <button
              onClick={install}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#C8EFE6] text-[#00201B] dark:bg-[#005146] dark:text-[#C8EFE6] hover:opacity-90 transition cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Install Desktop App
            </button>
          )}
          <button
            onClick={onToggleDark}
            aria-label="Ubah tema"
            className="p-2.5 rounded-xl border border-[#E3ECE7] dark:border-[#253530] bg-white dark:bg-[#13201D] hover:bg-[#E3ECE7]/50 dark:hover:bg-[#253530] transition cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4 text-[#FFB68B]" /> : <Moon className="w-4 h-4 text-[#42524C]" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 rounded-3xl bg-[#0F6B5E] dark:bg-[#005146] text-white p-8 lg:p-10 flex flex-col justify-between relative overflow-hidden">
            <div className="relative z-10 space-y-5">
              <p className="text-xs font-semibold tracking-wider uppercase text-[#C8EFE6]">
                Aplikasi Web Desktop · Sinkron Real-Time Android
              </p>
              <h1 className="font-display text-3xl lg:text-4xl font-bold leading-tight text-balance">
                Absensi Wajah, Lokasi & Pemantauan G7KAIH Terpadu
              </h1>
              <p className="text-sm lg:text-base text-[#E0ECE7]/90 leading-relaxed max-w-xl">
                Terhubung langsung dengan basis data sekolah pada proyek Hadir Hebat Android. Mendukung presensi biometrik webcam, verifikasi radius geofence, pencatatan 7 Kebiasaan Anak Indonesia Hebat, kartu pelajar digital, serta laporan Excel & PDF siap cetak.
              </p>
            </div>

            <div className="relative z-10 mt-10 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-white/15">
              <div>
                <p className="font-display text-lg font-bold">Biometrik & Barcode</p>
                <p className="text-xs text-[#C8EFE6] mt-1">Webcam & Code 128</p>
              </div>
              <div>
                <p className="font-display text-lg font-bold">Zona Waktu WIB</p>
                <p className="text-xs text-[#C8EFE6] mt-1">Asia/Jakarta Presisi</p>
              </div>
              <div>
                <p className="font-display text-lg font-bold">Multi-Peran</p>
                <p className="text-xs text-[#C8EFE6] mt-1">Admin, Wali, BK & Siswa</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-8 lg:p-10 flex flex-col justify-center">
            <div className="space-y-2 mb-8">
              <h2 className="font-display text-2xl font-bold text-[#141E1B] dark:text-[#E0ECE7]">
                Masuk ke Akun Sekolah
              </h2>
              <p className="text-sm text-[#42524C] dark:text-[#A6B8B1]">
                Gunakan akun Google sekolah atau email pribadi yang telah didaftarkan oleh Administrator.
              </p>
            </div>

            {(localError || errorMsg) && (
              <div className="mb-5 rounded-2xl bg-[#FEE2E2] dark:bg-[#451212] text-[#B91C1C] dark:text-[#FCA5A5] p-4 text-xs leading-relaxed">
                {localError || errorMsg}
              </div>
            )}

            <button
              onClick={handleSignIn}
              disabled={loading}
              className="w-full flex items-center justify-center gap-3 px-6 py-3.5 rounded-2xl bg-[#0F6B5E] hover:bg-[#0c594e] dark:bg-[#7ADBC8] dark:hover:bg-[#66cbb8] text-white dark:text-[#00382F] font-semibold text-sm transition cursor-pointer disabled:opacity-60"
            >
              <LogIn className="w-5 h-5" />
              {loading ? 'Menghubungkan ke Google...' : 'Masuk dengan Google'}
            </button>

            <div className="mt-6 pt-6 border-t border-[#E3ECE7] dark:border-[#253530] text-xs text-[#42524C] dark:text-[#A6B8B1] space-y-2">
              <p className="font-medium text-[#141E1B] dark:text-[#E0ECE7]">Ketentuan Akses</p>
              <p>
                Hanya email Google terverifikasi yang terdaftar pada daftar Admin, Guru BK, Wali Kelas, atau Akun Siswa aktif yang dapat membuka dasbor.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

interface UnregisteredScreenProps {
  email: string;
  onLogout: () => Promise<void>;
}

export const UnregisteredScreen: React.FC<UnregisteredScreenProps> = ({ email, onLogout }) => {
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[#F6F9F7] dark:bg-[#0D1614] text-[#141E1B] dark:text-[#E0ECE7]">
      <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#13201D] border border-[#E3ECE7] dark:border-[#253530] p-8 text-center space-y-5">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FEE2E2] dark:bg-[#451212] text-[#B91C1C] dark:text-[#FCA5A5] flex items-center justify-center">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold">Email Belum Terdaftar</h1>
          <p className="text-sm text-[#42524C] dark:text-[#A6B8B1]">
            Akun Google <span className="font-semibold text-[#141E1B] dark:text-[#E0ECE7]">{email}</span> belum terdaftar di sistem Hadir Hebat atau berstatus nonaktif.
          </p>
          <p className="text-xs text-[#72827B] dark:text-[#A6B8B1]">
            Hubungi Admin Sekolah untuk menambahkan email Anda ke daftar Admin, Guru BK, Wali Kelas, atau Akun Siswa.
          </p>
        </div>
        <button
          onClick={onLogout}
          className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-[#D96B27] hover:bg-[#c05d20] text-white font-semibold text-sm transition cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Keluar & Ganti Akun Google
        </button>
      </div>
    </div>
  );
};
