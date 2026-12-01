import type { AttendanceRecord, G7kaihLog, SchoolConfig } from '../types/models';

const WIB_TZ = 'Asia/Jakarta';

function getWibParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: WIB_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour,
    minute: map.minute,
    second: map.second,
  };
}

export function getWibDateKey(date = new Date()): string {
  const p = getWibParts(date);
  return `${p.year}-${p.month}-${p.day}`;
}

export function getWibMonthKey(date = new Date()): string {
  const p = getWibParts(date);
  return `${p.year}-${p.month}`;
}

export function getWibTimeHHmm(date = new Date()): string {
  const p = getWibParts(date);
  return `${p.hour}:${p.minute}`;
}

export function getWibDateTimeLabel(date = new Date()): string {
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: WIB_TZ,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
  return `${formatted} · ${getWibTimeHHmm(date)} WIB`;
}

export function formatIndonesianDate(dateKey: string): string {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey || '-';
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 5, 0, 0));
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: WIB_TZ,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function formatIndonesianMonth(monthKey: string): string {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return monthKey || '-';
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1, 5, 0, 0));
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: WIB_TZ,
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

export function toMinutes(hhmm: string): number {
  if (!hhmm || !hhmm.includes(':')) return -1;
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return -1;
  return h * 60 + m;
}

export function isTimeInRange(nowHHmm: string, startHHmm: string, endHHmm: string): boolean {
  const now = toMinutes(nowHHmm);
  const start = toMinutes(startHHmm);
  const end = toMinutes(endHHmm);
  if (now < 0 || start < 0 || end < 0) return true;
  if (start <= end) {
    return now >= start && now <= end;
  }
  // Overnight wrap
  return now >= start || now <= end;
}

export function isTimeAfter(nowHHmm: string, targetHHmm: string): boolean {
  const now = toMinutes(nowHHmm);
  const target = toMinutes(targetHHmm);
  if (now < 0 || target < 0) return false;
  return now > target;
}

export function enumerateDateRange(startDate: string, endDate: string): string[] {
  if (!startDate) return [];
  const end = endDate || startDate;
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Date.parse(`${end}T00:00:00Z`);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return [startDate];
  const dates: string[] = [];
  const maxDays = 60;
  for (let ms = startMs, i = 0; ms <= endMs && i < maxDays; ms += 86400000, i++) {
    dates.push(new Date(ms).toISOString().slice(0, 10));
  }
  return dates;
}

export type PunctualityStatus =
  | 'TEPAT_WAKTU'
  | 'TERLAMBAT'
  | 'PULANG_CEPAT'
  | 'BELUM_PULANG'
  | 'NON_HADIR';

export function evaluateAttendancePunctuality(
  rec: AttendanceRecord,
  config: SchoolConfig
): {
  isLate: boolean;
  isEarlyLeave: boolean;
  missingCheckOut: boolean;
  label: string;
  tag: PunctualityStatus;
} {
  if (rec.status !== 'HADIR') {
    return {
      isLate: false,
      isEarlyLeave: false,
      missingCheckOut: false,
      label: rec.status,
      tag: 'NON_HADIR',
    };
  }
  const inMin = toMinutes(rec.checkInTimeWib);
  const inEnd = toMinutes(config.attendanceCheckInEndTime || '07:15');
  const outMin = toMinutes(rec.checkOutTimeWib);
  const outStart = toMinutes(config.attendanceCheckOutStartTime || '13:00');

  const isLate = inMin >= 0 && inEnd >= 0 && inMin > inEnd;
  const missingCheckOut = Boolean(rec.checkInTimeWib) && !rec.checkOutTimeWib;
  const isEarlyLeave = outMin >= 0 && outStart >= 0 && outMin < outStart;

  if (isLate && isEarlyLeave) {
    return { isLate, isEarlyLeave, missingCheckOut, label: 'Terlambat & Pulang Cepat', tag: 'TERLAMBAT' };
  }
  if (isLate) {
    return { isLate, isEarlyLeave, missingCheckOut, label: 'Terlambat', tag: 'TERLAMBAT' };
  }
  if (isEarlyLeave) {
    return { isLate, isEarlyLeave, missingCheckOut, label: 'Pulang Cepat', tag: 'PULANG_CEPAT' };
  }
  if (missingCheckOut) {
    return { isLate, isEarlyLeave, missingCheckOut, label: 'Belum Presensi Pulang', tag: 'BELUM_PULANG' };
  }
  return { isLate: false, isEarlyLeave: false, missingCheckOut: false, label: 'Tepat Waktu', tag: 'TEPAT_WAKTU' };
}

