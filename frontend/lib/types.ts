export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export interface ClassItem {
  id: string;
  code: string;
  name: string;
  department?: string | null;
  semester?: number | string | null;
  section?: string | null;
  academicYear?: string | null;
  status?: string;
  studentCount?: number;
  subjectCount?: number;
}

export interface SubjectItem {
  id: string;
  code: string;
  name: string;
  classId: string;
  className?: string | null;
  classCode?: string | null;
  teacherId: string;
  teacherName?: string | null;
  semester?: number | null;
  credits?: string | null;
  room?: string | null;
  description?: string | null;
  status?: string;
  sessionCount?: number;
}

export interface UserItem {
  id: string;
  name: string;
  email: string;
  role: "admin" | "teacher" | "student";
  status: string;
  employeeId?: string | null;
  department?: string | null;
  lastLoginAt?: string | null;
  createdAt?: string | null;
  mustChangePassword?: boolean;
}

export interface StudentItem {
  id: string;
  studentId: string;
  studentName: string;
  email: string;
  phone?: string | null;
  gender?: string | null;
  dob?: string | null;
  department?: string | null;
  semester?: string | null;
  section?: string | null;
  classId: string;
  className?: string | null;
  classCode?: string | null;
  guardianName?: string | null;
  guardianPhone?: string | null;
  address?: string | null;
  admissionYear?: string | null;
  status: string;
  hasAccount: boolean;
  hasFace: boolean;
  faceImageCount?: number;
  faceRegisteredAt?: string | null;
}

export interface SessionItem {
  id: string;
  classId: string;
  className?: string | null;
  classCode?: string | null;
  subjectId: string;
  subjectName?: string | null;
  subjectCode?: string | null;
  teacherId: string;
  teacherName?: string | null;
  date: string;
  startTime: string;
  endTime: string;
  topic?: string | null;
  room?: string | null;
  status: "active" | "completed" | "cancelled" | string;
  totalStudents: number;
  presentCount: number;
  absentCount: number;
  attendancePercentage: number;
  completedAt?: string | null;
  cancelReason?: string | null;
}

export interface TimetableItem {
  id: string;
  classId: string;
  className?: string | null;
  classCode?: string | null;
  subjectId: string;
  subjectName?: string | null;
  subjectCode?: string | null;
  teacherId: string;
  teacherName?: string | null;
  day: string;
  startTime: string;
  endTime: string;
  room?: string | null;
}

export interface TeacherDashboard {
  stats: {
    students: number;
    classes: number;
    subjects: number;
    todaySessions: number;
    completedSessions: number;
    overallPercentage: number;
    attended: number;
    conducted: number;
  };
  todaySessions: SessionItem[];
  todayTimetable: TimetableItem[];
  recentSessions: SessionItem[];
  assignedSubjects: SubjectItem[];
  activeSession: SessionItem | null;
  trend: TrendPoint[];
  day: string;
}

export interface MetaResponse {
  role: "admin" | "teacher" | "student";
  classes: ClassItem[];
  subjects: SubjectItem[];
  teachers: UserItem[];
  days: string[];
  threshold: number;
  institutionName: string;
  today: string;
  todayName: string;
}

export interface StudentProfile {
  id: string;
  studentId: string;
  studentName: string;
  email: string;
  phone?: string | null;
  gender?: string | null;
  dob?: string | null;
  department?: string | null;
  semester?: string | null;
  section?: string | null;
  classId: string;
  guardianName?: string | null;
  guardianPhone?: string | null;
  address?: string | null;
  admissionYear?: string | null;
  status: string;
  faceRegisteredAt?: string | null;
  faceImageCount?: number;
}

export interface StudentDashboard {
  student: StudentProfile;
  class: ClassItem;
  summary: AttendanceSummary;
  todayTimetable: TimetableItem[];
  todaySessions: SessionItem[];
  recentRecords: AttendanceRecord[];
  subjects: SubjectItem[];
  day: string;
}

export interface SubjectSummary {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  attended: number;
  conducted: number;
  percentage: number;
  isShortage: boolean;
  requiredConsecutive: number;
}

export interface AttendanceSummary {
  attended: number;
  conducted: number;
  absent: number;
  percentage: number;
  threshold: number;
  isShortage: boolean;
  requiredConsecutive: number;
  canRecover: boolean;
  studentRecordId?: string;
  studentId?: string;
  studentName?: string;
  classId?: string;
  subjects?: SubjectSummary[];
  shortageSubjects?: SubjectSummary[];
}

export interface AttendanceRecord {
  id: string;
  sessionId: string;
  studentRecordId: string;
  rollNo: string;
  studentName: string;
  classId: string;
  subjectId: string;
  teacherId: string;
  date: string;
  startTime: string;
  status: "present" | "absent" | string;
  method?: string | null;
  faceDistance?: number | null;
  markedAt?: string | null;
  note?: string | null;
  className?: string | null;
  classCode?: string | null;
  subjectName?: string | null;
  subjectCode?: string | null;
  teacherName?: string | null;
  topic?: string | null;
  email?: string | null;
  phone?: string | null;
  correction?: {
    reason?: string;
    previousStatus?: string;
    correctedAt?: string;
  } | null;
}

export interface SessionDetail {
  session: SessionItem;
  records: AttendanceRecord[];
  stats: { total: number; present: number; absent: number; percentage: number };
}

export interface ReportRow {
  studentRecordId: string;
  studentId: string;
  studentName: string;
  email?: string | null;
  attended: number;
  conducted: number;
  absent: number;
  percentage: number;
  threshold: number;
  isShortage: boolean;
  requiredConsecutive: number;
  canRecover: boolean;
}

export interface ClassReport {
  classId: string;
  className?: string | null;
  classCode?: string | null;
  subject?: SubjectItem | null;
  threshold: number;
  conducted: number;
  studentCount: number;
  shortageCount: number;
  averagePercentage: number;
  students: ReportRow[];
  shortageStudents: ReportRow[];
  sessions: Array<{
    id: string;
    date: string;
    startTime: string;
    endTime: string;
    subjectId: string | null;
    topic: string | null;
  }>;
}

export interface ShortageRow extends ReportRow {
  classId?: string;
  className?: string;
  classCode?: string;
}

export interface AuditItem {
  id?: string;
  actorName?: string;
  actorRole?: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  reason?: string | null;
  ip?: string | null;
  timestamp: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  meta?: Record<string, unknown> | null;
}

export interface TrendPoint {
  date: string;
  percentage: number;
  present?: number;
  total?: number;
}
