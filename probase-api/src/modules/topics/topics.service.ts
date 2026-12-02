import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  GroupMemberStatus,
  NotificationType,
  Prisma,
  RegistrationGroupStatus,
  Role,
  RoundPhase,
  TopicStatus,
} from '../../../generated/prisma/client';
import { formatDate } from '../../common/utils/named-day.util';
import { recordAudit } from '../../core/audit/audit-entry';
import { buildRoundOpenedNotices } from '../../core/notifications/notification-templates';
import { NotificationsService } from '../../core/notifications/notifications.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { SystemPermission } from '../permissions/permissions.constants';
import { RoundPhaseService } from '../rounds/round-phase.service';
import { RoundsService } from '../rounds/rounds.service';
import { CloneTopicDto } from './dto/clone-topic.dto';
import { CreateTopicDto } from './dto/create-topic.dto';
import { QueryTopicsDto } from './dto/query-topics.dto';
import { UpdateTopicDto } from './dto/update-topic.dto';
import { BulkDepartmentReviewDto } from './dto/bulk-topics.dto';
import { DepartmentReviewDto } from './dto/review-topic.dto';
import { TopicSimilarityService } from './topic-similarity.service';

const PUBLISHED_STATUSES = [
  TopicStatus.OPEN,
  TopicStatus.IN_PROGRESS,
  TopicStatus.COMPLETED,
] as const;

const ACTIVE_GROUP_SELECT = {
  where: { status: { not: RegistrationGroupStatus.REJECTED } },
  select: {
    id: true,
    status: true,
    openForJoin: true,
    declaredSize: true,
    holdUntil: true,
    _count: {
      select: { members: { where: { status: GroupMemberStatus.ACCEPTED } } },
    },
  },
  take: 1,
} satisfies Prisma.Topic$registrationGroupsArgs;

const ROUND_SELECT = {
  select: {
    id: true,
    phase: true,
    registrationStart: true,
    registrationEnd: true,
    projectType: { select: { id: true, name: true, code: true } },
  },
} satisfies Prisma.RegistrationRoundDefaultArgs;

const LIST_SELECT = {
  id: true,
  title: true,
  maxStudents: true,
  status: true,
  majorId: true,
  major: { select: { id: true, name: true, code: true } },
  categoryId: true,
  category: { select: { id: true, name: true, code: true } },
  departmentFeedback: true,
  departmentReviewer: {
    select: { id: true, fullName: true, academicTitle: true },
  },
  createdAt: true,
  semester: { select: { id: true, name: true, code: true } },
  round: ROUND_SELECT,
  lecturer: { select: { id: true, fullName: true, academicTitle: true } },
  registrationGroups: ACTIVE_GROUP_SELECT,
  // Only the id of whoever proposed it. A topic born from a proposal is
  // reserved for that student while the gate is open, and a screen that does
  // not know it would draw a register button the API refuses.
  sourceProposal: {
    select: {
      studentId: true,
      attachments: true,
    },
  },
} satisfies Prisma.TopicSelect;

type TopicRound = {
  id: number;
  phase: RoundPhase;
  registrationStart: Date;
  registrationEnd: Date;
  projectType: { id: number; name: string; code: string };
};

type TopicWithGroups = {
  status: TopicStatus;
  maxStudents: number;
  round: TopicRound;
  sourceProposal: { studentId: number; attachments?: unknown[] } | null;
  registrationGroups: {
    id: number;
    status: RegistrationGroupStatus;
    openForJoin: boolean;
    declaredSize: number | null;
    holdUntil: Date | null;
    _count: { members: number };
  }[];
};

function withActiveGroup<T extends TopicWithGroups>(
  topic: T,

  phase: RoundPhase,

  viewer?: {
    gateOpen: boolean;
    eligible: boolean;
    hasGroup: boolean;

    reservedForOther: boolean;

    inThisGroup: boolean;
  },
) {
  const { registrationGroups, round, sourceProposal, ...rest } = topic;
  const group = registrationGroups[0];
  const allowed =
    topic.status === TopicStatus.OPEN &&
    (viewer === undefined ||
      (viewer.gateOpen &&
        viewer.eligible &&
        !viewer.hasGroup &&
        !viewer.reservedForOther));

  const fromProposal = sourceProposal !== null;
  const proposedByMe =
    viewer === undefined || !fromProposal ? null : !viewer.reservedForOther;

  const placement = {
    projectTypeId: round.projectType.id,
    projectType: round.projectType,
    round: {
      id: round.id,
      phase,
      registrationStart: round.registrationStart,
      registrationEnd: round.registrationEnd,
    },
  };

  const eligibleForMe = viewer?.eligible ?? null;

  const alreadyInAGroup = viewer?.hasGroup ?? null;

  const isMyGroup = viewer === undefined ? null : viewer.inThisGroup;

  if (!group) {
    return {
      ...rest,
      ...placement,
      activeGroup: null,
      occupiedSeats: 0,
      isFull: false,

      canRegister: allowed,
      canJoin: false,
      eligibleForMe,
      alreadyInAGroup,
      fromProposal,
      proposedByMe,
      // No group at all, so whose it is has no answer — null rather than false,
      // the same way every other viewer-dependent field here reports a question
      // that does not apply.
      isMyGroup: null,
    };
  }

  const occupied = group._count.members;
  const full = occupied >= topic.maxStudents;
  const holding = group.holdUntil !== null && group.holdUntil > new Date();

  return {
    ...rest,
    ...placement,
    activeGroup: {
      id: group.id,
      status: group.status,
      occupiedSeats: occupied,
      openForJoin: group.openForJoin,

      holdActive: holding,
    },
    occupiedSeats: occupied,
    isFull: full,
    canRegister: false,
    canJoin: false,
    eligibleForMe,
    alreadyInAGroup,
    fromProposal,
    proposedByMe,
    isMyGroup,
  };
}

const DETAIL_INCLUDE = {
  semester: { select: { id: true, name: true, code: true } },
  round: ROUND_SELECT,
  major: { select: { id: true, name: true, code: true } },
  category: { select: { id: true, name: true, code: true } },
  departmentReviewer: {
    select: { id: true, fullName: true, academicTitle: true },
  },
  lecturer: {
    select: {
      id: true,
      fullName: true,
      lecturerCode: true,
      academicTitle: true,
    },
  },
  registrationGroups: ACTIVE_GROUP_SELECT,
  sourceProposal: {
    select: {
      studentId: true,
      attachments: true,
    },
  },
} satisfies Prisma.TopicInclude;

@Injectable()
export class TopicsService {
  private readonly logger = new Logger(TopicsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly phases: RoundPhaseService,
    private readonly rounds: RoundsService,
    private readonly notifications: NotificationsService,
    private readonly similarity: TopicSimilarityService,
  ) {}

