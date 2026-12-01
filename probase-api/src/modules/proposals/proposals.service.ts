import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  GroupMemberStatus,
  Prisma,
  RegistrationGroupStatus,
  Role,
  TopicProposalStatus,
  TopicStatus,
} from '../../../generated/prisma/client';
import { CloudinaryService } from '../../core/cloudinary/cloudinary.service';
import { MentoringLoadService } from '../lecturers/mentoring-load.service';
import { NotificationsService } from '../../core/notifications/notifications.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { RoundPhaseService } from '../rounds/round-phase.service';
import { RoundsService } from '../rounds/rounds.service';
import { CreateProposalDto } from './dto/create-proposal.dto';
import {
  AcceptProposalDto,
  RejectProposalDto,
} from './dto/answer-proposal.dto';
import {
  CreateProposalCommentDto,
  UpdateProposalCommentDto,
} from './dto/proposal-comment.dto';
import { QueryProposalsDto } from './dto/query-proposals.dto';
import { UpdateProposalDto } from './dto/update-proposal.dto';

const PROPOSAL_SELECT = {
  id: true,
  status: true,
  title: true,
  description: true,
  expectedOutcomes: true,
  maxStudents: true,
  lecturerFeedback: true,
  createdAt: true,
  updatedAt: true,
  semester: { select: { id: true, name: true, code: true } },
  projectType: { select: { id: true, name: true, code: true } },
  categoryId: true,
  category: { select: { id: true, name: true, code: true } },
  student: {
    select: {
      id: true,
      fullName: true,
      studentCode: true,
      class: true,
      user: { select: { avatarUrl: true } },
    },
  },
  requestedLecturer: {
    select: { id: true, fullName: true, academicTitle: true },
  },
  acceptedByLecturer: {
    select: { id: true, fullName: true, academicTitle: true },
  },
  attachments: {
    select: {
      id: true,
      fileUrl: true,
      filePublicId: true,
      fileName: true,
      fileSize: true,
      fileType: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'asc' },
  },
  comments: {
    select: {
      id: true,
      proposalId: true,
      authorId: true,
      content: true,
      createdAt: true,
      updatedAt: true,
      reactions: {
        select: {
          id: true,
          userId: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              role: true,
              studentProfile: { select: { fullName: true } },
              lecturerProfile: {
                select: { fullName: true, academicTitle: true },
              },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      },
      author: {
        select: {
          id: true,
          role: true,
          avatarUrl: true,
          studentProfile: { select: { fullName: true } },
          lecturerProfile: { select: { fullName: true, academicTitle: true } },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  },
  // What the yes turned into. Its status matters as much as its id: a topic
  // accepted by a lecturer still waits on the faculty office, and a student
  // staring at a register button that is not there deserves to know which of the
  // two is holding it up.
  convertedTopic: { select: { id: true, title: true, status: true } },
} satisfies Prisma.TopicProposalSelect;

type ProposalRow = Prisma.TopicProposalGetPayload<{
  select: typeof PROPOSAL_SELECT;
}>;

@Injectable()
export class ProposalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rounds: RoundsService,
    private readonly phases: RoundPhaseService,
    private readonly notifications: NotificationsService,
    private readonly mentoring: MentoringLoadService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  async create(dto: CreateProposalDto, userId: number) {
    const student = await this.requireStudent(userId);
    const semester = await this.requireActiveSemester();
    const round = await this.rounds.requireRoundFor(
      semester.id,
      dto.projectTypeId,
    );

    const eligible = await this.rounds.eligibleRoundIds(userId, [semester.id]);
    if (!eligible.includes(round.id)) {
      throw new ForbiddenException(
        'Khoá của bạn không mở loại đồ án này trong học kỳ hiện tại',
      );
    }

    await this.phases.requireCanPropose(round.id, student.id);
    await this.requireNoGroup(student.id, semester.id);
    await this.requireNoAcceptedProposal(student.id, semester.id);
    await this.requireNoPendingProposal(student.id);

    const lecturer = await this.requireLecturer(dto.requestedLecturerId);

    const isDraft = Boolean(dto.isDraft);
    const status = isDraft
      ? TopicProposalStatus.DRAFT
      : TopicProposalStatus.PENDING;

    const proposal = await this.prisma.topicProposal.create({
      data: {
        semesterId: semester.id,
        studentId: student.id,
        projectTypeId: dto.projectTypeId,
        requestedLecturerId: lecturer.id,
        title: dto.title,
        description: dto.description,
        expectedOutcomes: dto.expectedOutcomes,
        maxStudents: dto.maxStudents ?? 1,
        status,
      },
      select: PROPOSAL_SELECT,
    });

    if (!isDraft) {
      await this.notifications.notify([
        {
          userId: lecturer.userId,
          type: 'PROPOSAL_SUBMITTED',
          title: 'Có đề xuất đề tài mới',
          content: `${student.fullName} đề xuất đề tài "${proposal.title}" và đang chờ bạn trả lời.`,
          targetId: proposal.id,
        },
      ]);
    }

    return render(proposal);
  }

  async findAll(query: QueryProposalsDto, userId: number, role: Role) {
    const statusFilter =
      query.status === TopicProposalStatus.PENDING
        ? {
            in: [
              TopicProposalStatus.PENDING,
              TopicProposalStatus.NEEDS_REVISION,
            ],
          }
        : query.status;

    const where: Prisma.TopicProposalWhereInput = {
      ...(query.status && { status: statusFilter }),
      ...(query.semesterId && { semesterId: query.semesterId }),
    };

    if (role === Role.STUDENT) {
      where.studentId = (await this.requireStudent(userId)).id;
    } else if (role === Role.LECTURER || role === Role.GVCN) {
      where.requestedLecturerId = (
        await this.requireOwnLecturerProfile(userId)
      ).id;
      // Lecturers never see drafts
      where.status = query.status
        ? query.status === TopicProposalStatus.DRAFT
          ? { not: TopicProposalStatus.DRAFT }
          : statusFilter
        : { not: TopicProposalStatus.DRAFT };
    }

    const [items, total] = await Promise.all([
      this.prisma.topicProposal.findMany({
        where,
        select: PROPOSAL_SELECT,
        // Pending first, then newest: a lecturer opens this screen to answer
        // what is waiting, not to browse what they answered last month.
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.topicProposal.count({ where }),
    ]);

    return {
      items: items.map(render),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
    };
  }

  async findOne(id: number, userId: number, role: Role) {
    const proposal = await this.requireProposal(id);

    if (!(await this.canView(proposal.id, userId, role))) {
      throw new NotFoundException('Không tìm thấy đề xuất');
    }

    return render(proposal);
  }

  async update(id: number, dto: UpdateProposalDto, userId: number) {
    const student = await this.requireStudent(userId);
    const proposal = await this.requireProposal(id);

    await this.requireOwnPending(id, student.id, proposal.status);

    const nextStatus =
      proposal.status === TopicProposalStatus.NEEDS_REVISION
        ? TopicProposalStatus.PENDING
        : undefined;

    const updated = await this.prisma.topicProposal.update({
      where: { id },
      data: {
        ...dto,
        ...(nextStatus ? { status: nextStatus } : {}),
      },
      select: PROPOSAL_SELECT,
    });

    if (
      proposal.status !== TopicProposalStatus.DRAFT &&
      proposal.requestedLecturer
    ) {
      const lecturer = await this.prisma.lecturerProfile.findUnique({
        where: { id: proposal.requestedLecturer.id },
        select: { userId: true },
      });

      if (lecturer) {
        await this.notifications.notify([
          {
            userId: lecturer.userId,
            type: 'PROPOSAL_SUBMITTED',
            title: 'Cập nhật đề xuất đề tài',
            content: `Sinh viên ${student.fullName} (${student.studentCode}) đã cập nhật nội dung đề xuất "${updated.title}". Mời thầy/cô xem lại.`,
            targetId: updated.id,
          },
        ]);
      }
    }

    return render(updated);
  }

  async submit(id: number, userId: number) {
    const student = await this.requireStudent(userId);
    const proposal = await this.requireProposal(id);

    if (proposal.studentId !== student.id) {
      throw new NotFoundException('Không tìm thấy đề xuất');
    }

    if (proposal.status !== TopicProposalStatus.DRAFT) {
      throw new ConflictException('Đề xuất này đã được gửi rồi');
    }

    await this.requireNoGroup(student.id, proposal.semesterId);
    await this.requireNoAcceptedProposal(student.id, proposal.semesterId);

    const updated = await this.prisma.topicProposal.update({
      where: { id },
      data: { status: TopicProposalStatus.PENDING },
      select: PROPOSAL_SELECT,
    });

    if (updated.requestedLecturer) {
      const lecturer = await this.prisma.lecturerProfile.findUnique({
        where: { id: updated.requestedLecturer.id },
        select: { userId: true },
      });

      if (lecturer) {
        await this.notifications.notify([
          {
            userId: lecturer.userId,
            type: 'PROPOSAL_SUBMITTED',
            title: 'Có đề xuất đề tài mới',
            content: `${student.fullName} đề xuất đề tài "${updated.title}" và đang chờ bạn trả lời.`,
            targetId: updated.id,
          },
        ]);
      }
    }

    return render(updated);
  }

  async remove(id: number, userId: number) {
    const student = await this.requireStudent(userId);
    const proposal = await this.requireProposal(id);

    await this.requireOwnPending(id, student.id, proposal.status);

    const attachments = await this.prisma.proposalAttachment.findMany({
      where: { proposalId: id },
    });

    for (const att of attachments) {
      await this.cloudinary.destroy(
        att.filePublicId,
        att.fileType === 'IMAGE' ? 'image' : 'raw',
      );
    }

    await this.prisma.$transaction([
      this.prisma.notification.deleteMany({
        where: {
          type: {
            in: [
              'PROPOSAL_SUBMITTED',
              'PROPOSAL_RESUBMITTED',
              'PROPOSAL_REVISION_REQUESTED',
            ],
          },
          targetId: id,
        },
      }),
      this.prisma.topicProposal.delete({ where: { id } }),
    ]);

    return { message: 'Đã rút lại đề xuất' };
  }

  async accept(id: number, dto: AcceptProposalDto, userId: number) {
    const lecturer = await this.requireOwnLecturerProfile(userId);
    const proposal = await this.requireAnswerable(id, lecturer.id);

    const round = await this.rounds.requireRoundFor(
      proposal.semesterId,
      proposal.projectTypeId,
    );
    await this.phases.requireCanAcceptProposal(round.id);

    // Last of the three gates, and the only one about the lecturer rather than
    // the calendar. Checked here rather than when the student registers: the
    // ceiling is the faculty's arrangement with this lecturer, and a student
    // turned away at the register button for it would be paying for a
    // conversation they were never part of.
    await this.mentoring.requireRoomForOneMore(lecturer, proposal.semesterId);

    const topic = await this.prisma.$transaction(async (tx) => {
      const officialTitle = dto.officialTitle?.trim() || proposal.title;
      const created = await tx.topic.create({
        data: {
          semesterId: proposal.semesterId,
          roundId: round.id,
          lecturerId: lecturer.id,
          majorId: proposal.student.majorId ?? lecturer.majorId ?? null,
          categoryId: proposal.categoryId ?? null,
          sourceProposalId: proposal.id,
          title: officialTitle,
          description: proposal.description,
          expectedOutcomes: proposal.expectedOutcomes,
          maxStudents: dto.maxStudents,
          status: TopicStatus.DRAFT,
        },
        select: { id: true, title: true },
      });

      await tx.topicProposal.update({
        where: { id },
        data: {
          title: officialTitle,
          maxStudents: dto.maxStudents,
          status: TopicProposalStatus.ACCEPTED,
          acceptedByLecturerId: lecturer.id,
        },
      });

      return created;
    });

    await this.notifications.notify([
      {
        userId: proposal.student.userId,
        type: 'PROPOSAL_ACCEPTED',
        title: 'Đề xuất của bạn đã được nhận',
        content: `${lecturerName(lecturer)} nhận hướng dẫn đề tài "${topic.title}". Đề tài đã được lưu vào danh sách của GV và sẽ được gửi Bộ môn thẩm định.`,
        targetId: proposal.id,
      },
    ]);

    return this.findOne(id, userId, Role.LECTURER);
  }

  async reject(id: number, dto: RejectProposalDto, userId: number) {
    const lecturer = await this.requireOwnLecturerProfile(userId);
    const proposal = await this.requireAnswerable(id, lecturer.id);

    const updated = await this.prisma.topicProposal.update({
      where: { id },
      data: {
        status: TopicProposalStatus.REJECTED,
        acceptedByLecturerId: null,
        lecturerFeedback: dto.feedback,
      },
      select: PROPOSAL_SELECT,
    });

    await this.notifications.notify([
      {
        userId: proposal.student.userId,
        type: 'PROPOSAL_REJECTED',
        title: 'Đề xuất chưa được nhận',
        content: `${lecturerName(lecturer)} chưa nhận đề tài "${proposal.title}". Mở đề xuất để đọc nhận xét.`,
        targetId: proposal.id,
      },
    ]);

    return render(updated);
  }

  async addComment(
    id: number,
    dto: CreateProposalCommentDto,
    userId: number,
    role: Role,
  ) {
    const proposal = await this.requireProposal(id);

    if (!(await this.canView(proposal.id, userId, role))) {
      throw new NotFoundException('Không tìm thấy đề xuất');
    }

    if (
      proposal.status === TopicProposalStatus.ACCEPTED ||
      proposal.status === TopicProposalStatus.REJECTED
    ) {
      throw new ConflictException(
        'Đề xuất này đã được chốt kết quả nên không thể gửi thêm trao đổi.',
      );
    }

    const comment = await this.prisma.proposalComment.create({
      data: {
        proposalId: id,
        authorId: userId,
        content: dto.content.trim(),
      },
      include: {
        author: {
          select: {
            id: true,
            role: true,
            avatarUrl: true,
            studentProfile: { select: { fullName: true } },
            lecturerProfile: {
              select: { fullName: true, academicTitle: true },
            },
          },
        },
      },
    });

    // Auto-notify the other party
    if (role === Role.LECTURER && proposal.student) {
      if (proposal.status === TopicProposalStatus.PENDING) {
        await this.prisma.topicProposal.update({
          where: { id },
          data: { status: TopicProposalStatus.NEEDS_REVISION },
        });
      }

      const lecturer = await this.prisma.lecturerProfile.findFirst({
        where: { userId },
        select: { fullName: true, academicTitle: true },
      });
      const commentPreview =
        dto.content.trim().length > 200
          ? `${dto.content.trim().slice(0, 200)}...`
          : dto.content.trim();

      await this.notifications.notify([
        {
          userId: proposal.student.userId,
          type: 'PROPOSAL_COMMENTED',
          title: 'Nhận xét đề xuất đề tài',
          content: `${lecturerName(lecturer ?? { fullName: 'Giảng viên', academicTitle: null })} đã gửi nhận xét cho đề xuất "${proposal.title}":\n\n"${commentPreview}"`,
          targetId: proposal.id,
        },
      ]);
    } else if (role === Role.STUDENT && proposal.requestedLecturer) {
      const lecturer = await this.prisma.lecturerProfile.findUnique({
        where: { id: proposal.requestedLecturer.id },
        select: { userId: true },
      });
      if (lecturer) {
        const commentPreview =
          dto.content.trim().length > 200
            ? `${dto.content.trim().slice(0, 200)}...`
            : dto.content.trim();

        await this.notifications.notify([
          {
            userId: lecturer.userId,
            type: 'PROPOSAL_COMMENTED',
            title: 'Phản hồi nhận xét đề xuất',
            content: `Sinh viên ${proposal.student.fullName} (${proposal.student.studentCode}) đã phản hồi cho đề xuất "${proposal.title}":\n\n"${commentPreview}"`,
            targetId: proposal.id,
          },
        ]);
      }
    }

    const authorName = comment.author.lecturerProfile
      ? lecturerName(comment.author.lecturerProfile)
      : (comment.author.studentProfile?.fullName ?? 'Người dùng');

    return {
      id: comment.id,
      proposalId: comment.proposalId,
      authorId: comment.authorId,
      content: comment.content,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
      author: {
        id: comment.author.id,
        fullName: authorName,
        avatarUrl: comment.author.avatarUrl,
        role: comment.author.role,
      },
      reactions: [],
    };
  }

  async updateComment(
    proposalId: number,
    commentId: number,
    dto: UpdateProposalCommentDto,
    userId: number,
    role: Role,
  ) {
    const proposal = await this.requireProposal(proposalId);

    if (!(await this.canView(proposal.id, userId, role))) {
      throw new NotFoundException('Không tìm thấy đề xuất');
    }

    if (
      proposal.status === TopicProposalStatus.ACCEPTED ||
      proposal.status === TopicProposalStatus.REJECTED
    ) {
      throw new ConflictException(
        'Đề xuất này đã được chốt kết quả nên không thể chỉnh sửa nhận xét.',
      );
    }

    const comment = await this.prisma.proposalComment.findUnique({
      where: { id: commentId },
      include: {
        author: {
          select: {
            id: true,
            role: true,
            avatarUrl: true,
            studentProfile: { select: { fullName: true } },
            lecturerProfile: {
              select: { fullName: true, academicTitle: true },
            },
          },
        },
      },
    });

    if (!comment || comment.proposalId !== proposalId) {
      throw new NotFoundException('Không tìm thấy nhận xét');
    }

    if (comment.authorId !== userId) {
      throw new ForbiddenException(
        'Bạn chỉ có quyền chỉnh sửa nhận xét do chính mình gửi.',
      );
    }

    const updated = await this.prisma.proposalComment.update({
      where: { id: commentId },
      data: { content: dto.content.trim() },
      include: {
        author: {
          select: {
            id: true,
            role: true,
            avatarUrl: true,
            studentProfile: { select: { fullName: true } },
            lecturerProfile: {
              select: { fullName: true, academicTitle: true },
            },
          },
        },
        reactions: {
          select: {
            id: true,
            userId: true,
            createdAt: true,
            user: {
              select: {
                id: true,
                role: true,
                studentProfile: { select: { fullName: true } },
                lecturerProfile: {
                  select: { fullName: true, academicTitle: true },
                },
              },
            },
          },
        },
      },
    });

    const authorName = updated.author.lecturerProfile
      ? lecturerName(updated.author.lecturerProfile)
      : (updated.author.studentProfile?.fullName ?? 'Người dùng');

    return {
      id: updated.id,
      proposalId: updated.proposalId,
      authorId: updated.authorId,
      content: updated.content,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
      author: {
        id: updated.author.id,
        fullName: authorName,
        avatarUrl: updated.author.avatarUrl,
        role: updated.author.role,
      },
      reactions: updated.reactions.map((r) => ({
        id: r.id,
        userId: r.userId,
        createdAt: r.createdAt,
        user: {
          id: r.user.id,
          fullName: r.user.lecturerProfile
            ? lecturerName(r.user.lecturerProfile)
            : (r.user.studentProfile?.fullName ?? 'Người dùng'),
          role: r.user.role,
        },
      })),
    };
  }

  async deleteComment(
    proposalId: number,
    commentId: number,
    userId: number,
    role: Role,
  ) {
    const proposal = await this.requireProposal(proposalId);

    if (!(await this.canView(proposal.id, userId, role))) {
      throw new NotFoundException('Không tìm thấy đề xuất');
    }

    if (
      proposal.status === TopicProposalStatus.ACCEPTED ||
      proposal.status === TopicProposalStatus.REJECTED
    ) {
      throw new ConflictException(
        'Đề xuất này đã được chốt kết quả nên không thể xóa nhận xét.',
      );
    }

    const comment = await this.prisma.proposalComment.findUnique({
      where: { id: commentId },
    });

    if (!comment || comment.proposalId !== proposalId) {
      throw new NotFoundException('Không tìm thấy nhận xét');
    }

    if (comment.authorId !== userId) {
      throw new ForbiddenException(
        'Bạn chỉ có quyền xóa nhận xét do chính mình gửi.',
      );
    }

    await this.prisma.proposalComment.delete({
      where: { id: commentId },
    });

    return { success: true };
  }

  async toggleCommentReaction(
    proposalId: number,
    commentId: number,
    userId: number,
    role: Role,
  ) {
    const proposal = await this.requireProposal(proposalId);

    if (!(await this.canView(proposal.id, userId, role))) {
      throw new NotFoundException('Không tìm thấy đề xuất');
    }

    if (
      proposal.status === TopicProposalStatus.ACCEPTED ||
      proposal.status === TopicProposalStatus.REJECTED
    ) {
      throw new ConflictException(
        'Đề xuất này đã được chốt kết quả nên không thể tương tác thêm.',
      );
    }

    const comment = await this.prisma.proposalComment.findUnique({
      where: { id: commentId },
    });

    if (!comment || comment.proposalId !== proposalId) {
      throw new NotFoundException('Không tìm thấy nhận xét');
    }

    const existingReaction =
      await this.prisma.proposalCommentReaction.findUnique({
        where: {
          commentId_userId: {
            commentId,
            userId,
          },
        },
      });

    if (existingReaction) {
      await this.prisma.proposalCommentReaction.delete({
        where: { id: existingReaction.id },
      });
    } else {
      await this.prisma.proposalCommentReaction.create({
        data: {
          commentId,
          userId,
        },
      });
    }

    const updatedReactions = await this.prisma.proposalCommentReaction.findMany(
      {
        where: { commentId },
        select: {
          id: true,
          userId: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              role: true,
              studentProfile: { select: { fullName: true } },
              lecturerProfile: {
                select: { fullName: true, academicTitle: true },
              },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      },
    );

    return updatedReactions.map((r) => ({
      id: r.id,
      userId: r.userId,
      createdAt: r.createdAt,
      user: {
        id: r.user.id,
        fullName: r.user.lecturerProfile
          ? lecturerName(r.user.lecturerProfile)
          : (r.user.studentProfile?.fullName ?? 'Người dùng'),
        role: r.user.role,
      },
    }));
  }

  async uploadAttachment(
    id: number,
    file: Express.Multer.File,
    userId: number,
  ) {
    const student = await this.requireStudent(userId);
    const proposal = await this.requireProposal(id);

    await this.requireOwnPending(id, student.id, proposal.status);

    const count = await this.prisma.proposalAttachment.count({
      where: { proposalId: id },
    });
    if (count >= 5) {
      throw new BadRequestException(
        'Mỗi đề xuất chỉ được đính kèm tối đa 5 tệp.',
      );
    }

    const stored = await this.cloudinary.uploadProposalAttachment(file);

    return this.prisma.proposalAttachment.create({
      data: {
        proposalId: id,
        fileUrl: stored.url,
        filePublicId: stored.publicId,
        fileName: stored.fileName,
        fileSize: stored.bytes,
        fileType: stored.fileType,
      },
      select: {
        id: true,
        fileUrl: true,
        filePublicId: true,
        fileName: true,
        fileSize: true,
        fileType: true,
        createdAt: true,
      },
    });
  }

  async removeAttachment(id: number, attachmentId: number, userId: number) {
    const student = await this.requireStudent(userId);
    const proposal = await this.requireProposal(id);

    await this.requireOwnPending(id, student.id, proposal.status);

    const attachment = await this.prisma.proposalAttachment.findFirst({
      where: { id: attachmentId, proposalId: id },
    });

    if (!attachment) {
      throw new NotFoundException('Không tìm thấy tệp đính kèm');
    }

    await this.cloudinary.destroy(
      attachment.filePublicId,
      attachment.fileType === 'IMAGE' ? 'image' : 'raw',
    );

    await this.prisma.proposalAttachment.delete({
      where: { id: attachmentId },
    });

    return { message: 'Đã xoá tệp đính kèm' };
  }

  // ── guards ────────────────────────────────────────────────

  private async requireStudent(userId: number) {
    const student = await this.prisma.studentProfile.findUnique({
      where: { userId },
      select: { id: true, fullName: true, studentCode: true, cohort: true },
    });

    if (!student) {
      throw new ForbiddenException('Tài khoản này không có hồ sơ sinh viên');
    }

    return student;
  }

  private async requireOwnLecturerProfile(userId: number) {
    const lecturer = await this.prisma.lecturerProfile.findUnique({
      where: { userId },
      // The quota comes along because accepting is the one action that has to
      // weigh it, and this is the only read of the profile that action makes.
      select: {
        id: true,
        fullName: true,
        academicTitle: true,
        majorId: true,
        maxMentoringQuota: true,
      },
    });

    if (!lecturer) {
      throw new ForbiddenException('Tài khoản này không có hồ sơ giảng viên');
    }

    return lecturer;
  }

  private async requireLecturer(lecturerProfileId: number) {
    const lecturer = await this.prisma.lecturerProfile.findUnique({
      where: { id: lecturerProfileId },
      select: { id: true, userId: true, user: { select: { isActive: true } } },
    });

    if (!lecturer || !lecturer.user.isActive) {
      throw new NotFoundException('Không tìm thấy giảng viên này');
    }

    return lecturer;
  }

  private async requireActiveSemester() {
    const semester = await this.prisma.semester.findFirst({
      where: { isActive: true },
      select: { id: true },
    });

    if (!semester) {
      throw new ConflictException('Chưa có học kỳ nào đang mở');
    }

    return semester;
  }

  private async requireProposal(id: number) {
    const proposal = await this.prisma.topicProposal.findUnique({
      where: { id },
      select: {
        ...PROPOSAL_SELECT,
        semesterId: true,
        projectTypeId: true,
        studentId: true,
        requestedLecturerId: true,
        student: {
          select: {
            id: true,
            fullName: true,
            studentCode: true,
            class: true,
            majorId: true,
            userId: true,
            user: { select: { avatarUrl: true } },
          },
        },
      },
    });

    if (!proposal) throw new NotFoundException('Không tìm thấy đề xuất');

    return proposal;
  }

  private async canView(id: number, userId: number, role: Role) {
    if (role === Role.ADMIN) return true;

    const proposal = await this.prisma.topicProposal.findFirst({
      where: {
        id,
        ...(role === Role.STUDENT
          ? { student: { userId } }
          : {
              requestedLecturer: { userId },
              status: { not: TopicProposalStatus.DRAFT },
            }),
      },
      select: { id: true },
    });

    return proposal !== null;
  }

  private async requireOwnPending(
    id: number,
    studentId: number,
    status: TopicProposalStatus,
  ) {
    const owned = await this.prisma.topicProposal.findFirst({
      where: { id, studentId },
      select: { id: true },
    });

    if (!owned) throw new NotFoundException('Không tìm thấy đề xuất');

    if (
      status !== TopicProposalStatus.PENDING &&
      status !== TopicProposalStatus.NEEDS_REVISION &&
      status !== TopicProposalStatus.DRAFT
    ) {
      throw new ConflictException(
        'Đề xuất đã được chốt (nhận hoặc từ chối) nên không sửa hay rút lại được nữa.',
      );
    }
  }

  private async requireAnswerable(id: number, lecturerProfileId: number) {
    const proposal = await this.requireProposal(id);

    if (proposal.requestedLecturerId !== lecturerProfileId) {
      throw new NotFoundException('Không tìm thấy đề xuất');
    }

    if (
      proposal.status !== TopicProposalStatus.PENDING &&
      proposal.status !== TopicProposalStatus.NEEDS_REVISION
    ) {
      throw new ConflictException('Đề xuất này đã được trả lời rồi');
    }

    return proposal;
  }

  private async requireNoGroup(studentId: number, semesterId: number) {
    const membership = await this.prisma.registrationGroupMember.findFirst({
      where: {
        studentId,
        semesterId,
        status: GroupMemberStatus.ACCEPTED,
        group: { status: { not: RegistrationGroupStatus.REJECTED } },
      },
      select: { id: true },
    });

    if (membership) {
      throw new ConflictException(
        'Bạn đã có đề tài trong học kỳ này. Rời nhóm trước nếu muốn đề xuất đề tài khác.',
      );
    }
  }

  private async requireNoPendingProposal(studentId: number) {
    const pending = await this.prisma.topicProposal.findFirst({
      where: {
        studentId,
        status: {
          in: [
            TopicProposalStatus.PENDING,
            TopicProposalStatus.NEEDS_REVISION,
            TopicProposalStatus.DRAFT,
          ],
        },
      },
      select: { id: true },
    });

    if (pending) {
      throw new ConflictException(
        'Bạn đang có một đề xuất (bản nháp hoặc đang chờ duyệt). Hãy hoàn thiện hoặc rút lại đề xuất đó trước khi gửi cái mới.',
      );
    }
  }

  private async requireNoAcceptedProposal(
    studentId: number,
    semesterId: number,
  ) {
    const accepted = await this.prisma.topicProposal.findFirst({
      where: {
        studentId,
        semesterId,
        status: TopicProposalStatus.ACCEPTED,
      },
      select: { id: true },
    });

    if (accepted) {
      throw new ConflictException(
        'Bạn đã có đề tài đề xuất được duyệt trong học kỳ này.',
      );
    }
  }
}

function render(proposal: ProposalRow) {
  const { student, comments, ...rest } = proposal;
  const { user, ...studentRest } = student;

  return {
    ...rest,
    student: { ...studentRest, avatarUrl: user.avatarUrl },
    comments:
      comments?.map((c) => {
        const authorName = c.author.lecturerProfile
          ? lecturerName(c.author.lecturerProfile)
          : (c.author.studentProfile?.fullName ?? 'Người dùng');
        const reactions =
          c.reactions?.map((r) => ({
            id: r.id,
            userId: r.userId,
            createdAt: r.createdAt,
            user: {
              id: r.user.id,
              fullName: r.user.lecturerProfile
                ? lecturerName(r.user.lecturerProfile)
                : (r.user.studentProfile?.fullName ?? 'Người dùng'),
              role: r.user.role,
            },
          })) ?? [];

        return {
          id: c.id,
          proposalId: c.proposalId,
          authorId: c.authorId,
          content: c.content,
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
          author: {
            id: c.author.id,
            fullName: authorName,
            avatarUrl: c.author.avatarUrl,
            role: c.author.role,
          },
          reactions,
        };
      }) ?? [],
  };
}

function lecturerName(lecturer: {
  fullName: string;
  academicTitle: string | null;
}) {
  return lecturer.academicTitle
    ? `${lecturer.academicTitle} ${lecturer.fullName}`
    : lecturer.fullName;
}
