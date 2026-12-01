export type UserRole = 'ADMIN' | 'WALI_KELAS' | 'GURU_BK' | 'SISWA';
export type AttendanceStatus = 'HADIR' | 'IZIN' | 'SAKIT' | 'ALPHA';
export type LeaveType = 'IZIN' | 'SAKIT' | 'DISPENSASI' | 'LAINNYA';
export type ApprovalStatus = 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK';
export type DeviceProtocol = 'LOCAL_WEBHOOK' | 'LAN_HTTP_POLL' | 'WEBSOCKET' | 'CLOUD_BRIDGE' | 'USB_HID';
export type DeviceDirectionMode = 'AUTO_SCHEDULE' | 'DATANG' | 'PULANG';
export type DeviceOnlineStatus = 'CONNECTED' | 'READY' | 'OFFLINE' | 'ERROR';
export type DeviceEventType = 'ATTENDANCE' | 'FACE_ENROLL' | 'HEARTBEAT';
export type DeviceProcessStatus = 'PENDING' | 'PROCESSED' | 'FAILED';

export interface SchoolConfig {
  id?: string;
  schoolName: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  geofenceEnabled: boolean;
  regionName: string;
  subuhTime: string;
  dzuhurTime: string;
  asharTime: string;
  maghribTime: string;
  isyaTime: string;
  wakeUpStartTime: string;
  wakeUpEndTime: string;
  wakeUpTimeLocked: boolean;
  exerciseFreeTime: boolean;
  exerciseStartTime: string;
  exerciseEndTime: string;
  mealTimeLocked: boolean;
  breakfastStartTime: string;
  breakfastEndTime: string;
  lunchStartTime: string;
  lunchEndTime: string;
  dinnerStartTime: string;
  dinnerEndTime: string;
  studyTimeLocked: boolean;
  studyStartTime: string;
  studyEndTime: string;
  communityPhotoRequired: boolean;
  sleepStartTime: string;
  sleepEndTime: string;
  sleepTimeLocked: boolean;
  attendanceCheckInStartTime: string;
  attendanceCheckInEndTime: string;
  attendanceCheckOutStartTime: string;
  attendanceCheckOutEndTime: string;
  attendanceTimeLocked: boolean;
  g7NotificationsEnabled: boolean;
  ownerUid: string;
  ownerEmail: string;
  adminEmails: string[];
  bkEmails: string[];
  waliEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Account {
  id: string;
  fullName: string;
  username: string;
  webPasswordHash: string;
  email: string;
  role: UserRole;
  identityNumber: string;
  className: string;
  religion: string;
  gender: string;
  faceEnrolled: boolean;
  faceEmbedding: number[];
  facePhotoBase64: string;
  faceUpdatedAt?: unknown;
  barcodeValue: string;
  studentCardEnabled: boolean;
  studentCardUpdatedAt?: unknown;
  active: boolean;
  waliKelasEmail: string;
  bkEmails: string[];
  adminEmails: string[];
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  studentAccountId: string;
  studentName: string;
  studentEmail: string;
  studentNisn: string;
  className: string;
  dateKey: string;
  monthKey: string;
  status: AttendanceStatus;
  checkInTimeWib: string;
  checkOutTimeWib: string;
  faceMatchScore: number;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  withinRadius: boolean;
  recordedByUid: string;
  recordedByName: string;
  notes: string;
  waliKelasEmail: string;
  bkEmails: string[];
  adminEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeaveRequest {
  id: string;
  studentAccountId: string;
  studentName: string;
  studentEmail: string;
  className: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  reason: string;
  attachmentBase64: string;
  status: ApprovalStatus;
  reviewedByName: string;
  reviewNote: string;
  waliKelasEmail: string;
  bkEmails: string[];
  adminEmails: string[];
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface G7kaihLog {
  id: string;
  studentAccountId: string;
  studentName: string;
  studentEmail: string;
  className: string;
  religion: string;
  dateKey: string;
  monthKey: string;
  wakeUpDone: boolean;
  wakeUpTimeWib: string;
  wakeUpOnTime: boolean;
  worshipDone: boolean;
  worshipSubuhTime: string;
  worshipSubuhOnTime: boolean;
  worshipDzuhurTime: string;
  worshipDzuhurOnTime: boolean;
  worshipAsharTime: string;
  worshipAsharOnTime: boolean;
  worshipMaghribTime: string;
  worshipMaghribOnTime: boolean;
  worshipIsyaTime: string;
  worshipIsyaOnTime: boolean;
  worshipGeneralTime: string;
  worshipGeneralNote: string;
  exerciseDone: boolean;
  exerciseType: string;
  exerciseTimeWib: string;
  mealBreakfastDone: boolean;
  mealLunchDone: boolean;
  mealDinnerDone: boolean;
  mealMenuNote: string;
  studyDone: boolean;
  studyTimeWib: string;
  studySubject: string;
  studyOnTime: boolean;
  communityDone: boolean;
  communityActivity: string;
  communityPhotoBase64: string;
  communityTimeWib: string;
  sleepDone: boolean;
  sleepTimeWib: string;
  sleepOnTime: boolean;
  completedCount: number;
  waliKelasEmail: string;
  bkEmails: string[];
  adminEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface G7kaihMessage {
  id: string;
  studentAccountId: string;
  studentName: string;
  studentEmail: string;
  className: string;
  dateKey: string;
  senderUid: string;
  senderName: string;
  senderEmail: string;
  senderRole: 'ADMIN' | 'WALI_KELAS' | 'GURU_BK';
  title: string;
  body: string;
  pendingHabits: string[];
  readByStudent: boolean;
  readAtTimeWib: string;
  waliKelasEmail: string;
  bkEmails: string[];
  adminEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NameCorrectionRequest {
  id: string;
  studentAccountId: string;
  currentFullName: string;
  requestedFullName: string;
  studentEmail: string;
  studentNisn: string;
  className: string;
  documentType: string;
  documentPhotoBase64: string;
  status: ApprovalStatus;
  reviewedByName: string;
  reviewNote: string;
  adminEmails: string[];
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FaceDevice {
  id: string;
  name: string;
  deviceCode: string;
  protocol: DeviceProtocol;
  locationLabel: string;
  endpointUrl: string;
  authTokenHash: string;
  tokenHint: string;
  directionMode: DeviceDirectionMode;
  autoRecordAttendance: boolean;
  autoEnrollFace: boolean;
  active: boolean;
  onlineStatus: DeviceOnlineStatus;
  lastHeartbeatWib: string;
  lastEventSummary: string;
  adminEmails: string[];
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DeviceScanEvent {
  id: string;
  deviceId: string;
  deviceName: string;
  eventType: DeviceEventType;
  studentNisn: string;
  studentAccountId: string;
  studentName: string;
  className: string;
  direction: 'DATANG' | 'PULANG';
  confidenceScore: number;
  facePhotoBase64: string;
  faceEmbedding: number[];
  eventTimeWib: string;
  dateKey: string;
  processStatus: DeviceProcessStatus;
  processMessage: string;
  sourceProtocol: DeviceProtocol | string;
  adminEmails: string[];
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AdminMenuRoute =
  | 'beranda'
  | 'presensi'
  | 'wajah'
  | 'riwayat'
  | 'g7kaih'
  | 'akun_siswa'
  | 'akun_wali'
  | 'akun_bk'
  | 'akun_admin'
  | 'pesan_g7'
  | 'izin_sakit'
  | 'perbaikan_nama'
  | 'alat_wajah'
  | 'profil_pengaturan';

export const DEFAULT_SCHOOL_CONFIG: SchoolConfig = {
  schoolName: 'SMP Negeri 3 Ponggok',
  latitude: -8.0267,
  longitude: 112.1325,
  radiusMeters: 150,
  geofenceEnabled: true,
  regionName: 'Blitar / Jawa Timur',
  subuhTime: '04:05',
  dzuhurTime: '11:35',
  asharTime: '14:55',
  maghribTime: '17:45',
  isyaTime: '18:55',
  wakeUpStartTime: '04:00',
  wakeUpEndTime: '05:30',
  wakeUpTimeLocked: false,
  exerciseFreeTime: true,
  exerciseStartTime: '05:30',
  exerciseEndTime: '08:00',
  mealTimeLocked: false,
  breakfastStartTime: '05:30',
  breakfastEndTime: '07:30',
  lunchStartTime: '11:30',
  lunchEndTime: '14:00',
  dinnerStartTime: '17:30',
  dinnerEndTime: '20:30',
  studyTimeLocked: false,
  studyStartTime: '18:30',
  studyEndTime: '21:30',
  communityPhotoRequired: true,
  sleepStartTime: '20:30',
  sleepEndTime: '22:00',
  sleepTimeLocked: false,
  attendanceCheckInStartTime: '06:00',
  attendanceCheckInEndTime: '07:15',
  attendanceCheckOutStartTime: '13:00',
  attendanceCheckOutEndTime: '16:30',
  attendanceTimeLocked: false,
  g7NotificationsEnabled: true,
  ownerUid: '',
  ownerEmail: 'smpnegeri3ponggok@gmail.com',
  adminEmails: ['smpnegeri3ponggok@gmail.com'],
  bkEmails: [],
  waliEmails: [],
};
