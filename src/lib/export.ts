import JsBarcode from 'jsbarcode';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { Account, AttendanceRecord, G7kaihLog, SchoolConfig } from '../types/models';
import { evaluateAttendancePunctuality, formatIndonesianDate, formatIndonesianMonth } from './wib';

export function exportAttendanceExcel(
  records: AttendanceRecord[],
  config: SchoolConfig,
  filenameLabel: string
) {
  const rows = records.map((r, i) => {
    const p = evaluateAttendancePunctuality(r, config);
    return {
      No: i + 1,
      Tanggal: r.dateKey,
      NISN: r.studentNisn,
      'Nama Siswa': r.studentName,
      Kelas: r.className,
      Status: r.status,
      'Jam Datang (WIB)': r.checkInTimeWib || '-',
      'Jam Pulang (WIB)': r.checkOutTimeWib || '-',
      'Ketepatan Waktu': p.label,
      'Jarak (m)': r.distanceMeters ?? '-',
      'Dalam Radius': r.withinRadius ? 'Ya' : 'Tidak',
      Catatan: r.notes || '-',
    };
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Riwayat Kehadiran');
  XLSX.writeFile(wb, `HadirHebat_Kehadiran_${filenameLabel}.xlsx`);
}

export function exportAttendancePdf(
  records: AttendanceRecord[],
  config: SchoolConfig,
  title: string,
  filenameLabel: string
) {
  const doc = new jsPDF({ orientation: 'landscape' });
  doc.setFontSize(14);
  doc.text(config.schoolName || 'Hadir Hebat', 14, 14);
  doc.setFontSize(10);
  doc.text(title, 14, 21);

  autoTable(doc, {
    startY: 26,
    head: [['No', 'Tanggal', 'NISN', 'Nama Siswa', 'Kelas', 'Status', 'Datang', 'Pulang', 'Ketepatan', 'Jarak']],
    body: records.map((r, i) => {
      const p = evaluateAttendancePunctuality(r, config);
      return [
        i + 1,
        r.dateKey,
        r.studentNisn,
        r.studentName,
        r.className,
        r.status,
        r.checkInTimeWib || '-',
        r.checkOutTimeWib || '-',
        p.label,
        r.distanceMeters !== undefined ? `${r.distanceMeters} m` : '-',
      ];
    }),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [15, 107, 94] },
  });

  doc.save(`HadirHebat_Kehadiran_${filenameLabel}.pdf`);
}

export function exportMonthlyReportExcel(
  monthKey: string,
  students: Account[],
  records: AttendanceRecord[],
  g7Logs: G7kaihLog[],
  config: SchoolConfig
) {
  const monthRecords = records.filter((r) => r.monthKey === monthKey);
  const monthG7 = g7Logs.filter((g) => g.monthKey === monthKey);

  const summaryRows = students.map((s, idx) => {
    const sr = monthRecords.filter((r) => r.studentAccountId === s.id || r.studentEmail === s.email);
    const sg = monthG7.filter((g) => g.studentAccountId === s.id || g.studentEmail === s.email);
    const hadir = sr.filter((r) => r.status === 'HADIR').length;
    const izin = sr.filter((r) => r.status === 'IZIN').length;
    const sakit = sr.filter((r) => r.status === 'SAKIT').length;
    const alpha = sr.filter((r) => r.status === 'ALPHA').length;
    const terlambat = sr.filter((r) => evaluateAttendancePunctuality(r, config).isLate).length;
    const pulangCepat = sr.filter((r) => evaluateAttendancePunctuality(r, config).isEarlyLeave).length;
    const g7Lengkap = sg.filter((g) => g.completedCount >= 7).length;
    const avgG7 = sg.length ? (sg.reduce((a, b) => a + (b.completedCount || 0), 0) / sg.length).toFixed(1) : '0.0';

    return {
      No: idx + 1,
      NISN: s.identityNumber,
      'Nama Siswa': s.fullName,
      Kelas: s.className,
      Hadir: hadir,
      Izin: izin,
      Sakit: sakit,
      Alpha: alpha,
      Terlambat: terlambat,
      'Pulang Cepat': pulangCepat,
      'Hari G7KAIH Aktif': sg.length,
      'G7KAIH 7/7': g7Lengkap,
      'Rata-rata Kebiasaan': avgG7,
    };
  });

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekap Bulanan');

  const detailRows = monthRecords.map((r, i) => ({
    No: i + 1,
    Tanggal: r.dateKey,
    NISN: r.studentNisn,
    Nama: r.studentName,
    Kelas: r.className,
    Status: r.status,
    Datang: r.checkInTimeWib || '-',
    Pulang: r.checkOutTimeWib || '-',
    Ketepatan: evaluateAttendancePunctuality(r, config).label,
  }));
  const wsDetail = XLSX.utils.json_to_sheet(detailRows);
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Log Harian');

  XLSX.writeFile(wb, `Laporan_Bulanan_${config.schoolName.replace(/\s+/g, '_')}_${monthKey}.xlsx`);
}

export function exportMonthlyReportPdf(
  monthKey: string,
  students: Account[],
  records: AttendanceRecord[],
  g7Logs: G7kaihLog[],
  config: SchoolConfig
) {
  const doc = new jsPDF({ orientation: 'landscape' });
  doc.setFontSize(14);
  doc.text(`Laporan Bulanan Hadir Hebat — ${config.schoolName}`, 14, 14);
  doc.setFontSize(10);
  doc.text(`Periode: ${formatIndonesianMonth(monthKey)} (${monthKey})`, 14, 21);

  const monthRecords = records.filter((r) => r.monthKey === monthKey);
  const monthG7 = g7Logs.filter((g) => g.monthKey === monthKey);

  autoTable(doc, {
    startY: 26,
    head: [['No', 'NISN', 'Nama Siswa', 'Kelas', 'Hadir', 'Izin', 'Sakit', 'Alpha', 'Terlambat', 'G7 Aktif', 'G7 7/7']],
    body: students.map((s, idx) => {
      const sr = monthRecords.filter((r) => r.studentAccountId === s.id || r.studentEmail === s.email);
      const sg = monthG7.filter((g) => g.studentAccountId === s.id || g.studentEmail === s.email);
      return [
        idx + 1,
        s.identityNumber,
        s.fullName,
        s.className,
        sr.filter((r) => r.status === 'HADIR').length,
        sr.filter((r) => r.status === 'IZIN').length,
        sr.filter((r) => r.status === 'SAKIT').length,
        sr.filter((r) => r.status === 'ALPHA').length,
        sr.filter((r) => evaluateAttendancePunctuality(r, config).isLate).length,
        sg.length,
        sg.filter((g) => g.completedCount >= 7).length,
      ];
    }),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [15, 107, 94] },
  });

  doc.save(`Laporan_Bulanan_${monthKey}.pdf`);
}