  async findAll(query: QueryTopicsDto, userId: number, role: Role) {
    const where: Prisma.TopicWhereInput = {};
    const andConditions: Prisma.TopicWhereInput[] = [];

    if (query.semesterId) {
      where.semesterId = query.semesterId;
    } else if (query.excludeSemesterId) {
      where.semesterId = { not: query.excludeSemesterId };
    }
    // Still asked for by kind of project, which is what a reader picks from a
    // menu — the round it implies is this layer's problem, not theirs.
    if (query.projectTypeId) {
      where.round = { projectTypeId: query.projectTypeId };
    }

    if (query.q) {
      andConditions.push({
        OR: [
          { title: { contains: query.q, mode: 'insensitive' } },
          { description: { contains: query.q, mode: 'insensitive' } },
        ],
      });
    }

    if (query.majorId) {
      if (query.reviewStage) {
        // When TTBM inspects their department queue, also surface topics whose
        // majorId was left unset (e.g. ĐACS or legacy proposal-converted rows)
        // when their supervising lecturer belongs to this department (or neither
        // has a major assigned).
        andConditions.push({
          OR: [
            { majorId: query.majorId },
            { majorId: null, lecturer: { majorId: query.majorId } },
            { majorId: null, lecturer: { majorId: null } },
          ],
        });
      } else {
        where.majorId = query.majorId;
      }
    }

    if (query.categoryId) {
      where.categoryId = query.categoryId;
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    if (query.mine) {
      if (!isLecturerRole(role)) {
        throw new ForbiddenException(
          'Chỉ giảng viên mới có quyền sở hữu đề tài.',
        );
      }
      where.lecturerId = await this.requireLecturerProfileId(userId);
      if (query.status) {
        where.status = { equals: query.status };
      }
    } else if (query.reviewStage) {
      if (!isLecturerRole(role)) {
        throw new ForbiddenException(
          'Chỉ Tổ trưởng Bộ môn (giảng viên) mới có quyền xem hàng chờ thẩm định.',
        );
      }
      if (query.reviewStage === 'DEPARTMENT') {
        if (query.status) {
          where.status = query.status;
        } else {
          where.status = {
            in: [TopicStatus.PENDING_DEPARTMENT, TopicStatus.PENDING],
          };
        }
      } else {
        if (query.status) {
          where.status =
            query.status === TopicStatus.DRAFT
              ? { in: [] }
              : { equals: query.status };
        } else {
          where.status = { not: TopicStatus.DRAFT };
        }
      }
      if (query.lecturerId) {
        where.lecturerId = query.lecturerId;
      }
    } else {
      if (query.lecturerId) {
        where.lecturerId = query.lecturerId;
      } else if (query.excludeLecturerId) {
        where.lecturerId = { not: query.excludeLecturerId };
      }
      if (
        query.includeDrafts &&
        (isLecturerRole(role) || role === Role.ADMIN)
      ) {
        where.status = query.status ? query.status : undefined;
      } else {
        where.status = visibleStatusFilter(role, query.status);
      }
    }

    if (query.forMyCohort) {
      where.roundId = { in: await this.rounds.eligibleRoundIds(userId) };
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.topic.findMany({
        where,
        select: LIST_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.topic.count({ where }),
    ]);

    const phases = await this.resolveRoundPhases(items);
    const viewers = await this.availabilityFor(items, userId, role, phases);

    return {
      items: items.map((topic) =>
        withActiveGroup(
          topic,
          phases.get(topic.round.id) ?? topic.round.phase,
          viewers(topic),
        ),
      ),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
    };
  }

  private resolveRoundPhases(items: { round: TopicRound }[]) {
    const unique = new Map(items.map((topic) => [topic.round.id, topic.round]));

    return this.phases.resolveMany([...unique.values()]);
  }

  private async availabilityFor(
    items: {
      id: number;
      semester: { id: number };
      round: TopicRound;
      sourceProposal: { studentId: number } | null;
    }[],
    userId: number,
    role: Role,
    phases: Map<number, RoundPhase>,
  ) {
    if (role !== Role.STUDENT || items.length === 0) return () => undefined;

    const semesterIds = [...new Set(items.map((topic) => topic.semester.id))];

    // Read once for the page rather than per row. Null only for an account with
    // no student profile, which the role check above nearly rules out — and a
    // null can match no proposal, so every reserved topic reads as somebody
    // else's, which is the safe direction to be wrong in.
    const me = await this.prisma.studentProfile.findUnique({
      where: { userId },
      select: { id: true },
    });

    const eligible = new Set(
      await this.rounds.eligibleRoundIds(userId, semesterIds),
    );

    // A student who is already in a group cannot take another topic — one group
    // per semester, enforced by the database. Without this the browse screen
    // would offer a register button to everyone who already has a place, which
    // is nearly the whole cohort once an extension is running.
    const mine = await this.myPlaces(userId, semesterIds);

    return (topic: {
      id: number;
      semester: { id: number };
      round: TopicRound;
      sourceProposal: { studentId: number } | null;
    }) => {
      const phase = phases.get(topic.round.id) ?? topic.round.phase;

      return {
        // An extension reopens the gate, so it counts as open here — what stops
        // it applying to a student who already has a group is `hasGroup`, which
        // is the same rule the register endpoint enforces.
        gateOpen: phase === RoundPhase.OPEN || phase === RoundPhase.EXTENDED,
        // The register endpoint refuses a round the caller's intake is not open
        // for, so a button offering it here would be a button that lies.
        eligible: eligible.has(topic.round.id),
        hasGroup: mine.semesters.has(topic.semester.id),
        // The group holding this topic is one the reader is in. Read together
        // with `activeGroup`, it is the difference between "đã có nhóm" and
        // "nhóm của bạn" — and a screen with only the first can tell a student
        // their own topic was taken by somebody else.
        inThisGroup: mine.topics.has(topic.id),
        // A topic written out of a proposal is that student's until the gate
        // shuts; to everybody else it is not on offer, and the register
        // endpoint refuses it for the same reason.
        reservedForOther:
          topic.sourceProposal !== null &&
          topic.sourceProposal.studentId !== me?.id,
      };
    };
  }

  private async myPlaces(userId: number, semesterIds: number[]) {
    const rows = await this.prisma.registrationGroupMember.findMany({
      where: {
        student: { userId },
        semesterId: { in: semesterIds },
        status: GroupMemberStatus.ACCEPTED,
        group: { status: { not: RegistrationGroupStatus.REJECTED } },
      },
      select: { semesterId: true, group: { select: { topicId: true } } },
    });

    return {
      semesters: new Set(rows.map((row) => row.semesterId)),
      topics: new Set(rows.map((row) => row.group.topicId)),
    };
  }

  async findLecturers(role: Role, semesterId?: number) {
    const rows = await this.prisma.topic.findMany({
      where: {
        status: visibleStatusFilter(role, undefined),
        ...(semesterId && { semesterId }),
      },
      select: {
        lecturer: { select: { id: true, fullName: true, academicTitle: true } },
      },
      distinct: ['lecturerId'],
      orderBy: { lecturer: { fullName: 'asc' } },
    });

    return rows.map((row) => row.lecturer);
  }

  async findOne(id: number, userId: number, role: Role) {
    const topic = await this.prisma.topic.findUnique({
      where: { id },
      include: DETAIL_INCLUDE,
    });

    if (!topic) {
      throw new NotFoundException('Không tìm thấy đề tài.');
    }

    if (topic.status === TopicStatus.DRAFT) {
      if (!isLecturerRole(role) && role !== Role.ADMIN) {
        throw new NotFoundException('Không tìm thấy đề tài.');
      }
    } else if (!canSee(topic.status, role)) {
      throw new NotFoundException('Không tìm thấy đề tài.');
    }

    // The gate is the round's phase, and only the phase. Comparing the dates
    // here as well would quietly overrule an office that opened registration
    // early or held it shut, which the phase exists to let them do.
    const phases = await this.resolveRoundPhases([topic]);
    const phase = phases.get(topic.round.id) ?? topic.round.phase;
    const viewer = await this.availabilityFor([topic], userId, role, phases);

    return {
      ...withActiveGroup(topic, phase, viewer(topic)),
      attachments: topic.sourceProposal?.attachments ?? [],
      roundPhase: phase,
      // Saves the client a second request to the round just to decide whether
      // the register button should be live. This one is about the topic and the
      // calendar only — whether *this* caller may take it is canRegister/canJoin.
      // An extension counts as open: it is a gate somebody may still walk
      // through, even though not everybody.
      isRegistrationOpen:
        topic.status === TopicStatus.OPEN &&
        (phase === RoundPhase.OPEN || phase === RoundPhase.EXTENDED),
    };
  }

  async create(dto: CreateTopicDto, userId: number) {
    const lecturerProfile = await this.prisma.lecturerProfile.findUnique({
      where: { userId },
      select: { id: true, majorId: true, isHeadOfDepartment: true },
    });
    if (!lecturerProfile) {
      throw new ForbiddenException('Chỉ giảng viên mới có quyền tạo đề tài');
    }

    await this.requireSemester(dto.semesterId);
    const { semesterId, projectTypeId, status: requestedStatus, ...rest } = dto;
    const round = await this.rounds.requireRoundFor(semesterId, projectTypeId);

    const majorId = dto.majorId ?? lecturerProfile.majorId ?? null;
    const maxStudents = dto.maxStudents ?? round.maxStudentsPerTopic ?? 2;

    let initialStatus: TopicStatus = TopicStatus.DRAFT;
    let reviewerId: number | null = null;
    if (requestedStatus === 'PENDING_DEPARTMENT') {
      if (canHeadAutoApproveOwnTopic(lecturerProfile, majorId)) {
        initialStatus = TopicStatus.APPROVED;
        reviewerId = lecturerProfile.id;
      } else {
        initialStatus = TopicStatus.PENDING_DEPARTMENT;
      }
    }

    const isAutoApproved = initialStatus === TopicStatus.APPROVED;

    const topic = await this.prisma.$transaction(async (tx) => {
      const res = await tx.topic.create({
        data: {
          ...rest,
          maxStudents,
          majorId,
          semesterId,
          roundId: round.id,
          lecturerId: lecturerProfile.id,
          status: initialStatus,
          departmentReviewerId: reviewerId,
        },
        include: DETAIL_INCLUDE,
      });

      if (isAutoApproved) {
        await recordAudit(tx, {
          userId,
          action: 'TOPIC_DEPARTMENT_APPROVED',
          targetTable: 'topics',
          targetId: res.id,
          oldValue: { status: TopicStatus.DRAFT },
          newValue: {
            status: TopicStatus.APPROVED,
            departmentReviewerId: lecturerProfile.id,
            autoApproved: true,
          },
        });
      }

      return res;
    });

    if (initialStatus === TopicStatus.PENDING_DEPARTMENT) {
      this.similarity.checkTopicSimilarity(topic.id).catch((err) => {
        this.logger.warn(
          `Failed async similarity check for topic ${topic.id}: ${err}`,
        );
      });
    }

    return this.presentDetail(topic);
  }

  async clone(id: number, dto: CloneTopicDto, userId: number) {
    const source = await this.prisma.topic.findUnique({
      where: { id },
      include: { round: true },
    });
    if (!source) {
      throw new NotFoundException('Không tìm thấy đề tài nguồn.');
    }

    const lecturerProfile = await this.prisma.lecturerProfile.findUnique({
      where: { userId },
      select: { id: true, majorId: true, isHeadOfDepartment: true },
    });
    if (!lecturerProfile) {
      throw new ForbiddenException(
        'Chỉ giảng viên mới có quyền nhân bản đề tài.',
      );
    }

    let targetSemesterId = dto.semesterId;
    if (!targetSemesterId) {
      const activeSem = await this.prisma.semester.findFirst({
        where: { isActive: true },
        select: { id: true },
      });
      if (!activeSem) {
        throw new NotFoundException('Không tìm thấy học kỳ đang kích hoạt.');
      }
      targetSemesterId = activeSem.id;
    }

    const targetProjectTypeId = dto.projectTypeId ?? source.round.projectTypeId;
    const round = await this.rounds.requireRoundFor(
      targetSemesterId,
      targetProjectTypeId,
    );

    const targetMajorId =
      dto.majorId !== undefined
        ? dto.majorId
        : (source.majorId ?? lecturerProfile.majorId ?? null);
    const targetMaxStudents =
      dto.maxStudents ?? source.maxStudents ?? round.maxStudentsPerTopic ?? 2;

    const cloned = await this.prisma.topic.create({
      data: {
        title: dto.title?.trim() || `${source.title} (Bản sao)`,
        description: source.description,
        objectives: source.objectives,
        expectedOutcomes: source.expectedOutcomes,
        techStack: source.techStack,
        semesterId: targetSemesterId,
        roundId: round.id,
        lecturerId: lecturerProfile.id,
        majorId: targetMajorId,
        categoryId: source.categoryId,
        maxStudents: targetMaxStudents,
        status: TopicStatus.DRAFT,
      },
      include: DETAIL_INCLUDE,
    });

    return this.presentDetail(cloned);
  }

  async update(id: number, dto: UpdateTopicDto, userId: number, role: Role) {
    const topic = await this.requireOwnTopic(id, userId, role);

    if (
      topic.status === TopicStatus.IN_PROGRESS ||
      topic.status === TopicStatus.COMPLETED
    ) {
      throw new ConflictException(
        'Đề tài đang thực hiện hoặc đã hoàn thành, không thể chỉnh sửa.',
      );
    }

    if (topic.activeGroupCount > 0) {
      throw new ConflictException(
        'Không thể chỉnh sửa đề tài đã có nhóm sinh viên đăng ký.',
      );
    }

    if (topic.status === TopicStatus.REJECTED) {
      throw new ConflictException('Đề tài đã bị từ chối, không thể chỉnh sửa.');
    }

    const { projectTypeId, status: requestedStatus, ...rest } = dto;

    // Moving a topic to another kind of project moves it to another round, and
    // only within its own semester — the composite foreign key would refuse
    // anything else, and a clear 409 beats a driver error.
    const roundId = projectTypeId
      ? (await this.rounds.requireRoundFor(topic.semesterId, projectTypeId)).id
      : undefined;

    const lecturer = await this.prisma.lecturerProfile.findUnique({
      where: { userId },
      select: {
        id: true,
        isHeadOfDepartment: true,
        majorId: true,
        fullName: true,
      },
    });

    let newStatus = topic.status;
    let reviewerId: number | null | undefined = undefined;
    let clearFeedback = false;
    let isRevertedFromApproved = false;
    let isAutoApprovedOnUpdate = false;

    if (
      topic.status === TopicStatus.APPROVED ||
      topic.status === TopicStatus.APPROVED_OPEN ||
      topic.status === TopicStatus.OPEN
    ) {
      // Đề tài đã duyệt/đang mở (chưa có sinh viên đăng ký):
      // Giảng viên chỉnh sửa nội dung sẽ tự động hạ duyệt về PENDING_DEPARTMENT
      // để TTBM thẩm định lại (trừ khi chính TTBM sửa đề tài của mình).
      const canAutoApprove =
        lecturer && canHeadAutoApproveOwnTopic(lecturer, topic.majorId);
      if (canAutoApprove) {
        newStatus = TopicStatus.APPROVED;
      } else {
        newStatus = TopicStatus.PENDING_DEPARTMENT;
        reviewerId = null;
        clearFeedback = true;
        isRevertedFromApproved = true;
      }
    } else if (requestedStatus) {
      if (requestedStatus === 'PENDING_DEPARTMENT') {
        const canAutoApprove =
          lecturer && canHeadAutoApproveOwnTopic(lecturer, topic.majorId);
        newStatus = canAutoApprove
          ? TopicStatus.APPROVED
          : TopicStatus.PENDING_DEPARTMENT;
        if (canAutoApprove && lecturer) {
          reviewerId = lecturer.id;
          isAutoApprovedOnUpdate = true;
        }
      } else {
        newStatus = TopicStatus.DRAFT;
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.topic.update({
        where: { id },
        data: {
          ...rest,
          ...(roundId !== undefined && { roundId }),
          ...(newStatus !== topic.status && { status: newStatus }),
          ...(reviewerId !== undefined && { departmentReviewerId: reviewerId }),
          ...(clearFeedback && { departmentFeedback: null }),
        },
        include: DETAIL_INCLUDE,
      });

      if (isRevertedFromApproved) {
        await recordAudit(tx, {
          userId,
          action: 'TOPIC_REVISED_AFTER_APPROVAL',
          targetTable: 'topics',
          targetId: id,
          oldValue: { status: topic.status },
          newValue: { status: newStatus },
        });
      }

      if (isAutoApprovedOnUpdate && lecturer) {
        await recordAudit(tx, {
          userId,
          action: 'TOPIC_DEPARTMENT_APPROVED',
          targetTable: 'topics',
          targetId: id,
          oldValue: { status: topic.status },
          newValue: {
            status: TopicStatus.APPROVED,
            departmentReviewerId: lecturer.id,
            autoApproved: true,
          },
        });
      }

      return res;
    });

    if (isRevertedFromApproved) {
      const effectiveMajorId = topic.majorId ?? lecturer?.majorId;
      const deptHeads = await this.prisma.lecturerProfile.findMany({
        where: {
          isHeadOfDepartment: true,
          ...(effectiveMajorId ? { majorId: effectiveMajorId } : {}),
        },
        select: { userId: true },
      });

      if (deptHeads.length > 0) {
        const lecturerDisplayName = lecturer?.fullName ?? 'Giảng viên';
        await this.notifications.notify(
          deptHeads.map((dh) => ({
            userId: dh.userId,
            type: NotificationType.SUBMISSION_FEEDBACK,
            title: 'Đề tài đã cập nhật sau khi duyệt',
            content: `${lecturerDisplayName} đã cập nhật lại nội dung đề tài "${topic.title}". Vui lòng thẩm định lại.`,
            targetId: id,
          })),
        );
      }

      this.similarity.checkTopicSimilarity(id).catch((err) => {
        this.logger.warn(
          `Failed async similarity check for topic ${id}: ${err}`,
        );
      });
    }

    return this.presentDetail(updated);
  }

  async remove(id: number, userId: number, role: Role) {
    const topic = await this.requireOwnTopic(id, userId, role);

    // Only a group that is still standing blocks deletion. REJECTED rows are
    // kept for the record, and counting them would leave a topic that everyone
    // walked away from permanently undeletable — while the unique index says
    // it is free for the next student to take.
    if (topic.activeGroupCount > 0) {
      throw new ConflictException(
        'Không thể xóa đề tài đã có sinh viên đăng ký.',
      );
    }

    await this.prisma.topic.delete({ where: { id } });

    return { message: 'Đã xóa đề tài thành công.' };
  }

  async bulkOpen(
    semesterId?: number,
    actorUserId?: number,
    topicIds?: number[],
  ) {
    // Guard: if a specific semester is provided, it must exist — an invalid id
    // would otherwise silently update zero rows, which is hard to debug.
    if (semesterId !== undefined) {
      await this.requireSemester(semesterId);
    }

    const approvedTopics = await this.prisma.topic.findMany({
      where: {
        ...(semesterId !== undefined && { semesterId }),
        ...(topicIds?.length && { id: { in: topicIds } }),
        status: TopicStatus.APPROVED,
      },
      select: {
        id: true,
        title: true,
        lecturer: { select: { userId: true } },
        round: {
          select: {
            id: true,
            semesterId: true,
            phase: true,
            registrationStart: true,
            registrationEnd: true,
            semester: { select: { name: true } },
            projectType: { select: { name: true } },
            eligibilities: { select: { cohort: true } },
            _count: { select: { eligibleStudents: true } },
          },
        },
      },
    });

    if (approvedTopics.length === 0) {
      return { updated: 0 };
    }

    const result = await this.prisma.topic.updateMany({
      where: {
        id: { in: approvedTopics.map((t) => t.id) },
        status: TopicStatus.APPROVED,
      },
      data: { status: TopicStatus.OPEN },
    });

    if (result.count > 0) {
      await this.announceTopicsOpened(approvedTopics, actorUserId);
      if (actorUserId) {
        await recordAudit(this.prisma, {
          userId: actorUserId,
          action: 'TOPIC_BULK_OPENED',
          targetTable: 'topics',
          targetId: semesterId ?? approvedTopics[0].id,
          newValue: {
            topicIds: approvedTopics.map((t) => t.id),
            updated: result.count,
          },
        }).catch(() => undefined);
      }
    }

    return { updated: result.count };
  }

  async bulkClose(topicIds: number[], actorUserId: number) {
    const openTopics = await this.prisma.topic.findMany({
      where: {
        id: { in: topicIds },
        status: TopicStatus.OPEN,
      },
      select: { id: true },
    });

    if (openTopics.length === 0) {
      return { updated: 0 };
    }

    const ids = openTopics.map((t) => t.id);
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.topic.updateMany({
        where: { id: { in: ids }, status: TopicStatus.OPEN },
        data: { status: TopicStatus.APPROVED },
      });

      await recordAudit(tx, {
        userId: actorUserId,
        action: 'TOPIC_BULK_CLOSED',
        targetTable: 'topics',
        targetId: ids[0],
        newValue: { topicIds: ids, updated: updated.count },
      });

      return updated;
    });

    return { updated: result.count };
  }

