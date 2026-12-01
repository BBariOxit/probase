export type Role = 'ADMIN' | 'LECTURER' | 'STUDENT' | 'GVCN';

export interface SessionUser {
  id: number;
  email: string;
  role: Role;
  mustChangePassword: boolean;

  fullName: string | null;
  avatarUrl: string | null;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface LoginResponse extends TokenPair {
  user: SessionUser;
}

export interface ChangePasswordResponse extends TokenPair {
  message: string;
}

export interface MeResponse {
  id: number;
  email: string;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  avatarUrl: string | null;
  studentProfile: {
    fullName: string;
    studentCode: string;
    class?: string;
    cohort?: string;
    major?: { id: number; name: string; code: string } | null;
  } | null;
  lecturerProfile: {
    fullName: string;
    lecturerCode: string;
    academicTitle?: string | null;
    isHeadOfDepartment?: boolean;
    isAcademicAssistant?: boolean;
    isHomeroomTeacher?: boolean;
    major?: { id: number; name: string; code: string } | null;
  } | null;
}

export function displayName(me: MeResponse): string {
  return (
    me.studentProfile?.fullName ?? me.lecturerProfile?.fullName ?? me.email
  );
}

export type RoundPhase =
  'PREP' | 'OPEN' | 'RECONCILING' | 'EXTENDED' | 'FINALIZED';

export interface Semester {
  id: number;
  name: string;
  code: string;
  startDate: string;
  endDate: string;
  gradeSubmissionDeadline: string | null;
  isActive: boolean;
}

export interface RegistrationRound {
  id: number;
  semesterId: number;
  projectTypeId: number;
  phase: RoundPhase;
  registrationStart: string;
  registrationEnd: string;
  allocationMode: 'FIRST_COME' | 'PREFERENCE_ROUND';
  finalisedAt: string | null;
  targetCohort?: string | null;
  officialStartDate?: string | null;
  officialEndDate?: string | null;
  maxStudentsPerTopic?: number;
  minTopicsPerLecturer?: number | null;
  semester: { id: number; name: string; code: string };
  projectType: ProjectType;
  cohorts: string[];
}

export interface TopicRound {
  id: number;
  phase: RoundPhase;
  registrationStart: string;
  registrationEnd: string;
  projectType?: ProjectType;
}

export interface ProjectType {
  id: number;
  name: string;
  code: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type RegistrationGroupStatus =
  'FORMING' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';

export interface ActiveGroup {
  id: number;
  status: RegistrationGroupStatus;
  occupiedSeats: number;
  openForJoin: boolean;

  holdActive: boolean;
}

export type TopicStatus =
  | 'DRAFT'
  | 'PENDING'
  | 'PENDING_DEPARTMENT'
  | 'APPROVED_OPEN'
  | 'APPROVED'
  | 'OPEN'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'REJECTED';

export interface TopicAvailability {
  occupiedSeats: number;
  isFull: boolean;

  canRegister: boolean;

  canJoin: boolean;

  eligibleForMe: boolean | null;

  alreadyInAGroup: boolean | null;

  fromProposal: boolean;

  proposedByMe: boolean | null;

  isMyGroup: boolean | null;
}

export type NotificationType =
  | 'PROPOSAL_SUBMITTED'
  | 'PROPOSAL_REVISION_REQUESTED'
  | 'PROPOSAL_RESUBMITTED'
  | 'PROPOSAL_COMMENTED'
  | 'PROPOSAL_UPDATED'
  | 'PROPOSAL_ACCEPTED'
  | 'PROPOSAL_REJECTED'
  | 'GROUP_MEMBER_JOINED'
  | 'GROUP_MEMBER_REMOVED'
  | 'GROUP_DISBANDED'
  | 'ROUND_EXTENDED'
  | 'GROUP_MEMBER_ASSIGNED'
  | 'TOPIC_STUDENT_ASSIGNED'
  | 'ROUND_FINALIZED'
  | 'SUBMISSION_FEEDBACK'
  | 'REGISTRATION_CLOSING_SOON'
  | 'SUBMISSION_DUE_SOON'
  | 'GRADE_PUBLISHED'
  | 'DEADLINE_REMINDER'
  | 'OUTLINE_SUBMITTED'
  | 'OUTLINE_REVISION_REQUESTED'
  | 'OUTLINE_APPROVED'
  | 'STUDENT_ELIGIBILITY_CONFIRMED'
  | 'PROGRESS_LOG_SUBMITTED'
  | 'PROGRESS_LOG_FEEDBACK'
  | 'PROGRESS_REPORT_SUBMITTED'
  | 'PROGRESS_REPORT_GRADED'
  | 'REVIEWER_ASSIGNED';

export interface AppNotification {
  id: number;
  type: NotificationType;
  title: string;
  content: string;

