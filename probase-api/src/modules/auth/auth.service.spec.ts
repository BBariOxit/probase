import { HttpStatus, HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { MailService } from '../../core/mail/mail.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuthService } from './auth.service';

jest.mock('bcrypt', () => {
  const actual = jest.requireActual<typeof import('bcrypt')>('bcrypt');
  return {
    ...actual,
    // Annotated rather than passed straight through: `compare` is overloaded on
    // whether a callback is given, and the bare reference resolves to the
    // callback form, whose return type is void.
    compare: jest.fn((data: string, hash: string): Promise<boolean> =>
      actual.compare(data, hash),
    ),
  };
});

const compare = bcrypt.compare as unknown as jest.Mock<
  Promise<boolean>,
  [data: string, hash: string]
>;

const PASSWORD = 'Student@123';
const PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 10);

const WRONG_CREDENTIALS = 'Email hoặc mật khẩu không đúng';

interface UserRow {
  id: number;
  email: string;
  password: string;
  role: string;
  isActive: boolean;
  mustChangePassword: boolean;
  failedPasswordCount: number;
  passwordRetryAfter: Date | null;
}

function userRow(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: 1,
    email: '2212345@dlu.edu.vn',
    password: PASSWORD_HASH,
    role: 'STUDENT',
    isActive: true,
    mustChangePassword: false,
    failedPasswordCount: 0,
    passwordRetryAfter: null,
    ...overrides,
  };
}