  async bulkWithdraw(topicIds: number[], userId: number, role: Role) {
    const isAdmin = role === Role.ADMIN;
    const lecturerId = isAdmin
      ? undefined
      : await this.requireLecturerProfileId(userId);

    const targets = await this.prisma.topic.findMany({
      where: {
        id: { in: topicIds },
        ...(lecturerId !== undefined && { lecturerId }),
        status: { in: [TopicStatus.PENDING_DEPARTMENT, TopicStatus.PENDING] },
        registrationGroups: {
          none: { status: { not: RegistrationGroupStatus.REJECTED } },
        },
      },
      select: { id: true, status: true },
    });

    if (targets.length === 0) {
      return { updated: 0 };
    }

    const ids = targets.map((t) => t.id);
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.topic.updateMany({
        where: { id: { in: ids } },
        data: { status: TopicStatus.DRAFT },
      });

      await recordAudit(tx, {
        userId,
        action: 'TOPIC_BULK_WITHDRAWN',
        targetTable: 'topics',
        targetId: ids[0],
        newValue: { topicIds: ids, updated: updated.count },
      });

      return updated;
    });

    return { updated: result.count };
  }

  async bulkDelete(topicIds: number[], userId: number, role: Role) {
    const isAdmin = role === Role.ADMIN;
    const lecturerId = isAdmin
      ? undefined
      : await this.requireLecturerProfileId(userId);

    const targets = await this.prisma.topic.findMany({
      where: {
        id: { in: topicIds },
        ...(lecturerId !== undefined && { lecturerId }),
        status: { notIn: [TopicStatus.IN_PROGRESS, TopicStatus.COMPLETED] },
        registrationGroups: {
          none: { status: { not: RegistrationGroupStatus.REJECTED } },
        },
      },
      select: { id: true },
    });

    if (targets.length === 0) {
      return { deleted: 0 };
    }

    const ids = targets.map((t) => t.id);
    const result = await this.prisma.$transaction(async (tx) => {
      await recordAudit(tx, {
        userId,
        action: 'TOPIC_BULK_DELETED',
        targetTable: 'topics',
        targetId: ids[0],
        oldValue: { topicIds: ids },
      });

      return tx.topic.deleteMany({
        where: { id: { in: ids } },
      });
    });

    return { deleted: result.count };
  }

  async bulkReviewDepartment(
    dto: BulkDepartmentReviewDto,
    user: {
      id: number;
      role: Role;
      lecturerProfile?: {
        id: number;
        isHeadOfDepartment: boolean;
        majorId?: number | null;
      } | null;
      customPermissions?: Array<{ permission: string }>;
    },
  ) {
    const hasDeptReviewPerm =
      user.customPermissions !== undefined
        ? user.customPermissions.some(
            (cp) =>
              cp.permission === (SystemPermission.TOPIC_REVIEW_DEPT as string),
          )
        : (user.lecturerProfile?.isHeadOfDepartment ?? false);
    const isHead =
      user.role === Role.ADMIN ||
      (isLecturerRole(user.role) && hasDeptReviewPerm);
    if (!isHead) {
      throw new ForbiddenException(
        'Bạn không có quyền thẩm định đề tài cấp Bộ môn.',
      );
    }

    const topics = await this.prisma.topic.findMany({
      where: { id: { in: dto.topicIds } },
      include: {
        lecturer: {
          select: { id: true, userId: true, fullName: true, majorId: true },
        },
        _count: {
          select: {
            registrationGroups: {
              where: { status: { not: RegistrationGroupStatus.REJECTED } },
            },
          },
        },
      },
    });

    const userMajorId = user.lecturerProfile?.majorId;
    const eligible = topics.filter((topic) => {
      const effectiveMajorId = topic.majorId ?? topic.lecturer.majorId;
      if (userMajorId && effectiveMajorId && effectiveMajorId !== userMajorId) {
        return false;
      }
      const isPending =
        topic.status === TopicStatus.PENDING_DEPARTMENT ||
        topic.status === TopicStatus.PENDING;
      const isApproved =
        topic.status === TopicStatus.APPROVED ||
        topic.status === TopicStatus.APPROVED_OPEN ||
        topic.status === TopicStatus.OPEN;

      if (dto.action === 'APPROVE') return isPending;
      if (dto.action === 'REJECT') return isPending;
      // REQUEST_REVISION applies to pending or approved topics without active groups
      return isPending || (isApproved && topic._count.registrationGroups === 0);
    });

    if (eligible.length === 0) {
      throw new ConflictException(
        'Không có đề tài hợp lệ nào trong tổ chuyên môn của bạn để thực hiện thao tác này.',
      );
    }

    const reviewerId =
      dto.action === 'APPROVE' ? (user.lecturerProfile?.id ?? null) : null;
    const nextStatus =
      dto.action === 'APPROVE'
        ? TopicStatus.APPROVED
        : dto.action === 'REQUEST_REVISION'
          ? TopicStatus.DRAFT
          : TopicStatus.REJECTED;
    const auditAction =
      dto.action === 'APPROVE'
        ? 'TOPIC_DEPARTMENT_APPROVED'
        : dto.action === 'REQUEST_REVISION'
          ? 'TOPIC_DEPARTMENT_REVISION_REQUESTED'
          : 'TOPIC_DEPARTMENT_REJECTED';

    const ids = eligible.map((t) => t.id);

    await this.prisma.$transaction(async (tx) => {
      await tx.topic.updateMany({
        where: { id: { in: ids } },
        data: {
          status: nextStatus,
          departmentReviewerId: reviewerId,
          departmentFeedback: dto.feedback ?? null,
        },
      });

      await recordAudit(tx, {
        userId: user.id,
        action: `${auditAction}_BULK`,
        targetTable: 'topics',
        targetId: ids[0],
        newValue: {
          topicIds: ids,
          status: nextStatus,
          feedback: dto.feedback,
        },
      });
    });

    await this.notifications.notify(
      eligible.map((topic) => ({
        userId: topic.lecturer.userId,
        type: NotificationType.SUBMISSION_FEEDBACK,
        title:
          dto.action === 'APPROVE'
            ? 'Đề tài đã được Bộ môn phê duyệt'
            : dto.action === 'REQUEST_REVISION'
              ? 'Yêu cầu chỉnh sửa đề tài'
              : 'Đề tài bị từ chối',
        content:
          dto.action === 'APPROVE'
            ? `Đề tài "${topic.title}" đã được Tổ trưởng Bộ môn phê duyệt và sẵn sàng chờ Giáo vụ mở đăng ký.`
            : dto.action === 'REQUEST_REVISION'
              ? `Tổ trưởng Bộ môn yêu cầu chỉnh sửa đề tài "${topic.title}".\n\nNội dung: ${dto.feedback}`
              : `Đề tài "${topic.title}" đã bị Tổ trưởng Bộ môn từ chối.\n\nNội dung: ${dto.feedback}`,
        targetId: topic.id,
      })),
    );

    return { updated: ids.length };
  }

  async open(id: number, userId: number) {
    const topic = await this.requireTopic(id);

    if (topic.status !== TopicStatus.APPROVED) {
      throw new ConflictException(
        'Đề tài phải được phê duyệt trước khi mở đăng ký.',
      );
    }

    const opened = await this.setStatus(id, TopicStatus.OPEN);

    const topicForNotice = await this.prisma.topic.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        lecturer: { select: { userId: true } },
        round: {
          select: {
            id: true,
            semesterId: true,
            phase: true,
            registrationStart: true,
            registrationEnd: true,
            semester: { select: { name: true } },
            projectType: { select: { name: true } },
            eligibilities: { select: { cohort: true } },
            _count: { select: { eligibleStudents: true } },
          },
        },
      },
    });

    if (topicForNotice) {
      await this.announceTopicsOpened([topicForNotice], userId);
    }

    return opened;
  }

  async close(id: number) {
    const topic = await this.requireTopic(id);

    if (topic.status !== TopicStatus.OPEN) {
      throw new ConflictException(
        'Chỉ có thể đóng đề tài đang ở trạng thái mở đăng ký.',
      );
    }

    return this.setStatus(id, TopicStatus.APPROVED);
  }

  async submit(id: number, userId: number) {
    const lecturer = await this.requireLecturerProfile(userId);
    const topic = await this.requireTopic(id);

    if (topic.lecturerId !== lecturer.id) {
      throw new ForbiddenException('Bạn không phải chủ sở hữu đề tài này');
    }

    if (topic.status !== TopicStatus.DRAFT) {
      throw new ConflictException(
        'Chỉ có thể gửi duyệt đề tài đang ở trạng thái bản nháp',
      );
    }

    this.similarity.checkTopicSimilarity(id).catch((err) => {
      this.logger.warn(`Failed async similarity check for topic ${id}: ${err}`);
    });

    if (!canHeadAutoApproveOwnTopic(lecturer, topic.majorId)) {
      return this.setStatus(id, TopicStatus.PENDING_DEPARTMENT);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.topic.update({
        where: { id },
        data: {
          status: TopicStatus.APPROVED,
          departmentReviewerId: lecturer.id,
          departmentFeedback: null,
        },
        include: DETAIL_INCLUDE,
      });

      await recordAudit(tx, {
        userId,
        action: 'TOPIC_DEPARTMENT_APPROVED',
        targetTable: 'topics',
        targetId: id,
        oldValue: { status: topic.status },
        newValue: {
          status: TopicStatus.APPROVED,
          departmentReviewerId: lecturer.id,
          autoApproved: true,
        },
      });

      return res;
    });

    return this.presentDetail(updated);
  }

  async withdraw(id: number, userId: number, role: Role) {
    const topic = await this.requireOwnTopic(id, userId, role);

    if (
      topic.status !== TopicStatus.PENDING_DEPARTMENT &&
      topic.status !== TopicStatus.PENDING
    ) {
      throw new ConflictException(
        'Chỉ có thể thu hồi đề tài đang ở trạng thái chờ Bộ môn thẩm định.',
      );
    }

    if (topic.activeGroupCount > 0) {
      throw new ConflictException(
        'Không thể thu hồi đề tài đã có nhóm sinh viên đăng ký.',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.topic.update({
        where: { id },
        data: { status: TopicStatus.DRAFT },
        include: DETAIL_INCLUDE,
      });

      await recordAudit(tx, {
        userId,
        action: 'TOPIC_WITHDRAW',
        targetTable: 'topics',
        targetId: id,
        oldValue: { status: topic.status },
        newValue: { status: TopicStatus.DRAFT },
      });

      return res;
    });

    return this.presentDetail(updated);
  }

  async submitDrafts(userId: number, topicIds?: number[]) {
    const lecturer = await this.requireLecturerProfile(userId);

    const where: Prisma.TopicWhereInput = {
      lecturerId: lecturer.id,
      status: TopicStatus.DRAFT,
      ...(topicIds && topicIds.length > 0 && { id: { in: topicIds } }),
    };

    const draftTopics = await this.prisma.topic.findMany({
      where,
      select: { id: true, title: true, majorId: true },
    });

    if (draftTopics.length === 0) {
      return {
        count: 0,
        approvedCount: 0,
        pendingCount: 0,
        message: 'Không có đề tài bản nháp nào cần gửi duyệt',
      };
    }

    const autoApproveTopics = draftTopics.filter((t) =>
      canHeadAutoApproveOwnTopic(lecturer, t.majorId),
    );
    const pendingTopics = draftTopics.filter(
      (t) => !canHeadAutoApproveOwnTopic(lecturer, t.majorId),
    );

    await this.prisma.$transaction(async (tx) => {
      if (autoApproveTopics.length > 0) {
        await tx.topic.updateMany({
          where: { id: { in: autoApproveTopics.map((t) => t.id) } },
          data: {
            status: TopicStatus.APPROVED,
            departmentReviewerId: lecturer.id,
            departmentFeedback: null,
          },
        });

        for (const t of autoApproveTopics) {
          await recordAudit(tx, {
            userId,
            action: 'TOPIC_DEPARTMENT_APPROVED',
            targetTable: 'topics',
            targetId: t.id,
            oldValue: { status: TopicStatus.DRAFT },
            newValue: {
              status: TopicStatus.APPROVED,
              departmentReviewerId: lecturer.id,
              autoApproved: true,
            },
          });
        }
      }

      if (pendingTopics.length > 0) {
        await tx.topic.updateMany({
          where: { id: { in: pendingTopics.map((t) => t.id) } },
          data: { status: TopicStatus.PENDING_DEPARTMENT },
        });
      }
    });

    for (const t of draftTopics) {
      this.similarity.checkTopicSimilarity(t.id).catch((err) => {
        this.logger.warn(
          `Failed async similarity check for topic ${t.id}: ${err}`,
        );
      });
    }

    let message: string;
    if (autoApproveTopics.length > 0 && pendingTopics.length > 0) {
      message = `Đã tự động phê duyệt ${autoApproveTopics.length} đề tài (TTBM) và gửi ${pendingTopics.length} đề tài lên Bộ môn thẩm định.`;
    } else if (autoApproveTopics.length > 0) {
      message =
        autoApproveTopics.length === 1
          ? 'Đề tài đã được tự động phê duyệt (TTBM), sẵn sàng chờ Giáo vụ mở đăng ký.'
          : `Đã tự động phê duyệt ${autoApproveTopics.length} đề tài (TTBM), sẵn sàng chờ Giáo vụ mở đăng ký.`;
    } else {
      message = `Đã gửi duyệt thành công ${pendingTopics.length} đề tài cho Bộ môn.`;
    }

    return {
      count: draftTopics.length,
      approvedCount: autoApproveTopics.length,
      pendingCount: pendingTopics.length,
      message,
    };
  }

  async reviewDepartment(
    id: number,
    dto: DepartmentReviewDto,
    user: {
      id: number;
      role: Role;
      lecturerProfile?: {
        id: number;
        isHeadOfDepartment: boolean;
        majorId?: number | null;
      } | null;
      customPermissions?: Array<{ permission: string }>;
    },
  ) {
    const hasDeptReviewPerm =
      user.customPermissions !== undefined
        ? user.customPermissions.some(
            (cp) =>
              cp.permission === (SystemPermission.TOPIC_REVIEW_DEPT as string),
          )
        : (user.lecturerProfile?.isHeadOfDepartment ?? false);
    const isHead =
      user.role === Role.ADMIN ||
      (isLecturerRole(user.role) && hasDeptReviewPerm);
    if (!isHead) {
      throw new ForbiddenException(
        'Bạn không có quyền thẩm định đề tài cấp Bộ môn.',
      );
    }

    const topic = await this.prisma.topic.findUnique({
      where: { id },
      include: {
        lecturer: {
          select: { id: true, userId: true, fullName: true, majorId: true },
        },
        major: true,
        _count: {
          select: {
            registrationGroups: {
              where: { status: { not: RegistrationGroupStatus.REJECTED } },
            },
          },
        },
      },
    });

    if (!topic) throw new NotFoundException('Không tìm thấy đề tài');

    const effectiveMajorId = topic.majorId ?? topic.lecturer.majorId;
    if (user.lecturerProfile?.majorId && effectiveMajorId) {
      if (effectiveMajorId !== user.lecturerProfile.majorId) {
        throw new ForbiddenException(
          'Bạn chỉ có quyền thẩm định các đề tài thuộc Tổ chuyên môn của mình',
        );
      }
    }

    const isPending =
      topic.status === TopicStatus.PENDING_DEPARTMENT ||
      topic.status === TopicStatus.PENDING;
    const isApproved =
      topic.status === TopicStatus.APPROVED ||
      topic.status === TopicStatus.APPROVED_OPEN ||
      topic.status === TopicStatus.OPEN;

    if (!isPending && !isApproved) {
      throw new ConflictException(
        'Chỉ có thể thẩm định đề tài đang ở trạng thái Chờ Bộ môn duyệt hoặc Đã duyệt.',
      );
    }

    if (isApproved) {
      if (topic._count.registrationGroups > 0) {
        throw new ConflictException(
          'Không thể hủy duyệt hoặc yêu cầu sửa đề tài đã có nhóm sinh viên đăng ký.',
        );
      }
      if (dto.action === 'APPROVE') {
        throw new ConflictException('Đề tài này đã được phê duyệt trước đó.');
      }
    }

    let nextStatus: TopicStatus;
    let auditAction: string;
    let notifTitle: string;
    let notifContent: string;
    let reviewerId: number | null = user.lecturerProfile?.id ?? null;

    if (dto.action === 'APPROVE') {
      nextStatus = TopicStatus.APPROVED;
      auditAction = 'TOPIC_DEPARTMENT_APPROVED';
      notifTitle = 'Đề tài đã được Bộ môn phê duyệt';
      notifContent = `Đề tài "${topic.title}" đã được Tổ trưởng Bộ môn phê duyệt và chuyển sang trạng thái Đã duyệt, sẵn sàng chờ Giáo vụ mở đăng ký.${dto.feedback ? `\n\nNội dung: ${dto.feedback}` : ''}`;
    } else if (dto.action === 'REQUEST_REVISION') {
      nextStatus = TopicStatus.DRAFT;
      auditAction = isApproved
        ? 'TOPIC_DEPARTMENT_APPROVAL_REVOKED'
        : 'TOPIC_DEPARTMENT_REVISION_REQUESTED';
      reviewerId = null;
      notifTitle = isApproved
        ? 'Bộ môn hủy duyệt đề tài và yêu cầu chỉnh sửa'
        : 'Yêu cầu chỉnh sửa đề tài';
      notifContent = isApproved
        ? `Tổ trưởng Bộ môn đã hủy duyệt đề tài "${topic.title}" và yêu cầu bạn chỉnh sửa lại.${dto.feedback ? `\n\nNội dung: ${dto.feedback}` : ''}`
        : `Tổ trưởng Bộ môn yêu cầu chỉnh sửa đề tài "${topic.title}".\n\nNội dung: ${dto.feedback}`;
    } else {
      nextStatus = TopicStatus.REJECTED;
      auditAction = 'TOPIC_DEPARTMENT_REJECTED';
      reviewerId = null;
      notifTitle = 'Đề tài bị từ chối';
      notifContent = `Đề tài "${topic.title}" đã bị Tổ trưởng Bộ môn từ chối.\n\nNội dung: ${dto.feedback}`;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.topic.update({
        where: { id },
        data: {
          status: nextStatus,
          departmentReviewerId: reviewerId,
          departmentFeedback: dto.feedback ?? null,
        },
        include: DETAIL_INCLUDE,
      });

      await recordAudit(tx, {
        userId: user.id,
        action: auditAction,
        targetTable: 'topics',
        targetId: id,
        oldValue: { status: topic.status },
        newValue: {
          status: nextStatus,
          departmentReviewerId: reviewerId,
          feedback: dto.feedback,
        },
      });

      return res;
    });

    await this.notifications.notify([
      {
        userId: topic.lecturer.userId,
        type: NotificationType.SUBMISSION_FEEDBACK,
        title: notifTitle,
        content: notifContent,
        targetId: id,
      },
    ]);

    return this.presentDetail(updated);
  }

  private async setStatus(id: number, status: TopicStatus) {
    const topic = await this.prisma.topic.update({
      where: { id },
      data: { status },
      include: DETAIL_INCLUDE,
    });

    return this.presentDetail(topic);
  }

  private async announceTopicsOpened(
    topics: Array<{
      id: number;
      title: string;
      lecturer: { userId: number };
      round: {
        id: number;
        semesterId: number;
        phase: RoundPhase;
        registrationStart: Date;
        registrationEnd: Date;
        semester: { name: string };
        projectType: { name: string };
        eligibilities: { cohort: string }[];
        _count?: { eligibleStudents: number };
      };
    }>,
    actorUserId?: number,
  ) {
    const byLecturer = new Map<number, Array<{ id: number; title: string }>>();
    const roundMap = new Map<number, (typeof topics)[number]['round']>();

    for (const topic of topics) {
      roundMap.set(topic.round.id, topic.round);
      if (topic.lecturer.userId === actorUserId) continue;
      const list = byLecturer.get(topic.lecturer.userId) ?? [];
      list.push({ id: topic.id, title: topic.title });
      byLecturer.set(topic.lecturer.userId, list);
    }

    const lecturerNotices = Array.from(byLecturer.entries()).map(
      ([lecturerUserId, items]) => ({
        userId: lecturerUserId,
        type: NotificationType.DEADLINE_REMINDER,
        title: 'Đề tài đã được mở đăng ký',
        content:
          items.length === 1
            ? `Đề tài "${items[0].title}" đã được mở cổng đăng ký cho sinh viên.`
            : `Giáo vụ đã mở cổng đăng ký cho ${items.length} đề tài của bạn trong học kỳ.`,
        targetId: items.length === 1 ? items[0].id : null,
      }),
    );

    const rounds = Array.from(roundMap.values());
    const resolvedPhases = await this.phases.resolveMany(rounds);
    const studentNotices = [];

    for (const round of rounds) {
      const phase = resolvedPhases.get(round.id) ?? round.phase;
      if (phase !== RoundPhase.OPEN && phase !== RoundPhase.EXTENDED) continue;

      const userIds = await this.notifications.studentsWithoutGroupIn({
        roundId: round.id,
        hasSpecificRoster: (round._count?.eligibleStudents ?? 0) > 0,
        semesterId: round.semesterId,
        cohorts: round.eligibilities.map((e) => e.cohort),
      });

      studentNotices.push(
        ...buildRoundOpenedNotices(round.id, userIds, {
          semesterName: round.semester.name,
          projectTypeName: round.projectType.name,
          endDate: formatDate(round.registrationEnd),
        }),
      );
    }

    await this.notifications.notify([...lecturerNotices, ...studentNotices]);
  }

  private async presentDetail<T extends TopicWithGroups>(topic: T) {
    const phases = await this.phases.resolveMany([topic.round]);

    const presented = withActiveGroup(
      topic,
      phases.get(topic.round.id) ?? topic.round.phase,
    );

    return {
      ...presented,
      attachments: topic.sourceProposal?.attachments ?? [],
    };
  }

  private async requireTopic(id: number) {
    const topic = await this.prisma.topic.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        status: true,
        lecturerId: true,
        majorId: true,
        semesterId: true,
        _count: {
          select: {
            registrationGroups: {
              where: { status: { not: RegistrationGroupStatus.REJECTED } },
            },
          },
        },
      },
    });

    if (!topic) throw new NotFoundException('Không tìm thấy đề tài.');

    return { ...topic, activeGroupCount: topic._count.registrationGroups };
  }

  private async requireOwnTopic(id: number, userId: number, role: Role) {
    const topic = await this.requireTopic(id);

    if (role === Role.ADMIN || (role as any) === 'GVCN') return topic;

    const lecturerId = await this.requireLecturerProfileId(userId);

    if (topic.lecturerId !== lecturerId) {
      throw new ForbiddenException(
        'Đề tài này thuộc quyền quản lý của giảng viên khác.',
      );
    }

    return topic;
  }

  private async requireLecturerProfile(userId: number) {
    const profile = await this.prisma.lecturerProfile.findUnique({
      where: { userId },
      select: { id: true, isHeadOfDepartment: true, majorId: true },
    });

    if (!profile) {
      throw new ForbiddenException(
        'Tài khoản chưa được liên kết với hồ sơ giảng viên.',
      );
    }

    return profile;
  }

  private async requireLecturerProfileId(userId: number) {
    return (await this.requireLecturerProfile(userId)).id;
  }

  private async requireSemester(id: number) {
    const semester = await this.prisma.semester.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!semester)
      throw new NotFoundException(`Không tìm thấy học kỳ mã #${id}`);
  }
}