  targetId: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationPage {
  items: AppNotification[];
  total: number;

  unreadCount: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface TopicListItem extends TopicAvailability {
  id: number;
  title: string;
  titleVi?: string | null;
  titleEn?: string | null;
  maxStudents: number;
  status: TopicStatus;
  majorId?: number | null;
  major?: { id: number; name: string; code: string } | null;
  categoryId?: number | null;
  category?: { id: number; name: string; code: string } | null;
  departmentFeedback?: string | null;
  departmentReviewer?: {
    id: number;
    fullName: string;
    academicTitle: string | null;
  } | null;
  createdAt: string;
  semester: { id: number; name: string; code: string };
  round: TopicRound;
  projectType: { id: number; name: string; code: string };
  lecturer: { id: number; fullName: string; academicTitle: string | null };
  activeGroup: ActiveGroup | null;
}

export interface TopicDetail extends TopicAvailability {
  id: number;
  title: string;
  titleVi?: string | null;
  titleEn?: string | null;
  description: string;
  expectedOutcomes: string;
  objectives?: string | null;
  techStack?: string | null;
  maxStudents: number;
  status: TopicStatus;
  majorId?: number | null;
  major?: { id: number; name: string; code: string } | null;
  categoryId?: number | null;
  category?: { id: number; name: string; code: string } | null;
  departmentFeedback?: string | null;
  departmentReviewer?: {
    id: number;
    fullName: string;
    academicTitle: string | null;
  } | null;
  createdAt: string;
  updatedAt: string;
  semesterId: number;
  projectTypeId: number;
  semester: { id: number; name: string; code: string };

  round: TopicRound;
  projectType: { id: number; name: string; code: string };
  lecturer: {
    id: number;
    fullName: string;
    lecturerCode: string;
    academicTitle: string | null;
  };
  activeGroup: ActiveGroup | null;
  roundPhase: RoundPhase;

  isRegistrationOpen: boolean;
  attachments?: ProposalAttachment[];
  sourceProposal?: {
    studentId?: number;
    attachments?: ProposalAttachment[];
  } | null;
}

export interface DepartmentReviewInput {
  action: 'APPROVE' | 'REQUEST_REVISION' | 'REJECT';
  feedback?: string;
}

export interface SimilarityMatch {
  matchedTopicId: number;
  matchedTitle: string;
  matchedLecturerName: string;
  matchedSemesterName: string;
  similarityScore: number;
  matchedFields: {
    titleSimilarity: number;
    contentSimilarity: number;
    overlappingKeywords: string[];
  };
}

export type GroupJoinSource = 'SELF' | 'LINK' | 'ASSIGNED';

export interface BulkOpenResult {
  updated: number;
}

export interface GroupMember {
  id: number;
  joinSource: GroupJoinSource;
  joinedAt: string | null;
  isLeader: boolean;
  student: {
    id: number;
    studentCode: string;
    fullName: string;
    class: string | null;
    cohort: string | null;
    major: { id: number; name: string; code: string } | null;
    email: string;
    avatarUrl: string | null;
  };
}

export interface RegistrationGroup {
  id: number;
  topicId: number;
  semesterId: number;
  leaderId: number;
  name: string | null;
  status: RegistrationGroupStatus;
  openForJoin: boolean;
  declaredSize: number | null;
  holdUntil: string | null;
  createdAt: string;
  topic: {
    id: number;
    title: string;
    maxStudents: number;
    lecturerId: number;
    lecturer: { id: number; fullName: string; academicTitle: string | null };
    projectType: { id: number; name: string; code: string };
  };

  requirements: SubmissionRequirement[];
  members: GroupMember[];
  occupiedSeats: number;

  heldSeats: number;
  seatsOpenToAnyone: number;
  isFull: boolean;
  holdActive: boolean;
  isLeader: boolean;

  joinCode: string | null;
  inviteAction?: 'ADDED' | 'INVITED';
  inviteMessage?: string;
}

export interface NotifySupervisedGroupsInput {
  groupIds: number[];
  title: string;
  content: string;
  sendNotification: boolean;
  sendEmail: boolean;
}

export interface NotifySupervisedGroupsResult {
  groupCount: number;
  recipientCount: number;
  notificationsSent: number;
  emailsSent: number;
  emailsFailed: number;
}

export interface GroupInvitation {
  id: number;
  groupId: number;
  topicTitle: string;
  leaderName: string;
  createdAt: string;
  capacity: number;
  occupied: number;
  isFull: boolean;
}

export interface JoinPreview {
  group: {
    id: number;
    name: string | null;
    occupiedSeats: number;
    capacity: number;
    isFull: boolean;
    members: { fullName: string; isLeader: boolean }[];
  };
  topic: {
    id: number;
    title: string;
    projectType: { id: number; name: string; code: string };
    lecturer: { id: number; fullName: string; academicTitle: string | null };
  };
  alreadyMember: boolean;
  canJoin: boolean;

  blockedReason: string | null;
}

export interface MyProfile {
  id: number;
  email: string;
  role: Role;
  avatarUrl: string | null;
  mustChangePassword: boolean;
  createdAt: string;
  fullName: string | null;
  student: {
    studentCode: string;
    fullName: string;
    class: string | null;
    cohort: string | null;
    phone: string | null;
    bio: string | null;
    major: { id: number; name: string; code: string } | null;
  } | null;
  lecturer: {
    id: number;
    lecturerCode: string;
    fullName: string;
    academicTitle: string | null;
    phone: string | null;
    bio: string | null;
    researchInterests: string | null;
    isHeadOfDepartment?: boolean;
    isAcademicAssistant?: boolean;
    isHomeroomTeacher?: boolean;
    major?: { id: number; name: string; code: string } | null;
    mentoring: MentoringLoad;
  } | null;
}

export interface MentoringLoad {
  groups: number;
  reserved: number;

  quota: number | null;
  atQuota: boolean;
}

export interface UpdateMyProfileInput {
  phone?: string | null;
  bio?: string | null;

  academicTitle?: string | null;
  researchInterests?: string | null;
}

export interface LecturerTopicStats {
  currentCount: number;
  openCount: number;
  pastCount: number;
}

export interface PublicLecturer extends LecturerDirectoryEntry {
  bio: string | null;
  email: string | null;
  phone: string | null;
}

export interface LecturerDirectoryEntry {
  id: number;
  lecturerCode?: string | null;
  fullName: string;
  academicTitle: string | null;
  researchInterests: string | null;
  major?: { id: number; name: string; code: string } | null;
  isHeadOfDepartment?: boolean;
  isHomeroomTeacher?: boolean;
  avatarUrl: string | null;
  mentoring: MentoringLoad;
  topicStats?: LecturerTopicStats;
}

export interface AllocationDesk {
  round: {
    id: number;
    phase: RoundPhase;
    semester: { id: number; name: string; code: string };
    projectType: ProjectType;

    cohorts: string[];
  };

  canPlace: boolean;

  blockedReason: string | null;
  summary: {
    unplacedCount: number;
    openSeats: number;

    shortfall: number;

    unopenedTopics: number;
    unopenedSeats: number;
  };
  students: UnplacedStudent[];
  topics: AllocationTopic[];
  placements: Placement[];
}

export interface UnplacedStudent {
  id: number;
  studentCode: string;
  fullName: string;
  class: string | null;
  cohort: string | null;
  major: { id: number; name: string; code: string } | null;
  userId: number;
  email: string;
  avatarUrl: string | null;
}

export interface AllocationTopicMember {
  id: number;
  studentCode: string;
  fullName: string;
  class: string | null;
  major: { id: number; name: string; code: string } | null;
}

export interface AllocationTopic {
  id: number;
  title: string;
  maxStudents: number;
  status: TopicStatus;
  major: { id: number; name: string; code: string } | null;
  lecturer: { id: number; fullName: string; academicTitle: string | null };
  occupiedSeats: number;
  freeSeats: number;

  group: { id: number; name: string | null } | null;
  existingMembers: AllocationTopicMember[];
}

export interface Placement {
  student: {
    id: number;
    studentCode: string;
    fullName: string;
    class: string | null;
    major: { id: number; name: string; code: string } | null;
  };
  groupId: number;
  topicId: number;
  topicTitle: string;
  topicMajor: { id: number; name: string; code: string } | null;
  assignedAt: string | null;
}

export type AutoAllocateStrategy = 'FILL_EXISTING' | 'BALANCE_LECTURER';

export type AutoMatchType = 'SAME_MAJOR' | 'FLEXIBLE' | 'CROSS_MAJOR';

export interface AutoAllocationMatch {
  student: UnplacedStudent;
  topic: AllocationTopic;
  matchType: AutoMatchType;
  reason: string;
}

export interface AutoAllocationUnmatched {
  student: UnplacedStudent;
  reasonCode: 'NO_OPEN_SEATS' | 'NO_COMPATIBLE_MAJOR';
  reason: string;
}

export interface AutoAllocationPreview {
  canPlace: boolean;
  blockedReason: string | null;
  strategy: AutoAllocateStrategy;
  allowCrossMajor: boolean;
  matched: AutoAllocationMatch[];
  unmatched: AutoAllocationUnmatched[];
  summary: {
    matchedCount: number;
    unmatchedCount: number;
    crossMajorCount: number;
    unopenedTopics: number;
    unopenedSeats: number;
  };
}

export interface Major {
  id: number;
  name: string;
  code: string;
  _count: { students: number };
}

export interface ProjectTypeDetail extends ProjectType {
  _count: { rounds: number; topicProposals: number };
}

export interface TopicCategory {
  id: number;
  name: string;
  code: string;
  description?: string | null;
}

export interface TopicCategoryDetail extends TopicCategory {
  _count: { topics: number; topicProposals: number };
}

export interface UserAccount {
  id: number;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  studentProfile: {
    id: number;
    studentCode: string;
    fullName: string;
    class: string | null;
    cohort: string | null;
  } | null;
  lecturerProfile: {
    id: number;
    lecturerCode: string;
    fullName: string;
    academicTitle: string | null;
    isHomeroomTeacher?: boolean;
    isHeadOfDepartment?: boolean;
    isAcademicAssistant?: boolean;
  } | null;
}

export interface UsersPage {
  data: UserAccount[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export interface UserDetail extends Omit<
  UserAccount,
  'studentProfile' | 'lecturerProfile'
> {
  avatarUrl: string | null;
  mustChangePassword: boolean;
  studentProfile: StudentProfileDetail | null;
  lecturerProfile: LecturerProfileDetail | null;
}

export interface StudentProfileDetail {
  id: number;
  userId: number;
  majorId: number | null;
  studentCode: string;
  fullName: string;
  class: string | null;

  cohort: string | null;
  phone: string | null;
  bio: string | null;

  note: string | null;
}

export interface LecturerProfileDetail {
  id: number;
  userId: number;
  lecturerCode: string;
  fullName: string;
  academicTitle: string | null;
  phone: string | null;
  bio: string | null;
  researchInterests: string | null;

  maxMentoringQuota: number | null;
}

export interface StudentProfileInput {
  studentCode: string;
  fullName: string;
  majorId?: number | null;
  class?: string | null;
  phone?: string | null;
  bio?: string | null;
  note?: string | null;
}

export interface LecturerProfileInput {
  lecturerCode: string;
  fullName: string;
  academicTitle?: string | null;
  phone?: string | null;
  bio?: string | null;
  researchInterests?: string | null;

  maxMentoringQuota?: number | null;
}

export interface ImportRowResult {
  row: number;
  email?: string;
  role?: 'STUDENT' | 'LECTURER';

  reason?: string;

  emailSent?: boolean;

  warnings?: string[];
}

export interface BulkImportResult {
  total: number;
  createdCount: number;
  failedCount: number;
  emailsFailedCount: number;
  warnedCount: number;
  created: ImportRowResult[];
  failed: ImportRowResult[];
}

// ── Import Wizard types ──────────────────────────────────────

export type SystemField =
  | 'role'
  | 'email'
  | 'fullName'
  | 'code'
  | 'majorCode'
  | 'class'
  | 'academicTitle'
  | 'researchInterests'
  | 'phone'
  | 'bio';

export type ColumnMapping = Record<SystemField, string | null>;

export interface FieldSuggestion {
  fileColumn: string | null;
  confidence: number;
}

export interface ParseImportResult {
  sessionId: string;
  headers: string[];
  suggestions: Record<SystemField, FieldSuggestion>;
  rowCount: number;
  expiresAt: string;
}

export interface PreviewImportRow {
  row: number;
  valid: boolean;
  email?: string;
  role?: string;
  fullName?: string;
  warnings?: string[];
  reason?: string;
  values?: Record<string, string>;
}

export interface PreviewImportResult {
  sessionId: string;
  total: number;
  validCount: number;
  invalidCount: number;
  rows: PreviewImportRow[];
}

export interface CommitImportResult {
  sessionId: string;
  createdCount: number;
  failedCount: number;
  warnedCount: number;
  created: ImportRowResult[];
  failed: ImportRowResult[];
}

export interface AuditLogEntry {
  id: number;
  action: string;
  targetTable: string;
  targetId: string;
  oldValue: unknown;
  newValue: unknown;
  createdAt: string;
  user: {
    id: number;
    email: string;
    role: Role;

    fullName: string | null;
  };
}

export interface RoundPlanInput {
  projectTypeId: number;

  registrationStart: string;
  registrationEnd: string;
  targetCohort?: string;
  officialStartDate?: string;
  officialEndDate?: string;
  maxStudentsPerTopic?: number;
  minTopicsPerLecturer?: number | null;

  cohorts: string[];
  allocationMode?: 'FIRST_COME' | 'PREFERENCE_ROUND';
}

export interface LecturerRoundProgress {
  lecturerId: number;
  fullName: string;
  academicTitle: string | null;
  email: string;
  avatarUrl: string | null;
  majorId: number | null;
  majorName: string | null;
  majorCode: string | null;
  topicsCount: number;
  approvedCount: number;
  pendingCount: number;
  draftCount: number;
  targetQuota: number;
  hasCustomQuota?: boolean;
  isExempt?: boolean;
  exemptReason?: string | null;
  isMetQuota: boolean;
  status: 'MET' | 'IN_PROGRESS' | 'NOT_STARTED' | 'EXEMPT';
}

export interface RoundCapacitySummary {
  round: {
    id: number;
    semesterId: number;
    semesterName: string;
    projectTypeId: number;
    projectTypeName: string;
    projectTypeCode: string;
    maxStudentsPerTopic: number;
    minTopicsPerLecturer: number | null;
  };
  eligibleStudentCount: number;
  estimatedGroupsNeeded: number;
  targetTopicsWithBuffer: number;
  assignedStudentsCount: number;
  unassignedStudentsCount: number;
  activeGroupsCount: number;
  totalTopicsSubmitted: number;
  approvedTopicsCount: number;
  pendingTopicsCount: number;
  draftTopicsCount: number;
  deficit: number;
  balanceStatus: 'DEFICIT' | 'BALANCED' | 'SURPLUS';
  targetQuota: number;
  totalTargetQuota?: number;
  lecturersCount: number;
  activeLecturersCount?: number;
  exemptLecturersCount?: number;
  lecturersMetQuotaCount: number;
  lecturerProgress: LecturerRoundProgress[];
}

export interface StudentRosterRow {
  id: number;
  studentCode: string;
  fullName: string;
  class: string | null;

  cohort: string | null;
  note: string | null;
  major: { id: number; name: string; code: string } | null;
  userId: number;
  email: string;
  isActive: boolean;
  avatarUrl: string | null;
  group: {
    id: number;
    name: string | null;
    topic: {
      id: number;
      title: string;
      projectType: ProjectType;
      lecturer: { id: number; fullName: string; academicTitle: string | null };
    };
  } | null;
}

export interface SubmissionRequirement {
  id: number;
  name: string;

  dueAt: string;

  isRequired: boolean;
  sortOrder: number;
}

export type ProposalStatus =
  'DRAFT' | 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'NEEDS_REVISION';

export interface ProposalCommentReaction {
  id: number;
  userId: number;
  createdAt: string;
  user: {
    id: number;
    fullName: string;
    role: string;
  };
}

export interface ProposalComment {
  id: number;
  proposalId: number;
  authorId: number;
  content: string;
  createdAt: string;
  updatedAt?: string;
  author: {
    id: number;
    fullName: string;
    avatarUrl?: string | null;
    role: string;
  };
  reactions?: ProposalCommentReaction[];
}

export interface ProposalAttachment {
  id: number;
  fileUrl: string;
  filePublicId: string;
  fileName: string;
  fileSize: number;
  fileType: 'IMAGE' | 'DOCUMENT';
  createdAt: string;
}

export interface TopicProposal {
  id: number;
  status: ProposalStatus;
  title: string;
  description: string;
  expectedOutcomes: string;
  maxStudents?: number;

  lecturerFeedback: string | null;
  createdAt: string;
  updatedAt: string;
  semester: { id: number; name: string; code: string };
  projectType: ProjectType;
  student: {
    id: number;
    fullName: string;
    studentCode: string;
    class: string | null;
    avatarUrl: string | null;
  };
  requestedLecturer: {
    id: number;
    fullName: string;
    academicTitle: string | null;
  };

  acceptedByLecturer: {
    id: number;
    fullName: string;
    academicTitle: string | null;
  } | null;

  attachments: ProposalAttachment[];
  comments?: ProposalComment[];

  convertedTopic: { id: number; title: string; status: TopicStatus } | null;
}

export interface OutlineBreakdown {
  totalGroups: number;
  approved: number;
  pendingReview: number;
  needsRevision: number;
  notSubmitted: number;
}

export interface ArchiveBreakdown {
  totalGroups: number;
  verified: number;
  pendingVerify: number;
  notSubmitted: number;
}

export interface TopicFunnel {
  total: number;
  usable: number;
  draft: number;
  pending: number;
  approvedNotOpen: number;
  openAvailable: number;
  inUse: number;
  inProgress: number;
  completed: number;
  rejected: number;
  seatCapacity: number;
  seatBalance: number;
}

export interface GroupSizeBreakdown {
  total: number;
  full: number;
  forming: number;
  size1: number;
  size2: number;
  size3Plus: number;
  avgSize: number;
}

export interface ProposalBreakdown {
  total: number;
  pending: number;
  accepted: number;
  rejected: number;
  needsRevision: number;
}

export interface ReportRoundOption {
  roundId: number;
  projectType: ProjectType;
  phase: RoundPhase;
}

export interface OverviewReport {
  eligibleStudents: number;
  studentsWithGroup: number;
  studentsWithoutGroup: number;
  selfRegistered: number;
  assigned: number;
  groups: GroupSizeBreakdown;
  topics: TopicFunnel;
  proposals: ProposalBreakdown;
  outlines: OutlineBreakdown;
  archives: ArchiveBreakdown;
  totalLecturers: number;
  lecturersWithoutTopics: number;
  lecturersOverMentoringQuota: number;
  avgGroupsPerLecturer: number;
  avgStudentsPerLecturer: number;
}

export interface FacultyReport {
  semester: {
    id: number;
    name: string;
    code: string;
    startDate: string;
    endDate: string;
  };
  selectedRoundId: number | null;
  availableRounds: ReportRoundOption[];
  overview: OverviewReport;
  rounds: RoundReportRow[];
  majors: MajorReportRow[];
  supervision: SupervisionRow[];
}

export interface RoundReportRow {
  roundId: number;
  projectType: ProjectType;
  phase: RoundPhase;
  cohorts: string[];
  registrationStart: string;
  registrationEnd: string;
  outlineDeadline: string | null;
  officialStartDate: string | null;
  officialEndDate: string | null;
  archiveDeadline: string | null;
  finalisedAt: string | null;
  maxStudentsPerTopic: number;
  minTopicsPerLecturer: number | null;
  eligible: number;
  withGroup: number;
  withoutGroup: number;
  selfRegistered: number;
  assigned: number;
  groups: GroupSizeBreakdown;
  topics: TopicFunnel;
  outlines: OutlineBreakdown;
  archives: ArchiveBreakdown;
}

export interface SupervisionRow {
  lecturerId: number;
  lecturerCode: string;
  fullName: string;
  academicTitle: string | null;
  majorCode: string | null;
  maxMentoringQuota: number | null;
  targetTopicQuota: number | null;
  isExempt: boolean;
  topicsUsable: number;
  topicsPending: number;
  topicsOpenAvailable: number;
  groups: number;
  students: number;
  avgStudentsPerGroup: number;
  outlinesApproved: number;
  outlinesPending: number;
}

export interface MajorReportRow {
  majorId: number | null;
  name: string;
  code: string;
  eligibleStudents: number;
  withGroup: number;
  withoutGroup: number;
  groups: number;
  usableTopics: number;
  seatCapacity: number;
  seatBalance: number;
}

export type OutlineStatus =
  'NOT_SUBMITTED' | 'SUBMITTED' | 'NEEDS_REVISION' | 'APPROVED_BY_LECTURER';

export interface TopicOutline {
  id?: number;
  groupId?: number;
  topicId?: number;
  status: OutlineStatus;
  attachmentUrl?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
  submittedAt?: string | null;
  approvedAt?: string | null;
  lecturerFeedback?: string | null;
  submittedBy?: {
    id: number;
    email: string;
    studentProfile?: {
      fullName: string;
      studentCode: string;
    } | null;
  } | null;
}

export interface StudentGroupOutlineResponse {
  hasGroup: boolean;
  hasTopic?: boolean;
  message?: string;
  group: {
    id: number;
    name: string | null;
    code?: string | null;
    topic: TopicDetail;
    members: Array<{
      id: number;
      student: {
        id: number;
        fullName: string;
        studentCode: string;
        class?: string | null;
        user: { id: number; email: string; avatarUrl: string | null };
      };
    }>;
    leader: {
      id: number;
      fullName: string;
      studentCode: string;
    };
  } | null;
  outline: TopicOutline | null;
}

export interface LecturerGroupOutlineItem {
  id: number;
  name: string | null;
  topicOrder?: number | null;
  topic: TopicDetail;
  members: Array<{
    id: number;
    student: {
      id: number;
      fullName: string;
      studentCode: string;
      class?: string | null;
      user: { id: number; email: string; avatarUrl: string | null };
    };
  }>;
  leader: {
    id: number;
    fullName: string;
    studentCode: string;
  };
  outline: TopicOutline | null;
}

export interface FacultyOutlineOverview {
  items: LecturerGroupOutlineItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  stats: {
    totalGroups: number;
    approved: number;
    submitted: number;
    needsRevision: number;
    notSubmitted: number;
  };
}

export interface EligibleStudentItem {
  id: number;
  roundId: number;
  studentId: number;
  studentCode: string;
  fullName: string;
  class: string | null;
  cohort: string | null;
  major: { id: number; name: string; code: string } | null;
  email: string;
  isActive: boolean;
  avatarUrl: string | null;
  note: string | null;
  createdAt: string;
  hasGroup: boolean;
  group: {
    id: number;
    name: string | null;
    topic: {
      id: number;
      title: string;
      lecturer: { id: number; fullName: string; academicTitle: string | null };
    } | null;
  } | null;
}

export interface EligibleStudentsResponse {
  round: {
    id: number;
    semesterId: number;
    semesterName: string;
    projectTypeId: number;
    projectTypeName: string;
  };
  items: EligibleStudentItem[];
  total: number;
  totalEligible: number;
  withGroupCount: number;
  withoutGroupCount: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ImportEligibleStudentsResult {
  totalRows: number;
  importedCount: number;
  createdAccountsCount: number;
  updatedExistingCount?: number;
  errorCount: number;
  errors: { row: number; reason: string }[];
}

export type EligibleField =
  | 'studentCode'
  | 'fullName'
  | 'surname'
  | 'givenName'
  | 'class'
  | 'email'
  | 'note';

export type EligibleNameMode = 'full' | 'split';

export type EligibleMatchReason =
  | 'exact'
  | 'synonym'
  | 'phrase'
  | 'fuzzy'
  | 'content'
  | 'none';

export interface EligibleColumnMapping {
  studentCodeCol: number | null;
  fullNameCol: number | null;
  surnameCol: number | null;
  givenNameCol: number | null;
  classCol: number | null;
  emailCol: number | null;
  noteCol: number | null;
}

export interface EligibleImportColumnDescriptor {
  index: number;
  letter: string;
  header: string;
  samples: string[];
}

export interface EligibleFieldSuggestion {
  columnIndex: number | null;
  fileHeader: string | null;
  confidence: number;
  matchReason: EligibleMatchReason;
}

export interface EligibleCandidateHeaderRow {
  rowIndex: number;
  preview: string[];
}

export interface ParseEligibleImportResult {
  sessionId: string;
  fileName: string;
  round: {
    id: number;
    semesterName: string;
    projectTypeName: string;
  };
  headerRowIndex: number;
  totalDataRows: number;
  columns: EligibleImportColumnDescriptor[];
  nameMode: EligibleNameMode;
  suggestions: Record<EligibleField, EligibleFieldSuggestion>;
  candidateHeaderRows: EligibleCandidateHeaderRow[];
  expiresAt: string;
}

export interface ReanalyzeEligibleImportResult {
  sessionId: string;
  headerRowIndex: number;
  totalDataRows: number;
  columns: EligibleImportColumnDescriptor[];
  nameMode: EligibleNameMode;
  suggestions: Record<EligibleField, EligibleFieldSuggestion>;
}

export interface PreviewEligibleImportRow {
  row: number;
  valid: boolean;
  action?: 'create_account' | 'add_to_round' | 'already_in_round';
  studentCode?: string;
  fullName?: string;
  className?: string;
  cohort?: string;
  majorCode?: string | null;
  effectiveEmail?: string;
  note?: string;
  warnings?: string[];
  reason?: string;
}

export interface PreviewEligibleImportResult {
  sessionId: string;
  totalRows: number;
  validCount: number;
  errorCount: number;
  warningCount: number;
  newAccountsCount: number;
  existingStudentsCount: number;
  alreadyEligibleCount: number;
  rows: PreviewEligibleImportRow[];
}

export interface CommitEligibleImportResult extends ImportEligibleStudentsResult {
  sessionId: string;
  updatedExistingCount: number;
}

export interface StudentEligibilityStatus {
  isEligible: boolean;
  specific: boolean;
  message: string;
  rounds: {
    roundId: number;
    projectTypeId: number;
    projectTypeName: string;
    semesterName: string;
    deadline: string | null;
    note: string | null;
  }[];
}

// ─────────────────────────────────────────────────────────
// PROGRESS TRACKING TYPES (BR-11, BR-12, BR-14)
// ─────────────────────────────────────────────────────────

export interface WeeklyLogItem {
  id: number;
  groupId: number;
  weekNumber: number;
  title: string | null;
  completionPercentage: number;
  gitCommitUrl: string | null;
  summaryNotes: string;
  blockers: string | null;
  lecturerComment: string | null;
  isAcknowledged: boolean;
  feedbackAt: string | null;
  createdAt: string;
  updatedAt: string;
  submittedBy?: {
    id: number;
    email: string;
    studentProfile?: {
      fullName: string;
      studentCode: string;
    } | null;
  } | null;
}

export interface ProgressReportItem {
  id: number;
  groupId: number;
  stage: 'STAGE_1' | 'STAGE_2';
  reportFileUrl: string | null;
  reportFileName: string | null;
  reportFileSize: number | null;
  sourceCodeUrl: string | null;
  submittedAt: string;
  supervisorGrade: number | null;
  supervisorFeedback: string | null;
  reviewerGrade: number | null;
  reviewerFeedback: string | null;
  finalStageGrade: number | null;
  workloadPercentage: number | null;
  isPassed: boolean | null;
  finalisedAt: string | null;
  submittedBy?: {
    id: number;
    email: string;
    studentProfile?: {
      fullName: string;
    } | null;
  } | null;
}

export interface MyGroupProgressResponse {
  hasGroup: boolean;
  hasTopic?: boolean;
  message?: string;
  group: {
    id: number;
    name: string | null;
    joinCode: string | null;
    topic: {
      id: number;
      title: string;
      titleVi?: string | null;
      titleEn?: string | null;
      lecturer?: {
        id: number;
        fullName: string;
        academicTitle: string | null;
        lecturerCode: string;
      } | null;
      round?: {
        id: number;
        targetCohort?: string | null;
        officialStartDate?: string | null;
        officialEndDate?: string | null;
        projectType?: {
          id: number;
          code: string;
          name: string;
        } | null;
      } | null;
    };
    leader: {
      id: number;
      studentCode: string;
      fullName: string;
      class: string | null;
    };
    members: Array<{
      id: number;
      student: {
        id: number;
        studentCode: string;
        fullName: string;
        class: string | null;
      };
    }>;
    reviewer?: {
      id: number;
      fullName: string;
      academicTitle: string | null;
      lecturerCode: string;
    } | null;
  } | null;
  currentPercentage: number;
  weeklyLogs: WeeklyLogItem[];
  progressReports: {
    stage1: ProgressReportItem | null;
    stage2: ProgressReportItem | null;
  };
  studentGrade?: {
    progress1Grade?: number | null;
    progress2Grade?: number | null;
    defenseGrade?: number | null;
    finalGradeNum?: number | null;
    finalGradeLetter?: string | null;
    note?: string | null;
    isLocked?: boolean;
  } | null;
}

export interface LecturerGroupProgressItem {
  id: number;
  name: string | null;
  topic: {
    id: number;
    title: string;
    round?: {
      projectType?: {
        name: string;
        code: string;
      };
    };
  };
  leader: {
    id: number;
    studentCode: string;
    fullName: string;
    class: string | null;
  };
  membersCount: number;
  members: Array<{
    id: number;
    studentCode: string;
    fullName: string;
    class: string | null;
  }>;
  isSupervisor: boolean;
  isReviewer: boolean;
  reviewer?: {
    id: number;
    fullName: string;
    academicTitle: string | null;
  } | null;
  latestLog?: {
    id: number;
    weekNumber: number;
    title: string | null;
    completionPercentage: number;
    isAcknowledged: boolean;
    hasComment: boolean;
    createdAt: string;
  } | null;
  stage1Status: {
    submitted: boolean;
    submittedAt?: string;
    grade?: number | null;
    feedback?: string | null;
    isFinalised?: boolean;
  };
  stage2Status: {
    submitted: boolean;
    submittedAt?: string;
    supervisorGrade?: number | null;
    reviewerGrade?: number | null;
    finalGrade?: number | null;
    workloadPercentage?: number | null;
    isPassed?: boolean | null;
    isFinalised?: boolean;
  };
}

export interface ReviewCandidateLecturer {
  id: number;
  fullName: string;
  academicTitle: string | null;
  lecturerCode: string;
  majorId: number | null;
  major?: { id: number; name: string; code: string } | null;
  isHeadOfDepartment: boolean;
  supervisedCount: number;
  reviewingCount: number;
}

export interface ReviewAssignmentGroupItem {
  id: number;
  name: string | null;
  topic: {
    id: number;
    title: string;
    majorId: number | null;
    lecturer: {
      id: number;
      fullName: string;
      academicTitle: string | null;
      lecturerCode: string;
      majorId: number | null;
    };
    major?: { id: number; name: string; code: string } | null;
    round?: {
      id: number;
      semesterId: number;
      semester?: { id: number; name: string } | null;
      projectType?: { id: number; name: string } | null;
    } | null;
  };
  assignment?: {
    id: number;
    groupId: number;
    reviewerId: number;
    assignedById: number;
    assignedAt: string;
    reviewer: {
      id: number;
      fullName: string;
      academicTitle: string | null;
      lecturerCode: string;
      majorId: number | null;
      major?: { id: number; name: string; code: string } | null;
    };
    assignedBy?: { id: number; email: string } | null;
  } | null;
  members: Array<{
    student: {
      id: number;
      fullName: string;
      studentCode: string;
      class: string | null;
    };
  }>;
  outline?: {
    id: number;
    status: string;
    attachmentUrl: string | null;
    fileName: string | null;
  } | null;
  progressReports: Array<{
    id: number;
    stage: string;
    finalStageGrade: number | null;
    workloadPercentage: number | null;
    isPassed: boolean | null;
    reportFileUrl: string | null;
    reportFileName: string | null;
    sourceCodeUrl: string | null;
    submittedAt: string;
  }>;
}

export interface ReviewAssignmentsOverviewResponse {
  stats: {
    totalGroups: number;
    assignedCount: number;
    unassignedCount: number;
  };
  groups: ReviewAssignmentGroupItem[];
  candidates: ReviewCandidateLecturer[];
}

export interface AutoAssignResult {
  assignedCount: number;
  unassignedCount: number;
  message?: string;
  assignments: Array<{
    groupId: number;
    topicId: number;
    reviewerId: number;
    reviewerName: string;
    topicTitle: string;
  }>;
  unassigned: Array<{
    groupId: number;
    topicTitle: string;
    reason: string;
  }>;
}

export interface MyReviewItem {
  id: number;
  groupId: number;
  topicId: number;
  supervisorId: number;
  reviewerId: number;
  assignedAt: string;
  topic: {
    id: number;
    title: string;
    lecturer: {
      id: number;
      fullName: string;
      academicTitle: string | null;
      lecturerCode: string;
    };
    major?: { id: number; name: string; code: string } | null;
    round?: {
      id: number;
      semester?: { id: number; name: string } | null;
      projectType?: { id: number; name: string; code?: string } | null;
    } | null;
  };
  group: {
    id: number;
    name: string | null;
    members: Array<{
      student: {
        id: number;
        fullName: string;
        studentCode: string;
        class: string | null;
      };
    }>;
    outline?: {
      id: number;
      status: string;
      attachmentUrl: string | null;
      fileName: string | null;
      approvedAt: string | null;
    } | null;
    progressReports: Array<{
      id: number;
      stage: string;
      reportFileUrl: string | null;
      reportFileName: string | null;
      sourceCodeUrl: string | null;
      workloadPercentage: number | null;
      isPassed: boolean | null;
      supervisorGrade: number | null;
      supervisorFeedback?: string | null;
      reviewerGrade: number | null;
      reviewerFeedback?: string | null;
      finalStageGrade: number | null;
      submittedAt: string;
    }>;
  };
}

export interface EvaluationCriteria {
  attitude?: string;
  workload?: string;
  productQuality?: string;
  reportQuality?: string;
  scientificValue?: string;
  methodology?: string;
  defenseQuestions?: string[];
  [key: string]: unknown;
}

export interface TopicReviewItem {
  id: number;
  groupId: number;
  lecturerId: number;
  reviewerType: 'SUPERVISOR' | 'REVIEWER';
  templateCode: 'M02' | 'M04' | 'M05';
  evaluationCriteria?: EvaluationCriteria | null;
  generalComment: string;
  isDefenseAllowed: boolean;
  pdfExportUrl?: string | null;
  signedAt: string;
  lecturer?: {
    id: number;
    fullName: string;
    academicTitle: string | null;
    lecturerCode: string;
    major?: { id: number; name: string; code: string } | null;
  } | null;
}

export interface GroupReviewsResponse {
  group: {
    id: number;
    name: string | null;
    topic: {
      id: number;
      title: string;
      major?: { id: number; name: string; code: string } | null;
      round?: {
        id: number;
        projectType?: { id: number; name: string; code?: string } | null;
      } | null;
    };
    supervisor: {
      id: number;
      fullName: string;
      academicTitle: string | null;
      lecturerCode?: string;
    } | null;
    reviewer: {
      id: number;
      fullName: string;
      academicTitle: string | null;
      lecturerCode?: string;
    } | null;
    members: Array<{
      id: number;
      studentCode: string;
      fullName: string;
      class: string | null;
    }>;
  };
  stage2: {
    id: number;
    stage: string;
    isPassed: boolean | null;
    workloadPercentage: number | null;
    supervisorGrade: number | null;
    reviewerGrade: number | null;
    finalStageGrade: number | null;
    reportFileUrl: string | null;
    sourceCodeUrl: string | null;
  } | null;
  stage2Passed: boolean;
  supervisorReview: TopicReviewItem | null;
  reviewerReview: TopicReviewItem | null;
  hasSupervisorReview: boolean;
  hasReviewerReview: boolean;
  isSupervisorAllowed: boolean;
  isReviewerAllowed: boolean;
  isDefenseEligible: boolean;
  eligibilityStatus: 'ELIGIBLE' | 'NOT_ELIGIBLE' | 'PENDING';
  recentSubmissions: Array<{
    id: number;
    fileName: string | null;
    fileUrl: string | null;
    submissionUrl: string | null;
    submittedAt: string;
    requirement?: { id: number; name: string } | null;
  }>;
}

export interface MyReviewWorkItem {
  groupId: number;
  groupName: string | null;
  role: 'SUPERVISOR' | 'REVIEWER';
  expectedTemplate: 'M02' | 'M04' | 'M05';
  topic: {
    id: number;
    title: string;
    round?: {
      id: number;
      projectType?: { id: number; name: string; code?: string } | null;
    } | null;
  };
  supervisor: {
    id: number;
    fullName: string;
    academicTitle: string | null;
  } | null;
  reviewer: {
    id: number;
    fullName: string;
    academicTitle: string | null;
  } | null;
  members: Array<{
    id: number;
    fullName: string;
    studentCode: string;
    class: string | null;
  }>;
  stage2: {
    id: number;
    isPassed: boolean | null;
    workloadPercentage: number | null;
    finalStageGrade: number | null;
    reportFileUrl: string | null;
    sourceCodeUrl: string | null;
  } | null;
  myReview: TopicReviewItem | null;
  partnerReview: TopicReviewItem | null;
  latestSubmission: {
    id: number;
    fileName: string | null;
    fileUrl: string | null;
    submissionUrl: string | null;
    submittedAt: string;
  } | null;
}

export interface DefenseEligibilityOverviewResponse {
  stats: {
    totalGroups: number;
    eligibleCount: number;
    notEligibleCount: number;
    pendingCount: number;
  };
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  items: Array<{
    id: number;
    name: string | null;
    topic: {
      id: number;
      title: string;
      major?: { id: number; name: string; code: string } | null;
      round?: {
        id: number;
        projectType?: { id: number; name: string; code?: string } | null;
      } | null;
    };
    supervisor: {
      id: number;
      fullName: string;
      academicTitle: string | null;
    } | null;
    reviewer: {
      id: number;
      fullName: string;
      academicTitle: string | null;
    } | null;
    members: Array<{
      id: number;
      studentCode: string;
      fullName: string;
      class: string | null;
    }>;
    stage2: {
      isPassed: boolean;
      workloadPercentage: number | null;
      finalStageGrade: number | null;
    };
    supervisorReview: {
      id: number;
      templateCode: string;
      isDefenseAllowed: boolean;
      signedAt: string;
      lecturer: {
        id: number;
        fullName: string;
        academicTitle: string | null;
      };
    } | null;
    reviewerReview: {
      id: number;
      templateCode: string;
      isDefenseAllowed: boolean;
      signedAt: string;
      lecturer: {
        id: number;
        fullName: string;
        academicTitle: string | null;
      };
    } | null;
    latestSubmission: {
      id: number;
      fileName: string | null;
      fileUrl: string | null;
      submissionUrl: string | null;
      submittedAt: string;
    } | null;
    status: 'ELIGIBLE' | 'NOT_ELIGIBLE' | 'PENDING';
  }>;
}

export interface SubmitTopicReviewInput {
  groupId: number;
  templateCode: 'M02' | 'M04' | 'M05';
  evaluationCriteria?: EvaluationCriteria;
  generalComment: string;
  isDefenseAllowed: boolean;
}
