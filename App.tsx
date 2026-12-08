import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Crypto from 'expo-crypto';
import * as ScreenCapture from 'expo-screen-capture';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Alert,
  Image,
  ImageBackground,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text as NativeText,
  TextInput,
  TextProps,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  AttendanceStatus,
  CLASSROOMS,
  Notice,
  NoticeAttachment,
  ParentMessage,
  Student,
  STUDENTS,
  TeacherNote,
  TeacherTab,
  getStudentsForClass,
} from './src/data';
import {
  DemoState,
  clearTeacherSession,
  getInstallationId,
  loadDemoState,
  ResourceItem,
  saveDemoState,
  saveTeacherSession,
  TeacherProfile,
} from './src/storage';
import { SharedResource } from './src/resources';
import ResourcePreview from './src/components/ResourcePreview';
import { getApiUrl } from './src/api';

function getAuthErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Please try again.';
  if (/network request failed|failed to fetch|networkerror/i.test(message)) {
    return `Cannot reach the API at ${API_URL}. Start MongoDB, then run "npm run server" from the project folder. On a phone, keep it on the same Wi-Fi as this computer.`;
  }
  return message;
}

const API_URL = getApiUrl();

type ProfilePhotoUpload = {
  base64: string;
  mimeType: 'image/jpeg' | 'image/png';
};

async function postAuthJson(
  path: string,
  values: Record<string, string>,
  token?: string,
): Promise<Record<string, unknown>> {
  const response = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(values),
  });
  const result: unknown = await response.json().catch(() => null);
  if (result === null || typeof result !== 'object' || Array.isArray(result)) {
    throw new Error('Invalid server response.');
  }
  const body = result as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'Request failed.');
  return body;
}

const colors = {
  blue: '#3B82F6',
  blueDark: '#1E40AF',
  blueLight: '#DBEAFE',
  ink: '#111827',
  muted: '#6B7280',
  bg: '#F9FAFB',
  card: '#EAF2FF',
  line: '#DCE8F7',
  green: '#10B981',
  greenLight: '#D1FAE5',
  orange: '#F59E0B',
  orangeLight: '#FEF3C7',
  red: '#EF4444',
  redLight: '#FEE2E2',
  paleBlue: '#EFF6FF',
  purple: '#8B5CF6',
  purpleLight: '#EDE9FE',
  slate: '#64748B',
};

const classroomColors: Record<string, { background: string; accent: string }> = {
  'grade-6': { background: '#EFF6FF', accent: '#3B82F6' },
  'grade-7': { background: '#E7F0FF', accent: '#356CF6' },
  'grade-8': { background: '#D1FAE5', accent: '#10B981' },
  'grade-9': { background: '#FFF4CC', accent: '#C69A20' },
  'grade-10': { background: '#FEF3C7', accent: '#F59E0B' },
  'grade-11': { background: '#F0E9FF', accent: '#7B61C9' },
  'grade-12': { background: '#FDE9EF', accent: '#C95D82' },
};

function getClassroomColors(classroomId: string) {
  return classroomColors[classroomId] ?? { background: colors.paleBlue, accent: colors.blue };
}

const resourceOptions = [
  { id: 'books', icon: '📚', label: 'Books' },
  { id: 'solutions', icon: '💡', label: 'Solutions' },
  { id: 'notes', icon: '📖', label: 'Notes' },
  { id: 'questions', icon: '⭐', label: 'Important Questions' },
  { id: 'mcq', icon: '🧑‍🏫', label: 'Important MCQs' },
  { id: 'cbse-papers', icon: '🛩️', label: 'Previous Years’ Question Papers' },
] as const;

const paperExamOptions = [
  { id: 'quarterly', label: 'Quarterly Exam' },
  { id: 'half-yearly', label: 'Half-yearly Exam' },
  { id: 'pre-board', label: 'Pre-board Exam' },
  { id: 'final', label: 'Final Exam' },
] as const;

const teacherTabs: TeacherTab[] = ['Attendance', 'Students', 'Resources', 'Notices', 'Profile'];

type PaperExamId = (typeof paperExamOptions)[number]['id'];
type StudentTab = 'Resources' | 'Profile';

function getResourceStorageKey(resourceId: string, paperExamId: PaperExamId | null): string {
  return resourceId === 'cbse-papers' && paperExamId
    ? `${resourceId}-${paperExamId}`
    : resourceId;
}

const TextScaleContext = createContext(1);

function Text(props: TextProps) {
  const scale = useContext(TextScaleContext);
  const style = StyleSheet.flatten(props.style);
  const baseFontSize = typeof style?.fontSize === 'number' ? style.fontSize : 14;
  return <NativeText {...props} style={[props.style, { fontSize: baseFontSize * scale }]} />;
}

const initialState: DemoState = {
  attendance: {},
  attendanceHistory: {},
  grades: Object.fromEntries(STUDENTS.map((student, index) => [student.id, [18, 15, 11, 19, 8, 16, 13, 17, 10, 14, 16, 12][index] ?? 12])),
  students: STUDENTS,
  messages: [
    { id: 'm1', recipient: 'Grade 6 · Red parents', body: 'Reminder: bring your science notebooks tomorrow.', time: 'Yesterday', kind: 'Announcement' },
    { id: 'm2', recipient: 'Aarav’s family', body: 'Aarav did a wonderful job explaining his experiment today!', time: 'Mon', kind: 'Individual' },
  ],
  notes: [],
  notices: [],
  resources: {},
  profile: {
    name: 'Ananya Mehta',
    role: 'Science teacher',
    school: 'Greenfield School',
    subject: 'Science',
    gradeRange: 'Grades 6–12',
  },
};

type ClassMode = 'overview' | 'attendance' | 'grades';

function isTeacherTab(value: unknown): value is TeacherTab {
  return value === 'Attendance' || value === 'Students' || value === 'Resources' || value === 'Notices' || value === 'Profile';
}


function getGradesInRange(gradeRange: string): number[] {
  const numbers = gradeRange.match(/\d+/g)?.map(Number) ?? [];
  if (numbers.length === 0) return [];
  if (numbers.length === 1) return [numbers[0]];

  const [start, end] = numbers;
  if (end >= start) {
    return Array.from({ length: end - start + 1 }, (_, index) => start + index);
  }
  return numbers;
}

function getLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function App() {
  const router = useRouter();
  const routeParams = useLocalSearchParams<{ screen?: string }>();
  const tab: TeacherTab = isTeacherTab(routeParams.screen) ? routeParams.screen : 'Attendance';
  const setTab = (next: TeacherTab) => router.setParams({ screen: next });
  const [teacherLoginId, setTeacherLoginId] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');
  const [showTeacherPassword, setShowTeacherPassword] = useState(false);
  const [teacherToken, setTeacherToken] = useState<string | null>(null);
  const [teacherProfileSetup, setTeacherProfileSetup] = useState(false);
  const [teacherSetupPhoto, setTeacherSetupPhoto] = useState<ProfilePhotoUpload | null>(null);
  const [studentLoginId, setStudentLoginId] = useState('');
  const [studentAccount, setStudentAccount] = useState<{ name: string; rollNumber: string; classLabel: string } | null>(null);
  const [studentTab, setStudentTab] = useState<StudentTab>('Resources');
  const [selectedStudentResourceId, setSelectedStudentResourceId] = useState<(typeof resourceOptions)[number]['id'] | null>(null);
  const [selectedStudentPaperExam, setSelectedStudentPaperExam] = useState<PaperExamId | null>(null);
  const [studentNoticesVisible, setStudentNoticesVisible] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [teacherAuthError, setTeacherAuthError] = useState('');
  const [hasEnteredApp, setHasEnteredApp] = useState(false);
  const [roleDropdownOpen, setRoleDropdownOpen] = useState(false);
  const [classMode, setClassMode] = useState<ClassMode>('attendance');
  const [selectedClassId, setSelectedClassId] = useState(CLASSROOMS[0].id);
  const [selectedResourceId, setSelectedResourceId] = useState<(typeof resourceOptions)[number]['id'] | null>(null);
  const [selectedPaperExam, setSelectedPaperExam] = useState<PaperExamId | null>(null);
  const [openResourceItem, setOpenResourceItem] = useState<ResourceItem | null>(null);
  const [sharedResources, setSharedResources] = useState<SharedResource[]>([]);
  const [sharedResourcesError, setSharedResourcesError] = useState('');
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentRoll, setNewStudentRoll] = useState('');
  const [studentLoginIds, setStudentLoginIds] = useState<Record<string, string>>({});
  const [selectedRole, setSelectedRole] = useState<'Teacher' | 'Student' | 'Admin' | null>(null);
  const [state, setState] = useState<DemoState>(initialState);
  const [attendanceDraft, setAttendanceDraft] = useState(initialState.attendance);
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [ready, setReady] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [largeText, setLargeText] = useState(false);
  const [composing, setComposing] = useState(false);
  const [messageBody, setMessageBody] = useState('');
  const [recipient, setRecipient] = useState('Grade 6 · Red parents');
  const [addingNote, setAddingNote] = useState(false);
  const [noteEntry, setNoteEntry] = useState('');
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [pendingNoticeAttachment, setPendingNoticeAttachment] = useState<NoticeAttachment | null>(null);
  const [noticeToRemoveId, setNoticeToRemoveId] = useState<string | null>(null);
    const [editingProfile, setEditingProfile] = useState(false);
  const [profileDraft, setProfileDraft] = useState<TeacherProfile>(initialState.profile);
  const [deleteAllConfirmationOpen, setDeleteAllConfirmationOpen] = useState(false);
  const [monthlyStudent, setMonthlyStudent] = useState<Student | null>(null);
  const [monthlyDate, setMonthlyDate] = useState(() => new Date());
  const [resourceTitle, setResourceTitle] = useState('');
  const [pendingResource, setPendingResource] = useState<ResourceItem | null>(null);
  const [savingResource, setSavingResource] = useState(false);
  const [indiaHolidays, setIndiaHolidays] = useState<Record<string, string>>({});
  const calendarYear = monthlyDate.getFullYear();
  const { width: windowWidth } = useWindowDimensions();
  const tabIndex = teacherTabs.indexOf(tab);
  const tabIndicatorAnimation = useRef(new Animated.Value(tabIndex)).current;

  const loadSharedResources = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/resources`);
      if (!response.ok) throw new Error('Shared resource library is unavailable.');
      const resources = await response.json();
      if (!Array.isArray(resources)) throw new Error('The shared resource response was invalid.');
      setSharedResources(resources);
      setSharedResourcesError('');
    } catch (error) {
      setSharedResourcesError(error instanceof Error ? error.message : 'Check the API connection and try again.');
    }
  }, []);

  function getSharedResourcesFor(category: string): ResourceItem[] {
    return sharedResources
      .filter((resource) => resource.category === category)
      .map((resource) => ({
        id: resource.id,
        name: resource.name,
        uri: `${API_URL}/resources/${resource.id}/file`,
        mimeType: resource.mimeType,
        size: resource.size,
        uploadedAt: new Date(resource.uploadedAt).toLocaleDateString(),
      }));
  }

  const sharedResourceNotice = sharedResourcesError ? (
    <View style={[styles.sharedResourceNotice, { backgroundColor: darkMode ? '#3A2D2E' : '#FFF4E8' }]}>
      <Text style={[styles.sharedResourceNoticeText, { color: darkMode ? '#FFD8BD' : '#8A4B18' }]}>
        Shared library unavailable: {sharedResourcesError} Your saved resources are still available.
      </Text>
      <Pressable onPress={() => void loadSharedResources()} accessibilityRole="button">
        <Text style={styles.sharedResourceRetry}>Retry</Text>
      </Pressable>
    </View>
  ) : null;

  useEffect(() => {
    const animation = Animated.spring(tabIndicatorAnimation, {
      toValue: tabIndex,
      useNativeDriver: Platform.OS !== 'web',
      tension: 170,
      friction: 18,
    });
    animation.start();
    return () => animation.stop();
  }, [tabIndex, tabIndicatorAnimation]);

  useEffect(() => {
    loadDemoState()
      .then((saved) => {
        if (saved) {
          const savedStudents = saved.students ?? [];
          const restoredStudents = [
            ...savedStudents,
            ...initialState.students.filter((student) =>
              !savedStudents.some((savedStudent) => savedStudent.id === student.id)
            ),
          ];
          const restoredProfile = { ...initialState.profile, ...(saved.profile ?? {}) };
          const normalizedProfile = {
            ...restoredProfile,
            gradeRange: /^(Grades?\s*)?6[-– ]+(?:10)$/i.test(restoredProfile.gradeRange)
              ? 'Grades 6–12'
              : restoredProfile.gradeRange,
          };
          const restored = { ...initialState, ...saved, students: restoredStudents, profile: normalizedProfile };
          setState(restored);
          setAttendanceDraft(restored.attendance);
          setProfileDraft(normalizedProfile);
        }
      })
      .catch(() => {
        Alert.alert('Could not load saved demo data', 'You can keep using Class Mitra, but this device’s saved changes may not be available.');
      })
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (ready && (studentAccount || tab === 'Resources')) void loadSharedResources();
  }, [ready, tab, studentAccount, loadSharedResources]);

  useEffect(() => {
    void getInstallationId()
      .then((installationId) => fetch(`${API_URL}/analytics/installation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ installationId }),
      }).catch(() => undefined));
  }, []);

  useEffect(() => {
    fetch(`${API_URL}/calendar/india-holidays?year=${calendarYear}`)
      .then((response) => {
        if (!response.ok) throw new Error('Holiday calendar is unavailable.');
        return response.json();
      })
      .then((body: { holidays?: { date: string; name: string }[] }) => {
        setIndiaHolidays((current) => ({
          ...current,
          ...Object.fromEntries((body.holidays ?? []).map((holiday) => [holiday.date, holiday.name])),
        }));
      })
      .catch((error: unknown) => {
        Alert.alert(
          'Could not load holidays',
          error instanceof Error ? error.message : 'Check the API connection and try again.',
        );
      });
  }, [calendarYear]);

  const now = new Date();
  const greeting = now.getHours() < 12 ? 'Good morning' : now.getHours() < 17 ? 'Good afternoon' : 'Good evening';
  const todayLabel = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const weekday = now.toLocaleDateString(undefined, { weekday: 'long' }).toUpperCase();
  const selectedClass = CLASSROOMS.find((classroom) => classroom.id === selectedClassId) ?? CLASSROOMS[0];
  const classStudents = state.students.filter((student) => student.classId === selectedClassId);
  const markedCount = classStudents.filter((student) => state.attendance[student.id] !== undefined).length;
  const attendanceHasChanges = classStudents.some(
    (student) => attendanceDraft[student.id] !== state.attendance[student.id],
  );

  const background = darkMode ? '#111827' : colors.bg;
  const surface = darkMode ? '#1D2939' : colors.card;
  const textColor = darkMode ? '#F3F6FB' : colors.ink;
  const mutedColor = darkMode ? '#A7B2C2' : colors.muted;
  const scale = largeText ? 1.12 : 1;
  const gradesInRange = getGradesInRange(state.profile.gradeRange);
  const availableClassrooms = gradesInRange.length > 0
    ? CLASSROOMS.filter((classroom) => gradesInRange.includes(Number(classroom.grade.match(/\d+/)?.[0])))
    : CLASSROOMS;

  useEffect(() => {
    if (availableClassrooms.length > 0 && !availableClassrooms.some((classroom) => classroom.id === selectedClassId)) {
      setSelectedClassId(availableClassrooms[0].id);
    }
  }, [availableClassrooms, selectedClassId]);

  const save = (next: DemoState) => {
    setState(next);
    saveDemoState(next).catch(() => {
      Alert.alert('Changes are not saved', 'Check your device storage and try again. Your current changes are still visible.');
    });
  };

  const selectPaperExam = (examId: PaperExamId) => {
    setSelectedPaperExam(examId);
    setPendingResource(null);
    setResourceTitle('');
  };

  const pickResource = async () => {
    if (!selectedResourceId || (selectedResourceId === 'cbse-papers' && !selectedPaperExam)) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      const mimeType = asset.mimeType?.split(';')[0].trim().toLowerCase();
      const hasPdfExtension = /\.pdf$/i.test(asset.name);
      const isPdf = mimeType === 'application/pdf' ||
        mimeType === 'application/x-pdf' ||
        (!mimeType && hasPdfExtension);
      if (!isPdf) {
        Alert.alert('PDF files only', 'Please select a PDF file for this resource.');
        return;
      }
      if (asset.size !== undefined && asset.size > 10 * 1024 * 1024) {
        Alert.alert('File is too large', 'PDF files must be 10 MB or smaller.');
        return;
      }
      const resourceId = `resource-${Date.now()}`;
      let resourceUri = asset.uri;
      if (Platform.OS !== 'web') {
        if (!FileSystem.documentDirectory) {
          Alert.alert('Could not save file', 'App document storage is unavailable on this device.');
          return;
        }
        const directory = `${FileSystem.documentDirectory}resources/`;
        const directoryInfo = await FileSystem.getInfoAsync(directory);
        if (!directoryInfo.exists) await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
        const extension = asset.name.match(/\.[a-zA-Z0-9]+$/)?.[0] ?? '';
        resourceUri = `${directory}${resourceId}${extension}`;
        await FileSystem.copyAsync({ from: asset.uri, to: resourceUri });
      }
      setPendingResource({
        id: resourceId,
        name: resourceTitle.trim() || asset.name,
        uri: resourceUri,
        mimeType: 'application/pdf',
        size: asset.size,
        uploadedAt: new Date().toLocaleDateString(),
      });
    } catch (error) {
      Alert.alert('Could not upload file', error instanceof Error ? error.message : 'Try selecting the file again.');
    }
  };

  const saveResource = async () => {
    if (!selectedResourceId || (selectedResourceId === 'cbse-papers' && !selectedPaperExam) || !pendingResource) {
      Alert.alert('Choose a file', 'Upload a file before saving it.');
      return;
    }
    if (!teacherToken) {
      Alert.alert('Sign in required', 'Sign in as a teacher before publishing a shared resource.');
      return;
    }

    const name = resourceTitle.trim() || pendingResource.name;
    if (name.length > 100) {
      Alert.alert('Title is too long', 'Keep the resource title under 100 characters.');
      return;
    }

    setSavingResource(true);
    try {
      let fileData: string;
      if (Platform.OS === 'web') {
        const response = await fetch(pendingResource.uri);
        if (!response.ok) throw new Error('Could not read the selected PDF.');
        const bytes = new Uint8Array(await response.arrayBuffer());
        const chunks: string[] = [];
        for (let offset = 0; offset < bytes.length; offset += 0x8000) {
          chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 0x8000)));
        }
        fileData = btoa(chunks.join(''));
      } else {
        fileData = await FileSystem.readAsStringAsync(pendingResource.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
      }

      const response = await fetch(`${API_URL}/teacher/resources`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${teacherToken}`,
        },
        body: JSON.stringify({
          category: getResourceStorageKey(selectedResourceId, selectedPaperExam),
          name,
          fileData,
        }),
      });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message = result && typeof result === 'object' && 'error' in result &&
          typeof result.error === 'string'
          ? result.error
          : 'Could not publish resource.';
        throw new Error(message);
      }

      setPendingResource(null);
      setResourceTitle('');
      await loadSharedResources();
      Alert.alert('Resource published', 'It is now available to all users in the shared library.');
    } catch (error) {
      Alert.alert('Could not publish resource', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setSavingResource(false);
    }
  };

  const deleteResource = (resourceId: string, storageKey?: string) => {
    const key = storageKey ?? (selectedResourceId
      ? getResourceStorageKey(selectedResourceId, selectedPaperExam)
      : null);
    if (!key) return;
    Alert.alert('Delete resource?', 'This removes it from both teacher and student dashboards.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => save({
          ...state,
          resources: {
            ...state.resources,
            [key]: (state.resources[key] ?? []).filter((item) => item.id !== resourceId),
          },
        }),
      },
    ]);
  };

  const openResource = (item: ResourceItem) => setOpenResourceItem(item);

  const openNoticeAttachment = (notice: Notice) => {
    if (!notice.attachment) return;
    setOpenResourceItem({
      id: `${notice.id}-attachment`,
      name: notice.attachment.name,
      uri: notice.attachment.uri,
      mimeType: notice.attachment.mimeType,
      uploadedAt: new Date(notice.createdAt).toLocaleDateString(),
    });
  };

  const renderNoticeAttachment = (notice: Notice) => {
    const attachment = notice.attachment;
    if (!attachment) return null;
    const isImage = attachment.mimeType.startsWith('image/');
    return (
      <Pressable
        onPress={() => openNoticeAttachment(notice)}
        accessibilityRole="button"
        accessibilityLabel={`Open notice attachment: ${attachment.name}`}
        style={styles.noticeAttachment}
      >
        {isImage ? (
          <Image source={{ uri: attachment.uri }} resizeMode="cover" style={styles.noticeAttachmentImage} />
        ) : (
          <View style={styles.noticeAttachmentFile}>
            <Text style={styles.noticeAttachmentPdfIcon}>📄</Text>
            <Text style={[styles.noticeAttachmentName, { color: colors.blueDark }]} numberOfLines={1}>
              {attachment.name}
            </Text>
            <Text style={styles.resourceOpenText}>Open PDF</Text>
          </View>
        )}
      </Pressable>
    );
  };

  const renderResourceViewer = () => {
    if (!openResourceItem) return null;
    return (
      <View style={[styles.resourceViewer, { backgroundColor: surface }]}>
        <View style={[styles.resourceViewerHeader, { borderBottomColor: darkMode ? '#2F3A4B' : colors.line }]}>
          <Pressable
            onPress={() => setOpenResourceItem(null)}
            accessibilityRole="button"
            accessibilityLabel="Go back to resources"
            style={styles.resourceViewerBack}
          >
            <Text style={styles.resourceViewerBackIcon}>‹</Text>
          </Pressable>
          <Text style={[styles.resourceViewerTitle, { color: textColor }]} numberOfLines={1}>
            {openResourceItem.name}
          </Text>
        </View>
        <ResourcePreview uri={openResourceItem.uri} />
      </View>
    );
  };

  const openAttendance = (classId = selectedClassId) => {
    setSelectedClassId(classId);
    setClassMode('attendance');
    setTab('Attendance');
  };

  const markAllPresent = () => {
    setAttendanceDraft((current) => ({
      ...current,
      ...Object.fromEntries(classStudents.map((student) => [student.id, 'Present' as const])),
    }));
  };

  const markAllAbsent = () => {
    setAttendanceDraft((current) => ({
      ...current,
      ...Object.fromEntries(classStudents.map((student) => [student.id, 'Absent' as const])),
    }));
  };

  const setAttendance = (studentId: string, status: AttendanceStatus) => {
    setAttendanceDraft((current) => ({ ...current, [studentId]: status }));
  };

  const saveAttendance = async () => {
    if (savingAttendance) return;
    setSavingAttendance(true);
    const today = getLocalDateKey(new Date());
    const attendance = { ...state.attendance };
    const todayHistory = { ...(state.attendanceHistory[today] ?? {}) };
    classStudents.forEach((student) => {
      const status = attendanceDraft[student.id];
      if (!status) return;
      attendance[student.id] = status;
      todayHistory[student.id] = status;
    });
    const next = {
      ...state,
      attendance,
      attendanceHistory: { ...state.attendanceHistory, [today]: todayHistory },
    };
    try {
      await saveDemoState(next);
      setState(next);
      Alert.alert('Attendance saved', `${selectedClass.grade} · ${selectedClass.section} attendance has been saved.`);
    } catch (error) {
      Alert.alert('Attendance not saved', error instanceof Error ? error.message : 'Check device storage and try again.');
    } finally {
      setSavingAttendance(false);
    }
  };

  const completeTeacherAuthentication = (body: {
    token?: unknown;
    user?: {
      role?: unknown;
      profileComplete?: unknown;
      name?: unknown;
      subject?: unknown;
      gradeRange?: unknown;
      school?: unknown;
      photoData?: unknown;
      photoMimeType?: unknown;
    };
  }) => {
    if (body.user?.role !== 'teacher' || typeof body.token !== 'string') {
      throw new Error('This account is not authorized as a teacher.');
    }

    const user = body.user;
    const profileComplete = user.profileComplete === true;
    const subject = typeof user.subject === 'string' ? user.subject : '';
    const photoUri = typeof user.photoData === 'string' &&
      (user.photoMimeType === 'image/jpeg' || user.photoMimeType === 'image/png')
      ? `data:${user.photoMimeType};base64,${user.photoData}`
      : undefined;
    const profile: TeacherProfile = {
      ...state.profile,
      name: typeof user.name === 'string' ? user.name : '',
      role: subject ? `${subject} teacher` : 'Teacher',
      subject,
      gradeRange: typeof user.gradeRange === 'string' ? user.gradeRange : '',
      school: typeof user.school === 'string' ? user.school : state.profile.school,
      photoUri,
    };
    setTeacherToken(body.token);
    setTeacherPassword('');
    setShowTeacherPassword(false);
    setTeacherAuthError('');
    if (!profileComplete) {
      setProfileDraft({
        ...profile,
        name: typeof user.name === 'string' ? user.name : '',
        school: typeof user.school === 'string' ? user.school : '',
        subject,
        gradeRange: typeof user.gradeRange === 'string' ? user.gradeRange : '',
        photoUri: undefined,
      });
      setTeacherSetupPhoto(null);
      setTeacherProfileSetup(true);
      return;
    }

    save({ ...state, profile });
    setProfileDraft(profile);
    setTeacherProfileSetup(false);
    setClassMode('attendance');
    setTab('Attendance');
    void getInstallationId()
      .then((installationId) => fetch(`${API_URL}/analytics/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ installationId, role: 'teacher' }),
      }).catch(() => undefined));
    void saveTeacherSession({ token: body.token, profile }).catch(() => {
      Alert.alert('Teacher session not saved', 'You are signed in now, but sign-in may be required again after restarting.');
    });
  };

  const teacherLogin = async () => {
    setTeacherAuthError('');
    if (!teacherLoginId.trim() || !teacherPassword) {
      setTeacherAuthError('Enter the Teacher ID and password provided by your administrator.');
      return;
    }
    setIsAuthenticating(true);
    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: teacherLoginId.trim(), password: teacherPassword }),
      });
      const body = await response.json().catch(() => ({ error: 'Invalid server response' }));
      if (!response.ok) throw new Error(body.error || 'Teacher sign-in failed');
      completeTeacherAuthentication(body);
    } catch (error) {
      setTeacherAuthError(getAuthErrorMessage(error));
    } finally {
      setIsAuthenticating(false);
    }
  };

  const submitTeacherProfile = async () => {
    if (!teacherToken) return;
    const name = profileDraft.name.trim();
    const school = profileDraft.school.trim();
    const subject = profileDraft.subject.trim();
    const gradeRange = profileDraft.gradeRange.trim();
    if (!name || !school || !subject || !gradeRange) {
      setTeacherAuthError('Enter your name, school, subject, and grade range.');
      return;
    }
    if (name.length > 100 || school.length > 150 || subject.length > 100 || gradeRange.length > 100) {
      setTeacherAuthError('Name, subject, and grade range must be 100 characters or fewer; school must be 150 or fewer.');
      return;
    }

    setTeacherAuthError('');
    setIsAuthenticating(true);
    try {
      const body = await postAuthJson('/auth/teacher/profile', {
        name,
        school,
        subject,
        gradeRange,
        ...(teacherSetupPhoto ? {
          photoData: teacherSetupPhoto.base64,
          photoMimeType: teacherSetupPhoto.mimeType,
        } : {}),
      }, teacherToken);
      if (body.profileComplete !== true || body.user === null ||
          typeof body.user !== 'object' || Array.isArray(body.user)) {
        throw new Error('The server returned an invalid profile response.');
      }
      const user = body.user as Record<string, unknown>;
      const photoUri = typeof user.photoData === 'string' &&
        (user.photoMimeType === 'image/jpeg' || user.photoMimeType === 'image/png')
        ? `data:${user.photoMimeType};base64,${user.photoData}`
        : undefined;
      const profile: TeacherProfile = {
        ...state.profile,
        name,
        school,
        subject,
        gradeRange,
        role: `${subject} teacher`,
        photoUri,
      };
      save({ ...state, profile });
      setProfileDraft(profile);
      setTeacherSetupPhoto(null);
      setTeacherProfileSetup(false);
      setClassMode('attendance');
      setTab('Attendance');
      void getInstallationId()
        .then((installationId) => fetch(`${API_URL}/analytics/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ installationId, role: 'teacher' }),
        }).catch(() => undefined));
      void saveTeacherSession({ token: teacherToken, profile }).catch(() => {
        Alert.alert('Teacher session not saved', 'You are signed in now, but sign-in may be required again after restarting.');
      });
    } catch (error) {
      setTeacherAuthError(getAuthErrorMessage(error));
    } finally {
      setIsAuthenticating(false);
    }
  };

  const studentLogin = async () => {
    if (!ready) return;
    if (!studentLoginId.trim()) {
      Alert.alert('Enter your student ID');
      return;
    }
    setIsAuthenticating(true);
    try {
      const loginIdHash = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        studentLoginId.trim().toUpperCase(),
      );
      const student = state.students.find((item) => item.loginIdHash === loginIdHash);
      if (!student) throw new Error('Invalid student ID');
      void getInstallationId()
        .then((installationId) => fetch(`${API_URL}/analytics/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ installationId, role: 'student' }),
        }).catch(() => undefined));
      const classroom = CLASSROOMS.find((item) => item.id === student.classId);
      setStudentAccount({
        name: student.name,
        rollNumber: student.rollNumber,
        classLabel: classroom ? `${classroom.grade} · ${classroom.section}` : 'Student',
      });
    } catch (error) {
      Alert.alert('Student sign-in failed', error instanceof Error ? error.message : 'Check your ID and try again.');
    } finally {
      setIsAuthenticating(false);
    }
  };

  const generateStudentId = async (student: Student) => {
    setIsAuthenticating(true);
    try {
      const classroom = CLASSROOMS.find((item) => item.id === student.classId);
      const className = classroom
        ? classroom.section.replace(/[^a-z0-9]/gi, '').toUpperCase()
        : 'CLASS';
      const rollDigits = student.rollNumber.match(/\d+/)?.[0] ?? '0';
      const rollNumber = rollDigits.padStart(3, '0').slice(-3);
      const loginId = `STD-${className}-${rollNumber}`;
      const loginIdHash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, loginId);

      const students = state.students.map((item) =>
        item.id === student.id ? { ...item, loginIdHash } : item,
      );
      save({ ...state, students });
      setStudentLoginIds((current) => ({ ...current, [student.id]: loginId }));
    } catch (error) {
      Alert.alert('Could not generate student ID', error instanceof Error ? error.message : 'Try again on this device.');
    } finally {
      setIsAuthenticating(false);
    }
  };

  const addStudent = () => {
    const name = newStudentName.trim();
    const enteredRoll = newStudentRoll.trim();
    if (!name || !enteredRoll) {
      Alert.alert('Complete student details', 'Enter the student name and roll number.');
      return;
    }
    if (!/^\d{1,3}$/.test(enteredRoll)) {
      Alert.alert('Invalid roll number', 'Enter a roll number from 1 to 999 using digits only.');
      return;
    }
    const rollNumber = `Roll ${enteredRoll.padStart(2, '0')}`;
    if (classStudents.some((student) => student.rollNumber.toLowerCase() === rollNumber.toLowerCase())) {
      Alert.alert('Roll number already exists', 'Use a different roll number for this class.');
      return;
    }
    const student = {
      id: `student-${Date.now()}-${state.students.length}`,
      classId: selectedClassId,
      name,
      rollNumber,
      note: 'Ready to learn',
      color: ['#E9EFFF', '#E4F6EE', '#FDEBDD', '#F0E9FF', '#FDE9EF', '#E3F3F6'][state.students.length % 6],
    };
    save({ ...state, students: [...state.students, student] });
    setNewStudentName('');
    setNewStudentRoll('');
  };

  const deleteStudent = async (studentId: string) => {
    const student = state.students.find((item) => item.id === studentId);
    if (!student) return;
    const attendance = { ...state.attendance };
    const grades = { ...state.grades };
    delete attendance[studentId];
    delete grades[studentId];
    save({
      ...state,
      attendance,
      grades,
      students: state.students.filter((student) => student.id !== studentId),
    });
    setStudentLoginIds((current) => {
      const next = { ...current };
      delete next[studentId];
      return next;
    });
  };

  const deleteAllStudentsInClass = () => {
    if (classStudents.length === 0) {
      Alert.alert('No students', 'This class already has no students.');
      return;
    }

    setDeleteAllConfirmationOpen(true);
  };

  const confirmDeleteAllStudentsInClass = () => {
    const deletedIds = new Set(classStudents.map((student) => student.id));
    const attendance = { ...state.attendance };
    const grades = { ...state.grades };

    deletedIds.forEach((studentId) => {
      delete attendance[studentId];
      delete grades[studentId];
    });

    save({
      ...state,
      attendance,
      grades,
      students: state.students.filter((student) => !deletedIds.has(student.id)),
    });
    setStudentLoginIds((current) => {
      const next = { ...current };
      deletedIds.forEach((studentId) => delete next[studentId]);
      return next;
    });
    setDeleteAllConfirmationOpen(false);
  };

  const sendMessage = () => {
    if (!messageBody.trim()) {
      Alert.alert('Write a message first', 'Add a short note for the selected parents.');
      return;
    }
    const nextMessage: ParentMessage = {
      id: `${Date.now()}`,
      recipient,
      body: messageBody.trim(),
      time: 'Just now',
      kind: recipient.includes('parents') ? 'Announcement' : 'Individual',
    };
    save({ ...state, messages: [nextMessage, ...state.messages] });
    setMessageBody('');
    setComposing(false);
  };

  const saveNote = () => {
    if (!noteEntry.trim()) {
      Alert.alert('Write a note first', 'Add a short reminder before saving.');
      return;
    }
    const note: TeacherNote = { id: `${Date.now()}`, body: noteEntry.trim(), time: 'Just now' };
    save({ ...state, notes: [note, ...state.notes] });
    setNoteEntry('');
    setAddingNote(false);
  };

  const storeNoticeAttachment = async (name: string, uri: string, mimeType: string, base64?: string | null) => {
    let storedUri = uri;
    if (Platform.OS === 'web') {
      if (!base64) {
        throw new Error('The browser could not prepare this file for saving. Please choose another file.');
      }
      storedUri = `data:${mimeType};base64,${base64}`;
    }
    if (Platform.OS !== 'web') {
      if (!FileSystem.documentDirectory) {
        throw new Error('App document storage is unavailable on this device.');
      }
      const directory = `${FileSystem.documentDirectory}notices/`;
      const directoryInfo = await FileSystem.getInfoAsync(directory);
      if (!directoryInfo.exists) await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
      const extension = name.match(/\.[a-zA-Z0-9]+$/)?.[0] ?? (mimeType === 'application/pdf' ? '.pdf' : '.jpg');
      storedUri = `${directory}notice-${Date.now()}${extension}`;
      await FileSystem.copyAsync({ from: uri, to: storedUri });
    }
    setPendingNoticeAttachment({ name, uri: storedUri, mimeType });
  };

  const pickNoticeImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Photo access needed', 'Allow photo access to attach an image to this notice.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.85,
        base64: Platform.OS === 'web',
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const mimeType = asset.mimeType?.split(';')[0].trim().toLowerCase() || 'image/jpeg';
      const extension = mimeType.split('/')[1] || 'jpg';
      await storeNoticeAttachment(asset.fileName || `notice-image-${Date.now()}.${extension}`, asset.uri, mimeType, asset.base64);
    } catch (error) {
      Alert.alert('Could not attach image', error instanceof Error ? error.message : 'Try selecting the image again.');
    }
  };

  const pickNoticePdf = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
        base64: Platform.OS === 'web',
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      const mimeType = asset.mimeType?.split(';')[0].trim().toLowerCase();
      const isPdf = mimeType === 'application/pdf' ||
        mimeType === 'application/x-pdf' ||
        (!mimeType && /\.pdf$/i.test(asset.name));
      if (!isPdf) {
        Alert.alert('PDF files only', 'Choose a PDF file to attach to this notice.');
        return;
      }
      await storeNoticeAttachment(asset.name, asset.uri, 'application/pdf', asset.base64);
    } catch (error) {
      Alert.alert('Could not attach PDF', error instanceof Error ? error.message : 'Try selecting the PDF again.');
    }
  };

  const addNotice = () => {
    const title = noticeTitle.trim();
    const body = noticeBody.trim();
    if (!title || (!body && !pendingNoticeAttachment)) {
      Alert.alert('Complete the notice', 'Add a title and either a message or an image/PDF attachment.');
      return;
    }
    const notice: Notice = {
      id: `notice-${Date.now()}`,
      title,
      body,
      createdAt: new Date().toISOString(),
      ...(pendingNoticeAttachment ? { attachment: pendingNoticeAttachment } : {}),
    };
    save({ ...state, notices: [notice, ...state.notices] });
    setNoticeTitle('');
    setNoticeBody('');
    setPendingNoticeAttachment(null);
  };

  const removeNotice = (noticeId: string) => {
    setNoticeToRemoveId(noticeId);
  };

  const confirmRemoveNotice = () => {
    if (!noticeToRemoveId) return;
    save({ ...state, notices: state.notices.filter((notice) => notice.id !== noticeToRemoveId) });
    setNoticeToRemoveId(null);
  };

  const pickProfilePhoto = async (onSelected?: (photo: ProfilePhotoUpload) => void) => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Photo access needed', 'Allow photo access to upload your profile picture.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        base64: Boolean(onSelected),
      });

      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      if (onSelected) {
        const mimeType = asset.base64?.startsWith('/9j/')
          ? 'image/jpeg'
          : asset.base64?.startsWith('iVBORw0KGgo')
            ? 'image/png'
            : null;
        if (!asset.base64 || asset.base64.length > 1398104 || !mimeType) {
          Alert.alert('Unsupported photo', 'Choose a JPEG or PNG profile photo no larger than 1 MB.');
          return;
        }
        onSelected({ base64: asset.base64, mimeType });
      }
      setProfileDraft((current) => ({ ...current, photoUri: asset.uri }));
    } catch (error) {
      Alert.alert('Could not select photo', error instanceof Error ? error.message : 'Try selecting the image again.');
    }
  };

  const saveProfile = () => {
    if (!profileDraft.name.trim() || !profileDraft.school.trim() || !profileDraft.subject.trim()) {
      Alert.alert('Complete your profile', 'Name, school, and subject are required.');
      return;
    }
    const nextProfile = {
      ...profileDraft,
      name: profileDraft.name.trim(),
      role: profileDraft.role.trim() || 'Teacher',
      school: profileDraft.school.trim(),
      subject: profileDraft.subject.trim(),
      gradeRange: profileDraft.gradeRange.trim() || 'Not set',
    };
    save({ ...state, profile: nextProfile });
    setProfileDraft(nextProfile);
    setEditingProfile(false);
  };


  const openMessages = (template?: string) => {
    setTab('Profile');
    setComposing(Boolean(template));
    setMessageBody(template ?? '');
  };

  const header = (title: string, subtitle?: string, back?: () => void) => (
    <View style={styles.pageHeader}>
      <View style={styles.headerTop}>
        {back ? (
          <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Go back" style={styles.backButton}>
            <Text style={styles.backText}>‹</Text>
          </Pressable>
        ) : null}
        <View style={styles.headerTitles}>
          <Text style={[styles.pageTitle, { color: textColor }]}>{title}</Text>
          {subtitle ? <Text style={[styles.pageSubtitle, { color: mutedColor }]}>{subtitle}</Text> : null}
        </View>
        {title.startsWith('Good ') ? (
          <View style={styles.avatar}>
            <Image source={require('./assets/teacher-profile-icon.jpg')} style={styles.avatarImage} accessible={false} />
          </View>
        ) : null}
      </View>
    </View>
  );

  const renderHome = () => {
    return (
      <>
        {header(greeting, todayLabel, undefined)}
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={[styles.welcomeCard, styles.shadow]}>
            <View style={styles.welcomeTop}>
              <View style={{ flex: 1 }}>
                <Text style={styles.welcomeEyebrow}>YOUR {weekday} AT A GLANCE</Text>
                <Text style={styles.welcomeTitle}>You’ve got this, {state.profile.name.split(' ')[0] || 'Teacher'}!</Text>
              </View>
              <Text style={styles.sunIcon}>☀</Text>
            </View>
            <View style={styles.welcomeDivider} />
            <View style={styles.welcomeStats}>
              <View><Text style={styles.welcomeStatValue}>4</Text><Text style={styles.welcomeStatLabel}>classes today</Text></View>
              <View style={styles.statDivider} />
              <View><Text style={styles.welcomeStatValue}>{markedCount}/{classStudents.length}</Text><Text style={styles.welcomeStatLabel}>marked today</Text></View>
              <View style={styles.statDivider} />
              <View><Text style={styles.welcomeStatValue}>2</Text><Text style={styles.welcomeStatLabel}>tasks left</Text></View>
            </View>
          </View>

          <View style={styles.sectionHeading}>
            <Text style={[styles.sectionTitle, { color: textColor }]}>Quick actions</Text>
            <Text style={[styles.sectionHint, { color: mutedColor }]}>Your everyday tools</Text>
          </View>
          <View style={styles.actionGrid}>
            <QuickAction icon="✓" label="Take attendance" color="#EAF0FF" iconColor={colors.blue} textColor={textColor} onPress={() => openAttendance()} />
            <QuickAction icon="✎" label="Add a note" color="#E7F7F1" iconColor={colors.green} textColor={textColor} onPress={() => { setTab('Attendance'); setAddingNote(true); }} />
            <QuickAction icon="✉" label="Message parents" color="#FFF3E6" iconColor={colors.orange} textColor={textColor} onPress={() => openMessages()} />
          </View>

          <View style={styles.sectionHeading}>
            <Text style={[styles.sectionTitle, { color: textColor }]}>Today’s timetable</Text>
            <Pressable onPress={() => setTab('Attendance')}><Text style={styles.linkText}>See week</Text></Pressable>
          </View>
          <View style={[styles.card, { backgroundColor: surface }]}>
            <ScheduleRow time="09:00" subject="Science" className="Grade 6 · Red" color="#356CF6" textColor={textColor} mutedColor={mutedColor} />
            <ScheduleRow time="10:15" subject="Mathematics" className="Grade 7 · Blue" color="#20A67A" textColor={textColor} mutedColor={mutedColor} />
            <ScheduleRow time="11:45" subject="Science" className="Grade 8 · Green" color="#E69B42" textColor={textColor} mutedColor={mutedColor} />
            <ScheduleRow time="13:30" subject="Staff meeting" className="Room 204" color="#9B73DE" textColor={textColor} mutedColor={mutedColor} last />
          </View>

          <View style={styles.sectionHeading}>
            <Text style={[styles.sectionTitle, { color: textColor }]}>Coming up</Text>
            <Text style={[styles.sectionHint, { color: mutedColor }]}>Keep your day on track</Text>
          </View>
          <View style={[styles.reminderCard, { backgroundColor: surface }]}>
            <View style={[styles.reminderDate, { backgroundColor: colors.orangeLight }]}><Text style={styles.reminderMonth}>{getUpcomingFriday().month}</Text><Text style={styles.reminderDay}>{getUpcomingFriday().day}</Text></View>
            <View style={{ flex: 1 }}><Text style={[styles.cardTitle, { color: textColor }]}>Science unit test</Text><Text style={[styles.cardSubtext, { color: mutedColor }]}>Grade 6 · Matter & materials</Text></View>
            <Text style={styles.chevron}>›</Text>
          </View>
          <View style={[styles.taskCard, { backgroundColor: surface }]}>
            <View style={styles.taskIcon}><Text style={{ color: colors.blue, fontSize: 19 }}>◷</Text></View>
            <View style={{ flex: 1 }}><Text style={[styles.cardTitle, { color: textColor }]}>Review 8 assignments</Text><Text style={[styles.cardSubtext, { color: mutedColor }]}>Grade 7 · Mathematics</Text></View>
            <Pressable onPress={() => { setSelectedClassId('grade-7'); setClassMode('attendance'); setTab('Attendance'); }}><Text style={styles.linkText}>Open</Text></Pressable>
          </View>
        </ScrollView>
      </>
    );
  };

    const renderStudentManager = () => (
    <>
      {header('Student Management', `${selectedClass.grade} · ${selectedClass.section}`)}
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <Text style={[styles.studentManagerLabel, { color: textColor, marginTop: 10 }]}>Choose a class</Text>

        <View style={styles.studentClassChoices}>
          {availableClassrooms.map((classroom) => {
            const selected = classroom.id === selectedClassId;
            const classroomColor = getClassroomColors(classroom.id);
            return (
              <Pressable
                key={classroom.id}
                onPress={() => setSelectedClassId(classroom.id)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={[
                  styles.studentClassChip,
                  selected && { backgroundColor: classroomColor.background, borderColor: classroomColor.accent },
                ]}
              >
                <Text style={[styles.studentClassChipText, selected && { color: classroomColor.accent }]}>
                  {classroom.grade} · {classroom.section}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.studentFormCard, { backgroundColor: surface }]}>
          <Text style={[styles.studentManagerLabel, { color: textColor }]}>Add a student</Text>
          <TextInput
            value={newStudentName}
            onChangeText={setNewStudentName}
            placeholder="Student name"
            placeholderTextColor="#9AA6B5"
            style={[styles.studentInput, { color: textColor }]}
            accessibilityLabel="Student name"
          />
          <TextInput
            value={newStudentRoll}
            onChangeText={setNewStudentRoll}
            placeholder="Roll number (1-999)"
            placeholderTextColor="#9AA6B5"
            style={[styles.studentInput, { color: textColor }]}
            accessibilityLabel="Roll number"
            keyboardType="number-pad"
            maxLength={3}
          />
          <PrimaryButton label="Add student" onPress={addStudent} />
        </View>

        {deleteAllConfirmationOpen ? (
          <View style={[styles.deleteAllConfirmation, { backgroundColor: surface }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.deleteAllConfirmationTitle, { color: textColor }]}>Delete all students?</Text>
              <Text style={[styles.deleteAllConfirmationText, { color: mutedColor }]}>This removes {classStudents.length} student{classStudents.length === 1 ? '' : 's'} from {selectedClass.grade} · {selectedClass.section}, including their attendance and grades.</Text>
            </View>
            <Pressable
              onPress={() => setDeleteAllConfirmationOpen(false)}
              accessibilityRole="button"
              style={styles.deleteAllCancelButton}
            >
              <Text style={styles.deleteAllCancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={confirmDeleteAllStudentsInClass}
              accessibilityRole="button"
              style={styles.deleteAllConfirmButton}
            >
              <Text style={styles.deleteAllConfirmText}>Delete all</Text>
            </Pressable>
          </View>
        ) : null}
        <View style={styles.studentListHeading}>
          <Text style={[styles.studentManagerLabel, { color: textColor }]}>Students</Text>
          <View style={styles.studentListActions}>
            <Text style={[styles.sectionHint, { color: mutedColor }]}>{classStudents.length} total</Text>
            {classStudents.length > 0 ? (
              <Pressable
                onPress={deleteAllStudentsInClass}
                accessibilityRole="button"
                accessibilityLabel={`Delete all students from ${selectedClass.grade} ${selectedClass.section}`}
                style={styles.deleteAllButton}
              >
                <Text style={styles.deleteAllText}>Delete all</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
                {classStudents.map((student) => (
          <View key={student.id} style={[styles.studentRow, { backgroundColor: surface }]}>
            <Avatar name={student.name} color={student.color} />
            <View style={styles.studentDetails}>
              <Text style={[styles.studentName, { color: textColor }]}>{student.name}</Text>
              <Text style={[styles.studentMeta, { color: mutedColor }]}>{student.rollNumber}</Text>
              {studentLoginIds[student.id] ? (
                <Text selectable style={styles.studentLoginId}>Student ID: {studentLoginIds[student.id]}</Text>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <Pressable
                  onPress={() => void generateStudentId(student)}
                  disabled={isAuthenticating}
                  accessibilityRole="button"
                  style={styles.generateStudentIdButton}
                >
                  <Text style={styles.generateStudentIdText}>
                    {student.loginIdHash ? 'Regenerate ID' : 'Generate ID'}
                  </Text>
                </Pressable>
              </View>
            </View>
            <Pressable
              onPress={() => void deleteStudent(student.id)}
              accessibilityRole="button"
              accessibilityLabel={`Delete ${student.name}`}
              style={styles.deleteStudentButton}
            >
              <Text style={styles.deleteStudentText}>Delete</Text>
            </Pressable>
          </View>
        ))}

        {classStudents.length === 0 ? (
          <Text style={[styles.emptyStudentsText, { color: mutedColor }]}>No students in this class yet.</Text>
        ) : null}
      </ScrollView>
    </>
  );

  const renderResources = () => {
    if (openResourceItem) return renderResourceViewer();
    const selectedResource = resourceOptions.find((resource) => resource.id === selectedResourceId);
    if (selectedResource) {
      const renderSavedResource = (item: ResourceItem, storageKey: string, isShared = false) => (
        <View key={item.id} style={[styles.resourceSavedRow, { backgroundColor: surface }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.resourceSavedName, { color: textColor }]} numberOfLines={1}>{item.name}</Text>
            <Text style={[styles.resourceSavedMeta, { color: mutedColor }]}>{item.uploadedAt} · {item.mimeType ?? 'File'}</Text>
          </View>
          <Pressable onPress={() => void openResource(item)} accessibilityRole="button" accessibilityLabel={`Open ${item.name}`} style={styles.resourceOpenButton}>
            <Text style={styles.resourceOpenText}>Open</Text>
          </Pressable>
          {!isShared ? (
            <Pressable onPress={() => deleteResource(item.id, storageKey)} accessibilityRole="button" accessibilityLabel={`Delete ${item.name}`} style={styles.resourceDeleteButton}>
              <Text style={styles.resourceDeleteText}>Delete</Text>
            </Pressable>
          ) : null}
        </View>
      );
      if (selectedResource.id === 'cbse-papers' && !selectedPaperExam) {
        const olderPapers = [
          ...getSharedResourcesFor(selectedResource.id),
          ...(state.resources[selectedResource.id] ?? []),
        ];
        return (
          <>
            {header(selectedResource.label, undefined, () => setSelectedResourceId(null))}
            <ScrollView contentContainerStyle={styles.scrollContent}>
              {sharedResourceNotice}
              <Text style={[styles.sectionTitle, { color: textColor, marginBottom: 12 }]}>Choose exam type</Text>
              <View style={styles.paperExamGrid}>
                {paperExamOptions.map((exam) => {
                  const storageKey = getResourceStorageKey(selectedResource.id, exam.id);
                  const count = getSharedResourcesFor(storageKey).length + (state.resources[storageKey] ?? []).length;
                  return (
                    <Pressable
                      key={exam.id}
                      onPress={() => selectPaperExam(exam.id)}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.paperExamCard, pressed && styles.resourceCardPressed]}
                    >
                      <Text style={styles.paperExamTitle}>{exam.label}</Text>
                      <Text style={styles.paperExamCount}>{count} papers</Text>
                    </Pressable>
                  );
                })}
              </View>
              {olderPapers.length > 0 ? (
                <>
                  <View style={styles.sectionHeading}>
                    <Text style={[styles.sectionTitle, { color: textColor }]}>Other saved papers</Text>
                    <Text style={[styles.sectionHint, { color: mutedColor }]}>{olderPapers.length} items</Text>
                  </View>
                  {olderPapers.map((item) => renderSavedResource(
                    item,
                    selectedResource.id,
                    sharedResources.some((resource) => resource.id === item.id),
                  ))}
                </>
              ) : null}
            </ScrollView>
          </>
        );
      }
      const storageKey = getResourceStorageKey(selectedResource.id, selectedPaperExam);
      const sharedResourcesInCategory = getSharedResourcesFor(storageKey);
      const savedResources = [...sharedResourcesInCategory, ...(state.resources[storageKey] ?? [])];
      const selectedExam = paperExamOptions.find((exam) => exam.id === selectedPaperExam);
      const title = selectedExam?.label ?? selectedResource.label;
      return (
        <>
          {header(title, undefined, () => {
            if (selectedExam) {
              setSelectedPaperExam(null);
              setPendingResource(null);
              setResourceTitle('');
            } else {
              setSelectedResourceId(null);
            }
          })}
          <ScrollView contentContainerStyle={styles.scrollContent}>
            {sharedResourceNotice}
            {selectedExam ? (
              <View style={[styles.resourceUploadCard, { backgroundColor: surface }]}>
                <Text style={[styles.resourceUploadTitle, { color: textColor }]}>{selectedResource.icon} Add {title}</Text>
                <TextInput
                  value={resourceTitle}
                  onChangeText={setResourceTitle}
                  placeholder="Resource title"
                  placeholderTextColor="#9AA6B5"
                  style={[styles.resourceTitleInput, { color: textColor }]}
                />
                <Pressable onPress={() => void pickResource()} accessibilityRole="button" style={styles.resourceUploadButton}>
                  <Text style={styles.resourceUploadButtonText}>{pendingResource ? 'Choose another file' : 'Upload file'}</Text>
                </Pressable>
                {pendingResource ? (
                  <View style={styles.pendingResource}>
                    <Text style={[styles.pendingResourceName, { color: textColor }]} numberOfLines={1}>{pendingResource.name}</Text>
                    <Text style={[styles.pendingResourceMeta, { color: mutedColor }]}>{pendingResource.mimeType ?? 'File'} · {pendingResource.size ? `${Math.ceil(pendingResource.size / 1024)} KB` : 'Ready'}</Text>
                  </View>
                ) : null}
                <Pressable onPress={() => void saveResource()} disabled={!pendingResource || savingResource} accessibilityRole="button" style={[styles.resourceSaveButton, (!pendingResource || savingResource) && styles.resourceSaveDisabled]}>
                  <Text style={styles.resourceSaveButtonText}>{savingResource ? 'Publishing…' : 'Publish to shared library'}</Text>
                </Pressable>
              </View>
            ) : null}

            <View style={styles.sectionHeading}>
              <Text style={[styles.sectionTitle, { color: textColor }]}>Saved resources</Text>
              <Text style={[styles.sectionHint, { color: mutedColor }]}>{savedResources.length} items</Text>
            </View>
            {sharedResourcesInCategory.map((item) => renderSavedResource(item, storageKey, true))}
            {(state.resources[storageKey] ?? []).map((item) => renderSavedResource(item, storageKey))}
            {savedResources.length === 0 ? (
              <Text style={[styles.resourceEmptyText, { color: mutedColor }]}>No saved resources yet.</Text>
            ) : null}
          </ScrollView>
        </>
      );
    }

    return (
      <>
        {header('NCERT', 'Choose a learning resource')}
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {sharedResourceNotice}
          <View style={styles.resourceGrid}>
            {resourceOptions.map((resource) => (
              <Pressable
                key={resource.id}
                onPress={() => {
                  setSelectedPaperExam(null);
                  setSelectedResourceId(resource.id);
                }}
                accessibilityRole="button"
                accessibilityLabel={resource.label}
                style={({ pressed }) => [styles.resourceCard, pressed && styles.resourceCardPressed]}
              >
                <Text style={styles.resourceIcon}>{resource.icon}</Text>
                <Text style={styles.resourceLabel}>{resource.label}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </>
    );
  };

  const renderNotices = () => (
    <>
      {header('Notices', 'Post updates for students')}
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={[styles.noticeFormCard, { backgroundColor: surface }]}>
          <Text style={[styles.sectionTitle, { color: textColor, marginBottom: 12 }]}>Create a notice</Text>
          <TextInput
            value={noticeTitle}
            onChangeText={setNoticeTitle}
            placeholder="Notice title"
            placeholderTextColor="#9AA6B5"
            style={[styles.resourceTitleInput, { color: textColor }]}
            accessibilityLabel="Notice title"
            maxLength={100}
          />
          <View style={[styles.noticeComposer, { backgroundColor: darkMode ? '#253248' : '#F8FAFD', borderColor: darkMode ? '#3A4A61' : colors.line }]}>
            {pendingNoticeAttachment ? (
              <View style={styles.noticePendingAttachment}>
                {pendingNoticeAttachment.mimeType.startsWith('image/') ? (
                  <Image source={{ uri: pendingNoticeAttachment.uri }} resizeMode="cover" style={styles.noticePendingImage} />
                ) : (
                  <Text style={styles.noticeAttachmentPdfIcon}>📄</Text>
                )}
                <Text style={[styles.noticeAttachmentName, { color: textColor }]} numberOfLines={1}>
                  {pendingNoticeAttachment.name}
                </Text>
                <Pressable
                  onPress={() => setPendingNoticeAttachment(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Remove attached file"
                  style={styles.noticeCloseButton}
                >
                  <Text style={[styles.noticeCloseText, { color: mutedColor }]}>×</Text>
                </Pressable>
              </View>
            ) : null}
            <TextInput
              value={noticeBody}
              onChangeText={setNoticeBody}
              placeholder="Write a notice..."
              placeholderTextColor="#9AA6B5"
              style={[styles.noticeComposerInput, { color: textColor }]}
              accessibilityLabel="Notice message"
              multiline
              maxLength={1000}
            />
            <View style={styles.noticeComposerActions}>
              <View style={styles.noticeAttachmentActions}>
                <Pressable onPress={() => void pickNoticeImage()} accessibilityRole="button" style={styles.noticeAttachmentButton}>
                  <Text style={styles.noticeAttachmentButtonIcon}>🖼️</Text>
                  <Text style={[styles.noticeAttachmentButtonText, { color: mutedColor }]}>Image</Text>
                </Pressable>
                <Pressable onPress={() => void pickNoticePdf()} accessibilityRole="button" style={styles.noticeAttachmentButton}>
                  <Text style={styles.noticeAttachmentButtonIcon}>📎</Text>
                  <Text style={[styles.noticeAttachmentButtonText, { color: mutedColor }]}>PDF</Text>
                </Pressable>
              </View>
              <Pressable
                onPress={addNotice}
                accessibilityRole="button"
                accessibilityLabel="Post notice"
                style={styles.noticeSendButton}
              >
                <Text style={styles.noticeSendButtonText}>➤</Text>
              </Pressable>
            </View>
          </View>
        </View>
        <View style={styles.sectionHeading}>
          <Text style={[styles.sectionTitle, { color: textColor }]}>Posted notices</Text>
          <Text style={[styles.sectionHint, { color: mutedColor }]}>{state.notices.length} total</Text>
        </View>
        {state.notices.map((notice) => (
          <View key={notice.id} style={[styles.noticeCard, { backgroundColor: surface }]}>
            <View style={styles.noticeCardHeader}>
              <Text style={[styles.noticeTitle, { color: textColor }]}>{notice.title}</Text>
              {noticeToRemoveId === notice.id ? (
                <View style={styles.noticeDeleteActions}>
                  <Pressable onPress={() => setNoticeToRemoveId(null)} accessibilityRole="button" style={styles.deleteAllCancelButton}>
                    <Text style={styles.deleteAllCancelText}>Cancel</Text>
                  </Pressable>
                  <Pressable onPress={confirmRemoveNotice} accessibilityRole="button" style={styles.deleteAllConfirmButton}>
                    <Text style={styles.deleteAllConfirmText}>Remove</Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  onPress={() => removeNotice(notice.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove notice: ${notice.title}`}
                  style={styles.resourceDeleteButton}
                >
                  <Text style={styles.resourceDeleteText}>Remove</Text>
                </Pressable>
              )}
            </View>
            <Text style={[styles.noticeDate, { color: mutedColor }]}>{new Date(notice.createdAt).toLocaleString()}</Text>
            {notice.body ? <Text style={[styles.noticeBody, { color: textColor }]}>{notice.body}</Text> : null}
            {renderNoticeAttachment(notice)}
          </View>
        ))}
        {state.notices.length === 0 ? (
          <Text style={[styles.resourceEmptyText, { color: mutedColor }]}>No notices posted yet.</Text>
        ) : null}
      </ScrollView>
    </>
  );

  const enterRole = async (role: 'Teacher' | 'Student') => {
    setRoleDropdownOpen(false);
    setTeacherAuthError('');
    if (role === 'Teacher') {
      setTeacherToken(null);
      setTeacherProfileSetup(false);
      setTeacherSetupPhoto(null);
      setHasEnteredApp(true);
    } else {
      setHasEnteredApp(true);
    }
  };

  const enterSelectedRole = async () => {
    if (!selectedRole) {
      Alert.alert('Select a role', 'Choose Teacher, Student, or Admin before continuing.');
      return;
    }
    if (selectedRole === 'Admin') {
      setRoleDropdownOpen(false);
      router.push('/admin');
      return;
    }
    await enterRole(selectedRole);
  };

  const renderRoleSelection = () => (
    <SafeAreaView style={[styles.safeArea, styles.roleSelectionPage]}>
      <StatusBar style="light" />
      <ImageBackground
        source={require('./assets/developer-motivational-wallpaper.png')}
        resizeMode="cover"
        style={styles.roleSelectionHero}
        accessibilityLabel="Developer working in a neon-lit code workspace"
      >
        <View style={styles.heroDecorLeft} />
        <View style={styles.heroDecorRight} />
        <View style={styles.heroCreditLeft}>
          <Text style={styles.heroCreditLabel}>developed by</Text>
          <Text style={styles.heroCreditName}>S. Mauhari</Text>
        </View>
        <View style={styles.heroCreditRight}>
          <Text style={styles.heroCreditLabel}>suggested by</Text>
          <Text style={styles.heroCreditName}>R. Banawal</Text>
        </View>
      </ImageBackground>
      <View style={styles.roleSelectionPanel}>
        <View style={styles.roleSelectionTitleWrap}>
          <View style={styles.roleSelectionTitleAccent} />
          <Text style={styles.roleSelectionTitle}>Select Role to Continue</Text>
          <View style={styles.roleSelectionTitleAccent} />
        </View>
        <View style={styles.roleDropdownWrap}>
          <Pressable
            onPress={() => setRoleDropdownOpen((open) => !open)}
            accessibilityRole="button"
            accessibilityLabel="Choose a role"
            accessibilityState={{ expanded: roleDropdownOpen }}
            style={styles.roleDropdownButton}
          >
            <View style={styles.roleDropdownIcon}><Text style={styles.roleDropdownIconText}>•</Text></View>
            <Text style={[styles.roleDropdownText, !selectedRole && styles.roleDropdownPlaceholder]}>
              {selectedRole ?? 'Choose a role'}
            </Text>
            <Text style={styles.roleDropdownArrow}>{roleDropdownOpen ? '⌃' : '⌄'}</Text>
          </Pressable>
          {roleDropdownOpen ? (
            <View style={styles.roleDropdownMenu}>
              {(['Teacher', 'Student', 'Admin'] as const).map((role) => (
                <Pressable
                  key={role}
                  onPress={() => {
                    setSelectedRole(role);
                    setRoleDropdownOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedRole === role }}
                  style={[styles.roleDropdownOption, selectedRole === role && styles.roleDropdownOptionSelected]}
                >
                  <Text style={[styles.roleDropdownOptionText, selectedRole === role && styles.roleDropdownOptionTextSelected]}>
                    {role}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
        <Pressable
          onPress={enterSelectedRole}
          accessibilityRole="button"
          style={({ pressed }) => [styles.roleEnterButton, pressed && styles.roleEnterButtonPressed]}
        >
          <View style={styles.roleEnterButtonAccent} />
          <Text style={styles.roleEnterButtonText}>Enter</Text>
          <Text style={styles.roleEnterButtonArrow}>›</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );

  const renderTeacherLogin = () => (
    <SafeAreaView className="flex-1 bg-slate-950">
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.authFormContent} keyboardShouldPersistTaps="handled">
        <View className="w-full max-w-lg self-center">
          <Pressable
            onPress={() => {
              setTeacherPassword('');
              setShowTeacherPassword(false);
              setSelectedRole(null);
              setHasEnteredApp(false);
            }}
            accessibilityRole="button"
            accessibilityLabel="Back to role selection"
            className="mb-6 h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/10"
          >
            <Text className="text-3xl leading-8 text-white">‹</Text>
          </Pressable>

          <View className="mb-5 flex-row items-center gap-3">
            <View className="h-12 w-12 items-center justify-center rounded-2xl bg-blue-500">
              <Text className="text-base font-black text-white">CM</Text>
            </View>
            <View>
              <Text className="text-lg font-extrabold text-white">Class Mitra</Text>
              <Text className="text-xs font-medium text-slate-400">TEACHER WORKSPACE</Text>
            </View>
          </View>

          <View className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-2xl sm:p-7">
            <Text className="mb-2 self-start rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-blue-700">
              Teacher portal
            </Text>
            <Text className="text-3xl font-extrabold tracking-tight text-slate-950">
              Welcome back
            </Text>
            <Text className="mb-5 mt-2 text-sm leading-6 text-slate-500">
              Sign in with the Teacher ID and password provided by your administrator.
            </Text>

            {teacherAuthError ? (
              <Text accessibilityRole="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-700">
                {teacherAuthError}
              </Text>
            ) : null}
            <View>
              <Text className="mb-2 text-sm font-semibold text-slate-700">Teacher ID</Text>
                <TextInput
                  value={teacherLoginId}
                  onChangeText={setTeacherLoginId}
                  placeholder="Enter your Teacher ID"
                  placeholderTextColor="#94A3B8"
                  autoCapitalize="none"
                  autoCorrect={false}
                  className="mb-3 h-12 rounded-xl border border-slate-200 bg-slate-50 px-4 text-base text-slate-900"
                  accessibilityLabel="Teacher ID"
                />
                <Text className="mb-2 text-sm font-semibold text-slate-700">Password (4–8 characters)</Text>
                <View className="mb-4 min-h-12 flex-row items-center rounded-xl border border-slate-200 bg-slate-50">
                  <TextInput
                    value={teacherPassword}
                    onChangeText={setTeacherPassword}
                    placeholder="Enter your password"
                    placeholderTextColor="#94A3B8"
                    secureTextEntry={!showTeacherPassword}
                      maxLength={8}
                    className="h-12 min-w-0 flex-1 px-4 text-base text-slate-900"
                    accessibilityLabel="Teacher password"
                  />
                  <Pressable
                    onPress={() => setShowTeacherPassword((visible) => !visible)}
                    accessibilityRole="button"
                    accessibilityLabel={showTeacherPassword ? 'Hide password' : 'Show password'}
                    className="min-h-12 min-w-12 items-center justify-center"
                  >
                    <Text className="text-lg text-slate-500">{showTeacherPassword ? 'Hide' : 'Show'}</Text>
                  </Pressable>
                </View>
                <Pressable
                  onPress={() => void teacherLogin()}
                  disabled={isAuthenticating}
                  accessibilityRole="button"
                  className={`min-h-12 items-center justify-center rounded-xl px-4 ${isAuthenticating ? 'bg-blue-300' : 'bg-blue-600 active:bg-blue-700'}`}
                >
                  <Text className="text-base font-bold text-white">
                    {isAuthenticating ? 'Signing in…' : 'Sign in'}
                  </Text>
                </Pressable>
            </View>
          </View>

          <Text className="mt-5 text-center text-xs leading-5 text-slate-400">
            Keep your password private and use a trusted device to sign in.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );

  const renderTeacherProfileSetup = () => (
    <SafeAreaView className="flex-1 bg-slate-950">
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.authFormContent} keyboardShouldPersistTaps="handled">
        <View className="w-full max-w-lg self-center">
          <View className="mb-5 flex-row items-center gap-3">
            <View className="h-12 w-12 items-center justify-center rounded-2xl bg-blue-500">
              <Text className="text-base font-black text-white">CM</Text>
            </View>
            <View>
              <Text className="text-lg font-extrabold text-white">Class Mitra</Text>
              <Text className="text-xs font-medium text-slate-400">TEACHER WORKSPACE</Text>
            </View>
          </View>

          <View className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-2xl sm:p-7">
            <Text className="mb-2 self-start rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-blue-700">
              First sign-in
            </Text>
            <Text className="text-3xl font-extrabold tracking-tight text-slate-950">Set up your profile</Text>
            <Text className="mb-5 mt-2 text-sm leading-6 text-slate-500">
              Add your teaching details to finish setting up your account.
            </Text>

            {teacherAuthError ? (
              <Text accessibilityRole="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-700">
                {teacherAuthError}
              </Text>
            ) : null}

            <Pressable
              onPress={() => void pickProfilePhoto(setTeacherSetupPhoto)}
              accessibilityRole="button"
              accessibilityLabel="Upload profile photo"
              className="mb-5 min-h-20 flex-row items-center gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-3"
            >
              {profileDraft.photoUri ? (
                <Image source={{ uri: profileDraft.photoUri }} className="h-16 w-16 rounded-full" />
              ) : (
                <View className="h-16 w-16 items-center justify-center rounded-full bg-blue-100">
                  <Text className="text-2xl font-bold text-blue-700">+</Text>
                </View>
              )}
              <View className="flex-1">
                <Text className="text-sm font-bold text-slate-800">
                  {profileDraft.photoUri ? 'Change profile photo' : 'Upload profile photo'}
                </Text>
                <Text className="mt-1 text-xs text-slate-500">Optional · JPEG or PNG up to 1 MB</Text>
              </View>
            </Pressable>

            {([
              ['name', 'Full name', 'e.g. Ananya Mehta'],
              ['school', 'School name', 'e.g. Greenfield School'],
              ['subject', 'Subject', 'e.g. Mathematics'],
              ['gradeRange', 'Grade range', 'e.g. Grades 6–10'],
            ] as const).map(([field, label, placeholder]) => (
              <View key={field} className="mb-3">
                <Text className="mb-2 text-sm font-semibold text-slate-700">{label}</Text>
                <TextInput
                  value={profileDraft[field]}
                  onChangeText={(value) => setProfileDraft((current) => ({ ...current, [field]: value }))}
                  placeholder={placeholder}
                  placeholderTextColor="#94A3B8"
                  autoCapitalize={field === 'name' || field === 'subject' ? 'words' : 'sentences'}
                  className="h-12 rounded-xl border border-slate-200 bg-slate-50 px-4 text-base text-slate-900"
                  accessibilityLabel={label}
                />
              </View>
            ))}

            <Pressable
              onPress={() => void submitTeacherProfile()}
              disabled={isAuthenticating}
              accessibilityRole="button"
              className={`mt-2 min-h-12 items-center justify-center rounded-xl px-4 ${isAuthenticating ? 'bg-blue-300' : 'bg-blue-600 active:bg-blue-700'}`}
            >
              <Text className="text-base font-bold text-white">
                {isAuthenticating ? 'Saving profile…' : 'Save profile'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setTeacherToken(null);
                setTeacherProfileSetup(false);
                setTeacherSetupPhoto(null);
                setSelectedRole(null);
                setHasEnteredApp(false);
                void clearTeacherSession();
              }}
              disabled={isAuthenticating}
              accessibilityRole="button"
              className="mt-2 min-h-11 items-center justify-center"
            >
              <Text className="text-sm font-semibold text-slate-500">Sign out</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );

  const signOutStudent = () => {
    setStudentAccount(null);
    setStudentLoginId('');
    setStudentNoticesVisible(false);
    setStudentTab('Resources');
    setSelectedStudentResourceId(null);
    setSelectedStudentPaperExam(null);
    setSelectedRole(null);
    setHasEnteredApp(false);
  };

  const renderStudentResources = () => {
    if (!studentAccount) return null;
    const selectedResource = resourceOptions.find((resource) => resource.id === selectedStudentResourceId);
    const selectedExam = paperExamOptions.find((exam) => exam.id === selectedStudentPaperExam);
    const selectedStorageKey = selectedStudentResourceId
      ? getResourceStorageKey(selectedStudentResourceId, selectedStudentPaperExam)
      : null;
    const sharedResourcesInCategory = selectedStorageKey ? getSharedResourcesFor(selectedStorageKey) : [];
    const savedResources = selectedStorageKey
      ? [...sharedResourcesInCategory, ...(state.resources[selectedStorageKey] ?? [])]
      : [];
    const sharedOlderPapers = selectedResource?.id === 'cbse-papers'
      ? getSharedResourcesFor(selectedResource.id)
      : [];
    const olderPapers = selectedResource?.id === 'cbse-papers' && !selectedStudentPaperExam
      ? [...sharedOlderPapers, ...(state.resources[selectedResource.id] ?? [])]
      : [];
    const goBackToStudentResources = () => {
      if (selectedStudentPaperExam) {
        setSelectedStudentPaperExam(null);
      } else {
        setSelectedStudentResourceId(null);
      }
    };
    const renderStudentResourceRow = (item: ResourceItem, key: string) => (
      <View key={`${key}-${item.id}`} style={[styles.resourceSavedRow, { backgroundColor: surface }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.resourceSavedName, { color: textColor }]} numberOfLines={1}>{item.name}</Text>
          <Text style={[styles.resourceSavedMeta, { color: mutedColor }]}>{item.uploadedAt} · {item.mimeType ?? 'File'}</Text>
        </View>
        <Pressable
          onPress={() => openResource(item)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${item.name}`}
          style={styles.resourceOpenButton}
        >
          <Text style={styles.resourceOpenText}>Open</Text>
        </Pressable>
      </View>
    );

    return (
      <View style={styles.studentAppContent}>
        {header(
          selectedExam?.label ?? selectedResource?.label ?? 'NCERT',
          selectedResource ? undefined : 'Choose a learning resource',
          selectedResource ? goBackToStudentResources : undefined,
        )}
        <ScrollView contentContainerStyle={styles.studentDashboardContent}>
          {sharedResourceNotice}
          <View style={styles.studentResourceHeader}>
            <Text style={[styles.studentResourceHeading, { color: textColor, marginTop: 0 }]}>Notices</Text>
            <Pressable
              onPress={() => setStudentNoticesVisible((visible) => !visible)}
              accessibilityRole="button"
              accessibilityLabel={`Notices, ${state.notices.length} available`}
              accessibilityState={{ expanded: studentNoticesVisible }}
              style={styles.studentNoticeBell}
            >
              <Text style={styles.studentNoticeBellIcon}>🔔</Text>
              {state.notices.length > 0 ? (
                <View style={styles.studentNoticeBadge}>
                  <Text style={styles.studentNoticeBadgeText}>{state.notices.length > 9 ? '9+' : state.notices.length}</Text>
                </View>
              ) : null}
            </Pressable>
          </View>
          {studentNoticesVisible ? (
            <View style={[styles.studentNoticePanel, { backgroundColor: surface }]}>
              <View style={styles.noticeCardHeader}>
                <Text style={[styles.noticeTitle, { color: textColor }]}>Notices</Text>
                <Pressable
                  onPress={() => setStudentNoticesVisible(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Close notices"
                  style={styles.noticeCloseButton}
                >
                  <Text style={[styles.noticeCloseText, { color: mutedColor }]}>×</Text>
                </Pressable>
              </View>
              {state.notices.length > 0 ? state.notices.map((notice) => (
                <View key={notice.id} style={styles.studentNoticeItem}>
                  <Text style={[styles.noticeTitle, { color: textColor }]}>{notice.title}</Text>
                  <Text style={[styles.noticeDate, { color: mutedColor }]}>{new Date(notice.createdAt).toLocaleString()}</Text>
                  {notice.body ? <Text style={[styles.noticeBody, { color: textColor }]}>{notice.body}</Text> : null}
                  {renderNoticeAttachment(notice)}
                </View>
              )) : (
                <Text style={[styles.resourceEmptyText, { color: mutedColor }]}>No notices posted yet.</Text>
              )}
            </View>
          ) : null}
          {!selectedResource ? (
            <View style={styles.resourceGrid}>
              {resourceOptions.map((resource) => (
                <Pressable
                  key={resource.id}
                  onPress={() => {
                    setSelectedStudentPaperExam(null);
                    setSelectedStudentResourceId(resource.id);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={resource.label}
                  style={({ pressed }) => [styles.resourceCard, pressed && styles.resourceCardPressed]}
                >
                  <Text style={styles.resourceIcon}>{resource.icon}</Text>
                  <Text style={styles.resourceLabel}>{resource.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : selectedResource.id === 'cbse-papers' && !selectedExam ? (
            <>
              <Text style={[styles.sectionTitle, { color: textColor, marginBottom: 12 }]}>Choose exam type</Text>
              <View style={styles.paperExamGrid}>
                {paperExamOptions.map((exam) => {
                  const key = getResourceStorageKey(selectedResource.id, exam.id);
                  const count = getSharedResourcesFor(key).length + (state.resources[key] ?? []).length;
                  return (
                    <Pressable
                      key={exam.id}
                      onPress={() => setSelectedStudentPaperExam(exam.id)}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.paperExamCard, pressed && styles.resourceCardPressed]}
                    >
                      <Text style={styles.paperExamTitle}>{exam.label}</Text>
                      <Text style={styles.paperExamCount}>{count} papers</Text>
                    </Pressable>
                  );
                })}
              </View>
              {olderPapers.length > 0 ? (
                <>
                  <View style={styles.sectionHeading}>
                    <Text style={[styles.sectionTitle, { color: textColor }]}>Other saved papers</Text>
                    <Text style={[styles.sectionHint, { color: mutedColor }]}>{olderPapers.length} items</Text>
                  </View>
                  {sharedOlderPapers.map((item) => renderStudentResourceRow(item, selectedResource.id))}
                  {(state.resources[selectedResource.id] ?? []).map((item) => renderStudentResourceRow(item, selectedResource.id))}
                </>
              ) : null}
            </>
          ) : (
            <>
              <View style={styles.sectionHeading}>
                <Text style={[styles.sectionTitle, { color: textColor }]}>Saved resources</Text>
                <Text style={[styles.sectionHint, { color: mutedColor }]}>{savedResources.length} items</Text>
              </View>
              {sharedResourcesInCategory.map((item) => renderStudentResourceRow(item, selectedStorageKey ?? selectedResource.id))}
              {(state.resources[selectedStorageKey ?? selectedResource.id] ?? []).map((item) => renderStudentResourceRow(item, selectedStorageKey ?? selectedResource.id))}
              {savedResources.length === 0 ? (
                <Text style={[styles.resourceEmptyText, { color: mutedColor }]}>No saved resources yet.</Text>
              ) : null}
            </>
          )}
        </ScrollView>
      </View>
    );
  };

  const renderStudentProfile = () => {
    if (!studentAccount) return null;
    return (
      <ScrollView contentContainerStyle={styles.studentDashboardContent}>
        <Text style={[styles.studentProfileTitle, { color: textColor }]}>Student profile</Text>
        <View style={[styles.studentProfileCard, { backgroundColor: surface }]}>
          <View style={styles.studentProfileHeader}>
            <Image
              source={require('./assets/teacher-profile-icon.jpg')}
              style={styles.studentProfileAvatar}
              accessible={false}
            />
            <View style={styles.studentProfileIdentity}>
              <Text style={[styles.studentPlaceholderTitle, { color: textColor, marginTop: 0 }]}>{studentAccount.name}</Text>
              <Text style={[styles.studentPlaceholderText, { color: mutedColor }]}>{studentAccount.classLabel}</Text>
            </View>
          </View>
          <View style={[styles.studentProfileField, { borderTopColor: colors.line }]}>
            <Text style={[styles.studentProfileLabel, { color: mutedColor }]}>Student ID</Text>
            <Text selectable style={[styles.studentProfileValue, { color: textColor }]}>{studentLoginId}</Text>
          </View>
          <View style={[styles.studentProfileField, { borderTopColor: colors.line }]}>
            <Text style={[styles.studentProfileLabel, { color: mutedColor }]}>Class</Text>
            <Text style={[styles.studentProfileValue, { color: textColor }]}>{studentAccount.classLabel}</Text>
          </View>
          <View style={[styles.studentProfileField, { borderTopColor: colors.line }]}>
            <Text style={[styles.studentProfileLabel, { color: mutedColor }]}>Roll number</Text>
            <Text style={[styles.studentProfileValue, { color: textColor }]}>{studentAccount.rollNumber}</Text>
          </View>
        </View>
        <Pressable onPress={signOutStudent} accessibilityRole="button" style={styles.studentSignOutButton}>
          <Text style={styles.studentSignOutText}>Sign out</Text>
        </Pressable>
      </ScrollView>
    );
  };

  const renderStudentPlaceholder = () => {
    if (studentAccount && openResourceItem) {
      return (
        <SafeAreaView style={[styles.safeArea, styles.roleSelectionPage]}>
          <StatusBar style="dark" />
          {renderResourceViewer()}
        </SafeAreaView>
      );
    }

    if (studentAccount) {
      return (
        <SafeAreaView style={[styles.safeArea, styles.roleSelectionPage]}>
          <StatusBar style="dark" />
          <View style={styles.studentAppContent}>
            {studentTab === 'Resources' ? renderStudentResources() : renderStudentProfile()}
          </View>
          <View style={[styles.tabBar, { backgroundColor: surface, borderTopColor: darkMode ? '#2F3A4B' : colors.line }]}>
            {(['Resources', 'Profile'] as StudentTab[]).map((item) => {
              const isActive = item === studentTab;
              return (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                  onPress={() => setStudentTab(item)}
                  style={styles.tabItem}
                >
                  <Text style={[styles.tabIcon, { color: isActive ? colors.blue : mutedColor }]}>{item === 'Resources' ? '▦' : '○'}</Text>
                  <Text style={[styles.tabLabel, { color: isActive ? colors.blue : mutedColor, fontWeight: isActive ? '700' : '500' }]}>{item}</Text>
                </Pressable>
              );
            })}
          </View>
        </SafeAreaView>
      );
    }

    return (
      <SafeAreaView style={[styles.safeArea, styles.roleSelectionPage]}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={styles.authFormContent} keyboardShouldPersistTaps="handled">
          <Pressable
            onPress={() => {
              setStudentAccount(null);
              setStudentLoginId('');
              setStudentNoticesVisible(false);
              setSelectedRole(null);
              setHasEnteredApp(false);
            }}
            accessibilityRole="button"
            accessibilityLabel="Back to role selection"
            style={styles.roleBackButton}
          >
            <Text style={styles.roleBackText}>‹</Text>
          </Pressable>
          <Text style={styles.authFormTitle}>Student sign in</Text>
          <Text style={styles.authFormHint}>Enter the unique ID provided by your teacher.</Text>
          <TextInput
            value={studentLoginId}
            onChangeText={setStudentLoginId}
            placeholder="Student ID"
            placeholderTextColor="#9AA6B5"
            autoCapitalize="characters"
            autoCorrect={false}
            style={styles.roleInput}
            accessibilityLabel="Student ID"
          />
          <PrimaryButton
            label={!ready ? 'Loading…' : isAuthenticating ? 'Signing in…' : 'Sign in'}
            onPress={() => void studentLogin()}
            disabled={!ready || isAuthenticating}
          />
        </ScrollView>
      </SafeAreaView>
    );
  };

  const renderClasses = () => {
    if (classMode === 'attendance') {
      const completed = classStudents.filter((student) => attendanceDraft[student.id]).length;
      return (
        <>
          {header('Take attendance', `${selectedClass.grade} · ${selectedClass.section}  •  ${completed}/${classStudents.length} marked`)}
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <Text style={[styles.studentManagerLabel, { color: textColor }]}>Choose a class</Text>
            <View style={styles.studentClassChoices}>
              {availableClassrooms.map((classroom) => {
                const selected = classroom.id === selectedClassId;
                const classroomColor = getClassroomColors(classroom.id);
                return (
                  <Pressable
                    key={classroom.id}
                    onPress={() => setSelectedClassId(classroom.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[
                      styles.studentClassChip,
                      selected && { backgroundColor: classroomColor.background, borderColor: classroomColor.accent },
                    ]}
                  >
                    <Text style={[styles.studentClassChipText, selected && { color: classroomColor.accent }]}>
                      {classroom.grade} · {classroom.section}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={[styles.attendanceBanner, { backgroundColor: colors.paleBlue }]}>
              <View style={{ flex: 1 }}><Text style={[styles.bannerTitle, { color: colors.blueDark }]}>Quick mark</Text><Text style={styles.bannerSubtext}>Mark everyone present, then update absences.</Text></View>
              <View style={styles.quickMarkButtons}>
                <Pressable onPress={markAllPresent} style={styles.markAllButton}><Text style={styles.markAllText}>All present</Text></Pressable>
                <Pressable onPress={markAllAbsent} style={[styles.markAllButton, styles.markAllAbsentButton]}><Text style={styles.markAllText}>All absent</Text></Pressable>
              </View>
            </View>
            <View style={styles.legendRow}><Text style={[styles.sectionHint, { color: mutedColor }]}>STUDENT</Text><Text style={[styles.sectionHint, { color: mutedColor }]}>TAP A STATUS</Text></View>
            {classStudents.map((student) => (
              <View key={student.id} style={[styles.studentRow, { backgroundColor: surface }]}>
                <Avatar name={student.name} color={student.color} />
                <Pressable
                  onPress={() => {
                    setMonthlyStudent(student);
                    setMonthlyDate(new Date());
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`View monthly attendance for ${student.name}`}
                  style={styles.studentDetails}
                >
                  <Text style={[styles.studentName, { color: textColor }]}>{student.name}</Text>
                  <Text style={[styles.studentMeta, { color: mutedColor }]}>{student.rollNumber} · Monthly attendance</Text>
                </Pressable>
                <View style={styles.statusChoices}>
                  {(['Present', 'Absent', 'Leave'] as AttendanceStatus[]).map((status) => {
                    const selected = attendanceDraft[student.id] === status;
                    const statusColor = status === 'Present' ? colors.green : status === 'Absent' ? colors.red : '#EAB308';
                    const statusLetter = status === 'Leave' ? 'L' : status[0];
                    return <Pressable key={status} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${student.name}: ${status}`} onPress={() => setAttendance(student.id, status)} style={[styles.statusChoice, selected && { backgroundColor: statusColor }]}><Text style={[styles.statusLetter, selected && styles.selectedStatusLetter, !selected && { color: mutedColor }, status === 'Leave' && { color: '#713F12' }]}>{statusLetter}</Text></Pressable>;
                  })}
                </View>
              </View>
            ))}
            <View style={[styles.attendanceSummary, { backgroundColor: surface }]}>
              <Text style={[styles.summaryText, { color: textColor }]}>{completed === classStudents.length ? 'Attendance complete' : `${classStudents.length - completed} students still need a status`}</Text>
              <Text style={styles.summarySubtext}>{attendanceHasChanges ? 'Attendance not saved yet' : 'Saved on this device · Sync when connected'}</Text>
            </View>
            <Pressable
              onPress={() => void saveAttendance()}
              disabled={!attendanceHasChanges || savingAttendance}
              accessibilityRole="button"
              style={[styles.saveAttendanceButton, (!attendanceHasChanges || savingAttendance) && styles.saveAttendanceButtonDisabled]}
            >
              <Text style={styles.saveAttendanceButtonText}>{savingAttendance ? 'Saving…' : 'Save attendance'}</Text>
            </Pressable>
          </ScrollView>
        </>
      );
    }
    if (classMode === 'grades') {
      const marks = classStudents.map((student) => state.grades[student.id] ?? 0);
      const average = marks.length ? Math.round((marks.reduce((sum, mark) => sum + mark, 0) / (marks.length * 20)) * 100) : 0;
      return (
        <>
          {header('Gradebook', `${selectedClass.grade} · ${selectedClass.section}  •  Science quiz`, () => setClassMode('overview'))}
          <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
            <View style={[styles.gradeSummary, { backgroundColor: colors.paleBlue }]}>
              <View><Text style={[styles.bannerSubtext, { color: '#596B89' }]}>CLASS AVERAGE</Text><Text style={[styles.averageValue, { color: colors.blueDark }]}>{average}%</Text></View>
              <View style={styles.gradeProgressWrap}><Text style={styles.progressLabel}>Quiz · out of 20</Text><ProgressBar percent={average} /><Text style={styles.progressCaption}>Add or edit marks below</Text></View>
            </View>
            {classStudents.map((student) => {
              const mark = state.grades[student.id] ?? 0;
              const percentage = Math.round((mark / 20) * 100);
              return (
                <View key={student.id} style={[styles.gradeRow, { backgroundColor: surface }]}>
                  <Avatar name={student.name} color={student.color} />
                  <View style={styles.studentDetails}><Text style={[styles.studentName, { color: textColor }]}>{student.name}</Text><Text style={[styles.studentMeta, { color: mutedColor }]}>{percentage < 40 ? 'Needs a little support' : `${percentage}% · ${percentage >= 80 ? 'Excellent' : 'On track'}`}</Text></View>
                  <TextInput
                    accessibilityLabel={`Marks for ${student.name}`}
                    value={String(mark)}
                    onChangeText={(value) => {
                      const parsed = Number(value.replace(/[^0-9]/g, ''));
                      save({ ...state, grades: { ...state.grades, [student.id]: Math.min(20, Number.isNaN(parsed) ? 0 : parsed) } });
                    }}
                    keyboardType="number-pad"
                    maxLength={2}
                    style={[styles.markInput, percentage < 40 && styles.lowMarkInput]}
                  />
                  <Text style={[styles.outOf, { color: mutedColor }]}>/20</Text>
                </View>
              );
            })}
            <View style={styles.gradeTip}><Text style={styles.tipIcon}>✦</Text><Text style={styles.tipText}>{classStudents.filter((student) => (state.grades[student.id] ?? 0) / 20 < 0.4).length} students may benefit from a little extra support.</Text></View>
          </ScrollView>
        </>
      );
    }
    return (
      <>
        {header('Your classes', `${availableClassrooms.length} lovely groups to learn with`)}
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={[styles.classTip, { backgroundColor: colors.greenLight }]}><Text style={styles.tipIcon}>✦</Text><Text style={[styles.tipText, { color: '#34755F' }]}>Your class lists are ready. Tap attendance to take today’s roll.</Text></View>
          {availableClassrooms.map((classroom) => {
            const students = state.students.filter((student) => student.classId === classroom.id);
            const classroomColor = getClassroomColors(classroom.id);
            return (
              <View key={classroom.id} style={[styles.classCard, { backgroundColor: surface }]}>
                <View style={styles.classCardHeader}>
                  <View style={[styles.classIcon, { backgroundColor: classroomColor.background }]}><Text style={[styles.classIconText, { color: classroomColor.accent }]}>{classroom.grade.replace('Grade ', '')}</Text></View>
                  <View style={{ flex: 1 }}><Text style={[styles.className, { color: textColor }]}>{classroom.grade} · {classroom.section}</Text><Text style={[styles.classMeta, { color: mutedColor }]}>{classroom.subject}  ·  {students.length} students</Text></View>
                  <Text style={styles.chevron}>›</Text>
                </View>
                <View style={[styles.classCardActions, { borderTopColor: colors.line }]}>
                  <Pressable style={styles.classAction} onPress={() => openAttendance(classroom.id)}><Text style={styles.classActionIcon}>✓</Text><Text style={[styles.classActionText, { color: mutedColor }]}>Attendance</Text></Pressable>
                  <View style={styles.actionDivider} />
                  <Pressable style={styles.classAction} onPress={() => { setSelectedClassId(classroom.id); setClassMode('grades'); }}><Text style={[styles.classActionIcon, { color: colors.green }]}>▤</Text><Text style={[styles.classActionText, { color: mutedColor }]}>Gradebook</Text></Pressable>
                  <View style={styles.actionDivider} />
                  <Pressable style={styles.classAction} onPress={() => openMessages()}><Text style={[styles.classActionIcon, { color: colors.orange }]}>✉</Text><Text style={[styles.classActionText, { color: mutedColor }]}>Parents</Text></Pressable>
                </View>
              </View>
            );
          })}
          <Pressable style={styles.importButton} onPress={() => Alert.alert('Class list import', 'CSV import is planned for the next phase.')}><Text style={styles.importText}>＋  Add or import a class</Text></Pressable>
        </ScrollView>
      </>
    );
  };

  const renderPlanner = () => (
    <>
      {header('Your planner', 'A little structure goes a long way')}
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.weekSwitcher}><Text style={[styles.weekText, { color: textColor }]}>This week</Text><Text style={styles.linkText}>‹     ›</Text></View>
        <View style={[styles.weekCard, { backgroundColor: surface }]}>
          <View style={styles.weekDays}>{getWorkWeek().map((day, index) => <View key={`${day.label}-${index}`} style={[styles.weekDay, day.isToday && styles.activeWeekDay]}><Text style={[styles.dayLabel, { color: mutedColor }, day.isToday && { color: '#fff' }]}>{day.label}</Text><Text style={[styles.dateLabel, { color: textColor }, day.isToday && { color: '#fff' }]}>{day.date}</Text></View>)}</View>
        </View>
        <View style={styles.sectionHeading}><Text style={[styles.sectionTitle, { color: textColor }]}>Today’s plan</Text><Text style={[styles.sectionHint, { color: mutedColor }]}>{todayLabel}</Text></View>
        {addingNote ? (
          <View style={[styles.noteComposer, { backgroundColor: surface }]}>
            <Text style={[styles.inputLabel, { color: textColor }]}>Private teacher note</Text>
            <TextInput value={noteEntry} onChangeText={setNoteEntry} placeholder="A reminder for yourself…" placeholderTextColor="#9AA6B5" multiline style={[styles.messageInput, { color: textColor, backgroundColor: darkMode ? '#253248' : '#FFFFFF' }]} accessibilityLabel="Private teacher note" />
            <View style={styles.composeFooter}><Pressable onPress={() => { setAddingNote(false); setNoteEntry(''); }}><Text style={[styles.linkText, { color: mutedColor }]}>Cancel</Text></Pressable><PrimaryButton label="Save note" onPress={saveNote} compact /></View>
          </View>
        ) : null}
        {state.notes.length > 0 ? (
          <>
            <View style={styles.sectionHeading}><Text style={[styles.sectionTitle, { color: textColor }]}>Your notes</Text><Text style={[styles.sectionHint, { color: mutedColor }]}>{state.notes.length} saved</Text></View>
            {state.notes.map((note) => <View key={note.id} style={[styles.noteCard, { backgroundColor: surface }]}><Text style={[styles.cardSubtext, { color: textColor }]}>{note.body}</Text><Text style={[styles.studentMeta, { color: mutedColor }]}>{note.time} · private to you</Text></View>)}
          </>
        ) : null}
        <View style={[styles.planCard, { backgroundColor: surface }]}>
          <View style={styles.planAccent} />
          <View style={styles.planContent}><Text style={styles.planSubject}>SCIENCE · GRADE 6</Text><Text style={[styles.cardTitle, { color: textColor }]}>States of matter</Text><Text style={[styles.cardSubtext, { color: mutedColor }]}>Objective: compare solids, liquids and gases.</Text><View style={styles.planTag}><Text style={styles.planTagText}>Homework · Workbook p. 42</Text></View></View>
        </View>
        <View style={[styles.planCard, { backgroundColor: surface }]}>
          <View style={[styles.planAccent, { backgroundColor: colors.green }]} />
          <View style={styles.planContent}><Text style={[styles.planSubject, { color: colors.green }]}>MATHEMATICS · GRADE 7</Text><Text style={[styles.cardTitle, { color: textColor }]}>Fractions in real life</Text><Text style={[styles.cardSubtext, { color: mutedColor }]}>Practice equivalent fractions with visual models.</Text></View>
        </View>
        <Pressable style={styles.planAddButton} onPress={() => Alert.alert('Lesson planner', 'Creating and syncing lesson plans is coming in the next phase.')}><Text style={styles.planAddText}>＋  Add a lesson plan</Text></Pressable>
        <Text style={[styles.smallDisclaimer, { color: mutedColor }]}>Planner preview · Reusable templates and syllabus tracking are planned next.</Text>
      </ScrollView>
    </>
  );

  const renderMessages = () => (
    <>
      {header('Parent messages', 'Kind words make a big difference')}
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={[styles.messageIntro, { backgroundColor: colors.paleBlue }]}>
          <Text style={styles.messageIntroTitle}>A good connection starts here</Text>
          <Text style={styles.messageIntroText}>Share a class update or send a quick personal note.</Text>
          <Pressable style={styles.composeButton} onPress={() => { setComposing((value) => !value); setMessageBody(''); }}><Text style={styles.composeButtonText}>{composing ? 'Close composer' : '＋  Write a message'}</Text></Pressable>
        </View>
        {composing ? (
          <View style={[styles.composeCard, { backgroundColor: surface }]}>
            <Text style={[styles.inputLabel, { color: textColor }]}>Send to</Text>
            <View style={styles.recipientRow}>
              {['Grade 6 · Red parents', 'Aarav’s family'].map((option) => <Pressable key={option} onPress={() => setRecipient(option)} style={[styles.recipientChip, darkMode && { backgroundColor: '#253248' }, recipient === option && styles.selectedRecipient]}><Text style={[styles.recipientText, { color: mutedColor }, recipient === option && styles.selectedRecipientText]}>{option}</Text></Pressable>)}
            </View>
            <View style={styles.templateHeading}><Text style={[styles.inputLabel, { color: textColor }]}>Quick templates</Text></View>
            <View style={styles.templateRow}>
              {[['Student absent today', 'Hi, {student} was absent from class today. Please let me know if you need any notes.'], ['A little celebration', 'A little celebration for {student} — they did a wonderful job today!']].map(([label, content]) => <Pressable key={label} onPress={() => setMessageBody(content.replace('{student}', 'your child'))} style={[styles.templateChip, darkMode && { backgroundColor: '#253248' }]}><Text style={[styles.templateText, { color: mutedColor }]}>{label}</Text></Pressable>)}
            </View>
            <TextInput value={messageBody} onChangeText={setMessageBody} placeholder="Write something kind…" placeholderTextColor="#9AA6B5" multiline style={[styles.messageInput, { color: textColor, backgroundColor: darkMode ? '#253248' : '#FFFFFF' }]} accessibilityLabel="Message to parents" />
            <View style={styles.composeFooter}><Text style={styles.privateNote}>Demo only · not delivered</Text><PrimaryButton label="Save message" onPress={sendMessage} compact /></View>
          </View>
        ) : null}
        <View style={styles.sectionHeading}><Text style={[styles.sectionTitle, { color: textColor }]}>Recent messages</Text><Text style={[styles.sectionHint, { color: mutedColor }]}>{state.messages.length} saved</Text></View>
        {state.messages.map((message) => (
          <View key={message.id} style={[styles.messageCard, { backgroundColor: surface }]}>
            <View style={styles.messageCardTop}><View style={styles.messageAvatar}><Text style={styles.messageAvatarText}>{message.kind === 'Announcement' ? 'G6' : 'AF'}</Text></View><View style={{ flex: 1 }}><Text style={[styles.messageRecipient, { color: textColor }]}>{message.recipient}</Text><Text style={[styles.studentMeta, { color: mutedColor }]}>{message.kind} · {message.time}</Text></View><Text style={styles.messageCheck}>✓</Text></View>
            <Text style={[styles.messageBody, { color: mutedColor }]}>{message.body}</Text>
          </View>
        ))}
        <Text style={[styles.smallDisclaimer, { color: mutedColor }]}>Messages are stored on this device. Connect a messaging provider to deliver them.</Text>
      </ScrollView>
    </>
  );

  const renderProfile = () => (
    <>
      {header('My profile')}
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={[styles.profileCard, { backgroundColor: surface }]}>
          <View style={styles.profileAvatar}>
            <Image source={require('./assets/teacher-profile-icon.jpg')} style={styles.profileAvatarImage} accessible={false} />
          </View>
          <Text style={[styles.profileName, { color: textColor }]}>{state.profile.name}</Text>
          <Text style={[styles.profileRole, { color: mutedColor }]}>{state.profile.role} · {state.profile.school}</Text>
          <View style={styles.profilePills}>
            <Text style={styles.profilePill}>{state.profile.gradeRange}</Text>
            <Text style={styles.profilePill}>{state.profile.subject}</Text>
          </View>
          <Text style={[styles.studentMeta, { color: mutedColor, marginTop: 16 }]}>{teacherLoginId}</Text>
          <Pressable
            onPress={() => {
              setProfileDraft(state.profile);
              setEditingProfile(!editingProfile);
            }}
            style={styles.editProfileButton}
            accessibilityRole="button"
            accessibilityLabel="Edit profile"
          >
            <Text style={styles.editProfileButtonText}>{editingProfile ? 'Cancel editing' : 'Edit profile'}</Text>
          </Pressable>
        </View>

        {editingProfile ? (
          <View style={[styles.profileForm, { backgroundColor: surface }]}>
            <Text style={[styles.profileFormTitle, { color: textColor }]}>Profile details</Text>
            <Text style={[styles.profileFormHint, { color: mutedColor }]}>Make this classroom feel like yours.</Text>
            <Pressable onPress={() => void pickProfilePhoto()} style={styles.profilePhotoPicker} accessibilityRole="button" accessibilityLabel="Upload profile photo">
              {profileDraft.photoUri ? (
                <Image source={{ uri: profileDraft.photoUri }} style={styles.profilePhotoPreview} />
              ) : (
                <View style={styles.profilePhotoPlaceholder}><Text style={styles.profileAvatarText}>+</Text></View>
              )}
              <View>
                <Text style={styles.profilePhotoAction}>{profileDraft.photoUri ? 'Change photo' : 'Upload photo'}</Text>
                <Text style={[styles.profilePhotoHint, { color: mutedColor }]}>Square photo works best</Text>
              </View>
            </Pressable>
            {profileDraft.photoUri ? (
              <Pressable onPress={() => setProfileDraft((current) => ({ ...current, photoUri: undefined }))} accessibilityRole="button">
                <Text style={styles.profilePhotoRemove}>Remove photo</Text>
              </Pressable>
            ) : null}
            {([
              ['name', 'Full name', 'e.g. Ananya Mehta'],
              ['role', 'Job title', 'e.g. Science teacher'],
              ['school', 'School name', 'e.g. Greenfield School'],
              ['subject', 'Subject', 'e.g. Science'],
              ['gradeRange', 'Grade range', 'e.g. Grades 6–8'],
            ] as const).map(([field, label, placeholder]) => (
              <View key={field} style={styles.profileField}>
                <Text style={[styles.profileFieldLabel, { color: mutedColor }]}>{label}</Text>
                <TextInput
                  value={profileDraft[field]}
                  onChangeText={(value) => setProfileDraft((current) => ({ ...current, [field]: value }))}
                  placeholder={placeholder}
                  placeholderTextColor="#9AA6B5"
                  style={[styles.profileInput, { color: textColor, backgroundColor: darkMode ? '#253248' : '#F8FAFD' }]}
                />
              </View>
            ))}
            <PrimaryButton label="Save profile" onPress={saveProfile} />
          </View>
        ) : null}
        <Pressable
          onPress={() => {
            setTeacherToken(null);
            setTeacherProfileSetup(false);
            setTeacherSetupPhoto(null);
            void clearTeacherSession();
            setTeacherPassword('');
            setSelectedRole(null);
            setHasEnteredApp(false);
          }}
          style={styles.signOutButton}
          accessibilityRole="button"
        >
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </ScrollView>
    </>
  );

    const renderMonthlyAttendance = () => {
      if (!monthlyStudent) return null;

      const year = monthlyDate.getFullYear();
      const month = monthlyDate.getMonth();
      const monthName = monthlyDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
      const firstDay = new Date(year, month, 1).getDay();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const prevDays = new Date(year, month, 0).getDate();
      const cells = Array.from({ length: 42 }, (_, index) => {
        const offset = index - firstDay + 1;
        if (offset < 1) return { day: prevDays + offset, current: false, date: new Date(year, month - 1, prevDays + offset) };
        if (offset > daysInMonth) return { day: offset - daysInMonth, current: false, date: new Date(year, month + 1, offset - daysInMonth) };
        return { day: offset, current: true, date: new Date(year, month, offset) };
      });

      return (
        <View style={styles.modalOverlay}>
          <View style={[styles.monthlyModal, { backgroundColor: surface }]}>
            <View style={styles.monthNav}>
              <Pressable
                onPress={() => setMonthlyDate(new Date(year, month - 1, 1))}
                accessibilityRole="button"
                style={styles.monthNavButton}
              >
                <Text style={styles.monthNavArrow}>‹</Text>
              </Pressable>
              <Text style={[styles.monthTitle, { color: textColor }]}>{monthName}</Text>
              <Pressable
                onPress={() => setMonthlyDate(new Date(year, month + 1, 1))}
                accessibilityRole="button"
                style={styles.monthNavButton}
              >
                <Text style={styles.monthNavArrow}>›</Text>
              </Pressable>
            </View>
            <Text style={[styles.monthStudentName, { color: textColor }]}>{monthlyStudent.name}</Text>
            <View style={styles.weekdayRow}>
              {['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'].map((label) => (
                <Text key={label} style={styles.weekdayText}>{label}</Text>
              ))}
            </View>
            <View style={styles.calendarGrid}>
              {cells.map((cell, index) => {
                const dateKey = getLocalDateKey(cell.date);
                const status = state.attendanceHistory[dateKey]?.[monthlyStudent.id];
                const isSunday = cell.date.getDay() === 0;
                const holidayName = cell.current ? indiaHolidays[dateKey] : undefined;
                const color = status === 'Present'
                  ? colors.green
                  : status === 'Absent'
                    ? colors.red
                    : status === 'Leave'
                      ? '#EAB308'
                      : holidayName
                        ? colors.blue
                        : isSunday && cell.current
                          ? '#A7B0BC'
                          : '#CBD4E1';
                return (
                  <View key={`${dateKey}-${index}`} style={[styles.calendarCell, { backgroundColor: color }]}>
                    <Text style={[styles.calendarDay, status === 'Leave' && { color: '#713F12' }, !cell.current && styles.calendarOutsideDay]}>{cell.day}</Text>
                  </View>
                );
              })}
            </View>
            <View style={styles.attendanceLegend}>
              {[
                ['उपस्थित', colors.green],
                ['अनुपस्थित', colors.red],
                ['अवकाश आवेदन', '#EAB308'],
                ['कैलेंडर छुट्टी', colors.blue],
                ['रविवार/छुट्टी', '#A7B0BC'],
              ].map(([label, color]) => (
                <View key={String(label)} style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: String(color) }]} />
                  <Text style={styles.legendText}>{String(label)}</Text>
                </View>
              ))}
            </View>
            <Pressable
              onPress={() => setMonthlyStudent(null)}
              accessibilityRole="button"
              style={[styles.monthCloseButton, { backgroundColor: colors.blue }]}
            >
              <Text style={styles.monthCloseText}>Close</Text>
            </Pressable>
          </View>
        </View>
      );
    };

    const page = tab === 'Attendance'
      ? renderClasses()
      : tab === 'Students'
        ? renderStudentManager()
        : tab === 'Resources'
          ? renderResources()
          : tab === 'Notices'
            ? renderNotices()
            : renderProfile();
    const tabWidth = (windowWidth - 20) / teacherTabs.length;
    const tabIndicatorTranslateX = tabIndicatorAnimation.interpolate({
      inputRange: teacherTabs.map((_item, index) => index),
      outputRange: teacherTabs.map((_item, index) => tabWidth * index),
    });

    if (!hasEnteredApp) return <TextScaleContext.Provider value={scale}>{renderRoleSelection()}</TextScaleContext.Provider>;
    if (selectedRole === 'Student') return <TextScaleContext.Provider value={scale}>{renderStudentPlaceholder()}</TextScaleContext.Provider>;
    if (selectedRole === 'Teacher' && teacherProfileSetup) return <TextScaleContext.Provider value={scale}>{renderTeacherProfileSetup()}</TextScaleContext.Provider>;
    if (selectedRole === 'Teacher' && !teacherToken) return <TextScaleContext.Provider value={scale}>{renderTeacherLogin()}</TextScaleContext.Provider>;
    if (!ready) return <TextScaleContext.Provider value={scale}><SafeAreaView style={[styles.safeArea, { backgroundColor: background }]}><Text style={{ textAlign: 'center', marginTop: 80, color: textColor }}>Opening your classroom…</Text></SafeAreaView></TextScaleContext.Provider>;

    return (
      <TextScaleContext.Provider value={scale}>
        <ImageBackground source={require('./assets/app-floral-background.jpg')} resizeMode="cover" style={styles.appBackground}>
        <SafeAreaView style={[styles.safeArea, { backgroundColor: 'rgba(249,250,251,0.88)' }]}>
          <StatusBar style={darkMode ? 'light' : 'dark'} />
          <View style={styles.appContent}>{page}</View>
          <View style={[styles.tabBar, { backgroundColor: surface, borderTopColor: darkMode ? '#2F3A4B' : colors.line }]}>
            {teacherTabs.map((item) => {
              const isActive = item === tab;
              const icon = item === 'Attendance' ? '✓' : item === 'Students' ? '👥' : item === 'Resources' ? '▦' : item === 'Notices' ? '🔔' : '○';
              return (
                <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: isActive }} onPress={() => { setClassMode(item === 'Attendance' ? 'attendance' : 'overview'); setSelectedResourceId(null); setTab(item); }} style={styles.tabItem}>
                  {item === 'Profile' ? (
                    <Image source={require('./assets/teacher-profile-icon.jpg')} style={styles.profileTabIcon} accessible={false} />
                  ) : (
                    <Text style={[styles.tabIcon, { color: isActive ? colors.blue : mutedColor }]}>{icon}</Text>
                  )}
                  <Text style={[styles.tabLabel, { color: isActive ? colors.blue : mutedColor, fontWeight: isActive ? '700' : '500' }]}>{item === 'Profile' ? 'My Profile' : item}</Text>
                </Pressable>
              );
            })}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.activeTabDot,
                {
                  left: 10 + (tabWidth - 24) / 2,
                  transform: [{ translateX: tabIndicatorTranslateX }],
                },
              ]}
            />
          </View>
          {renderMonthlyAttendance()}
      </SafeAreaView>
      </ImageBackground>
    </TextScaleContext.Provider>
  );
}


function PrimaryButton({ label, onPress, compact = false, disabled = false }: { label: string; onPress: () => void; compact?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.primaryButton, compact && styles.compactPrimaryButton, disabled && styles.disabledPrimaryButton]}><Text style={styles.primaryButtonText}>{label}</Text></Pressable>;
}

function getUpcomingFriday(): { month: string; day: string } {
  const date = new Date();
  const daysUntilFriday = (5 - date.getDay() + 7) % 7 || 7;
  date.setDate(date.getDate() + daysUntilFriday);
  return {
    month: date.toLocaleDateString(undefined, { month: 'short' }).toUpperCase(),
    day: date.toLocaleDateString(undefined, { day: 'numeric' }),
  };
}

function getWorkWeek(): { label: string; date: number; isToday: boolean }[] {
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  return ['M', 'T', 'W', 'T', 'F'].map((label, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return { label, date: date.getDate(), isToday: date.toDateString() === today.toDateString() };
  });
}

function QuickAction({ icon, label, color, iconColor, textColor, onPress }: { icon: string; label: string; color: string; iconColor: string; textColor: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={styles.quickAction}><View style={[styles.quickActionIcon, { backgroundColor: color }]}><Text style={[styles.quickActionGlyph, { color: iconColor }]}>{icon}</Text></View><Text style={[styles.quickActionLabel, { color: textColor }]}>{label}</Text></Pressable>;
}

function ScheduleRow({ time, subject, className, color, textColor, mutedColor, active = false, last = false }: { time: string; subject: string; className: string; color: string; textColor: string; mutedColor: string; active?: boolean; last?: boolean }) {
  return <View style={[styles.scheduleRow, !last && styles.scheduleBorder]}><Text style={[styles.scheduleTime, { color: mutedColor }]}>{time}</Text><View style={[styles.scheduleAccent, { backgroundColor: color }]} /><View style={styles.scheduleInfo}><Text style={[styles.scheduleSubject, { color: textColor }]}>{subject}</Text><Text style={[styles.scheduleClass, { color: mutedColor }]}>{className}</Text></View>{active ? <View style={styles.nowBadge}><Text style={styles.nowText}>NOW</Text></View> : null}</View>;
}

function Avatar({ name, color }: { name: string; color: string }) {
  const initials = name.split(' ').map((part) => part[0]).slice(0, 2).join('');
  return <View style={[styles.studentAvatar, { backgroundColor: color }]}><Text style={styles.studentAvatarText}>{initials}</Text></View>;
}

function ProgressBar({ percent }: { percent: number }) {
  return <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${Math.min(100, Math.max(0, percent))}%` }]} /></View>;
}

function SettingRow({ icon, title, subtitle, value, onToggle, surface, textColor, mutedColor }: { icon: string; title: string; subtitle: string; value: boolean; onToggle: () => void; surface: string; textColor: string; mutedColor: string }) {
  return <View style={[styles.settingRow, { backgroundColor: surface }]}><Text style={styles.settingIcon}>{icon}</Text><View style={styles.settingText}><Text style={[styles.settingTitle, { color: textColor }]}>{title}</Text><Text style={[styles.settingSubtitle, { color: mutedColor }]}>{subtitle}</Text></View><Pressable accessibilityRole="switch" accessibilityState={{ checked: value }} onPress={onToggle} style={[styles.switchTrack, value && styles.switchTrackOn]}><View style={[styles.switchThumb, value && styles.switchThumbOn]} /></Pressable></View>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  appContent: { flex: 1 },
    appBackground: { flex: 1 },
    roleSelectionPage: { flex: 1, backgroundColor: '#FFFFFF' },
    roleSelectionHero: { flex: 75, width: '100%', backgroundColor: '#160D32', position: 'relative', overflow: 'hidden' },
    heroDecorLeft: {
      position: 'absolute',
      top: 24,
      left: 18,
      width: 86,
      height: 3,
      borderRadius: 3,
      backgroundColor: '#FF1744',
      opacity: 0.9,
      shadowColor: '#FF1744',
      shadowOpacity: 1,
      shadowRadius: 8,
      elevation: 8,
    },
    heroDecorRight: {
      position: 'absolute',
      top: 24,
      right: 18,
      width: 86,
      height: 3,
      borderRadius: 3,
      backgroundColor: '#FF1744',
      opacity: 0.9,
      shadowColor: '#FF1744',
      shadowOpacity: 1,
      shadowRadius: 8,
      elevation: 8,
    },
    heroCreditLeft: {
      position: 'absolute',
      top: 34,
      left: 18,
      borderWidth: 1,
      borderColor: '#FF1744',
      borderRadius: 12,
      paddingHorizontal: 10,
      paddingVertical: 6,
      alignItems: 'flex-start',
      shadowColor: '#FF1744',
      shadowOpacity: 0.95,
      shadowRadius: 9,
      elevation: 8,
    },
    heroCreditRight: {
      position: 'absolute',
      top: 34,
      right: 18,
      borderWidth: 1,
      borderColor: '#FF1744',
      borderRadius: 12,
      paddingHorizontal: 10,
      paddingVertical: 6,
      alignItems: 'flex-end',
      shadowColor: '#FF1744',
      shadowOpacity: 0.95,
      shadowRadius: 9,
      elevation: 8,
    },
    heroCreditLabel: {
      color: '#FF1744',
      fontFamily: 'cursive',
      fontSize: 12,
      lineHeight: 15,
      textShadowColor: '#FF1744',
      textShadowOffset: { width: 0, height: 0 },
      textShadowRadius: 5,
    },
    heroCreditName: {
      color: '#FFFFFF',
      fontFamily: 'cursive',
      fontSize: 18,
      fontWeight: '800',
      lineHeight: 21,
      textShadowColor: '#111827',
      textShadowOffset: { width: 0, height: 0 },
      textShadowRadius: 4,
    },
    roleSelectionPanel: { flex: 25, backgroundColor: '#FFFFFF', paddingHorizontal: 18, paddingVertical: 4, justifyContent: 'center', zIndex: 2 },
    roleDropdownWrap: { position: 'relative', zIndex: 3, marginBottom: 5 },
    roleDropdownButton: {
      height: 38,
      borderWidth: 1,
      borderColor: '#93C5FD',
      borderRadius: 12,
      paddingHorizontal: 10,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#F8FBFF',
      shadowColor: '#3B82F6',
      shadowOpacity: 0.12,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 3 },
      elevation: 3,
    },
    roleDropdownIcon: {
      width: 22,
      height: 22,
      borderRadius: 11,
      marginRight: 8,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#DBEAFE',
      borderWidth: 1,
      borderColor: '#60A5FA',
    },
    roleDropdownIconText: { color: colors.blueDark, fontSize: 15, fontWeight: '900', marginTop: -2 },
    roleDropdownText: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '700' },
    roleDropdownPlaceholder: { color: colors.muted, fontWeight: '500' },
    roleDropdownArrow: { color: colors.blue, fontSize: 18, fontWeight: '800', marginTop: -4 },
    roleDropdownMenu: { position: 'absolute', left: 0, right: 0, bottom: 42, borderRadius: 12, borderWidth: 1, borderColor: '#93C5FD', backgroundColor: '#FFFFFF', overflow: 'hidden', zIndex: 5, elevation: 8 },
    roleDropdownOption: { height: 38, justifyContent: 'center', paddingHorizontal: 12, backgroundColor: '#FFFFFF' },
    roleDropdownOptionSelected: { backgroundColor: colors.paleBlue },
    roleDropdownOptionText: { color: colors.ink, fontSize: 13, fontWeight: '600' },
    roleDropdownOptionTextSelected: { color: colors.blueDark, fontWeight: '800' },
    roleEnterButton: {
      height: 40,
      borderRadius: 13,
      backgroundColor: colors.blue,
      borderWidth: 1,
      borderColor: '#93C5FD',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      shadowColor: '#2563EB',
      shadowOpacity: 0.28,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
      elevation: 5,
    },
    roleEnterButtonPressed: { opacity: 0.82, transform: [{ scale: 0.985 }] },
    roleEnterButtonAccent: { position: 'absolute', left: 0, width: 7, height: '100%', backgroundColor: '#60A5FA' },
    roleEnterButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900', letterSpacing: 0.5 },
    roleEnterButtonArrow: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', marginLeft: 8, marginTop: -3 },
    roleOverlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(27, 20, 73, 0.28)' },
    roleSelectionContent: { flex: 1, justifyContent: 'center', paddingHorizontal: 30, zIndex: 1 },
  roleSelectionHeading: { alignItems: 'center', marginBottom: 50 },
  roleBrandLogo: { width: 170, height: 170, marginBottom: 8 },
  roleSelectionTitleWrap: { minHeight: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  roleSelectionTitle: { color: '#1E293B', fontSize: 14, fontWeight: '900', textAlign: 'center', lineHeight: 18, marginHorizontal: 8 },
  roleSelectionTitleAccent: { width: 22, height: 2, borderRadius: 2, backgroundColor: '#60A5FA' },
  roleOptionCard: { 
    minHeight: 140, 
    flexDirection: 'column', 
    alignItems: 'center', 
    justifyContent: 'center',
    borderRadius: 24, 
    backgroundColor: colors.card, 
    padding: 20, 
    marginBottom: 20, 
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: '#000', 
    shadowOpacity: 0.05, 
    shadowRadius: 15, 
    shadowOffset: { width: 0, height: 10 }, 
    elevation: 5 
  },
  roleOptionPressed: { transform: [{ scale: 0.98 }], opacity: 0.9 },
  roleOptionIcon: { fontSize: 48, marginBottom: 12 },
  roleOptionLabel: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  authFormContent: { flexGrow: 1, padding: 22, justifyContent: 'center' },
  authFormTitle: { color: colors.ink, fontSize: 22, fontWeight: '800', marginTop: 28 },
  authFormHint: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 7, marginBottom: 20 },
  authErrorText: { color: colors.red, fontSize: 13, lineHeight: 19, marginBottom: 14 },
  authSuccessText: { color: colors.green, fontSize: 13, lineHeight: 19, marginBottom: 14 },
  roleInput: { height: 50, borderWidth: 1, borderColor: colors.line, borderRadius: 13, backgroundColor: colors.card, paddingHorizontal: 14, marginBottom: 12, fontSize: 14, color: colors.ink },
  passwordInputWrap: { height: 50, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 13, backgroundColor: colors.card, marginBottom: 12 },
  passwordInput: { flex: 1, height: '100%', paddingHorizontal: 14, fontSize: 14, color: colors.ink },
  passwordVisibilityButton: { height: '100%', minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  passwordVisibilityIcon: { fontSize: 20 },
  authModeToggle: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  authModeToggleText: { color: colors.blueDark, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  roleBackButton: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  roleBackText: { color: colors.blue, fontSize: 30, lineHeight: 34, marginTop: -4 },
  studentPlaceholderCard: { alignItems: 'center', justifyContent: 'center', paddingVertical: 56 },
  studentPlaceholderTitle: { color: colors.ink, fontSize: 22, fontWeight: '800', marginTop: 12 },
  studentPlaceholderText: { color: colors.muted, fontSize: 14, marginTop: 8 },
  studentAppContent: { flex: 1 },
  studentProfileTitle: { fontSize: 22, fontWeight: '800', marginTop: 18, marginBottom: 14 },
  studentProfileCard: { borderRadius: 18, padding: 18 },
  studentProfileHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  studentProfileAvatar: { width: 48, height: 48, borderRadius: 18, marginRight: 14 },
  studentProfileIdentity: { flex: 1, marginLeft: 12 },
  studentProfileField: { borderTopWidth: 1, paddingTop: 13, marginTop: 13 },
  studentProfileLabel: { fontSize: 11, fontWeight: '700', marginBottom: 5 },
  studentProfileValue: { fontSize: 14, fontWeight: '700' },
  studentSignOutButton: { marginTop: 22, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.redLight },
  studentSignOutText: { color: colors.red, fontWeight: '700' },
  scrollContent: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 28 },
  pageHeader: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 18 },
  headerTop: { flexDirection: 'row', alignItems: 'center', minHeight: 42 },
  headerTitles: { flex: 1 },
  pageTitle: { fontWeight: '800', letterSpacing: -0.5 },
  pageSubtitle: { marginTop: 3 },
  backButton: { width: 38, height: 38, borderRadius: 13, backgroundColor: '#EAF0FF', alignItems: 'center', justifyContent: 'center', marginRight: 11 },
  backText: { color: colors.blue, fontSize: 31, lineHeight: 34, marginTop: -4 },
  avatar: { width: 42, height: 42, borderRadius: 16, overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
    welcomeCard: { 
    backgroundColor: colors.blue, 
    borderRadius: 28, 
    padding: 24, 
    marginBottom: 25,
    overflow: 'hidden',
    position: 'relative'
  },
  shadow: { 
    shadowColor: colors.blue, 
    shadowOpacity: 0.3, 
    shadowRadius: 20, 
    shadowOffset: { width: 0, height: 12 }, 
    elevation: 8 
  },
  welcomeTop: { flexDirection: 'row', alignItems: 'flex-start' },
  welcomeEyebrow: { fontSize: 10, letterSpacing: 1, color: '#CFDBFF', fontWeight: '700' },
  welcomeTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '800', marginTop: 7, letterSpacing: -0.3 },
  sunIcon: { color: '#FFE4A8', fontSize: 29, marginLeft: 8 },
  welcomeDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.2)', marginVertical: 18 },
  welcomeStats: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  welcomeStatValue: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  welcomeStatLabel: { color: '#DCE5FF', fontSize: 10, marginTop: 3 },
  statDivider: { width: 1, height: 31, backgroundColor: 'rgba(255,255,255,0.25)' },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2, marginBottom: 12 },
  sectionTitle: { fontSize: 17, fontWeight: '800', letterSpacing: -0.2 },
  sectionHint: { fontSize: 11, color: colors.muted },
  linkText: { fontSize: 12, color: colors.blue, fontWeight: '700' },
    actionGrid: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 30, gap: 12 },
  quickAction: { flex: 1, alignItems: 'center', backgroundColor: colors.card, paddingVertical: 16, borderRadius: 20, borderWidth: 1, borderColor: colors.line },
  quickActionIcon: { width: 50, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  quickActionGlyph: { fontSize: 24, fontWeight: '700' },
  quickActionLabel: { fontSize: 11, color: '#425168', fontWeight: '600', textAlign: 'center' },
  card: { borderRadius: 18, paddingHorizontal: 15, marginBottom: 23 },
  scheduleRow: { minHeight: 62, flexDirection: 'row', alignItems: 'center' },
  scheduleBorder: { borderBottomWidth: 1, borderBottomColor: colors.line },
  scheduleTime: { width: 49, color: colors.muted, fontSize: 11, fontWeight: '600' },
  scheduleAccent: { width: 3, height: 34, borderRadius: 4, marginRight: 12 },
  scheduleInfo: { flex: 1 },
  scheduleSubject: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  scheduleClass: { color: colors.muted, fontSize: 11, marginTop: 3 },
  nowBadge: { backgroundColor: colors.greenLight, borderRadius: 7, paddingHorizontal: 7, paddingVertical: 4 },
  nowText: { color: colors.green, fontWeight: '800', fontSize: 9 },
  reminderCard: { minHeight: 76, flexDirection: 'row', alignItems: 'center', borderRadius: 17, padding: 13, marginBottom: 9 },
  reminderDate: { width: 47, height: 49, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  reminderMonth: { color: colors.orange, fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  reminderDay: { color: colors.ink, fontSize: 17, fontWeight: '800', marginTop: -1 },
  cardTitle: { fontSize: 13, fontWeight: '700' },
  cardSubtext: { color: colors.muted, fontSize: 11, marginTop: 4 },
  chevron: { color: '#A8B3C2', fontSize: 25, paddingLeft: 8 },
  taskCard: { minHeight: 70, flexDirection: 'row', alignItems: 'center', borderRadius: 17, padding: 13, marginBottom: 18 },
  taskIcon: { width: 39, height: 39, borderRadius: 13, backgroundColor: colors.paleBlue, alignItems: 'center', justifyContent: 'center', marginRight: 11 },
    tabBar: {
    position: 'relative',
    height: 85, 
    borderTopWidth: 1, 
    flexDirection: 'row', 
    paddingTop: 10, 
    paddingBottom: 25, 
    paddingHorizontal: 10,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: -10 },
    elevation: 10
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabIcon: { fontSize: 24, height: 28, marginBottom: 4 },
  tabLabel: { fontSize: 11, fontWeight: '600' },
  activeTabDot: { position: 'absolute', bottom: 13, width: 24, height: 4, borderRadius: 2, backgroundColor: colors.blue },
  manageStudentsButton: { minHeight: 52, borderRadius: 14, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  manageStudentsIcon: { color: colors.blue, fontSize: 20, fontWeight: '700', marginRight: 10 },
  manageStudentsText: { flex: 1, fontSize: 12, fontWeight: '700' },
  studentManagerLabel: { fontSize: 14, fontWeight: '800', marginBottom: 10 },
  studentClassChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
  studentClassChip: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: colors.card },
  selectedStudentClassChip: { backgroundColor: colors.paleBlue, borderColor: '#C8D6FF' },
  studentClassChipText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  selectedStudentClassChipText: { color: colors.blueDark },
  studentFormCard: { borderRadius: 17, padding: 15, marginBottom: 20 },
  studentInput: { height: 46, borderWidth: 1, borderColor: colors.line, borderRadius: 11, backgroundColor: '#F8FAFD', paddingHorizontal: 12, marginBottom: 10, fontSize: 12 },
  studentListHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  studentListActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  deleteAllButton: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 9, borderRadius: 8, backgroundColor: '#FDECEE' },
  deleteAllText: { color: colors.red, fontSize: 10, fontWeight: '800' },
  deleteAllConfirmation: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: '#F7CDD1', borderRadius: 12, padding: 12, marginBottom: 10 },
  deleteAllConfirmationTitle: { fontSize: 12, fontWeight: '800' },
  deleteAllConfirmationText: { fontSize: 10, lineHeight: 15, marginTop: 3 },
  deleteAllCancelButton: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: colors.line },
  deleteAllCancelText: { color: colors.muted, fontSize: 10, fontWeight: '800' },
  deleteAllConfirmButton: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 8, backgroundColor: colors.red },
  deleteAllConfirmText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  deleteStudentButton: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 10 },
  deleteStudentText: { color: colors.red, fontSize: 11, fontWeight: '800' },
  studentLoginId: { color: colors.blueDark, fontSize: 10, fontWeight: '800', marginTop: 4 },
  generateStudentIdButton: { alignSelf: 'flex-start', marginTop: 7, paddingVertical: 5, paddingHorizontal: 8, borderRadius: 8, backgroundColor: colors.paleBlue },
  generateStudentIdText: { color: colors.blueDark, fontSize: 10, fontWeight: '800' },
  emptyStudentsText: { textAlign: 'center', padding: 20, fontSize: 12 },
  resourceGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
  resourceCard: { width: '48%', minHeight: 146, borderRadius: 18, backgroundColor: '#F0ECF8', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 16, shadowColor: '#352B45', shadowOpacity: 0.1, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  resourceCardPressed: { opacity: 0.75 },
  paperExamGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  paperExamCard: { width: '48%', minHeight: 88, borderRadius: 15, backgroundColor: colors.paleBlue, alignItems: 'center', justifyContent: 'center', padding: 12 },
  paperExamTitle: { color: colors.blueDark, fontSize: 13, fontWeight: '800', textAlign: 'center' },
  paperExamCount: { color: colors.muted, fontSize: 10, marginTop: 6 },
  resourceIcon: { fontSize: 38, marginBottom: 15 },
  resourceLabel: { color: '#17151A', fontSize: 15, fontWeight: '600', textAlign: 'center', lineHeight: 21 },
  resourceEmptyState: { marginHorizontal: 20, marginTop: 10, borderRadius: 18, minHeight: 210, alignItems: 'center', justifyContent: 'center', padding: 24 },
  resourceEmptyIcon: { fontSize: 42, marginBottom: 14 },
  resourceEmptyTitle: { fontSize: 17, fontWeight: '800', textAlign: 'center' },
  resourceEmptyText: { fontSize: 12, textAlign: 'center', marginTop: 8 },
  sharedResourceNotice: { borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, marginBottom: 12 },
  sharedResourceNoticeText: { flex: 1, fontSize: 11, lineHeight: 16, marginRight: 8 },
  sharedResourceRetry: { color: colors.blue, fontSize: 11, fontWeight: '800' },
  resourceUploadCard: { borderRadius: 18, padding: 16, marginBottom: 18 },
  resourceUploadTitle: { fontSize: 16, fontWeight: '800', marginBottom: 12 },
  resourceTitleInput: { height: 46, borderWidth: 1, borderColor: '#E8EDF4', borderRadius: 12, paddingHorizontal: 12, backgroundColor: colors.card, marginBottom: 10 },
  resourceUploadButton: { height: 44, borderRadius: 12, backgroundColor: colors.paleBlue, alignItems: 'center', justifyContent: 'center' },
  resourceUploadButtonText: { color: colors.blueDark, fontWeight: '800' },
  noticeFormCard: { borderRadius: 18, padding: 16, marginBottom: 18 },
  noticeComposer: { borderWidth: 1, borderRadius: 18, padding: 10, marginBottom: 2 },
  noticeComposerInput: { minHeight: 72, maxHeight: 150, paddingHorizontal: 4, paddingVertical: 8, fontSize: 14, textAlignVertical: 'top' },
  noticeComposerActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  noticeAttachmentActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noticeAttachmentButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 12, paddingHorizontal: 9, backgroundColor: colors.paleBlue },
  noticeAttachmentButtonIcon: { fontSize: 16 },
  noticeAttachmentButtonText: { fontSize: 11, fontWeight: '700' },
  noticeSendButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.blue },
  noticeSendButtonText: { color: '#FFFFFF', fontSize: 24, fontWeight: '800', marginTop: -4 },
  noticePendingAttachment: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, padding: 6, marginBottom: 6, backgroundColor: colors.paleBlue },
  noticePendingImage: { width: 42, height: 42, borderRadius: 8 },
  noticeAttachment: { alignSelf: 'flex-start', marginTop: 10, maxWidth: '100%' },
  noticeAttachmentImage: { width: 240, height: 150, maxWidth: '100%', borderRadius: 12, backgroundColor: colors.paleBlue },
  noticeAttachmentFile: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingHorizontal: 11, backgroundColor: colors.paleBlue },
  noticeAttachmentPdfIcon: { fontSize: 20 },
  noticeAttachmentName: { flex: 1, fontSize: 11, fontWeight: '700' },
  noticeCard: { borderRadius: 16, padding: 14, marginBottom: 10 },
  noticeCardHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  noticeDeleteActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  noticeTitle: { flex: 1, fontSize: 14, fontWeight: '800' },
  noticeDate: { fontSize: 10, marginTop: 4 },
  noticeBody: { fontSize: 13, lineHeight: 19, marginTop: 8 },
  noticeCloseButton: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  noticeCloseText: { fontSize: 25, lineHeight: 28, marginTop: -4 },
  pendingResource: { marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: '#F8FAFD' },
  pendingResourceName: { fontSize: 12, fontWeight: '700' },
  pendingResourceMeta: { fontSize: 10, marginTop: 3 },
  resourceSaveButton: { height: 46, borderRadius: 12, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  resourceSaveDisabled: { opacity: 0.55 },
  resourceSaveButtonText: { color: '#fff', fontWeight: '800' },
  resourceSavedRow: { minHeight: 68, borderRadius: 14, flexDirection: 'row', alignItems: 'center', padding: 12, marginBottom: 8 },
  resourceSavedName: { fontSize: 13, fontWeight: '700' },
  resourceSavedMeta: { fontSize: 10, marginTop: 4 },
  resourceOpenButton: { backgroundColor: colors.paleBlue, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, marginLeft: 8 },
  resourceOpenText: { color: colors.blue, fontWeight: '800', fontSize: 11 },
  resourceViewer: { flex: 1 },
  resourceViewerHeader: { minHeight: 58, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, borderBottomWidth: 1 },
  resourceViewerBack: { width: 42, height: 42, alignItems: 'flex-start', justifyContent: 'center', marginRight: 8 },
  resourceViewerBackIcon: { color: colors.blue, fontSize: 34, lineHeight: 38 },
  resourceViewerTitle: { flex: 1, fontSize: 16, fontWeight: '800' },
  resourceDeleteButton: { backgroundColor: colors.redLight, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, marginLeft: 8 },
  resourceDeleteText: { color: colors.red, fontWeight: '800', fontSize: 11 },
  studentDashboardContent: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 30 },
  studentResourceHeading: { color: colors.ink, fontSize: 18, fontWeight: '800', marginTop: 22, marginBottom: 12 },
  studentResourceHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  studentNoticeBell: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.paleBlue, alignItems: 'center', justifyContent: 'center', marginTop: 18, marginBottom: 8, position: 'relative' },
  studentNoticeBellIcon: { fontSize: 22 },
  studentNoticeBadge: { position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF', paddingHorizontal: 3 },
  studentNoticeBadgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800' },
  studentNoticePanel: { borderRadius: 16, padding: 14, marginBottom: 12 },
  studentNoticeItem: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line },
  studentResourceCard: { borderRadius: 16, padding: 14, marginBottom: 10 },
  studentResourceTitle: { fontSize: 14, fontWeight: '800', marginBottom: 4 },
  studentResourceItem: { minHeight: 52, flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 9, marginTop: 8 },
  attendanceBanner: { minHeight: 95, borderRadius: 18, flexDirection: 'row', alignItems: 'center', padding: 16, marginBottom: 19 },
  bannerTitle: { fontSize: 15, fontWeight: '800' },
  bannerSubtext: { fontSize: 11, lineHeight: 16, color: '#5D6E8D', marginTop: 5, maxWidth: 205 },
  quickMarkButtons: { marginLeft: 8, gap: 7 },
  markAllButton: { backgroundColor: colors.blue, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, minWidth: 84, alignItems: 'center' },
  markAllAbsentButton: { backgroundColor: colors.red },
  markAllText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  legendRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4, marginBottom: 8 },
    studentRow: { 
    minHeight: 80, 
    borderRadius: 20, 
    marginBottom: 10, 
    flexDirection: 'row', 
    alignItems: 'center', 
    paddingHorizontal: 15, 
    backgroundColor: colors.card, 
    borderWidth: 1, 
    borderColor: colors.line,
    shadowColor: '#000',
    shadowOpacity: 0.02,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2
  },
  studentAvatar: { width: 48, height: 48, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  studentAvatarText: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  studentDetails: { flex: 1 },
  studentName: { fontSize: 15, fontWeight: '700', color: colors.ink },
  studentMeta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  statusChoices: { flexDirection: 'row', gap: 6 },
  statusChoice: { width: 34, height: 34, borderRadius: 12, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F9FAFB' },
  statusLetter: { fontSize: 12, fontWeight: '800' },
  selectedStatusLetter: { color: '#fff' },
  attendanceSummary: { padding: 15, borderRadius: 14, alignItems: 'center', marginTop: 6 },
  saveAttendanceButton: { height: 50, borderRadius: 14, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center', marginTop: 12, marginBottom: 8 },
  saveAttendanceButtonDisabled: { opacity: 0.5 },
  saveAttendanceButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  summaryText: { fontSize: 12, fontWeight: '700' },
  summarySubtext: { color: colors.muted, fontSize: 10, marginTop: 4 },
  gradeSummary: { minHeight: 111, borderRadius: 18, flexDirection: 'row', alignItems: 'center', padding: 17, marginBottom: 16 },
  averageValue: { fontSize: 29, fontWeight: '800', marginTop: 4 },
  gradeProgressWrap: { flex: 1, marginLeft: 19 },
  progressLabel: { color: '#596B89', fontSize: 11, fontWeight: '700', marginBottom: 10 },
  progressTrack: { height: 8, backgroundColor: '#D7E1FA', borderRadius: 5, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.blue, borderRadius: 5 },
  progressCaption: { color: '#7D8A9B', fontSize: 9, marginTop: 7 },
  gradeRow: { minHeight: 67, borderRadius: 15, marginBottom: 8, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 11 },
  markInput: { width: 43, height: 39, borderRadius: 11, backgroundColor: '#F2F5FB', textAlign: 'center', fontSize: 14, fontWeight: '800', color: colors.ink, borderWidth: 1, borderColor: colors.line },
  lowMarkInput: { backgroundColor: colors.redLight, borderColor: '#F4C9CC', color: colors.red },
  outOf: { fontSize: 10, marginLeft: 4 },
  gradeTip: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.orangeLight, borderRadius: 13, padding: 13, marginTop: 7 },
  tipIcon: { color: colors.orange, fontSize: 17, marginRight: 8 },
  tipText: { color: '#815B37', fontSize: 11, flex: 1, lineHeight: 16 },
  classTip: { flexDirection: 'row', alignItems: 'center', borderRadius: 14, padding: 13, marginBottom: 15 },
  classCard: { borderRadius: 18, padding: 15, marginBottom: 13 },
  classCardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  classIcon: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  classIconText: { fontSize: 19, fontWeight: '800' },
  className: { fontSize: 14, fontWeight: '800' },
  classMeta: { color: colors.muted, fontSize: 11, marginTop: 5 },
  classCardActions: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 12 },
  classAction: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 25 },
  classActionIcon: { color: colors.blue, fontSize: 13, fontWeight: '800' },
  classActionText: { color: '#536277', fontSize: 10, fontWeight: '600' },
  actionDivider: { width: 1, height: 20, backgroundColor: colors.line },
  importButton: { borderWidth: 1, borderStyle: 'dashed', borderColor: '#B6C5DC', borderRadius: 15, minHeight: 51, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  importText: { color: colors.blue, fontSize: 12, fontWeight: '700' },
  weekSwitcher: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, paddingHorizontal: 4 },
  weekText: { fontSize: 15, fontWeight: '800' },
  weekCard: { borderRadius: 17, paddingVertical: 13, paddingHorizontal: 8, marginBottom: 22 },
  weekDays: { flexDirection: 'row', justifyContent: 'space-around' },
  weekDay: { width: 42, height: 53, alignItems: 'center', justifyContent: 'center', borderRadius: 13 },
  activeWeekDay: { backgroundColor: colors.blue },
  dayLabel: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  dateLabel: { color: colors.ink, fontSize: 14, fontWeight: '800', marginTop: 4 },
  planCard: { flexDirection: 'row', borderRadius: 17, overflow: 'hidden', marginBottom: 11, minHeight: 119 },
  planAccent: { width: 4, backgroundColor: colors.blue },
  planContent: { padding: 14, flex: 1 },
  planSubject: { color: colors.blue, fontSize: 9, fontWeight: '800', letterSpacing: 0.7, marginBottom: 7 },
  planTag: { alignSelf: 'flex-start', borderRadius: 7, backgroundColor: colors.greenLight, paddingHorizontal: 8, paddingVertical: 5, marginTop: 10 },
  planTagText: { color: colors.green, fontSize: 9, fontWeight: '700' },
  planAddButton: { height: 49, borderRadius: 14, backgroundColor: colors.paleBlue, alignItems: 'center', justifyContent: 'center', marginTop: 7 },
  planAddText: { color: colors.blue, fontSize: 12, fontWeight: '700' },
  smallDisclaimer: { fontSize: 10, textAlign: 'center', marginTop: 14, lineHeight: 15 },
  messageIntro: { borderRadius: 18, padding: 16, marginBottom: 17 },
  messageIntroTitle: { color: colors.blueDark, fontSize: 15, fontWeight: '800' },
  messageIntroText: { color: '#5D6E8D', fontSize: 11, marginTop: 5, marginBottom: 13 },
  composeButton: { alignSelf: 'flex-start', borderRadius: 10, backgroundColor: colors.blue, paddingHorizontal: 12, paddingVertical: 9 },
  composeButtonText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  composeCard: { borderRadius: 17, padding: 14, marginBottom: 18 },
  inputLabel: { color: '#526277', fontSize: 11, fontWeight: '700', marginBottom: 8 },
  recipientRow: { flexDirection: 'row', gap: 7, marginBottom: 12 },
  recipientChip: { borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 7 },
  selectedRecipient: { backgroundColor: colors.paleBlue, borderColor: '#C8D6FF' },
  recipientText: { color: '#627086', fontSize: 9, fontWeight: '600' },
  selectedRecipientText: { color: colors.blueDark },
  templateHeading: { marginTop: 1 },
  templateRow: { flexDirection: 'row', gap: 6, marginBottom: 10 },
  templateChip: { backgroundColor: '#F5F7FB', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 7 },
  templateText: { color: '#65748A', fontSize: 9, fontWeight: '600' },
  messageInput: { minHeight: 93, textAlignVertical: 'top', borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 11, fontSize: 12, color: colors.ink },
  composeFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 11 },
  privateNote: { color: colors.muted, fontSize: 9 },
  primaryButton: { backgroundColor: colors.blue, height: 49, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  disabledPrimaryButton: { opacity: 0.55 },
  primaryButtonText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  compactPrimaryButton: { height: 38, borderRadius: 11, paddingHorizontal: 13 },
  messageCard: { padding: 14, borderRadius: 16, marginBottom: 9 },
  messageCardTop: { flexDirection: 'row', alignItems: 'center' },
  messageAvatar: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#EAF0FF', alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  messageAvatarText: { color: colors.blue, fontSize: 9, fontWeight: '800' },
  messageRecipient: { fontSize: 12, fontWeight: '700' },
  messageCheck: { color: colors.green, fontSize: 15, fontWeight: '800' },
  messageBody: { color: '#65748A', fontSize: 11, lineHeight: 17, marginTop: 11, marginLeft: 46 },
  profileCard: { borderRadius: 19, alignItems: 'center', padding: 20 },
  profileAvatar: { width: 67, height: 67, borderRadius: 23, backgroundColor: '#FFE6CE', alignItems: 'center', justifyContent: 'center', marginBottom: 11, overflow: 'hidden' },
  profileAvatarImage: { width: '100%', height: '100%' },
  profileAvatarText: { color: '#975B33', fontSize: 20, fontWeight: '800' },
  profileTabIcon: { width: 24, height: 24, borderRadius: 12, marginBottom: 4 },
  profileName: { fontSize: 18, fontWeight: '800' },
  profileRole: { fontSize: 11, marginTop: 5 },
  profilePills: { flexDirection: 'row', gap: 7, marginTop: 12 },
  profilePill: { color: colors.blue, backgroundColor: colors.paleBlue, fontSize: 9, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  editProfileButton: { marginTop: 15, minHeight: 38, borderRadius: 11, borderWidth: 1, borderColor: '#CBD7FA', paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paleBlue },
  editProfileButtonText: { color: colors.blue, fontSize: 11, fontWeight: '800' },
  profileForm: { marginTop: 12, borderRadius: 18, padding: 16 },
  profileFormTitle: { fontSize: 16, fontWeight: '800' },
  profileFormHint: { fontSize: 11, marginTop: 4, marginBottom: 14 },
  profilePhotoPicker: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 13, padding: 10, marginBottom: 8 },
  profilePhotoPreview: { width: 58, height: 58, borderRadius: 12 },
  profilePhotoPlaceholder: { width: 58, height: 58, borderRadius: 12, backgroundColor: '#FFE6CE', alignItems: 'center', justifyContent: 'center' },
  profilePhotoAction: { color: colors.blue, fontSize: 12, fontWeight: '800' },
  profilePhotoHint: { fontSize: 10, marginTop: 3 },
  profilePhotoRemove: { color: colors.red, fontSize: 10, fontWeight: '700', marginBottom: 12, marginLeft: 2 },
  profileField: { marginBottom: 10 },
  profileFieldLabel: { fontSize: 10, fontWeight: '700', marginBottom: 6 },
  profileInput: { height: 46, borderRadius: 11, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12, fontSize: 12 },
  settingRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 13, borderRadius: 14, marginBottom: 8 },
  settingIcon: { width: 36, color: colors.blue, fontSize: 18, fontWeight: '700' },
  settingText: { flex: 1 },
  settingTitle: { fontSize: 12, fontWeight: '700' },
  settingSubtitle: { fontSize: 10, marginTop: 4 },
  switchTrack: { width: 41, height: 24, borderRadius: 12, backgroundColor: '#DCE2EA', padding: 3, justifyContent: 'center' },
  switchTrackOn: { backgroundColor: colors.blue },
  switchThumb: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#fff' },
  switchThumbOn: { alignSelf: 'flex-end' },
  syncCard: { flexDirection: 'row', alignItems: 'center', padding: 14, marginTop: 8, backgroundColor: colors.greenLight, borderRadius: 14 },
  syncIcon: { color: colors.green, fontSize: 18, fontWeight: '800', marginRight: 11 },
  syncTitle: { color: '#34755F', fontSize: 11, fontWeight: '800' },
  syncSubtitle: { color: '#5D8B78', fontSize: 9, marginTop: 4 },
  signOutButton: { minHeight: 45, borderRadius: 13, borderWidth: 1, borderColor: '#F0D8DB', alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  signOutText: { color: colors.red, fontSize: 11, fontWeight: '700' },
  loginKeyboard: { flex: 1 },
  loginWrap: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 28, paddingVertical: 25 },
  loginOrbOne: { position: 'absolute', width: 210, height: 210, borderRadius: 105, backgroundColor: '#DCE7FF', top: -105, right: -70, opacity: 0.9 },
  loginOrbTwo: { position: 'absolute', width: 150, height: 150, borderRadius: 75, backgroundColor: '#E5F6F0', bottom: -55, left: -70, opacity: 0.8 },
  loginBrandRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' },
  brandMark: { width: 54, height: 54, borderRadius: 18, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center', marginBottom: 9 },
  brandMarkText: { color: '#fff', fontSize: 28, fontWeight: '900' },
  brandName: { color: colors.ink, fontSize: 17, fontWeight: '900', letterSpacing: 1, marginLeft: 12 },
  brandTagline: { color: '#8797AB', fontSize: 8, fontWeight: '800', letterSpacing: 1.2, marginLeft: 12, marginTop: 3 },
  loginHero: { marginTop: 28 },
  loginEyebrow: { alignSelf: 'flex-start', backgroundColor: '#DCE7FF', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6, marginBottom: 12 },
  loginEyebrowText: { color: colors.blueDark, fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  loginTitle: { color: colors.ink, fontSize: 31, lineHeight: 38, fontWeight: '800', letterSpacing: -0.8 },
  loginSubtitle: { color: '#78869A', fontSize: 13, lineHeight: 20, marginTop: 10, maxWidth: 430 },
  loginCard: { backgroundColor: 'rgba(255,255,255,0.96)', borderRadius: 22, padding: 18, marginTop: 22, shadowColor: '#233E6B', shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 9 }, elevation: 4, borderWidth: 1, borderColor: '#FFFFFF' },
  loginInput: { height: 49, borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 13, fontSize: 13, color: colors.ink, marginBottom: 14 },
  demoNote: { color: colors.muted, fontSize: 10, textAlign: 'center', marginTop: 12 },
  loginFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 25 },
  lockGlyph: { color: colors.green, fontSize: 14, marginRight: 7 },
  loginFooterText: { color: '#6E7D91', fontSize: 11 },
  authNote: { color: '#97A2B1', fontSize: 9, textAlign: 'center', marginTop: 14, lineHeight: 14 },
  loginDivider: { flexDirection: 'row', alignItems: 'center', marginVertical: 13 },
  loginDividerLine: { height: 1, backgroundColor: colors.line, flex: 1 },
  loginDividerText: { color: '#A0AABC', fontSize: 9, fontWeight: '700', marginHorizontal: 10 },
  providerButton: { height: 43, borderWidth: 1, borderColor: colors.line, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  providerGlyph: { color: '#4285F4', fontWeight: '800', fontSize: 15, marginRight: 8 },
  providerButtonText: { color: colors.ink, fontSize: 11, fontWeight: '700' },
  phoneButton: { height: 38, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  phoneButtonText: { color: colors.blue, fontSize: 11, fontWeight: '700' },
    noteComposer: { borderRadius: 17, padding: 14, marginBottom: 16 },
  noteCard: { borderRadius: 14, padding: 13, marginBottom: 8 },
  modalOverlay: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
    zIndex: 1000,
  },
  monthlyModal: {
    maxWidth: 390,
    width: '100%',
    alignSelf: 'center',
    borderRadius: 24,
    padding: 14,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 10,
  },
  monthNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  monthNavButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#EEF2FF', alignItems: 'center', justifyContent: 'center' },
  monthNavArrow: { color: colors.blue, fontSize: 28, lineHeight: 32, fontWeight: '700' },
  monthTitle: { fontSize: 18, fontWeight: '800', textTransform: 'capitalize' },
  monthStudentName: { fontSize: 13, fontWeight: '700', textAlign: 'center', marginBottom: 8 },
  weekdayRow: { flexDirection: 'row', backgroundColor: '#202938', borderTopLeftRadius: 10, borderTopRightRadius: 10, overflow: 'hidden' },
  weekdayText: { flex: 1, height: 34, textAlign: 'center', textAlignVertical: 'center', color: '#fff', fontSize: 10, fontWeight: '800' },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calendarCell: { width: '14.2857%', aspectRatio: 1, borderWidth: 0.5, borderColor: '#E7EBF2', alignItems: 'center', justifyContent: 'center' },
  calendarDay: { color: '#fff', fontSize: 13, fontWeight: '800' },
  calendarOutsideDay: { opacity: 0.45 },
  attendanceLegend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 4 },
  legendDot: { width: 12, height: 12, borderRadius: 6, marginRight: 5 },
  legendText: { fontSize: 10, color: colors.ink },
  monthCloseButton: { height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  monthCloseText: { color: '#fff', fontSize: 12, fontWeight: '800' },
});
