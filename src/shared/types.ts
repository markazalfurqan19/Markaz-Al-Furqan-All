export type MarkazLanguage = 'om' | 'ar' | 'en';

export type UserRole =
  | 'super_admin'
  | 'director'
  | 'registrar'
  | 'muallim'
  | 'examiner'
  | 'accountant'
  | 'sponsorship_officer'
  | 'librarian'
  | 'guardian'
  | 'auditor'
  | 'student'
  | 'support_operator';

export type StudyTrack =
  | 'full_hifz'
  | 'part_time_hifz'
  | 'nazirah_tajweed'
  | 'islamic_studies';

export type StudentStatus =
  | 'active'
  | 'pending'
  | 'suspended'
  | 'withdrawn'
  | 'graduated'
  | 'archived';

export type AttendanceStatus = 'Present' | 'Absent' | 'Late' | 'Excused' | 'Left Early';

export type HifzGrade =
  | 'Mumtaz'
  | 'Jayyid Jiddan'
  | 'Jayyid'
  | 'Maqbul'
  | 'Needs Revision';

export type PaymentMethod = 'cash' | 'bank' | 'mobile' | 'chapa' | 'telebirr' | 'stripe' | 'paypal';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  role: UserRole;
  institutionId: string;
  assignedHalaqahIds: string[];
  linkedStudentIds: string[];
  preferredLanguage: MarkazLanguage;
  active: boolean;
  requestedRole?: UserRole;
  roleRequestStatus?: 'none' | 'pending' | 'approved' | 'rejected';
  roleRequestedAt?: string;
  roleAssignedByAdmin?: boolean;
  tenantId?: string;
  mfaAssuranceLevel?: 'aal1' | 'aal2';
  createdAt: string;
  updatedAt: string;
}

