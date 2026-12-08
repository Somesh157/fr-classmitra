import AsyncStorage from '@react-native-async-storage/async-storage';
import { AttendanceStatus, Notice, NoticeAttachment, ParentMessage, Student, TeacherNote } from './data';

const STORAGE_KEY = 'steach.demo.v1';
const TEACHER_SESSION_KEY = 'steach.teacher-session.v1';
const INSTALLATION_ID_KEY = 'steach.installation-id.v1';

export type TeacherSession = {
  token: string;
  profile: TeacherProfile;
};

export type DemoState = {
  attendance: Record<string, AttendanceStatus>;
  attendanceHistory: Record<string, Record<string, AttendanceStatus>>;
  grades: Record<string, number>;
  students: Student[];
  messages: ParentMessage[];
  notes: TeacherNote[];
  notices: Notice[];
  profile: TeacherProfile;
  resources: Record<string, ResourceItem[]>;
};

export type ResourceItem = {
  id: string;
  name: string;
  uri: string;
  mimeType?: string;
  size?: number;
  uploadedAt: string;
};

export type TeacherProfile = {
  name: string;
  role: string;
  school: string;
  subject: string;
  gradeRange: string;
  photoUri?: string;
};

export async function loadDemoState(): Promise<Partial<DemoState> | null> {
  const serialized = await AsyncStorage.getItem(STORAGE_KEY);
  if (!serialized) return null;

  const parsed: unknown = JSON.parse(serialized);
  if (!isRecord(parsed)) {
    throw new Error('Stored demo data has an invalid shape.');
  }

  const { attendance, attendanceHistory, grades, students, messages, notes, notices, profile, resources } = parsed;
  if (attendance !== undefined && !isAttendanceMap(attendance)) {
    throw new Error('Stored attendance data has an invalid shape.');
  }
  if (grades !== undefined && !isGradeMap(grades)) {
    throw new Error('Stored grade data has an invalid shape.');
  }
  if (students !== undefined && !isStudentList(students)) {
    throw new Error('Stored student data has an invalid shape.');
  }
  if (messages !== undefined && !isMessageList(messages)) {
    throw new Error('Stored message data has an invalid shape.');
  }
  if (notes !== undefined && !isNoteList(notes)) {
    throw new Error('Stored note data has an invalid shape.');
  }
  if (notices !== undefined && !isNoticeList(notices)) {
    throw new Error('Stored notices have an invalid shape.');
  }
  if (profile !== undefined && !isProfile(profile)) {
    throw new Error('Stored profile data has an invalid shape.');
  }
  if (attendanceHistory !== undefined && !isAttendanceHistory(attendanceHistory)) {
    throw new Error('Stored attendance history has an invalid shape.');
  }
  if (resources !== undefined && !isResourceMap(resources)) {
    throw new Error('Stored resources have an invalid shape.');
  }

  const restored: Partial<DemoState> = {};
  if (attendance !== undefined) restored.attendance = attendance as DemoState['attendance'];
  if (attendanceHistory !== undefined) restored.attendanceHistory = attendanceHistory as DemoState['attendanceHistory'];
  if (grades !== undefined) restored.grades = grades as DemoState['grades'];
  if (students !== undefined) restored.students = students as Student[];
  if (messages !== undefined) restored.messages = messages as ParentMessage[];
  if (notes !== undefined) restored.notes = notes as TeacherNote[];
  if (notices !== undefined) restored.notices = notices as Notice[];
  if (profile !== undefined) {
    const restoredProfile = profile as TeacherProfile;
    restored.profile = {
      name: restoredProfile.name,
      role: restoredProfile.role,
      school: restoredProfile.school,
      subject: restoredProfile.subject,
      gradeRange: restoredProfile.gradeRange,
      ...(restoredProfile.photoUri ? { photoUri: restoredProfile.photoUri } : {}),
    };
  }
  if (resources !== undefined) restored.resources = resources as DemoState['resources'];
  return restored;
}

export async function saveDemoState(state: DemoState): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export async function loadTeacherSession(): Promise<TeacherSession | null> {
  const serialized = await AsyncStorage.getItem(TEACHER_SESSION_KEY);
  if (!serialized) return null;

  const parsed: unknown = JSON.parse(serialized);
  if (!isRecord(parsed) || typeof parsed.token !== 'string' || !isProfile(parsed.profile)) {
    throw new Error('Stored teacher session has an invalid shape.');
  }
  return { token: parsed.token, profile: parsed.profile };
}

