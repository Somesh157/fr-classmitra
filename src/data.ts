export type AttendanceStatus = 'Present' | 'Absent' | 'Leave';
export type TeacherTab = 'Attendance' | 'Students' | 'Resources' | 'Notices' | 'Profile';

export type Classroom = {
  id: string;
  grade: string;
  section: string;
  subject: string;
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
};

export type Student = {
  id: string;
  classId: string;
  name: string;
  rollNumber: string;
  note: string;
  color: string;
  loginIdHash?: string;
};

export type TeacherProfile = {
  name: string;
  role: string;
  school: string;
  subject: string;
  gradeRange: string;
  photoUri?: string;
};


export type ParentMessage = {
  id: string;
  recipient: string;
  body: string;
  time: string;
  kind: 'Announcement' | 'Individual';
};

export type TeacherNote = {
  id: string;
  body: string;
  time: string;
};

export type Notice = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  attachment?: NoticeAttachment;
};

export type NoticeAttachment = {
  name: string;
  uri: string;
  mimeType: string;
};

export const CLASSROOMS: Classroom[] = [
  { id: 'grade-6', grade: 'Grade 6', section: 'Red', subject: 'Science' },
  { id: 'grade-7', grade: 'Grade 7', section: 'Blue', subject: 'Mathematics' },
  { id: 'grade-8', grade: 'Grade 8', section: 'Green', subject: 'Science' },
  { id: 'grade-9', grade: 'Grade 9', section: 'Yellow', subject: 'Science' },
  { id: 'grade-10', grade: 'Grade 10', section: 'Orange', subject: 'Science' },
  { id: 'grade-11', grade: 'Grade 11', section: 'Purple', subject: 'Science' },
  { id: 'grade-12', grade: 'Grade 12', section: 'Pink', subject: 'Science' },
];

const studentNames = [
  ['Aarav Sharma', 'Diya Patel', 'Kabir Singh', 'Meera Iyer', 'Vivaan Rao', 'Anaya Nair', 'Arjun Das', 'Sana Khan', 'Ishaan Joshi', 'Tara Menon', 'Reyansh Shah', 'Myra Kapoor'],
  ['Aarav Sharma', 'Diya Patel', 'Kabir Singh', 'Meera Iyer', 'Vivaan Rao', 'Anaya Nair', 'Arjun Das', 'Sana Khan', 'Ishaan Joshi', 'Tara Menon', 'Reyansh Shah', 'Myra Kapoor'],
  ['Aarav Sharma', 'Diya Patel', 'Kabir Singh', 'Meera Iyer', 'Vivaan Rao', 'Anaya Nair', 'Arjun Das', 'Sana Khan', 'Ishaan Joshi', 'Tara Menon', 'Reyansh Shah', 'Myra Kapoor'],
  ['Aarav Sharma', 'Diya Patel', 'Kabir Singh', 'Meera Iyer', 'Vivaan Rao', 'Anaya Nair', 'Arjun Das', 'Sana Khan', 'Ishaan Joshi', 'Tara Menon', 'Reyansh Shah', 'Myra Kapoor'],
  ['Aarav Sharma', 'Diya Patel', 'Kabir Singh', 'Meera Iyer', 'Vivaan Rao', 'Anaya Nair', 'Arjun Das', 'Sana Khan', 'Ishaan Joshi', 'Tara Menon', 'Reyansh Shah', 'Myra Kapoor'],
  ['Aarav Sharma', 'Diya Patel', 'Kabir Singh', 'Meera Iyer', 'Vivaan Rao', 'Anaya Nair', 'Arjun Das', 'Sana Khan', 'Ishaan Joshi', 'Tara Menon', 'Reyansh Shah', 'Myra Kapoor'],
  ['Aarav Sharma', 'Diya Patel', 'Kabir Singh', 'Meera Iyer', 'Vivaan Rao', 'Anaya Nair', 'Arjun Das', 'Sana Khan', 'Ishaan Joshi', 'Tara Menon', 'Reyansh Shah', 'Myra Kapoor'],
];

const avatarColors = ['#E9EFFF', '#E4F6EE', '#FDEBDD', '#F0E9FF', '#FDE9EF', '#E3F3F6'];

export const STUDENTS: Student[] = CLASSROOMS.flatMap((classroom, classIndex) =>
  studentNames[classIndex].map((name, studentIndex) => ({
    id: `${classroom.id}-student-${studentIndex + 1}`,
    classId: classroom.id,
    name,
    rollNumber: `Roll ${String(studentIndex + 1).padStart(2, '0')}`,
    note: studentIndex === 2 ? 'Needs encouragement' : 'Ready to learn',
    color: avatarColors[studentIndex % avatarColors.length],
  })),
);

export function getStudentsForClass(classId: string): Student[] {
  return STUDENTS.filter((student) => student.classId === classId);
}
