'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  BookOpen,
  CalendarClock,
  Copy,
  Eye,
  Loader2,
  MoreHorizontal,
  RotateCcw,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  useActiveSemester,
  useMyEligibleProjectTypes,
  useMyRounds,
  useProjectTypes,
} from '@/lib/api/master-data';
import { useMyEligibilityStatus } from '@/lib/api/eligible-students';
import { useMyGroup, useSwitchTopic } from '@/lib/api/registration';
import { useInfiniteTopics, useTopicLecturers } from '@/lib/api/topics';
import { useRequireRole } from '@/lib/auth/use-require-role';
import { useDebounce } from '@/hooks';
import { cn, sanitizeLecturerName } from '@/lib/utils';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { EmptyState } from '@/components/shared/empty-state';
import { LecturerCombobox } from '@/components/shared/lecturer-combobox';
import { RegistrationPhaseNotice } from '@/components/rounds/registration-phase-notice';
import { StatusPill } from '@/components/shared/status-pill';
import { StudentEligibilityBanner } from '@/components/students/student-eligibility-banner';
import { TopicRegisterButton } from '@/components/topics/topic-register-button';
import { TopicDetailSheet } from '@/components/topics/topic-detail-sheet';
import type { TopicListItem } from '@/lib/api/types';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const PAGE_SIZE = 12;
const ANY = 0;

function DisabledRegisterButton({ title }: { title?: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled
      title={title}
      className="h-8 px-3 text-xs font-medium disabled:opacity-100 cursor-not-allowed border-slate-300 bg-slate-100 text-slate-500 dark:border-neutral-700/80 dark:bg-neutral-800/70 dark:text-neutral-400 select-none"
    >
      Đăng ký
    </Button>
  );
}

function getProjectTypeAbbr(projectType: { name: string; code?: string }): {
  short: string;
  full: string;
} {
  const code = projectType.code?.toUpperCase() ?? '';
  const name = projectType.name ?? '';

  if (
    code === 'DATN' ||
    name.toLowerCase().includes('khóa luận') ||
    name.toLowerCase().includes('tốt nghiệp')
  ) {
    return { short: 'KLTN', full: name || 'Khóa luận tốt nghiệp' };
  }
  if (code === 'DACN' || name.toLowerCase().includes('chuyên ngành')) {
    return { short: 'ĐACN', full: name || 'Đồ án chuyên ngành' };
  }
  if (code === 'DACS' || name.toLowerCase().includes('cơ sở')) {
    return { short: 'ĐACS', full: name || 'Đồ án cơ sở' };
  }
  return { short: projectType.code || name, full: name };
}