describe('AuthService password backoff', () => {
  let service: AuthService;
  let findUnique: jest.Mock;
  let studentProfileFindUnique: jest.Mock;
  let update: jest.Mock;

  beforeEach(async () => {
    findUnique = jest.fn();
    studentProfileFindUnique = jest.fn();
    // Every `user.update` here stands in for one that returns the row, because
    // recordFailedPassword reads the incremented count back off it.
    update = jest.fn().mockResolvedValue({ failedPasswordCount: 1 });
    compare.mockClear();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: PrismaService,
          useValue: {
            user: { findUnique, update },
            studentProfile: { findUnique: studentProfileFindUnique },
            refreshToken: {
              create: jest.fn(),
              deleteMany: jest.fn(),
              delete: jest.fn(),
              findUnique: jest.fn(),
            },
            auditLog: { create: jest.fn() },
          },
        },
        { provide: JwtService, useValue: { signAsync: jest.fn(() => 'jwt') } },
        { provide: MailService, useValue: { sendPasswordReset: jest.fn() } },
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: () => 'test-refresh-secret',
            get: (key: string, fallback?: string) => {
              if (key === 'GOOGLE_CLIENT_ID') return undefined;
              return fallback ?? '30d';
            },
          },
        },
      ],
    }).compile();

    service = module.get(AuthService);
  });

  function writtenData(nth: number) {
    const calls = update.mock.calls as [
      {
        data: {
          failedPasswordCount?: number | { increment: number };
          passwordRetryAfter?: Date | null;
        };
      },
    ][];
    return calls[nth][0].data;
  }

  function incrementYields(count: number) {
    update.mockResolvedValue({ failedPasswordCount: count });
  }

  describe('a wrong password', () => {
    it('advances the count with an atomic increment, not a computed value', async () => {
      findUnique.mockResolvedValue(userRow({ failedPasswordCount: 3 }));
      incrementYields(4);

      await expect(
        service.login({ email: '2212345@dlu.edu.vn', password: 'wrong' }),
      ).rejects.toThrow(WRONG_CREDENTIALS);

      // Writing a literal 4 here is what lets concurrent guesses collapse into
      // one: they would all have read 3.
      expect(writtenData(0).failedPasswordCount).toEqual({ increment: 1 });
    });

    it.each([
      [1, null],
      [2, null],
      [3, null],
      [4, 1_000],
      [5, 2_000],
      [6, 4_000],
      [7, 8_000],
      // 2 ** 3997 is Infinity, and Infinity must land on the cap rather than
      // producing an Invalid Date that would never expire.
      [4_001, 30_000],
    ])(
      'failure number %i owes a delay of %s ms',
      async (failures, expectedDelayMs) => {
        findUnique.mockResolvedValue(
          userRow({ failedPasswordCount: failures - 1 }),
        );
        incrementYields(failures);
        const start = Date.now();

        await expect(
          service.login({ email: '2212345@dlu.edu.vn', password: 'wrong' }),
        ).rejects.toThrow(WRONG_CREDENTIALS);

        if (expectedDelayMs === null) {
          // No delay owed means no second write at all.
          expect(update).toHaveBeenCalledTimes(1);
          return;
        }

        expect(update).toHaveBeenCalledTimes(2);
        // Compared as a window, not an instant: the delay is measured from
        // whenever the service happened to run.
        const delay = writtenData(1).passwordRetryAfter!.getTime() - start;
        expect(delay).toBeGreaterThan(expectedDelayMs - 500);
        expect(delay).toBeLessThanOrEqual(expectedDelayMs + 500);
      },
    );
  });

  describe('while a delay is in force', () => {
    it('refuses with 429 and says how long is left', async () => {
      findUnique.mockResolvedValue(
        userRow({
          failedPasswordCount: 6,
          passwordRetryAfter: new Date(Date.now() + 8_000),
        }),
      );

      const attempt = service.login({
        email: '2212345@dlu.edu.vn',
        password: PASSWORD,
      });

      await expect(attempt).rejects.toBeInstanceOf(HttpException);
      await attempt.catch((err: HttpException) => {
        expect(err.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
        expect(err.message).toContain('8 giây');
      });
    });

    it('refuses the correct password too, and does not extend the delay', async () => {
      findUnique.mockResolvedValue(
        userRow({
          failedPasswordCount: 6,
          passwordRetryAfter: new Date(Date.now() + 8_000),
        }),
      );

      await expect(
        service.login({ email: '2212345@dlu.edu.vn', password: PASSWORD }),
      ).rejects.toBeInstanceOf(HttpException);

      // Refusing early must not count as another failure — otherwise a client
      // that retries on its own would push its own delay to the cap.
      expect(update).not.toHaveBeenCalled();
    });

    it('lets the account through once the delay has passed', async () => {
      findUnique.mockResolvedValue(
        userRow({
          failedPasswordCount: 6,
          passwordRetryAfter: new Date(Date.now() - 1),
        }),
      );

      await expect(
        service.login({ email: '2212345@dlu.edu.vn', password: PASSWORD }),
      ).resolves.toMatchObject({ user: { email: '2212345@dlu.edu.vn' } });
    });
  });

  describe('a correct password', () => {
    it('clears the count and the delay', async () => {
      findUnique.mockResolvedValue(
        userRow({
          failedPasswordCount: 5,
          passwordRetryAfter: new Date(Date.now() - 1_000),
        }),
      );

      await service.login({ email: '2212345@dlu.edu.vn', password: PASSWORD });

      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { failedPasswordCount: 0, passwordRetryAfter: null },
        }),
      );
    });

    it('writes nothing when there was nothing to clear', async () => {
      findUnique.mockResolvedValue(userRow());

      await service.login({ email: '2212345@dlu.edu.vn', password: PASSWORD });

      expect(update).not.toHaveBeenCalled();
    });
  });

  describe('an address that holds no account', () => {
    it('still compares a password, so the two paths cost the same', async () => {
      findUnique.mockResolvedValue(null);

      await expect(
        service.login({ email: 'nobody@dlu.edu.vn', password: PASSWORD }),
      ).rejects.toThrow(WRONG_CREDENTIALS);

      // The claim under test is that the unknown-address path does the same
      // bcrypt work as the known one; skipping it is what makes the response
      // measurably faster and turns latency into an account-exists oracle.
      expect(compare).toHaveBeenCalledTimes(1);
    });

    it('records nothing, because there is no account to protect', async () => {
      findUnique.mockResolvedValue(null);

      await expect(
        service.login({ email: 'nobody@dlu.edu.vn', password: PASSWORD }),
      ).rejects.toThrow(WRONG_CREDENTIALS);

      expect(update).not.toHaveBeenCalled();
    });
  });

  describe('a deactivated account', () => {
    it('is refused with the same message as an unknown address', async () => {
      findUnique.mockResolvedValue(userRow({ isActive: false }));

      await expect(
        service.login({ email: '2212345@dlu.edu.vn', password: PASSWORD }),
      ).rejects.toThrow(WRONG_CREDENTIALS);
    });

    it('does not compare against its own stored hash', async () => {
      findUnique.mockResolvedValue(userRow({ isActive: false }));

      await expect(
        service.login({ email: '2212345@dlu.edu.vn', password: PASSWORD }),
      ).rejects.toThrow(WRONG_CREDENTIALS);

      // Comparing against the real hash would answer correctly and take the
      // success path's time; the sentinel keeps both wrong and constant.
      expect(compare).toHaveBeenCalledTimes(1);
      expect(compare.mock.calls[0][1]).not.toBe(PASSWORD_HASH);
    });
  });

  describe('googleLogin', () => {
    const originalFetch = global.fetch;

    afterEach(() => {
      global.fetch = originalFetch;
    });

    it('rejects emails outside DLU domain (@dlu.edu.vn)', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            email: 'student@gmail.com',
            email_verified: 'true',
            name: 'Student Gmail',
          }),
      });

      await expect(
        service.googleLogin({ idToken: 'fake-token' }),
      ).rejects.toThrow(
        'Hệ thống ProBase chỉ chấp nhận email do Trường Đại học Đà Lạt cấp',
      );
    });

    it('rejects @st.dlu.edu.vn emails because only @dlu.edu.vn is accepted', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            email: '2212345@st.dlu.edu.vn',
            email_verified: 'true',
            name: 'Student St',
          }),
      });

      await expect(
        service.googleLogin({ idToken: 'fake-token' }),
      ).rejects.toThrow(
        'Hệ thống ProBase chỉ chấp nhận email do Trường Đại học Đà Lạt cấp (@dlu.edu.vn)',
      );
    });

    it('rejects DLU email not registered in the system (BR-01)', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            email: 'unregistered@dlu.edu.vn',
            email_verified: 'true',
            name: 'Unregistered Student',
          }),
      });

      findUnique.mockResolvedValue(null);

      await expect(
        service.googleLogin({ idToken: 'fake-token' }),
      ).rejects.toThrow('chưa được cập nhật vào danh sách của Khoa CNTT');
    });

    it('successfully logs in an existing DLU user', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            email: '2266666@dlu.edu.vn',
            email_verified: 'true',
            name: 'Nguyễn Văn A',
            picture: 'https://avatar.google.com/a.jpg',
          }),
      });

      findUnique.mockResolvedValue({
        id: 10,
        email: '2266666@dlu.edu.vn',
        role: 'STUDENT',
        isActive: true,
        mustChangePassword: false,
        avatarUrl: null,
        studentProfile: {
          id: 1,
          studentCode: '2266666',
          fullName: 'Nguyễn Văn A',
          majorId: 1,
          class: 'CTK46PM',
          cohort: '2022',
        },
        lecturerProfile: null,
      });

      const result = await service.googleLogin({ idToken: 'valid-token' });
      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(result.user.email).toBe('2266666@dlu.edu.vn');
      expect(result.user.studentProfile?.studentCode).toBe('2266666');
    });

    it('authenticates with Google Access Token (ya29.) using tokeninfo and userinfo', async () => {
      global.fetch = jest.fn().mockImplementation((url: string) => {
        if (url.includes('tokeninfo')) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                email: '2212345@dlu.edu.vn',
                email_verified: true,
                aud: 'client-app-id',
              }),
          } as Response);
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              name: 'Trần Văn B',
              picture: 'https://avatar.google.com/b.jpg',
            }),
        } as Response);
      });

      findUnique.mockResolvedValue({
        id: 11,
        email: '2212345@dlu.edu.vn',
        role: 'STUDENT',
        isActive: true,
        mustChangePassword: true,
        avatarUrl: null,
        studentProfile: {
          id: 2,
          studentCode: '2212345',
          fullName: 'Trần Văn B',
          majorId: 1,
          class: 'CTK46PM',
          cohort: '2022',
        },
        lecturerProfile: null,
      });

      const result = await service.googleLogin({
        accessToken: 'ya29.sample-token',
      });
      expect(result).toHaveProperty('accessToken');
      expect(result.user.email).toBe('2212345@dlu.edu.vn');
      expect(result.user.mustChangePassword).toBe(false);
    });

    it('falls back to userinfo email and email_verified when tokeninfo omits them', async () => {
      global.fetch = jest.fn().mockImplementation((url: string) => {
        if (url.includes('tokeninfo')) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                aud: 'client-app-id',
                azp: 'client-app-id',
              }),
          } as Response);
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              email: '2299980@dlu.edu.vn',
              email_verified: true,
              name: 'Nguyễn Văn An',
              picture: 'https://avatar.google.com/an.jpg',
            }),
        } as Response);
      });

      findUnique.mockResolvedValue({
        id: 169,
        email: '2299980@dlu.edu.vn',
        role: 'STUDENT',
        isActive: true,
        mustChangePassword: false,
        failedPasswordCount: 0,
        passwordRetryAfter: null,
        avatarUrl: null,
        studentProfile: {
          id: 93,
          studentCode: '2299980',
          fullName: 'Nguyễn Văn An',
          majorId: 1,
          class: 'CTK46PM',
          cohort: '2022',
        },
        lecturerProfile: null,
      });

      const result = await service.googleLogin({
        accessToken: 'ya29.no-email-in-tokeninfo',
      });
      expect(result).toHaveProperty('accessToken');
      expect(result.user.email).toBe('2299980@dlu.edu.vn');
      expect(result.user.studentProfile?.studentCode).toBe('2299980');
    });

    it('matches student account by extracting 7-digit studentCode from email when emails mismatch', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            email: '2212345@dlu.edu.vn',
            email_verified: true,
            name: 'Trần Văn B',
          }),
      });

      findUnique.mockResolvedValue(null);
      studentProfileFindUnique.mockResolvedValue({
        id: 2,
        studentCode: '2212345',
        fullName: 'Trần Văn B',
        user: {
          id: 11,
          email: 'tranvanb@dlu.edu.vn',
          role: 'STUDENT',
          isActive: true,
          mustChangePassword: false,
          avatarUrl: null,
          studentProfile: {
            id: 2,
            studentCode: '2212345',
            fullName: 'Trần Văn B',
            majorId: 1,
            class: 'CTK46PM',
            cohort: '2022',
          },
          lecturerProfile: null,
        },
      });

      const result = await service.googleLogin({ idToken: 'valid-token' });
      expect(result).toHaveProperty('accessToken');
      expect(result.user.studentProfile?.studentCode).toBe('2212345');
    });

    it('rejects 7-digit DLU student email absent from both User and StudentProfile tables (BR-01)', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            email: '2299887@dlu.edu.vn',
            email_verified: true,
            name: 'Outsider Student',
          }),
      });

      findUnique.mockResolvedValue(null);
      studentProfileFindUnique.mockResolvedValue(null);

      await expect(
        service.googleLogin({ idToken: 'valid-token' }),
      ).rejects.toThrow('chưa được cập nhật vào danh sách của Khoa CNTT');
    });

    it('rejects inactive DLU account on Google login', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            email: '2212345@dlu.edu.vn',
            email_verified: true,
          }),
      });

      findUnique.mockResolvedValue({
        id: 12,
        email: '2212345@dlu.edu.vn',
        role: 'STUDENT',
        isActive: false,
        mustChangePassword: false,
        avatarUrl: null,
        studentProfile: null,
        lecturerProfile: null,
      });

      await expect(
        service.googleLogin({ idToken: 'valid-token' }),
      ).rejects.toThrow('Tài khoản đã bị vô hiệu hoá');
    });

    it('does not allow studentCode fallback to log into a non-STUDENT account', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            email: '2212345@dlu.edu.vn',
            email_verified: true,
          }),
      });

      findUnique.mockResolvedValue(null);
      studentProfileFindUnique.mockResolvedValue({
        id: 99,
        studentCode: '2212345',
        user: {
          id: 999,
          email: 'admin@dlu.edu.vn',
          role: 'ADMIN',
          isActive: true,
          mustChangePassword: false,
          avatarUrl: null,
        },
      });

      await expect(
        service.googleLogin({ idToken: 'valid-token' }),
      ).rejects.toThrow('chưa được cập nhật vào danh sách của Khoa CNTT');
    });
  });

  describe('changePassword', () => {
    it('successfully changes password without requiring currentPassword', async () => {
      findUnique.mockResolvedValue({
        id: 1,
        email: '2212345@dlu.edu.vn',
        password: '$2b$10$oldpasswordhash',
        role: 'STUDENT',
        isActive: true,
        mustChangePassword: false,
      });

      update.mockResolvedValue({
        id: 1,
        email: '2212345@dlu.edu.vn',
        role: 'STUDENT',
        mustChangePassword: false,
      });

      const result = await service.changePassword(1, {
        newPassword: 'NewPassword123!',
      });

      expect(result).toHaveProperty('accessToken');
      expect(result.message).toBe('Đổi mật khẩu thành công');
      const updateCalls = update.mock.calls as [
        [{ where: { id: number }; data: { mustChangePassword?: boolean } }],
      ];
      const passwordChangeCall = updateCalls
        .map(([arg]) => arg)
        .find((arg) => arg.data.mustChangePassword !== undefined);
      expect(passwordChangeCall?.where).toEqual({ id: 1 });
      expect(passwordChangeCall?.data.mustChangePassword).toBe(false);
    });
  });
});
