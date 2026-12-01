import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase';
import {
  DEFAULT_SCHOOL_CONFIG,
  type Account,
  type AttendanceRecord,
  type DeviceScanEvent,
  type FaceDevice,
  type G7kaihLog,
  type G7kaihMessage,
  type LeaveRequest,
  type NameCorrectionRequest,
  type SchoolConfig,
  type UserRole,
} from '../types/models';

export interface HadirSession {
  user: User | null;
  authLoading: boolean;
  dataLoading: boolean;
  isAuthorized: boolean;
  isBootstrapAdmin: boolean;
  baseRole: UserRole | null;
  ownAccount: Account | null;
  schoolConfig: SchoolConfig;
  accounts: Account[];
  attendanceRecords: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  g7Logs: G7kaihLog[];
  g7Messages: G7kaihMessage[];
  nameCorrectionRequests: NameCorrectionRequest[];
  faceDevices: FaceDevice[];
  deviceScanEvents: DeviceScanEvent[];
  firestoreError: string | null;
}

export function useHadirData() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [ownLoaded, setOwnLoaded] = useState(false);

  const [schoolConfig, setSchoolConfig] = useState<SchoolConfig>(DEFAULT_SCHOOL_CONFIG);
  const [ownAccount, setOwnAccount] = useState<Account | null>(null);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [g7Logs, setG7Logs] = useState<G7kaihLog[]>([]);
  const [g7Messages, setG7Messages] = useState<G7kaihMessage[]>([]);
  const [nameCorrectionRequests, setNameCorrectionRequests] = useState<NameCorrectionRequest[]>([]);
  const [faceDevices, setFaceDevices] = useState<FaceDevice[]>([]);
  const [deviceScanEvents, setDeviceScanEvents] = useState<DeviceScanEvent[]>([]);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);

  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      setAuthLoading(false);
      if (!fbUser) {
        setConfigLoaded(false);
        setOwnLoaded(false);
        setOwnAccount(null);
        setAccounts([]);
        setAttendanceRecords([]);
        setLeaveRequests([]);
        setG7Logs([]);
        setG7Messages([]);
        setNameCorrectionRequests([]);
        setFaceDevices([]);
        setDeviceScanEvents([]);
        setFirestoreError(null);
      }
    });
    return () => unsub();
  }, []);

  const userEmail = (user?.email || '').trim().toLowerCase();
  const isBootstrapAdmin = userEmail === BOOTSTRAP_ADMIN_EMAIL;

  // 1. Subscribe to school_config/main & own account lookup
  useEffect(() => {
    if (!user || !userEmail || !user.emailVerified) return;

    const unsubConfig = onSnapshot(
      doc(db, 'school_config', 'main'),
      (snap) => {
        if (snap.exists()) {
          setSchoolConfig({ ...DEFAULT_SCHOOL_CONFIG, ...(snap.data() as Partial<SchoolConfig>), id: snap.id });
        } else {
          setSchoolConfig(DEFAULT_SCHOOL_CONFIG);
        }
        setConfigLoaded(true);
      },
      (err) => {
        const info = handleFirestoreError(err, OperationType.GET, 'school_config/main');
        setFirestoreError(info.error);
        setConfigLoaded(true);
      }
    );

    const qOwn = query(collection(db, 'accounts'), where('email', '==', userEmail));
    const unsubOwn = onSnapshot(
      qOwn,
      (snap) => {
        if (!snap.empty) {
          const d = snap.docs[0];
          setOwnAccount({ id: d.id, ...(d.data() as Omit<Account, 'id'>) });
        } else {
          setOwnAccount(null);
        }
        setOwnLoaded(true);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, 'accounts(own)');
        setOwnLoaded(true);
      }
    );

    return () => {
      unsubConfig();
      unsubOwn();
    };
  }, [user, userEmail]);

  // 2. Determine base role strictly matching Android rules
  const baseRole = useMemo<UserRole | null>(() => {
    if (!user || !userEmail || !user.emailVerified) return null;
    if (isBootstrapAdmin) return 'ADMIN';
    const adminList = (schoolConfig.adminEmails || []).map((e) => e.toLowerCase());
    const bkList = (schoolConfig.bkEmails || []).map((e) => e.toLowerCase());
    const waliList = (schoolConfig.waliEmails || []).map((e) => e.toLowerCase());

    if (adminList.includes(userEmail) || ownAccount?.role === 'ADMIN') return 'ADMIN';
    if (bkList.includes(userEmail) || ownAccount?.role === 'GURU_BK') return 'GURU_BK';
    if (waliList.includes(userEmail) || ownAccount?.role === 'WALI_KELAS') return 'WALI_KELAS';
    if (ownAccount?.role === 'SISWA' && ownAccount.active !== false) return 'SISWA';
    return null;
  }, [user, userEmail, isBootstrapAdmin, schoolConfig, ownAccount]);

  const isAuthorized = Boolean(user && user.emailVerified && baseRole);
  const dataLoading = Boolean(user && (!configLoaded || !ownLoaded));

  // 3. Role-scoped real-time listeners obeying firestore.rules
  useEffect(() => {
    if (!user || !userEmail || !baseRole || !configLoaded || !ownLoaded) return;

    const unsubs: Unsubscribe[] = [];

    const makeRoleQuery = (colName: string, includeDeviceOrCorrection = false) => {
      const colRef = collection(db, colName);
      if (isBootstrapAdmin) {
        return query(colRef);
      }
      if (baseRole === 'ADMIN') {
        return query(colRef, where('adminEmails', 'array-contains', userEmail));
      }
      if (includeDeviceOrCorrection) {
        if (baseRole === 'SISWA' && colName === 'name_correction_requests') {
          return query(colRef, where('studentEmail', '==', userEmail));
        }
        return null;
      }
      if (baseRole === 'GURU_BK') {
        return query(colRef, where('bkEmails', 'array-contains', userEmail));
      }
      if (baseRole === 'WALI_KELAS') {
        return query(colRef, where('waliKelasEmail', '==', userEmail));
      }
      // SISWA
      if (colName === 'accounts') {
        return query(colRef, where('email', '==', userEmail));
      }
      return query(colRef, where('studentEmail', '==', userEmail));
    };

    const bindCollection = <T extends { id: string }>(
      colName: string,
      setter: (items: T[]) => void,
      includeDeviceOrCorrection = false
    ) => {
      const q = makeRoleQuery(colName, includeDeviceOrCorrection);
      if (!q) {
        setter([]);
        return;
      }
      const unsub = onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T);
          setter(items);
        },
        (err) => {
          const info = handleFirestoreError(err, OperationType.LIST, colName);
          setFirestoreError(info.error);
        }
      );
      unsubs.push(unsub);
    };

    bindCollection<Account>('accounts', setAccounts);
    bindCollection<AttendanceRecord>('attendance_records', setAttendanceRecords);
    bindCollection<LeaveRequest>('leave_requests', setLeaveRequests);
    bindCollection<G7kaihLog>('g7kaih_logs', setG7Logs);
    bindCollection<G7kaihMessage>('g7kaih_messages', setG7Messages);
    bindCollection<NameCorrectionRequest>('name_correction_requests', setNameCorrectionRequests, true);
    bindCollection<FaceDevice>('face_devices', setFaceDevices, true);
    bindCollection<DeviceScanEvent>('device_scan_events', setDeviceScanEvents, true);

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user, userEmail, baseRole, isBootstrapAdmin, configLoaded, ownLoaded]);

  // Actions
  const loginWithGoogle = async () => {
    setFirestoreError(null);
    await signInWithPopup(auth, googleProvider);
  };

  const logout = async () => {
    await signOut(auth);
  };

  const buildAccessFields = (waliKelasEmail = '') => {
    const admins = Array.from(
      new Set([
        BOOTSTRAP_ADMIN_EMAIL,
        ...(schoolConfig.adminEmails || []).map((e) => e.toLowerCase()),
        ...(baseRole === 'ADMIN' && userEmail ? [userEmail] : []),
      ])
    ).filter(Boolean);
    const bks = Array.from(new Set((schoolConfig.bkEmails || []).map((e) => e.toLowerCase()))).filter(Boolean);
    return {
      adminEmails: admins,
      bkEmails: bks,
      waliKelasEmail: waliKelasEmail.trim().toLowerCase(),
    };
  };

  const findWaliEmailForClass = (className: string): string => {
    const match = accounts.find(
      (a) => a.role === 'WALI_KELAS' && a.active !== false && a.className.toLowerCase() === className.toLowerCase()
    );
    return match?.email?.toLowerCase() || '';
  };

  const updateSchoolConfig = async (patch: Partial<SchoolConfig>) => {
    try {
      await setDoc(
        doc(db, 'school_config', 'main'),
        {
          ...schoolConfig,
          ...patch,
          updatedAt: serverTimestamp(),
          createdAt: schoolConfig.createdAt || serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'school_config/main');
      throw err;
    }
  };

  const saveAccount = async (data: Partial<Account>, existingId?: string) => {
    const email = (data.email || '').trim().toLowerCase();
    const className = (data.className || '').trim();
    const waliEmail =
      data.role === 'WALI_KELAS'
        ? email
        : (data.waliKelasEmail || findWaliEmailForClass(className)).toLowerCase();

    const payload = {
      fullName: (data.fullName || '').trim(),
      username: (data.username || email.split('@')[0] || '').trim(),
      webPasswordHash: data.webPasswordHash || '',
      email,
      role: data.role || 'SISWA',
      identityNumber: (data.identityNumber || '').trim(),
      className,
      religion: data.religion || 'Islam',
      gender: data.gender || 'Laki-laki',
      faceEnrolled: data.faceEnrolled ?? false,
      faceEmbedding: data.faceEmbedding ?? [],
      facePhotoBase64: data.facePhotoBase64 ?? '',
      barcodeValue: data.barcodeValue || data.identityNumber || '',
      studentCardEnabled: data.studentCardEnabled ?? true,
      active: data.active ?? true,
      ...buildAccessFields(waliEmail),
      createdByUid: data.createdByUid || user?.uid || '',
      updatedAt: serverTimestamp(),
    };

    try {
      if (existingId) {
        await updateDoc(doc(db, 'accounts', existingId), payload);
      } else {
        await addDoc(collection(db, 'accounts'), {
          ...payload,
          createdAt: serverTimestamp(),
        });
      }
      // Sync school_config email lists for ADMIN / GURU_BK / WALI_KELAS
      if (payload.role === 'ADMIN' && email && !schoolConfig.adminEmails.includes(email)) {
        await updateSchoolConfig({ adminEmails: Array.from(new Set([...schoolConfig.adminEmails, email])) });
      } else if (payload.role === 'GURU_BK' && email && !schoolConfig.bkEmails.includes(email)) {
        await updateSchoolConfig({ bkEmails: Array.from(new Set([...schoolConfig.bkEmails, email])) });
      } else if (payload.role === 'WALI_KELAS' && email && !schoolConfig.waliEmails.includes(email)) {
        await updateSchoolConfig({ waliEmails: Array.from(new Set([...schoolConfig.waliEmails, email])) });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'accounts');
      throw err;
    }
  };

  const deleteAccount = async (accountId: string) => {
    try {
      await deleteDoc(doc(db, 'accounts', accountId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `accounts/${accountId}`);
      throw err;
    }
  };

  const upsertAttendanceRecord = async (record: Partial<AttendanceRecord>, existingId?: string) => {
    const access = buildAccessFields(record.waliKelasEmail || findWaliEmailForClass(record.className || ''));
    const payload = {
      ...record,
      ...access,
      updatedAt: serverTimestamp(),
    };
    try {
      if (existingId) {
        await updateDoc(doc(db, 'attendance_records', existingId), payload);
      } else {
        await addDoc(collection(db, 'attendance_records'), {
          ...payload,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'attendance_records');
      throw err;
    }
  };

  const saveLeaveRequest = async (data: Partial<LeaveRequest>, existingId?: string) => {
    const access = buildAccessFields(data.waliKelasEmail || ownAccount?.waliKelasEmail || findWaliEmailForClass(data.className || ''));
    try {
      if (existingId) {
        await updateDoc(doc(db, 'leave_requests', existingId), {
          ...data,
          ...access,
          updatedAt: serverTimestamp(),
        });
      } else {
        await addDoc(collection(db, 'leave_requests'), {
          ...data,
          ...access,
          createdByUid: user?.uid || '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'leave_requests');
      throw err;
    }
  };

  const saveG7Log = async (data: Partial<G7kaihLog>, existingId?: string) => {
    const access = buildAccessFields(data.waliKelasEmail || ownAccount?.waliKelasEmail || findWaliEmailForClass(data.className || ''));
    try {
      if (existingId) {
        await updateDoc(doc(db, 'g7kaih_logs', existingId), {
          ...data,
          ...access,
          updatedAt: serverTimestamp(),
        });
      } else {
        await addDoc(collection(db, 'g7kaih_logs'), {
          ...data,
          ...access,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'g7kaih_logs');
      throw err;
    }
  };

  const sendG7Message = async (msg: Omit<G7kaihMessage, 'id' | 'createdAt' | 'updatedAt' | 'adminEmails' | 'bkEmails'>) => {
    const access = buildAccessFields(msg.waliKelasEmail || findWaliEmailForClass(msg.className));
    try {
      await addDoc(collection(db, 'g7kaih_messages'), {
        ...msg,
        ...access,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'g7kaih_messages');
      throw err;
    }
  };

  const markG7MessageRead = async (messageId: string, readAtTimeWib: string) => {
    try {
      await updateDoc(doc(db, 'g7kaih_messages', messageId), {
        readByStudent: true,
        readAtTimeWib,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `g7kaih_messages/${messageId}`);
      throw err;
    }
  };

  const saveNameCorrectionRequest = async (data: Partial<NameCorrectionRequest>, existingId?: string) => {
    const access = buildAccessFields();
    try {
      if (existingId) {
        await updateDoc(doc(db, 'name_correction_requests', existingId), {
          ...data,
          adminEmails: access.adminEmails,
          updatedAt: serverTimestamp(),
        });
      } else {
        await addDoc(collection(db, 'name_correction_requests'), {
          ...data,
          adminEmails: access.adminEmails,
          createdByUid: user?.uid || '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'name_correction_requests');
      throw err;
    }
  };

  const saveFaceDevice = async (data: Partial<FaceDevice>, existingId?: string) => {
    const access = buildAccessFields();
    try {
      if (existingId) {
        await updateDoc(doc(db, 'face_devices', existingId), {
          ...data,
          adminEmails: access.adminEmails,
          updatedAt: serverTimestamp(),
        });
      } else {
        await addDoc(collection(db, 'face_devices'), {
          ...data,
          adminEmails: access.adminEmails,
          createdByUid: user?.uid || '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'face_devices');
      throw err;
    }
  };

  const deleteFaceDevice = async (deviceId: string) => {
    try {
      await deleteDoc(doc(db, 'face_devices', deviceId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `face_devices/${deviceId}`);
      throw err;
    }
  };

  const saveDeviceScanEvent = async (data: Partial<DeviceScanEvent>, existingId?: string) => {
    const access = buildAccessFields();
    try {
      if (existingId) {
        await updateDoc(doc(db, 'device_scan_events', existingId), {
          ...data,
          adminEmails: access.adminEmails,
          updatedAt: serverTimestamp(),
        });
      } else {
        await addDoc(collection(db, 'device_scan_events'), {
          ...data,
          adminEmails: access.adminEmails,
          createdByUid: user?.uid || '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'device_scan_events');
      throw err;
    }
  };

  return {
    user,
    userEmail,
    authLoading,
    dataLoading,
    isAuthorized,
    isBootstrapAdmin,
    baseRole,
    ownAccount,
    schoolConfig,
    accounts,
    attendanceRecords,
    leaveRequests,
    g7Logs,
    g7Messages,
    nameCorrectionRequests,
    faceDevices,
    deviceScanEvents,
    firestoreError,
    loginWithGoogle,
    logout,
    updateSchoolConfig,
    saveAccount,
    deleteAccount,
    upsertAttendanceRecord,
    saveLeaveRequest,
    saveG7Log,
    sendG7Message,
    markG7MessageRead,
    saveNameCorrectionRequest,
    saveFaceDevice,
    deleteFaceDevice,
    saveDeviceScanEvent,
  };
}