function StudentTopicsContent() {
  const allowed = useRequireRole('STUDENT');
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeSemester = useActiveSemester();
  const { data: rounds } = useMyRounds(activeSemester?.id);
  const { data: eligibilityStatus } = useMyEligibilityStatus();
  const { data: projectTypes } = useProjectTypes();
  const { data: myTypes } = useMyEligibleProjectTypes(activeSemester?.id);
  const { data: lecturers } = useTopicLecturers(activeSemester?.id);
  const { data: myGroup } = useMyGroup();

  const switchTopicForGroupId = searchParams.get('switchTopicForGroup');
  const isSwitchingTopic = Boolean(
    switchTopicForGroupId &&
    myGroup &&
    String(myGroup.id) === switchTopicForGroupId &&
    myGroup.isLeader,
  );
  const switchTopicMutation = useSwitchTopic(myGroup?.id ?? 0);
  const [topicToSwitch, setTopicToSwitch] = useState<TopicListItem | null>(null);

  const [search, setSearch] = useState('');
  const [projectTypeId, setProjectTypeId] = useState<number | null>(null);
  const [lecturerId, setLecturerId] = useState(ANY);
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [selectedTopicId, setSelectedTopicId] = useState<number | null>(null);
  const debouncedSearch = useDebounce(search);

  const effectiveProjectTypeId = projectTypeId ?? myTypes?.[0]?.id ?? ANY;

  const {
    data,
    isPending,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    error,
  } = useInfiniteTopics(
    {
      status: onlyAvailable ? 'OPEN' : undefined,
      semesterId: activeSemester?.id,
      projectTypeId:
        effectiveProjectTypeId === ANY ? undefined : effectiveProjectTypeId,
      lecturerId: lecturerId === ANY ? undefined : lecturerId,
      q: debouncedSearch || undefined,
      limit: PAGE_SIZE,
    },
    { enabled: activeSemester !== undefined },
  );

  const rawTopics = data?.pages.flatMap((page) => page.items) ?? [];

  // Filter topics for "Còn trống" & lecturerId guarantee
  const filteredTopics = rawTopics.filter((t) => {
    const isTaken =
      Boolean(t.activeGroup) ||
      t.isFull ||
      (t.occupiedSeats ?? 0) >= t.maxStudents ||
      t.status !== 'OPEN';

    const isHeldForOther = Boolean(
      t.fromProposal && t.proposedByMe === false && !isTaken,
    );

    // Khi bật "Còn trống": Ẩn hẳn Nhóm 2 (Đã giữ chỗ) và Nhóm 3 (Đã có nhóm)
    if (onlyAvailable && (isTaken || isHeldForOther)) {
      return false;
    }
    if (lecturerId !== ANY && t.lecturer?.id !== lecturerId) {
      return false;
    }
    return true;
  });

  // Khi tắt "Còn trống" (Xem tất cả): Tự động dồn Nhóm 1 lên đầu, đẩy Nhóm 2 và 3 xuống dưới
  const topics = useMemo(() => {
    if (onlyAvailable) return filteredTopics;

    return [...filteredTopics].sort((a, b) => {
      const isTakenA =
        Boolean(a.activeGroup) ||
        a.isFull ||
        (a.occupiedSeats ?? 0) >= a.maxStudents ||
        a.status !== 'OPEN';
      const isHeldA = Boolean(
        a.fromProposal && a.proposedByMe === false && !isTakenA,
      );
      const priorityA = isTakenA ? 3 : isHeldA ? 2 : 1;

      const isTakenB =
        Boolean(b.activeGroup) ||
        b.isFull ||
        (b.occupiedSeats ?? 0) >= b.maxStudents ||
        b.status !== 'OPEN';
      const isHeldB = Boolean(
        b.fromProposal && b.proposedByMe === false && !isTakenB,
      );
      const priorityB = isTakenB ? 3 : isHeldB ? 2 : 1;

      return priorityA - priorityB;
    });
  }, [filteredTopics, onlyAvailable]);

  const sentinelRef = useRef<HTMLDivElement>(null);
  const restoredRef = useRef(false);

  // ── Infinite scroll observer: load more when near bottom ──
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      {
        root: null,
        rootMargin: '400px', // Fetch well before hitting the exact bottom
      },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Extra scroll listener guarantee
  useEffect(() => {
    function handleScroll() {
      if (!hasNextPage || isFetchingNextPage) return;
      const scrollBottom =
        document.documentElement.scrollHeight -
        (window.scrollY + window.innerHeight);
      if (scrollBottom < 600) {
        fetchNextPage();
      }
    }

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // ── Preserve scroll position when navigating to detail and returning ──
  useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    const saveScroll = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        if (window.scrollY > 0) {
          sessionStorage.setItem(
            'student_topics_scroll_y',
            String(window.scrollY),
          );
        }
      }, 150);
    };

    window.addEventListener('scroll', saveScroll, { passive: true });
    return () => {
      clearTimeout(timeoutId);
      window.removeEventListener('scroll', saveScroll);
    };
  }, []);

  // Restore scroll position after topics load
  useEffect(() => {
    if (restoredRef.current) return;
    const savedY = sessionStorage.getItem('student_topics_scroll_y');
    if (savedY && topics.length > 0) {
      const targetY = parseInt(savedY, 10);
      if (!isNaN(targetY) && targetY > 0) {
        restoredRef.current = true;
        requestAnimationFrame(() => {
          window.scrollTo({ top: targetY, behavior: 'instant' });
        });
      }
    }
  }, [topics.length]);

  // Reset scroll and saved position when user changes filter or search
  useEffect(() => {
    sessionStorage.removeItem('student_topics_scroll_y');
    restoredRef.current = true;
  }, [debouncedSearch, effectiveProjectTypeId, lecturerId, onlyAvailable]);

  if (!allowed) return null;

  const filtering =
    debouncedSearch !== '' ||
    effectiveProjectTypeId !== ANY ||
    lecturerId !== ANY ||
    onlyAvailable;

  return (
    <div className={cn('space-y-4', isSwitchingTopic && myGroup && 'pb-16')}>
      {/* ── Thông báo tiến trình đợt & điều kiện tham gia ── */}
      {eligibilityStatus && !eligibilityStatus.isEligible && activeSemester && (
        <StudentEligibilityBanner />
      )}
      {rounds?.map((round) => (
        <RegistrationPhaseNotice
          key={round.id}
          subject={rounds.length > 1 ? round.projectType.name : undefined}
          round={round}
          hasGroup={myGroup != null}
        />
      ))}
      {activeSemester &&
        rounds &&
        rounds.length === 0 &&
        eligibilityStatus?.isEligible && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-slate-300 dark:border-neutral-700 bg-white px-4 py-3 shadow-2xs dark:bg-[#1e1e1e]">
            <div className="flex items-start gap-3">
              <CalendarClock className="mt-0.5 size-4.5 shrink-0 text-primary" />
              <div className="space-y-0.5 text-sm">
                <p className="font-semibold text-slate-900 dark:text-neutral-100">
                  Chưa mở đợt đăng ký đề tài
                </p>
                <p className="text-xs text-slate-500 dark:text-neutral-400">
                  Hiện tại chưa có đợt đăng ký nào được mở cho học kỳ này. Bạn có thể xem trước danh sách đề tài.
                </p>
              </div>
            </div>
          </div>
        )}

      {/* ── Khung tìm kiếm & bộ lọc: [Tìm tên đề tài...] [Loại đồ án ▾] [Giảng viên ▾] [Còn trống 🔘] ── */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          {/* 1. Tìm tên đề tài */}
          <div className="relative w-56 sm:w-64 max-w-xs shrink-0">
            <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-400 dark:text-neutral-500" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm tên đề tài…"
              className="pl-9 h-9 text-xs sm:text-sm rounded-lg border-[1.5px] border-slate-300 dark:border-neutral-700 bg-white dark:bg-[#1e1e1e] text-slate-900 dark:text-neutral-100 placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary shadow-2xs"
              aria-label="Tìm tên đề tài"
            />
          </div>

          {/* 2. Loại đồ án ▾ */}
          <Select
            value={effectiveProjectTypeId}
            onValueChange={(val) => {
              setProjectTypeId(val as number);
            }}
          >
            <SelectTrigger
              className="h-9 w-auto min-w-[140px] sm:min-w-[170px] shrink-0 text-xs sm:text-sm font-normal rounded-lg border-[1.5px] border-slate-300 dark:border-neutral-700 bg-white hover:bg-slate-50 dark:bg-[#1e1e1e] dark:hover:bg-[#252525] text-slate-800 dark:text-neutral-200 focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary shadow-2xs"
              aria-label="Lọc theo loại đồ án"
            >
              <SelectValue>
                {(val) => {
                  if (!val || val === ANY) return 'Tất cả loại đồ án';
                  const type = projectTypes?.find((t) => t.id === val);
                  return type?.name ?? 'Loại đồ án';
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="w-auto min-w-[200px] whitespace-nowrap bg-white dark:bg-[#1e1e1e] border-slate-300 dark:border-neutral-700 shadow-xl">
              <SelectItem value={ANY}>
                <span className="font-normal text-slate-800 dark:text-neutral-200">
                  Tất cả loại đồ án
                </span>
              </SelectItem>
              {projectTypes?.map((type) => (
                <SelectItem key={type.id} value={type.id}>
                  <span className="font-normal text-slate-800 dark:text-neutral-200">
                    {type.name}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* 3. Giảng viên ▾ (Combobox tìm kiếm) */}
          <LecturerCombobox
            lecturers={lecturers ?? []}
            value={lecturerId}
            onChange={setLecturerId}
            className="w-48 sm:w-56 shrink-0"
            triggerClassName="h-9 w-full text-sm font-medium rounded-lg border border-slate-300 dark:border-neutral-700 bg-white dark:bg-[#1e1e1e] text-slate-800 dark:text-neutral-200 focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary shadow-2xs"
          />

          {/* 4. Còn trống 🔘 (Toggle switch with solid primary background when ON) */}
          <button
            type="button"
            role="switch"
            aria-checked={onlyAvailable}
            onClick={() => setOnlyAvailable((prev) => !prev)}
            className={cn(
              'inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border px-3 text-xs sm:text-sm font-semibold transition-all cursor-pointer select-none shadow-2xs',
              onlyAvailable
                ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs'
                : 'border-slate-300 dark:border-neutral-700 bg-white dark:bg-[#1e1e1e] text-slate-700 dark:text-neutral-300 hover:border-slate-400 dark:hover:border-neutral-600',
            )}
            title={onlyAvailable ? 'Đang lọc đề tài còn trống (nhấn để tắt)' : 'Nhấn để chỉ hiện đề tài còn trống'}
          >
            <span>Còn trống</span>
            <span
              className={cn(
                'relative inline-flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out',
                onlyAvailable
                  ? 'bg-black/25 dark:bg-black/35 ring-1 ring-white/30'
                  : 'bg-slate-300 dark:bg-neutral-700',
              )}
            >
              <span
                className={cn(
                  'pointer-events-none block size-3 rounded-full bg-white shadow-xs transition-transform duration-200 ease-in-out',
                  onlyAvailable ? 'translate-x-3' : 'translate-x-0',
                )}
              />
            </span>
          </button>
        </div>

        {topics.length > 0 && (
          <span className="text-xs sm:text-sm font-medium text-slate-600 dark:text-neutral-400 select-none ml-auto">
            <strong className="text-primary font-bold text-sm">{topics.length}</strong> đề tài
          </span>
        )}
      </div>

      {error && (
        <div className="p-6 text-center text-sm text-destructive">
          Không tải được danh sách đề tài. Vui lòng thử lại sau.
        </div>
      )}

      {/* ── Bảng dữ liệu dùng chung (Shared Table Component) ── */}
      <div className="flex flex-col rounded-xl border border-slate-300 dark:border-neutral-700 bg-card shadow-2xs overflow-hidden">
        <Table className="relative w-full min-w-[850px] table-fixed text-left text-sm">
          <TableHeader>
            <TableRow>
              <TableHead className="w-[340px] max-w-[340px] px-5">Tên đề tài</TableHead>
              <TableHead className="w-24 px-3 whitespace-nowrap">Loại đồ án</TableHead>
              <TableHead className="w-24 px-3 text-center whitespace-nowrap">Số lượng</TableHead>
              <TableHead className="w-44 px-3 whitespace-nowrap">Cán bộ hướng dẫn</TableHead>
              <TableHead className="w-32 px-3 text-center whitespace-nowrap">Tình trạng</TableHead>
              <TableHead className="w-32 px-5 text-right whitespace-nowrap">Thao tác</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {topics.map((topic) => {
              const lecturerInfo = sanitizeLecturerName(
                topic.lecturer.fullName,
                topic.lecturer.academicTitle,
              );
              const typeInfo = getProjectTypeAbbr(topic.projectType);
              const isTaken =
                Boolean(topic.activeGroup) ||
                topic.isFull ||
                (topic.occupiedSeats ?? 0) >= topic.maxStudents ||
                topic.status !== 'OPEN';
              const isHeldForOther = Boolean(
                topic.fromProposal && topic.proposedByMe === false && !isTaken,
              );
              const isUnavailable =
                (isTaken || isHeldForOther) && !topic.isMyGroup;

              return (
                <TableRow
                  key={topic.id}
                  className={cn(
                    'cursor-pointer transition-colors hover:bg-slate-50/70 dark:hover:bg-neutral-800/40',
                    isUnavailable && 'opacity-70 dark:opacity-60',
                  )}
                  onClick={() => setSelectedTopicId(topic.id)}
                >
                  <TableCell className="w-[340px] max-w-[340px] px-5 py-3.5 align-middle whitespace-normal">
                    <div className="w-full max-w-[340px] whitespace-normal">
                      <Link
                        href={`/student/topics/${topic.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="block font-bold text-slate-900 dark:text-neutral-100 hover:text-primary dark:hover:text-primary transition-colors leading-snug break-words [overflow-wrap:anywhere] whitespace-normal line-clamp-2"
                      >
                        {topic.title}
                      </Link>
                    </div>
                  </TableCell>

                  <TableCell className="w-24 px-3 py-3.5 align-middle whitespace-nowrap">
                    <span
                      className="font-semibold text-slate-800 dark:text-neutral-200"
                      title={typeInfo.full}
                    >
                      {typeInfo.short}
                    </span>
                  </TableCell>

                  <TableCell className="w-24 px-3 py-3.5 text-center align-middle whitespace-nowrap">
                    <span className="font-semibold text-primary">
                      {topic.maxStudents}
                    </span>{' '}
                    <span className="font-medium text-slate-600 dark:text-neutral-400">
                      SV
                    </span>
                  </TableCell>

                  <TableCell className="w-44 px-3 py-3.5 align-middle whitespace-nowrap">
                    <span className="font-medium text-slate-900 dark:text-neutral-100">
                      {lecturerInfo.displayName}
                    </span>
                    {lecturerInfo.departmentRole && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {lecturerInfo.departmentRole}
                      </p>
                    )}
                  </TableCell>

                  <TableCell className="w-32 px-3 py-3.5 text-center align-middle whitespace-nowrap">
                    {topic.isMyGroup ? (
                      <StatusPill label="Nhóm của bạn" tone="active" />
                    ) : isTaken || isHeldForOther ? (
                      <StatusPill label="Đã có nhóm" tone="idle" />
                    ) : (
                      <StatusPill label="Còn trống" tone="success" />
                    )}
                  </TableCell>

                  <TableCell className="w-32 px-5 py-3.5 text-right whitespace-nowrap align-middle">
                    {isSwitchingTopic && myGroup ? (
                      <div
                        className="flex items-center justify-end"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {topic.id === myGroup.topic.id ? (
                          <span className="text-xs font-semibold text-primary">
                            Đề tài hiện tại
                          </span>
                        ) : isTaken || isHeldForOther ? (
                          <span
                            className="text-sm font-medium text-slate-400 dark:text-neutral-500 px-2 select-none"
                            title={isHeldForOther ? 'Đề tài do sinh viên khác đề xuất' : 'Đã có nhóm'}
                          >
                            -
                          </span>
                        ) : topic.maxStudents < myGroup.members.length ? (
                          <span
                            className="text-xs text-slate-400 dark:text-neutral-500 font-medium"
                            title="Đề tài không đủ chỗ cho số thành viên nhóm hiện tại"
                          >
                            Không đủ chỗ
                          </span>
                        ) : (
                          <Button
                            size="sm"
                            className="h-8 px-3 text-xs font-bold bg-primary hover:bg-primary/90 text-white shadow-xs cursor-pointer"
                            onClick={() => setTopicToSwitch(topic)}
                          >
                            Đổi
                          </Button>
                        )}
                      </div>
                    ) : (
                      <div
                        className="flex items-center justify-end gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isTaken || isHeldForOther ? (
                          <DisabledRegisterButton
                            title={
                              topic.isMyGroup
                                ? 'Nhóm của bạn đang thực hiện đề tài này'
                                : isHeldForOther
                                  ? 'Đề tài do sinh viên khác đề xuất'
                                  : topic.status === 'IN_PROGRESS'
                                    ? 'Đề tài đang thực hiện'
                                    : topic.status === 'COMPLETED'
                                      ? 'Đề tài đã hoàn thành'
                                      : topic.status !== 'OPEN'
                                        ? 'Đề tài đã đóng đăng ký'
                                        : 'Đề tài đã có nhóm đăng ký'
                            }
                          />
                        ) : (
                          <TopicRegisterButton
                            topic={topic}
                            idle={
                              <DisabledRegisterButton
                                title={
                                  topic.alreadyInAGroup
                                    ? 'Bạn đã có nhóm đề tài trong học kỳ này'
                                    : topic.eligibleForMe === false
                                      ? 'Bạn không thuộc đối tượng đăng ký của đợt này'
                                      : 'Chưa mở thời hạn đăng ký'
                                }
                              />
                            }
                          />
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Thao tác khác cho đề tài ${topic.title}`}
                                className="text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-100"
                              >
                                <MoreHorizontal className="size-4" />
                              </Button>
                            }
                          />
                          <DropdownMenuContent align="end" className="w-40">
                            <DropdownMenuItem
                              onClick={() => setSelectedTopicId(topic.id)}
                            >
                              <Eye className="size-4 shrink-0 text-slate-500 dark:text-neutral-400" />
                              <span>Xem chi tiết</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                const url = `${window.location.origin}/student/topics/${topic.id}`;
                                navigator.clipboard.writeText(url);
                                toast.success('Đã sao chép liên kết đề tài');
                              }}
                            >
                              <Copy className="size-4 shrink-0 text-slate-500 dark:text-neutral-400" />
                              <span>Sao chép liên kết</span>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}

            {/* Skeleton initial loading */}
            {isPending &&
              Array.from({ length: 6 }).map((_, i) => (
                <TableRow key={`skeleton-init-${i}`} className="hover:bg-transparent">
                  <TableCell className="px-5 py-3.5">
                    <div className="max-w-[400px]">
                      <Skeleton className="h-4 w-3/4 mb-1.5" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  </TableCell>
                  <TableCell className="w-24 px-3 py-3.5">
                    <Skeleton className="h-4 w-12" />
                  </TableCell>
                  <TableCell className="w-24 px-3 py-3.5 text-center">
                    <Skeleton className="h-4 w-10 mx-auto" />
                  </TableCell>
                  <TableCell className="w-44 px-3 py-3.5">
                    <Skeleton className="h-4 w-32 mb-1" />
                    <Skeleton className="h-3 w-20" />
                  </TableCell>
                  <TableCell className="w-32 px-3 py-3.5 text-center">
                    <div className="flex justify-center">
                      <Skeleton className="h-6 w-20 rounded-md" />
                    </div>
                  </TableCell>
                  <TableCell className="w-32 px-5 py-3.5 text-right">
                    <div className="flex justify-end gap-1.5">
                      <Skeleton className="h-8 w-18 rounded-md" />
                      <Skeleton className="h-8 w-8 rounded-md" />
                    </div>
                  </TableCell>
                </TableRow>
              ))}

            {/* Skeleton loading more (appended to existing rows) */}
            {isFetchingNextPage &&
              Array.from({ length: 3 }).map((_, i) => (
                <TableRow key={`skeleton-more-${i}`} className="hover:bg-transparent">
                  <TableCell className="px-5 py-3.5">
                    <div className="max-w-[400px]">
                      <Skeleton className="h-4 w-3/4 mb-1.5" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  </TableCell>
                  <TableCell className="w-24 px-3 py-3.5">
                    <Skeleton className="h-4 w-12" />
                  </TableCell>
                  <TableCell className="w-24 px-3 py-3.5 text-center">
                    <Skeleton className="h-4 w-10 mx-auto" />
                  </TableCell>
                  <TableCell className="w-44 px-3 py-3.5">
                    <Skeleton className="h-4 w-32 mb-1" />
                    <Skeleton className="h-3 w-20" />
                  </TableCell>
                  <TableCell className="w-32 px-3 py-3.5 text-center">
                    <div className="flex justify-center">
                      <Skeleton className="h-6 w-20 rounded-md" />
                    </div>
                  </TableCell>
                  <TableCell className="w-32 px-5 py-3.5 text-right">
                    <div className="flex justify-end gap-1.5">
                      <Skeleton className="h-8 w-18 rounded-md" />
                      <Skeleton className="h-8 w-8 rounded-md" />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>

        {/* Sentinel element to trigger fetchNextPage when scrolled near */}
        <div ref={sentinelRef} className="h-1 w-full" aria-hidden="true" />

        {!isPending && topics.length === 0 && (
          <div className="py-12">
            <EmptyState
              icon={BookOpen}
              title={
                onlyAvailable && rawTopics.length > 0
                  ? 'Tất cả đề tài hiện tại đã có nhóm nhận hoặc được giữ chỗ. Tắt nút "Còn trống" để xem toàn bộ danh sách.'
                  : filtering
                    ? 'Không có đề tài nào khớp bộ lọc.'
                    : 'Chưa có đề tài nào được mở đăng ký.'
              }
            />
          </div>
        )}

        {!hasNextPage && topics.length > 0 && !isFetchingNextPage && (
          <div className="py-4 text-center text-xs text-muted-foreground select-none border-t border-slate-200/80 dark:border-neutral-700/80">
            Đã hiển thị tất cả <strong className="text-primary font-bold">{topics.length}</strong> đề tài
          </div>
        )}
      </div>

      {/* ── Sheet chi tiết đề tài ── */}
      <TopicDetailSheet
        topicId={selectedTopicId}
        onClose={() => setSelectedTopicId(null)}
      />

      {/* ── Dialog xác nhận đổi đề tài ── */}
      <ConfirmDialog
        open={topicToSwitch !== null}
        onOpenChange={(open) => !open && setTopicToSwitch(null)}
        title="Đổi đề tài"
        confirmVariant="default"
        description={
          myGroup && topicToSwitch ? (
            <div className="space-y-3 pt-1 text-left text-sm">
              <div>
                <span className="text-xs text-slate-500 dark:text-neutral-400">Đề tài mới:</span>
                <p className="font-semibold text-slate-900 dark:text-neutral-100">
                  {topicToSwitch.title}
                </p>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-neutral-400">Đề tài hiện tại (sẽ hủy):</span>
                <p className="text-xs text-slate-600 dark:text-neutral-400">
                  {myGroup.topic.title}
                </p>
              </div>
            </div>
          ) : ''
        }
        confirmLabel={switchTopicMutation.isPending ? 'Đang đổi...' : 'Đổi đề tài'}
        onConfirm={async () => {
          if (!topicToSwitch) return;
          try {
            await switchTopicMutation.mutateAsync(topicToSwitch.id);
            toast.success('Đã đổi sang đề tài mới thành công!');
            setTopicToSwitch(null);
            router.push('/student/groups');
          } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Không thể đổi đề tài');
          }
        }}
      />

      {/* ── Sticky Bottom Bar khi ở chế độ đổi đề tài ── */}
      {isSwitchingTopic && myGroup && (
        <aside
          role="status"
          aria-label="Chế độ đổi đề tài"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center justify-between gap-3 sm:gap-4 rounded-full border border-slate-300 dark:border-neutral-700 bg-white/95 dark:bg-[#1e1e1e]/95 px-4 py-2 sm:px-5 sm:py-2.5 shadow-xl backdrop-blur-md max-w-[calc(100vw-2rem)] sm:max-w-2xl text-slate-900 dark:text-neutral-100 animate-in fade-in slide-in-from-bottom-4 duration-200"
        >
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 text-xs sm:text-sm">
            <RotateCcw className="size-3.5 text-primary shrink-0" />
            <span className="font-semibold whitespace-nowrap">Chế độ đổi đề tài</span>
            <span className="text-slate-400 dark:text-neutral-500 select-none">|</span>
            <span className="truncate text-slate-600 dark:text-neutral-300">
              Hiện tại:{' '}
              <span className="font-medium text-slate-900 dark:text-neutral-100" title={myGroup.topic.title}>
                {myGroup.topic.title}
              </span>
            </span>
          </div>

          <Button
            size="sm"
            onClick={() => router.push('/student/groups')}
            className="h-7 px-3.5 text-xs font-bold rounded-full bg-primary hover:bg-primary/90 text-white shadow-xs shrink-0 cursor-pointer"
          >
            Hủy
          </Button>
        </aside>
      )}
    </div>
  );
}

export default function StudentTopicsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-16">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <StudentTopicsContent />
    </Suspense>
  );
}
