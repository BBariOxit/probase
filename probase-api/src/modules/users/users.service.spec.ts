import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '../../../generated/prisma/client';
import { MailService } from '../../core/mail/mail.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { ImportSessionService } from './import/import-session.service';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: {
    user: {
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    lecturerProfile: {
      update: jest.Mock;
    };
    auditLog: {
      create: jest.Mock;
    };
    $transaction: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      user: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      lecturerProfile: {
        update: jest.fn(),
      },
      auditLog: {
        create: jest.fn(),
      },
      $transaction: jest.fn(async (arg: unknown) => {
        if (Array.isArray(arg)) {
          return Promise.all(arg);
        }
        return (arg as (tx: typeof prisma) => Promise<unknown>)(prisma);
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
        { provide: MailService, useValue: { sendAccountCreated: jest.fn() } },
        { provide: ImportSessionService, useValue: {} },
      ],
    }).compile();

    service = module.get(UsersService);
  });

  describe('findAll', () => {
    it('filters GVCN by either Role.GVCN or lecturerProfile.isHomeroomTeacher without overwriting search', async () => {
      await service.findAll({
        role: Role.GVCN,
        search: 'Đặng Hải',
        page: 1,
        limit: 10,
      });

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              {
                OR: [
                  { role: Role.GVCN },
                  { lecturerProfile: { isHomeroomTeacher: true } },
                ],
              },
              {
                OR: [
                  { email: { contains: 'Đặng Hải', mode: 'insensitive' } },
                  {
                    studentProfile: {
                      fullName: { contains: 'Đặng Hải', mode: 'insensitive' },
                    },
                  },
                  {
                    lecturerProfile: {
                      fullName: { contains: 'Đặng Hải', mode: 'insensitive' },
                    },
                  },
                ],
              },
            ],
          },
          select: expect.objectContaining({
            lecturerProfile: expect.objectContaining({
              select: expect.objectContaining({
                isHomeroomTeacher: true,
              }),
            }),
          }),
        }),
      );
    });

    it('excludes homeroom teachers when filtering by Role.LECTURER', async () => {
      await service.findAll({
        role: Role.LECTURER,
        page: 1,
        limit: 10,
      });

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              {
                role: Role.LECTURER,
                OR: [
                  { lecturerProfile: null },
                  { lecturerProfile: { isHomeroomTeacher: false } },
                ],
              },
            ],
          },
        }),
      );
    });
  });

  describe('update', () => {
    it('clears isHomeroomTeacher when switching a GVCN lecturer back to LECTURER', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 6,
        email: 'gvcn@dlu.edu.vn',
        role: Role.LECTURER,
        isActive: true,
        avatarUrl: null,
        mustChangePassword: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        studentProfile: null,
        lecturerProfile: {
          id: 6,
          userId: 6,
          lecturerCode: 'GV0006',
          fullName: 'Đặng Hải',
          isHomeroomTeacher: true,
          isHeadOfDepartment: false,
          isAcademicAssistant: false,
        },
      });
      prisma.user.update.mockResolvedValue({
        id: 6,
        email: 'gvcn@dlu.edu.vn',
        role: Role.LECTURER,
        isActive: true,
      });

      await service.update(6, { role: Role.LECTURER }, 1);

      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 6 },
          data: { role: Role.LECTURER },
        }),
      );
      expect(prisma.lecturerProfile.update).toHaveBeenCalledWith({
        where: { userId: 6 },
        data: {
          isHomeroomTeacher: false,
          isAcademicAssistant: false,
        },
      });
    });

    it('sets isHomeroomTeacher and stores Role.LECTURER when assigning Role.GVCN', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 4,
        email: 'gvpb@dlu.edu.vn',
        role: Role.LECTURER,
        isActive: true,
        avatarUrl: null,
        mustChangePassword: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        studentProfile: null,
        lecturerProfile: {
          id: 4,
          userId: 4,
          lecturerCode: 'GV0004',
          fullName: 'Phan Bửu',
          isHomeroomTeacher: false,
          isHeadOfDepartment: false,
          isAcademicAssistant: false,
        },
      });
      prisma.user.update.mockResolvedValue({
        id: 4,
        email: 'gvpb@dlu.edu.vn',
        role: Role.LECTURER,
        isActive: true,
      });

      await service.update(4, { role: Role.GVCN }, 1);

      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 4 },
          data: { role: Role.LECTURER },
        }),
      );
      expect(prisma.lecturerProfile.update).toHaveBeenCalledWith({
        where: { userId: 4 },
        data: {
          isHomeroomTeacher: true,
          isHeadOfDepartment: false,
          isAcademicAssistant: false,
        },
      });
    });
  });
});