export interface Student {
  id: string;
  code: string;
  fullName: string;
  dob: string;
  age: number;
  gender: 'male' | 'female';
  guardianIds: string[];
  guardianName: string;
  guardianPhone: string;
  address: string;
  track: StudyTrack;
  currentSurah: string;
  juzLevel: number;
  halaqahId: string;
  halaqahGroup: string;
  status: StudentStatus;
  sponsorshipEligible: boolean;
  sponsorId?: string;
  enrollmentDate: string;
  expectedCompletionDate?: string;
  admissionSource: string;
  nationality?: string;
  emergencyContact?: string;
  academicYear?: string;
  externalStudentId?: string;
  branchCode?: string;
  branchCodes?: string[];
  branchNames?: string[];
  sagantaaBarnootaa?: string[];
  program?: string;
  phone?: string;
  levelOrGrade?: string;
  semester?: string;
  renewalDate?: string;
  studyCondition?: string;
  shift?: string;
  monthlyFeeETB?: number;
  city?: string;
  admissionStatus?: 'Pending' | 'Enrolled';
  notes?: string;
  safeguardingNotes?: string;
  medicalNotes?: string;
  enrollmentHistory?: Array<{
    date: string;
    action: 'enrolled' | 'transferred' | 'status_change';
    fromHalaqah?: string;
    toHalaqah?: string;
    note?: string;
    actorUid?: string;
  }>;
  photoUrl?: string;
  institutionId: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Guardian {
  id: string;
  fullName: string;
  verifiedPhone: string;
  email?: string;
  relationship: string;
  linkedStudentIds: string[];
  consentStatus: 'granted' | 'pending' | 'revoked';
  preferredLanguage: MarkazLanguage;
  address: string;
  createdAt: string;
  updatedAt: string;
}

export interface StaffMember {
  id: string;
  staffCode: string;
  fullName: string;
  role: UserRole;
  phone: string;
  email?: string;
  qualification: string;
  employmentStatus: 'active' | 'on_leave' | 'inactive' | 'archived';
  contractType: 'full_time' | 'part_time' | 'volunteer';
  assignedHalaqahIds: string[];
  joinDate: string;
  branchCode?: string;
  branchCodes?: string[];
  mergedStaffCodes?: string;
  jobTitle?: string;
  teachingSubjects?: string;
  levelOrRank?: string;
  assignmentDate?: string;
  attendancePct?: number;
  evaluationScore?: number;
  notes?: string;
  photoUrl?: string;
  active: boolean;
  createdAt: string;
}

export interface TimetableSlot {
  id: string;
  dayOfWeek: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
  startTime: string;
  endTime: string;
  subject: string;
  classroom?: string;
}

export interface Halaqah {
  id: string;
  name: string;
  level: string;
  track: StudyTrack;
  subject?: string;
  academicYear?: string;
  term?: string;
  muallimId: string;
  muallimName: string;
  schedule: string;
  shift: 'morning' | 'afternoon' | 'evening' | 'weekend';
  classroom: string;
  capacity: number;
  timetableSlots?: TimetableSlot[];
  active: boolean;
  createdAt: string;
}

export interface AttendanceRecord {
  id: string;
  recordType: 'student' | 'staff';
  targetId: string;
  targetName: string;
  targetCode: string;
  halaqahId: string;
  date: string;
  session: 'fajr' | 'morning' | 'afternoon' | 'maghrib' | 'full_day';
  status: AttendanceStatus;
  reason?: string;
  originalStatus?: AttendanceStatus;
  correctionReason?: string;
  correctedBy?: string;
  correctedAt?: string;
  isCancelledDay?: boolean;
  qrVerified?: boolean;
  sessionToken?: string;
  externalRecordId?: string;
  branchCode?: string;
  subjectName?: string;
  signInTime?: string;
  signOutTime?: string;
  staffRole?: string;
  recordedBy: string;
  createdAt: string;
}

export interface AttendanceSessionRecord {
  id: string;
  token: string;
  date: string;
  session: 'fajr' | 'morning' | 'afternoon' | 'maghrib' | 'full_day';
  recordType: 'student' | 'staff';
  halaqahId?: string;
  halaqahName?: string;
  active: boolean;
  expiresAt: string;
  createdBy: string;
  createdByName: string;
  createdAt: string;
}

export interface HifzLog {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  halaqahId: string;
  date: string;
  sabaqRange: string;
  sabaqPages: number;
  currentSurah: string;
  sabqiJuz: string;
  manzilJuz: string;
  grade: HifzGrade;
  muallimId: string;
  muallimName: string;
  remarks?: string;
  reviewStatus: 'draft' | 'submitted' | 'reviewed';
  createdAt: string;
}

export interface HifzGoal {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  halaqahId: string;
  date: string;
  targetSurah: string;
  targetAyahFrom: number;
  targetAyahTo: number;
  targetPages: number;
  status: 'active' | 'achieved';
  setBy: string;
  setByName: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ExamRecord {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  halaqahId?: string;
  examDate: string;
  examType: 'hifz_oral' | 'tajweed' | 'revision' | 'written';
  subject?: string;
  academicYear?: string;
  term?: string;
  juzTested: string;
  oralScore?: number;
  tajweedScore?: number;
  writtenScore?: number;
  attendanceState?: 'present' | 'absent' | 'exempt' | 'incomplete';
  totalScore: number;
  maximumScore: number;
  grade: string;
  examinerId: string;
  examinerName: string;
  approvalStatus: 'scheduled' | 'marked' | 'approved' | 'published';
  comments?: string;
  correctionReason?: string;
  correctedBy?: string;
  correctedAt?: string;
  externalExamId?: string;
  branchCode?: string;
  subjectId?: string;
  semester?: string;
  percentage?: number;
  teacherId?: string;
  createdAt: string;
}

export interface BranchDepartment {
  id: string;
  code: string;
  name: string;
  programType: string;
  semesterOrYear: string;
  studentLimit: number;
  teacherLimit: number;
  status: 'active' | 'inactive' | 'archived';
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface SubjectCourse {
  id: string;
  subjectCode: string;
  branchCode: string;
  name: string;
  semester: string;
  hoursPerWeek: number;
  teacherId?: string;
  teacherName?: string;
  assessmentType: string;
  scoreWeightPct: number;
  goal?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface TeacherEvaluation {
  id: string;
  evaluationCode: string;
  branchCode?: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  date: string;
  lessonPrepScore: number;
  teachingMethodScore: number;
  studentTrackingScore: number;
  punctualityScore: number;
  totalScore: number;
  evaluatorName: string;
  improvementAction?: string;
  notes?: string;
  recordedBy: string;
  createdAt: string;
}

export interface FeePlan {
  id: string;
  name: string;
  track: StudyTrack;
  amountETB: number;
  frequency: 'monthly' | 'term' | 'annual' | 'one_time';
  effectiveFrom: string;
  active: boolean;
}

export type FeeCategoryType =
  | 'tuition'
  | 'registration'
  | 'examination'
  | 'books'
  | 'uniform'
  | 'other';

export interface Invoice {
  id: string;
  invoiceNo: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  feePlanId?: string;
  feeType?: FeeCategoryType;
  academicYear?: string;
  term?: string;
  period: string;
  ethiopianMonth?: string;
  ethiopianYear?: number;
  originalAmount?: number;
  waiverAmount?: number;
  waiverReason?: string;
  waivedBy?: string;
  amountDue: number;
  amountPaid: number;
  balance: number;
  status: 'unpaid' | 'partial' | 'paid' | 'waived';
  dueDate: string;
  createdAt: string;
}

export interface Payment {
  id: string;
  receiptNo: string;
  invoiceId?: string;
  studentId: string;
  studentName: string;
  payerName: string;
  amountETB: number;
  method: PaymentMethod;
  bankChannel?: string;
  transactionRef?: string;
  ethiopianMonth?: string;
  ethiopianYear?: number;
  transactionDate: string;
  recordedBy: string;
  reversalStatus: 'active' | 'reversed';
  reversalReason?: string;
  reversedBy?: string;
  reversedAt?: string;
  createdAt: string;
}

export interface Sponsor {
  id: string;
  memberCode?: string;
  fullName: string;
  organization?: string;
  phone: string;
  email?: string;
  commitmentETB: number;
  frequency: 'monthly' | 'quarterly' | 'annual';
  memberTier?: string;
  billingCycle?: string;
  preferredBank?: string;
  city?: string;
  subCityOrKebele?: string;
  approvalStatus?: 'Pending' | 'Approved';
  beneficiaryStudentId?: string;
  beneficiaryStudentName?: string;
  startDate: string;
  monthsPaid: number;
  status: 'active' | 'paused' | 'completed';
  anonymousReporting: boolean;
  createdAt: string;
}

export interface Campaign {
  id: string;
  title: string;
  description: string;
  targetETB: number;
  pledgedETB: number;
  raisedETB: number;
  startDate: string;
  endDate?: string;
  status: 'active' | 'completed' | 'archived';
  createdAt: string;
}

export interface Donor {
  id: string;
  fullName: string;
  isAnonymous: boolean;
  phone?: string;
  email?: string;
  preferredLanguage: MarkazLanguage;
  consentToContact: boolean;
  createdAt: string;
}

export interface Pledge {
  id: string;
  donorId?: string;
  donorName: string;
  donorPhone?: string;
  email?: string;
  memberTier?: string;
  billingCycle?: string;
  preferredBank?: string;
  city?: string;
  subCityOrKebele?: string;
  ethiopianMonth?: string;
  ethiopianYear?: number;
  sourceTrack?: 'buusii_public' | 'portal';
  campaignId: string;
  campaignTitle: string;
  amountETB: number;
  tier: string;
  status: 'pledged' | 'partial' | 'fulfilled' | 'cancelled';
  pledgedAt: string;
}

export interface Donation {
  id: string;
  donorId?: string;
  sponsorId?: string;
  donorName: string;
  isAnonymous: boolean;
  campaignId: string;
  campaignTitle: string;
  pledgeId?: string;
  amountETB: number;
  method: PaymentMethod;
  bankChannel?: string;
  transactionRef?: string;
  ethiopianMonth?: string;
  ethiopianYear?: number;
  receiptNo: string;
  receivedAt: string;
  recordedBy: string;
}

export interface AdmissionApplication {
  id: string;
  referenceNo: string;
  fullName: string;
  dob: string;
  age: number;
  gender: 'male' | 'female';
  phone: string;
  guardianName: string;
  guardianPhone: string;
  address: string;
  city?: string;
  track: StudyTrack;
  branchCodes?: string[];
  branchNames?: string[];
  koodiiDamee?: string;
  sagantaaBarnootaa?: string[];
  preferredHalaqah?: string;
  shift?: string;
  monthlyFeeETB?: number;
  priorHifzJuz: number;
  photoUrl?: string;
  consentAccepted: boolean;
  status: 'submitted' | 'under_review' | 'accepted' | 'waitlisted' | 'rejected' | 'enrolled';
  reviewNotes?: string;
  reviewedBy?: string;
  linkedStudentId?: string;
  submittedAt: string;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  category: string;
  language: MarkazLanguage;
  accessionCode: string;
  totalCopies: number;
  availableCopies: number;
  shelfLocation?: string;
}

export interface BookLoan {
  id: string;
  bookId: string;
  bookTitle: string;
  accessionCode: string;
  borrowerId: string;
  borrowerName: string;
  borrowerType: 'student' | 'staff';
  issuedAt: string;
  dueAt: string;
  returnedAt?: string;
  status: 'borrowed' | 'returned' | 'overdue' | 'lost';
  issuedBy: string;
}

export interface Certificate {
  id: string;
  certificateNo: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  graduationBatch: string;
  track: StudyTrack;
  totalJuzCompleted: number;
  finalGrade: string;
  issuedAt: string;
  verificationToken: string;
  status: 'active' | 'revoked';
  revocationReason?: string;
  approvedBy: string;
}

export interface PublicCertificateSummary {
  certificateNo: string;
  documentType?: 'certificate' | 'transcript';
  studentInitials: string;
  track: StudyTrack;
  graduationBatch: string;
  totalJuzCompleted: number;
  issuedAt: string;
  status: 'active' | 'revoked';
  scoreSummary?: string;
}

export type ArchivedReportType = 'certificate' | 'transcript' | 'dashboard_snapshot';

export interface ArchivedReportSnapshot {
  certificateNo?: string;
  finalGrade?: string;
  graduationBatch?: string;
  totalJuzCompleted?: number;
  track?: StudyTrack;
  approvedBy?: string;
  dashboardSummary?: {
    totalStudents: number;
    activeStudents: number;
    graduates: number;
    activeHalaqahs: number;
    totalHalaqahs: number;
    seatCapacity: number;
    attendanceTodayRate: number;
    presentTodayCount: number;
    todayAttTotal: number;
    totalHifzLogs: number;
    tuitionCollectedETB: number;
    totalDonatedETB: number;
    activeSponsors: number;
    avgExamScore: number;
    academicYear: string;
    trackBreakdown: Array<{ track: string; count: number }>;
  };
  transcriptSummary?: {
    juzCompleted: number;
    juzCompletionPct: number;
    totalHifzSessions: number;
    totalSabaqPages: number;
    mumtazCount: number;
    examCount: number;
    averageExamScore: number;
    overallGrade: string;
    presentDays: number;
    absentDays: number;
    lateDays: number;
    excusedDays: number;
    attendanceRate: number;
    examRows: Array<{
      date: string;
      examType: string;
      juzTested: string;
      score: number;
      maxScore: number;
      grade: string;
      status: string;
    }>;
    recentHifzRows: Array<{
      date: string;
      surah: string;
      sabaqRange: string;
      pages: number;
      sabqiJuz: string;
      manzilJuz: string;
      grade: string;
    }>;
  };
}

export interface ArchivedReport {
  id: string;
  archiveCode: string;
  reportType: ArchivedReportType;
  title: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  halaqahId?: string;
  halaqahGroup?: string;
  verificationToken: string;
  verificationUrl: string;
  issuedAt: string;
  generatedAt: string;
  generatedByUid: string;
  generatedByName: string;
  generatedByRole: string;
  status: 'active' | 'revoked';
  fileName: string;
  summaryData?: ArchivedReportSnapshot;
  pdfDataUrl?: string;
}

export interface NotificationRecord {
  id: string;
  recipientUid?: string;
  recipientRole: string;
  title: string;
  message: string;
  channel: 'in_app' | 'sms' | 'email' | 'whatsapp';
  language: MarkazLanguage;
  deliveryStatus: 'queued' | 'sent' | 'failed';
  consentVerified: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  entity: string;
  entityId: string;
  summary: string;
  reason?: string;
  timestamp: string;
}

export interface InstitutionSettings {
  institutionNameOm: string;
  institutionNameAr: string;
  institutionNameEn: string;
  location: string;
  contactPhone?: string;
  contactEmail?: string;
  contactHandle?: string;
  directorName?: string;
  supervisorName?: string;
  mottoOm?: string;
  mottoEn?: string;
  defaultLanguage: MarkazLanguage;
  hijriDisplayEnabled: boolean;
  activeAcademicYear: string;
  activeTerm?: string;
  cancelledDates?: string[];
  dashboardNotice?: string;
  gradingScale: {
    mumtazMin: number;
    jayyidJiddanMin: number;
    jayyidMin: number;
    maqbulMin: number;
  };
  updatedAt?: string;
  updatedBy?: string;
}

export type GradingScaleConfig = InstitutionSettings['gradingScale'];

export type AssetCategory =
  | 'furniture'
  | 'electronics'
  | 'mushaf_books'
  | 'audio_visual'
  | 'facility'
  | 'stationery'
  | 'other';

export type AssetCondition = 'new' | 'good' | 'fair' | 'needs_repair' | 'damaged';

export type AssetStatus = 'in_use' | 'available' | 'maintenance' | 'retired';

export interface AssetItem {
  id: string;
  assetCode: string;
  name: string;
  category: AssetCategory;
  branchOrLocation: string;
  custodianName: string;
  serialNumber?: string;
  quantity: number;
  unitValueETB: number;
  totalValueETB: number;
  condition: AssetCondition;
  status: AssetStatus;
  acquiredDate: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PortalAnnouncement {
  id: string;
  title: string;
  body: string;
  pinned?: boolean;
  publishedAt: string;
}

export interface PortalSocialLink {
  id: string;
  platform: 'phone' | 'telegram' | 'whatsapp' | 'tiktok' | 'youtube' | 'website' | 'other';
  label: string;
  handleOrNumber: string;
  url: string;
}

export interface PortalProgram {
  id: string;
  numberLabel: string;
  title: string;
  subItems?: string[];
  description?: string;
}

export interface PortalBranch {
  id: string;
  code: string;
  name: string;
  deliveryMode: string;
  locationNote?: string;
}

export interface PortalTeacherSchedule {
  id: string;
  group: 'academy' | 'halaqah';
  numberLabel: string;
  teacherName: string;
  subjectAndSchedule: string;
}

export interface GeneralProfileData {
  headlineOm: string;
  headlineAr: string;
  headlineEn: string;
  overviewMessage: string;
  deliveryModes: string[];
  programs: PortalProgram[];
  branches: PortalBranch[];
  teachers: PortalTeacherSchedule[];
  announcements: PortalAnnouncement[];
  socialLinks: PortalSocialLink[];
  primaryContactPhone: string;
  primaryHandle: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface PortalPhoto {
  id: string;
  title: string;
  caption?: string;
  category?: string;
  photoUrl: string;
  uploadedBy: string;
  uploadedAt: string;
}

export type CourseMaterialType = 'ppt' | 'word' | 'pdf' | 'book';

export interface CourseMaterial {
  id: string;
  title: string;
  courseName: string;
  programCategory: string;
  teacherName: string;
  deliveryMode: string;
  materialType: CourseMaterialType;
  fileName: string;
  fileUrl?: string;
  fileDataUrl?: string;
  fileSizeLabel?: string;
  description?: string;
  uploadedBy: string;
  uploadedByName: string;
  createdAt: string;
}

export type StudentDocumentType = 'certificate' | 'transcript' | 'id_card' | 'other';

export interface StudentDocument {
  id: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  documentType: StudentDocumentType;
  title: string;
  imageDataUrl: string;
  notes?: string;
  uploadedBy: string;
  uploadedAt: string;
}

export type NavSectionId =
  | 'dashboard'
  | 'management_hub'
  | 'academics'
  | 'examinations'
  | 'finance_care'
  | 'settings_audit'
  | 'guardian_portal';

export type LegacyNavSectionId =
  | NavSectionId
  | 'campus_ops'
  | 'reports_comm'
  | 'students'
  | 'halaqahs'
  | 'hifz'
  | 'attendance'
  | 'exams'
  | 'staff'
  | 'finance'
  | 'sponsorship'
  | 'donations'
  | 'admissions'
  | 'library'
  | 'assets'
  | 'certificates'
  | 'archived_reports'
  | 'notifications'
  | 'reports_ai'
  | 'workspace'
  | 'public_portal';

export const ROLE_NAV_ACCESS: Record<UserRole, NavSectionId[]> = {
  super_admin: [
    'dashboard',
    'management_hub',
    'academics',
    'examinations',
    'finance_care',
    'settings_audit',
  ],
  director: [
    'dashboard',
    'management_hub',
    'academics',
    'examinations',
    'finance_care',
    'settings_audit',
  ],
  registrar: ['dashboard', 'management_hub', 'academics', 'examinations'],
  muallim: ['dashboard', 'management_hub', 'academics', 'examinations'],
  examiner: ['dashboard', 'management_hub', 'academics', 'examinations'],
  accountant: ['dashboard', 'management_hub', 'finance_care'],
  sponsorship_officer: ['dashboard', 'management_hub', 'finance_care'],
  librarian: ['dashboard', 'management_hub'],
  guardian: ['guardian_portal', 'management_hub', 'examinations'],
  auditor: [
    'dashboard',
    'management_hub',
    'academics',
    'examinations',
    'finance_care',
    'settings_audit',
  ],
  student: ['examinations', 'management_hub'],
  support_operator: ['dashboard', 'management_hub', 'examinations', 'settings_audit'],
};

export function resolveNavTarget(
  target: LegacyNavSectionId,
  role?: UserRole
): {
  hub: NavSectionId;
  subTab?: string;
} {
  const allowed = role ? ROLE_NAV_ACCESS[role] : undefined;
  const hasHub = (hub: NavSectionId) => !allowed || allowed.includes(hub);

  switch (target) {
    case 'students':
    case 'halaqahs':
    case 'hifz':
    case 'attendance':
    case 'staff':
      return hasHub('academics')
        ? { hub: 'academics', subTab: target }
        : { hub: 'management_hub', subTab: target };
    case 'exams':
      return hasHub('examinations')
        ? { hub: 'examinations', subTab: 'assessments' }
        : { hub: 'management_hub', subTab: 'exams' };
    case 'certificates':
      return hasHub('examinations')
        ? { hub: 'examinations', subTab: 'certificates' }
        : { hub: 'management_hub', subTab: 'certificates' };
    case 'finance':
    case 'sponsorship':
    case 'donations':
      return hasHub('finance_care')
        ? { hub: 'finance_care', subTab: target }
        : { hub: 'management_hub', subTab: target };
    case 'campus_ops':
      return {
        hub: 'management_hub',
        subTab:
          role === 'librarian'
            ? 'library'
            : role === 'accountant'
              ? 'assets'
              : 'admissions',
      };
    case 'reports_comm':
      return {
        hub: 'management_hub',
        subTab:
          role === 'guardian' || role === 'student' || role === 'muallim' || role === 'librarian'
            ? 'public_portal'
            : 'reports_ai',
      };
    case 'admissions':
    case 'library':
    case 'assets':
    case 'archived_reports':
    case 'reports_ai':
    case 'public_portal':
    case 'notifications':
    case 'workspace':
      return { hub: 'management_hub', subTab: target };
    case 'settings_audit':
      return hasHub('settings_audit')
        ? { hub: 'settings_audit' }
        : { hub: 'management_hub', subTab: 'settings_audit' };
    default:
      return { hub: target };
  }
}

/* ============================================================================
 * FULL EXAMINATION SYSTEM DOMAIN TYPES (Node v22 Strip-Only Safe)
 * ========================================================================== */

export type ExamStatus = 'draft' | 'scheduled' | 'open' | 'closed' | 'marked' | 'released';

export type QuestionType =
  | 'mcq'
  | 'true_false'
  | 'multi_select'
  | 'numeric'
  | 'short'
  | 'long'
  | 'oral'
  | 'file';

export type QuestionStatus = 'draft' | 'approved' | 'retired';

export type DifficultyLevel = 'foundation' | 'intermediate' | 'advanced';

export type AttemptMode = 'online' | 'offline';

export type AttemptStatus = 'in_progress' | 'submitted' | 'synced' | 'marked' | 'needs_review';

export type RubricProficiencyLevel =
  | 'independent'
  | 'with_prompt'
  | 'inconsistent'
  | 'not_demonstrated';

export interface QuestionBank {
  id: string;
  titleEn: string;
  titleOm: string;
  titleAr?: string;
  subject: string;
  track: StudyTrack;
  defaultLanguage: MarkazLanguage;
  description?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionChoice {
  id: string;
  textEn: string;
  textOm: string;
  textAr?: string;
}

/** Client-safe Question definition — strictly excludes answer keys and marker notes */
export interface ExamQuestion {
  id: string;
  bankId: string;
  type: QuestionType;
  version: number;
  status: QuestionStatus;
  difficulty: DifficultyLevel;
  promptEn: string;
  promptOm: string;
  promptAr?: string;
  options?: QuestionChoice[];
  maxMarks: number;
  rubricCriteriaIds?: string[];
  tags: string[];
  guidanceStudentEn?: string;
  guidanceStudentOm?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/** Private Answer Key & Marking Guidance — NEVER sent to student or guardian clients */
export interface ExamQuestionKey {
  id: string;
  questionId: string;
  correctOptionId?: string;
  correctOptionIds?: string[];
  numericTarget?: number;
  numericTolerance?: number;
  sampleExpectedAnswerEn?: string;
  sampleExpectedAnswerOm?: string;
  markerGuidanceEn?: string;
  markerGuidanceOm?: string;
  explanationEn?: string;
  explanationOm?: string;
  updatedBy: string;
  updatedAt: string;
}

export interface ExamBlueprintQuestionRef {
  questionId: string;
  order: number;
  maxMarks: number;
}

export interface ExamBlueprint {
  id: string;
  titleEn: string;
  titleOm: string;
  titleAr?: string;
  subject: string;
  track: StudyTrack;
  academicYear: string;
  term: string;
  halaqahId?: string;
  juzScope?: string;
  status: ExamStatus;
  version: number;
  timeLimitMinutes: number;
  offlineEnabled: boolean;
  randomizeOrder: boolean;
  antiCheatingEnabled?: boolean;
  showInstantExplanationAfterSubmit: boolean;
  rubricId?: string;
  questionRefs: ExamBlueprintQuestionRef[];
  totalMarks: number;
  startAt?: string;
  endAt?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  releasedAt?: string;
  releasedBy?: string;
  shareToken?: string;
  shareEnabled?: boolean;
  shareGeneratedAt?: string;
  shareGeneratedBy?: string;
}

export interface ExamProjectionQuestion {
  id: string;
  type: QuestionType;
  order: number;
  difficulty: DifficultyLevel;
  promptEn: string;
  promptOm: string;
  promptAr?: string;
  options?: QuestionChoice[];
  maxMarks: number;
  guidanceStudentEn?: string;
  guidanceStudentOm?: string;
}

export interface RubricCriterion {
  id: string;
  category: 'hifzi' | 'tajwiid';
  titleEn: string;
  titleOm: string;
  titleAr?: string;
  maxMarks: number;
  majorErrorPenalty: number;
  minorErrorPenalty: number;
  descriptors: Record<RubricProficiencyLevel, { en: string; om: string }>;
}

export interface ExamRubric {
  id: string;
  nameEn: string;
  nameOm: string;
  track: StudyTrack;
  criteria: RubricCriterion[];
  requireSecondReviewThreshold?: number;
  createdBy: string;
  updatedAt: string;
}

export interface ExamProjection {
  id: string;
  examId: string;
  examVersion: number;
  titleEn: string;
  titleOm: string;
  titleAr?: string;
  subject: string;
  academicYear: string;
  term: string;
  timeLimitMinutes: number;
  offlineEnabled: boolean;
  randomizeOrder: boolean;
  antiCheatingEnabled?: boolean;
  status: ExamStatus;
  totalMarks: number;
  questions: ExamProjectionQuestion[];
  rubricSnapshot?: ExamRubric | null;
  publishedAt: string;
  shareToken?: string;
  shareEnabled?: boolean;
  shareGeneratedAt?: string;
}

export interface AnswerEvent {
  eventId: string;
  seq: number;
  timestamp: string;
  questionId: string;
  response: string | string[] | number | null;
  prevHash: string;
  hash: string;
}

export interface ObjectiveQuestionEvaluation {
  questionId: string;
  type: QuestionType;
  earnedMarks: number;
  maxMarks: number;
  status: 'auto_marked' | 'manual_pending';
  explanation?: string;
}

export interface DeterministicGradingResult {
  rawMarks: number;
  maximumMarks: number;
  percentage: number;
  gradeBand: string;
  manualPending: boolean;
  flags: string[];
  engineVersion: string;
  evaluations: ObjectiveQuestionEvaluation[];
}

export interface RubricCriterionScore {
  criterionId: string;
  level: RubricProficiencyLevel;
  marksAwarded: number;
  majorErrors: number;
  minorErrors: number;
  evidenceNote: string;
}

export interface RecitationRubricAssessment {
  rubricId: string;
  criterionScores: RubricCriterionScore[];
  totalRubricMarks: number;
  maxRubricMarks: number;
  overallMajorErrors: number;
  overallMinorErrors: number;
  teacherConfidence: 'high' | 'moderate' | 'needs_followup';
  examinerUid: string;
  examinerName: string;
  signedOffAt: string;
  secondReviewerUid?: string;
  secondReviewerName?: string;
  secondReviewStatus?: 'not_required' | 'pending' | 'confirmed' | 'flagged';
  secondReviewNotes?: string;
}

export interface ExamShareToken {
  id: string;
  token: string;
  examId: string;
  examVersion: number;
  examTitle: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  expiresAt: string;
  used: boolean;
  usedAt?: string;
  usedByUid?: string;
  revoked: boolean;
  createdBy: string;
  createdAt: string;
}

export type FocusViolationType = 'fullscreen_exit' | 'tab_hidden' | 'window_blur' | 'copy_attempt';

export interface FocusViolationLog {
  timestamp: string;
  type: FocusViolationType;
  detail: string;
}

export interface ExamAttempt {
  id: string;
  examId: string;
  examVersion: number;
  examTitle: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  studentFullName?: string;
  studentIdNumber?: string;
  flaggedQuestionIds?: string[];
  focusEventsCount?: number;
  focusViolationLogs?: FocusViolationLog[];
  actorUid: string;
  mode: AttemptMode;
  status: AttemptStatus;
  answers: Record<string, string | string[] | number>;
  manualQuestionMarks?: Record<string, number>;
  manualQuestionFeedback?: Record<string, string>;
  rubricAssessment?: RecitationRubricAssessment;
  gradingResult?: DeterministicGradingResult;
  autoMarks: number;
  manualMarks: number;
  totalMarks: number;
  maximumMarks: number;
  percentage: number;
  gradeBand: string;
  idempotencyKey: string;
  receiptCode?: string;
  offlinePackageId?: string;
  eventChainHeadHash?: string;
  eventCount?: number;
  answerEvents?: AnswerEvent[];
  integrityFlags: string[];
  needsReviewReason?: string;
  startedAt: string;
  submittedAt?: string;
  syncedAt?: string;
  markedAt?: string;
  markedBy?: string;
  releasedToLearner?: boolean;
  updatedAt: string;
}

export interface ExamMarkRevision {
  id: string;
  attemptId: string;
  examId: string;
  studentId: string;
  studentCode: string;
  previousTotalMarks: number;
  newTotalMarks: number;
  reason: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  timestamp: string;
}

export interface ReleasedExamReport {
  id: string;
  examId: string;
  examVersion: number;
  examTitle: string;
  attemptId: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  studentUid?: string;
  academicYear: string;
  term: string;
  autoMarks: number;
  manualMarks: number;
  totalMarks: number;
  maximumMarks: number;
  percentage: number;
  gradeBand: string;
  rubricSummary?: string;
  verificationCode: string;
  snapshotHash: string;
  released: boolean;
  releasedAt: string;
  releasedBy: string;
  releasedByName: string;
}

export interface ExamExportJob {
  id: string;
  examId?: string;
  scope: 'exam_summary' | 'class_cohort' | 'student_transcript';
  format: 'pdf' | 'xlsx';
  filtersSummary: string;
  rowCount: number;
  verificationCode?: string;
  requestedByUid: string;
  requestedByName: string;
  requestedByRole: string;
  status: 'completed' | 'failed';
  createdAt: string;
}

export interface AiRubricSuggestion {
  criterionId: string;
  level: '0' | '1' | '2' | '3' | '4';
  evidence: string;
  confidence: number;
  needsTeacherReview: boolean;
  modelVersion: string;
  promptVersion: string;
  schemaVersion: string;
  responseHash: string;
}

/* ============================================================================
 * ILMCORE CLOUD MULTI-TENANT SAAS, ENGAGEMENT, WEBHOOKS & PRIVACY TYPES
 * ========================================================================== */

export type TenantCurrencyCode = 'ETB' | 'USD' | 'GBP' | 'SAR' | 'AED';
export type TenantCalendarEngine = 'Ethiopian + Hijri' | 'Gregorian + Hijri';

export interface TenantRecord {
  id: string;
  tenantId: string;
  slug: string;
  name: string;
  nameOm?: string;
  nameAr?: string;
  deliveryMode?: 'In person' | 'Online';
  idPrefix: string;
  currency: TenantCurrencyCode;
  calendarEngine: TenantCalendarEngine;
  primaryColor: string;
  paymentGateways: string[];
  location?: string;
  contactPhone?: string;
  contactEmail?: string;
  isPrimaryRootTenant?: boolean;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AbsenceExcusalNote {
  id: string;
  tenantId: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  guardianUid: string;
  guardianName: string;
  absenceDate: string;
  session: 'fajr' | 'morning' | 'afternoon' | 'maghrib' | 'full_day';
  reasonCategory: 'illness' | 'family_travel' | 'medical_appointment' | 'other';
  reasonDetail: string;
  status: 'submitted' | 'approved' | 'declined';
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface ParentConferenceBooking {
  id: string;
  tenantId: string;
  studentId: string;
  studentName: string;
  guardianUid: string;
  guardianName: string;
  muallimId: string;
  muallimName: string;
  slotDate: string;
  slotTime: string;
  mode: 'in_person' | 'video_call' | 'phone';
  topic: string;
  status: 'booked' | 'completed' | 'cancelled';
  createdAt: string;
}

export interface GuardianTeacherMessage {
  id: string;
  tenantId: string;
  studentId: string;
  studentName: string;
  senderUid: string;
  senderName: string;
  senderRole: UserRole;
  recipientUid?: string;
  recipientName?: string;
  body: string;
  channel: 'in_app' | 'whatsapp' | 'sms' | 'email';
  createdAt: string;
}

export type WebhookEventType = 'student.enrolled' | 'payment.completed' | 'exam.released';

export interface WebhookEndpointConfig {
  id: string;
  tenantId: string;
  label: string;
  url: string;
  events: WebhookEventType[];
  active: boolean;
  lastTriggeredAt?: string;
  lastStatusCode?: number;
  createdBy: string;
  createdAt: string;
}

export interface GdprPrivacyActionLog {
  id: string;
  tenantId: string;
  studentId: string;
  studentCode: string;
  actionType: 'gdpr_export_json' | 'gdpr_right_to_be_forgotten';
  actorUid: string;
  actorEmail: string;
  reason?: string;
  createdAt: string;
}

export interface EarlyWarningPrediction {
  studentId: string;
  studentCode: string;
  studentName: string;
  halaqahGroup: string;
  riskLevel: 'high' | 'moderate';
  riskScore: number;
  attendanceRate: number;
  absenceCount: number;
  revisionFlagsCount: number;
  reasons: string[];
  recommendedAction: string;
}

export interface AiGeneratedExamQuestionItem {
  question_primary: string;
  question_arabic: string;
  marks: number;
  question_type?: QuestionType;
}