export async function saveTeacherSession(session: TeacherSession): Promise<void> {
  await AsyncStorage.setItem(TEACHER_SESSION_KEY, JSON.stringify(session));
}

export async function clearTeacherSession(): Promise<void> {
  await AsyncStorage.removeItem(TEACHER_SESSION_KEY);
}

export async function getInstallationId(): Promise<string> {
  let installationId = await AsyncStorage.getItem(INSTALLATION_ID_KEY);
  if (!installationId) {
    installationId = `cm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    await AsyncStorage.setItem(INSTALLATION_ID_KEY, installationId);
  }
  return installationId;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isAttendanceMap(value: unknown): value is Record<string, AttendanceStatus> {
  if (!isRecord(value)) return false;
  return Object.values(value).every((status) =>
    status === 'Present' || status === 'Absent' || status === 'Leave',
  );
}

function isGradeMap(value: unknown): value is Record<string, number> {
  if (!isRecord(value)) return false;
  return Object.values(value).every((grade) => typeof grade === 'number' && Number.isFinite(grade) && grade >= 0 && grade <= 20);
}

function isStudentList(value: unknown): value is Student[] {
  return Array.isArray(value) && value.every((student) =>
    isRecord(student) &&
    typeof student.id === 'string' &&
    typeof student.classId === 'string' &&
    typeof student.name === 'string' &&
    typeof student.rollNumber === 'string' &&
    typeof student.note === 'string' &&
    typeof student.color === 'string' &&
    (student.loginIdHash === undefined || typeof student.loginIdHash === 'string'),
  );
}

function isMessageList(value: unknown): value is ParentMessage[] {
  return Array.isArray(value) && value.every((message) =>
    isRecord(message) &&
    typeof message.id === 'string' &&
    typeof message.recipient === 'string' &&
    typeof message.body === 'string' &&
    typeof message.time === 'string' &&
    (message.kind === 'Announcement' || message.kind === 'Individual'),
  );
}

function isNoteList(value: unknown): value is TeacherNote[] {
  return Array.isArray(value) && value.every((note) =>
    isRecord(note) &&
    typeof note.id === 'string' &&
    typeof note.body === 'string' &&
    typeof note.time === 'string',
  );
}

function isNoticeList(value: unknown): value is Notice[] {
  return Array.isArray(value) && value.every((notice) =>
    isRecord(notice) &&
    typeof notice.id === 'string' &&
    typeof notice.title === 'string' &&
    typeof notice.body === 'string' &&
    typeof notice.createdAt === 'string' &&
    (notice.attachment === undefined || isNoticeAttachment(notice.attachment)),
  );
}

function isNoticeAttachment(value: unknown): value is NoticeAttachment {
  return isRecord(value) &&
    typeof value.name === 'string' &&
    typeof value.uri === 'string' &&
    typeof value.mimeType === 'string';
}

function isProfile(value: unknown): value is TeacherProfile {
  return isRecord(value) &&
    typeof value.name === 'string' &&
    typeof value.role === 'string' &&
    typeof value.school === 'string' &&
    typeof value.subject === 'string' &&
    typeof value.gradeRange === 'string' &&
    (value.photoUri === undefined || typeof value.photoUri === 'string');
}

function isAttendanceHistory(value: unknown): value is Record<string, Record<string, AttendanceStatus>> {
  return isRecord(value) && Object.values(value).every((studentHistory) =>
    isRecord(studentHistory) &&
    Object.values(studentHistory).every((status) =>
      status === 'Present' || status === 'Absent' || status === 'Leave',
    ),
  );
}

function isResourceMap(value: unknown): value is Record<string, ResourceItem[]> {
  return isRecord(value) && Object.values(value).every((items) =>
    Array.isArray(items) && items.every((item) =>
      isRecord(item) &&
      typeof item.id === 'string' &&
      typeof item.name === 'string' &&
      typeof item.uri === 'string' &&
      typeof item.uploadedAt === 'string' &&
      (item.mimeType === undefined || typeof item.mimeType === 'string') &&
      (item.size === undefined || typeof item.size === 'number'),
    ),
  );
}