function isLecturerRole(role: Role): boolean {
  return role === Role.LECTURER || role === Role.GVCN;
}

function canHeadAutoApproveOwnTopic(
  lecturer: { isHeadOfDepartment: boolean; majorId: number | null },
  topicMajorId: number | null,
): boolean {
  if (!lecturer.isHeadOfDepartment) return false;
  const effectiveMajorId = topicMajorId ?? lecturer.majorId;
  return (
    !lecturer.majorId ||
    !effectiveMajorId ||
    effectiveMajorId === lecturer.majorId
  );
}

function visibleStatusFilter(
  role: Role,
  requested: TopicStatus | undefined,
): Prisma.EnumTopicStatusFilter | undefined {
  if (role === Role.STUDENT) {
    if (requested && !canSee(requested, role)) {
      // Asking for drafts or unapproved topics as a student is answered with an empty page
      return { in: [] };
    }
    return requested ? { equals: requested } : { in: [...PUBLISHED_STATUSES] };
  }

  // Non-students (ADMIN or LECTURER browsing registry)
  // Only topics that have passed TTBM review should appear in the registry.
  const registryStatuses: TopicStatus[] = [
    TopicStatus.APPROVED,
    TopicStatus.APPROVED_OPEN,
    TopicStatus.OPEN,
    TopicStatus.ASSIGNED,
    TopicStatus.IN_PROGRESS,
    TopicStatus.COMPLETED,
  ];
  if (requested) {
    if (!registryStatuses.includes(requested)) {
      return { in: [] };
    }
    return { equals: requested };
  }

  return { in: registryStatuses };
}

function canSee(status: TopicStatus, role: Role): boolean {
  if (status === TopicStatus.DRAFT) return false;
  if (role !== Role.STUDENT) return true;

  return (PUBLISHED_STATUSES as readonly TopicStatus[]).includes(status);
}