export function computeCompletedG7Count(log: Partial<G7kaihLog>): number {
  let count = 0;
  if (log.wakeUpDone) count++;
  if (log.worshipDone) count++;
  if (log.exerciseDone) count++;
  if (log.mealBreakfastDone || log.mealLunchDone || log.mealDinnerDone) count++;
  if (log.studyDone) count++;
  if (log.communityDone) count++;
  if (log.sleepDone) count++;
  return count;
}

export function getPendingG7Habits(log: Partial<G7kaihLog> | undefined, nowHHmm: string, config: SchoolConfig): string[] {
  const pending: string[] = [];
  if (!log?.wakeUpDone && isTimeAfter(nowHHmm, config.wakeUpEndTime)) pending.push('Bangun Pagi');
  if (!log?.worshipDone && isTimeAfter(nowHHmm, config.subuhTime)) pending.push('Beribadah');
  if (!log?.exerciseDone && !config.exerciseFreeTime && isTimeAfter(nowHHmm, config.exerciseEndTime)) pending.push('Berolahraga');
  if (!log?.mealBreakfastDone && isTimeAfter(nowHHmm, config.breakfastEndTime)) pending.push('Makan Sehat (Pagi)');
  if (!log?.studyDone && isTimeAfter(nowHHmm, config.studyEndTime)) pending.push('Gemar Belajar');
  if (!log?.communityDone && isTimeAfter(nowHHmm, '17:00')) pending.push('Bermasyarakat');
  if (!log?.sleepDone && isTimeAfter(nowHHmm, config.sleepEndTime)) pending.push('Tidur Cepat');
  return pending;
}

export const PRAYER_REGION_PRESETS: Array<{
  regionName: string;
  subuhTime: string;
  dzuhurTime: string;
  asharTime: string;
  maghribTime: string;
  isyaTime: string;
}> = [
  { regionName: 'Blitar / Jawa Timur', subuhTime: '04:05', dzuhurTime: '11:35', asharTime: '14:55', maghribTime: '17:45', isyaTime: '18:55' },
  { regionName: 'Jakarta & Sekitarnya', subuhTime: '04:22', dzuhurTime: '11:52', asharTime: '15:12', maghribTime: '18:00', isyaTime: '19:12' },
  { regionName: 'Bandung / Jawa Barat', subuhTime: '04:18', dzuhurTime: '11:48', asharTime: '15:08', maghribTime: '17:58', isyaTime: '19:08' },
  { regionName: 'Semarang / Jawa Tengah', subuhTime: '04:10', dzuhurTime: '11:40', asharTime: '15:00', maghribTime: '17:50', isyaTime: '19:00' },
  { regionName: 'DI Yogyakarta', subuhTime: '04:08', dzuhurTime: '11:38', asharTime: '14:58', maghribTime: '17:48', isyaTime: '18:58' },
  { regionName: 'Surabaya / Jawa Timur', subuhTime: '04:02', dzuhurTime: '11:32', asharTime: '14:52', maghribTime: '17:42', isyaTime: '18:52' },
  { regionName: 'Medan / Sumatera Utara', subuhTime: '04:55', dzuhurTime: '12:22', asharTime: '15:42', maghribTime: '18:24', isyaTime: '19:35' },
  { regionName: 'Makassar / Sulawesi Selatan', subuhTime: '04:36', dzuhurTime: '11:59', asharTime: '15:20', maghribTime: '18:06', isyaTime: '19:18' },
];