export function exportG7kaihExcel(logs: G7kaihLog[], filenameLabel: string) {
  const rows = logs.map((g, idx) => ({
    No: idx + 1,
    Tanggal: g.dateKey,
    'Nama Siswa': g.studentName,
    Kelas: g.className,
    Agama: g.religion,
    'Bangun Pagi': g.wakeUpDone ? `${g.wakeUpTimeWib} (${g.wakeUpOnTime ? 'Tepat' : 'Lewat'})` : 'Belum',
    Beribadah: g.worshipDone ? 'Ya' : 'Belum',
    Berolahraga: g.exerciseDone ? `${g.exerciseType || 'Ya'} (${g.exerciseTimeWib || '-'})` : 'Belum',
    'Makan Sehat': [g.mealBreakfastDone && 'Pagi', g.mealLunchDone && 'Siang', g.mealDinnerDone && 'Malam'].filter(Boolean).join(', ') || 'Belum',
    'Gemar Belajar': g.studyDone ? `${g.studySubject || 'Ya'} (${g.studyTimeWib || '-'})` : 'Belum',
    Bermasyarakat: g.communityDone ? `${g.communityActivity || 'Ya'} (${g.communityTimeWib || '-'})` : 'Belum',
    'Tidur Cepat': g.sleepDone ? `${g.sleepTimeWib} (${g.sleepOnTime ? 'Tepat' : 'Lewat'})` : 'Belum',
    'Total Selesai': `${g.completedCount}/7`,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Monitoring G7KAIH');
  XLSX.writeFile(wb, `HadirHebat_G7KAIH_${filenameLabel}.xlsx`);
}

export function exportG7kaihPdf(logs: G7kaihLog[], config: SchoolConfig, title: string, filenameLabel: string) {
  const doc = new jsPDF({ orientation: 'landscape' });
  doc.setFontSize(14);
  doc.text(`Laporan G7KAIH — ${config.schoolName}`, 14, 14);
  doc.setFontSize(10);
  doc.text(title, 14, 21);

  autoTable(doc, {
    startY: 26,
    head: [['No', 'Tanggal', 'Nama', 'Kelas', 'Bangun', 'Ibadah', 'Olahraga', 'Makan', 'Belajar', 'Masyarakat', 'Tidur', 'Skor']],
    body: logs.map((g, i) => [
      i + 1,
      formatIndonesianDate(g.dateKey),
      g.studentName,
      g.className,
      g.wakeUpDone ? g.wakeUpTimeWib || 'Ya' : '-',
      g.worshipDone ? 'Ya' : '-',
      g.exerciseDone ? 'Ya' : '-',
      g.mealBreakfastDone || g.mealLunchDone || g.mealDinnerDone ? 'Ya' : '-',
      g.studyDone ? 'Ya' : '-',
      g.communityDone ? 'Ya' : '-',
      g.sleepDone ? g.sleepTimeWib || 'Ya' : '-',
      `${g.completedCount}/7`,
    ]),
    styles: { fontSize: 7.5 },
    headStyles: { fillColor: [15, 107, 94] },
  });
  doc.save(`HadirHebat_G7KAIH_${filenameLabel}.pdf`);
}

export function exportStudentCardsPdf(students: Account[], config: SchoolConfig) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const cardW = 86;
  const cardH = 54;
  const marginX = 14;
  const marginY = 14;
  const gapX = 10;
  const gapY = 8;

  students.forEach((student, idx) => {
    const posInPage = idx % 8;
    if (idx > 0 && posInPage === 0) {
      doc.addPage();
    }
    const col = posInPage % 2;
    const row = Math.floor(posInPage / 2);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    // Card frame
    doc.setDrawColor(15, 107, 94);
    doc.setFillColor(246, 249, 247);
    doc.roundedRect(x, y, cardW, cardH, 3, 3, 'FD');

    // Header band
    doc.setFillColor(15, 107, 94);
    doc.roundedRect(x, y, cardW, 12, 3, 3, 'F');
    doc.rect(x, y + 8, cardW, 4, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.text('KARTU PELAJAR DIGITAL · HADIR HEBAT', x + 4, y + 5.5);
    doc.setFontSize(7);
    doc.text(config.schoolName || 'Sekolah', x + 4, y + 9.8);

    // Student photo
    if (student.facePhotoBase64) {
      try {
        const imgData = student.facePhotoBase64.startsWith('data:')
          ? student.facePhotoBase64
          : `data:image/jpeg;base64,${student.facePhotoBase64}`;
        doc.addImage(imgData, 'JPEG', x + 4, y + 15, 18, 22);
      } catch {
        // Ignore invalid base64
      }
    } else {
      doc.setDrawColor(180, 195, 190);
      doc.rect(x + 4, y + 15, 18, 22);
    }

    // Student details
    doc.setTextColor(20, 30, 27);
    doc.setFontSize(9);
    doc.text(student.fullName.slice(0, 26), x + 25, y + 19);
    doc.setFontSize(7.5);
    doc.setTextColor(66, 82, 76);
    doc.text(`NISN: ${student.identityNumber || '-'}`, x + 25, y + 24);
    doc.text(`Kelas: ${student.className || '-'}`, x + 25, y + 28.5);
    doc.text(`Agama: ${student.religion || '-'}`, x + 25, y + 33);

    // Code 128 Barcode rendered on canvas
    const code = student.barcodeValue || student.identityNumber || student.id;
    const canvas = document.createElement('canvas');
    JsBarcode(canvas, code, {
      format: 'CODE128',
      width: 2,
      height: 36,
      displayValue: true,
      fontSize: 12,
      margin: 2,
      background: '#FFFFFF',
      lineColor: '#141E1B',
    });
    const barcodeUrl = canvas.toDataURL('image/png');
    doc.addImage(barcodeUrl, 'PNG', x + 24, y + 36, 58, 15);
  });

  doc.save(`Kartu_Pelajar_${config.schoolName.replace(/\s+/g, '_')}.pdf`);
}

export function downloadStudentImportTemplate() {
  const sample = [
    {
      fullName: 'Budi Santoso',
      identityNumber: '0091234567',
      email: 'budi.santoso@belajar.id',
      className: '7A',
      religion: 'Islam',
      gender: 'Laki-laki',
      username: 'budi7a',
    },
    {
      fullName: 'Siti Aminah',
      identityNumber: '0091234568',
      email: 'siti.aminah@belajar.id',
      className: '7A',
      religion: 'Islam',
      gender: 'Perempuan',
      username: 'siti7a',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sample);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template Siswa');
  XLSX.writeFile(wb, 'Template_Import_Siswa_HadirHebat.xlsx');
}

export async function parseStudentsExcel(file: File): Promise<Array<{
  fullName: string;
  identityNumber: string;
  email: string;
  className: string;
  religion: string;
  gender: string;
  username: string;
}>> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName]);
  return rows
    .map((r) => ({
      fullName: String(r.fullName ?? r['Nama Lengkap'] ?? r['Nama'] ?? '').trim(),
      identityNumber: String(r.identityNumber ?? r['NISN'] ?? r['NIS'] ?? '').trim(),
      email: String(r.email ?? r['Email'] ?? '').trim().toLowerCase(),
      className: String(r.className ?? r['Kelas'] ?? '').trim(),
      religion: String(r.religion ?? r['Agama'] ?? 'Islam').trim() || 'Islam',
      gender: String(r.gender ?? r['Jenis Kelamin'] ?? 'Laki-laki').trim() || 'Laki-laki',
      username: String(r.username ?? r['Username'] ?? '').trim(),
    }))
    .filter((row) => row.fullName && row.email);
}
