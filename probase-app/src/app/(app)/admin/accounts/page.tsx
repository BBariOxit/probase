'use client';

import { useMemo, useState } from 'react';
import {
  IdCard,
  KeyRound,
  Loader2,
  Lock,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
  UserCog,
  Users,
} from 'lucide-react';
import { ApiError } from '@/lib/api/client';
import {
  useBulkDeactivateUsers,
  useBulkDeleteUsers,
  useBulkResetUsersPassword,
  useDeactivateUser,
  useHardDeleteUser,
  useResetUserPassword,
  useUpdateUser,
  useUsers,
} from '@/lib/api/users';
import type { Role, UserAccount } from '@/lib/api/types';
import { useSession } from '@/lib/auth/session';
import { useRequireRole } from '@/lib/auth/use-require-role';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { extractErrorMessage } from '@/lib/api/error';
import { toast } from 'sonner';
import {
  BulkActionBar,
  BulkIconAction,
} from '@/components/shared/bulk-action-bar';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { EmptyState } from '@/components/shared/empty-state';
import { FormError } from '@/components/shared/form-error';
import { StatusPill } from '@/components/shared/status-pill';
import { UserImportDialog } from '@/components/admin/user-import-dialog';
import { UserProfileDialog } from '@/components/admin/user-profile-dialog';
import { CreateUserDialog } from '@/components/admin/create-user-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PaginationBar } from '@/components/shared/pagination-bar';
import { useTableSelection } from '@/hooks';
import { usePagination } from '@/hooks/use-pagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';


const ROLE_LABEL: Record<Role, string> = {
  ADMIN: 'Quản trị',
  LECTURER: 'Giảng viên',
  GVCN: 'GV Chủ nhiệm',
  STUDENT: 'Sinh viên',
};

const ROLE_FILTERS = [
  { value: 'ALL', label: 'Mọi vai trò' },
  { value: 'STUDENT', label: 'Sinh viên' },
  { value: 'LECTURER', label: 'Giảng viên' },
  { value: 'GVCN', label: 'GV Chủ nhiệm' },
  { value: 'ADMIN', label: 'Quản trị' },
];

const STATUS_FILTERS = [
  { value: 'ALL', label: 'Mọi trạng thái' },
  { value: 'true', label: 'Đang hoạt động' },
  { value: 'false', label: 'Đã khoá' },
];

function nameOf(user: UserAccount): string {
  return (
    user.studentProfile?.fullName ??
    user.lecturerProfile?.fullName ??
    user.email
  );
}

function codeOf(user: UserAccount): string | null {
  return (
    user.studentProfile?.studentCode ??
    user.lecturerProfile?.lecturerCode ??
    null
  );
}

function effectiveRole(user: UserAccount): Role {
  if (user.role === 'ADMIN') return 'ADMIN';
  if (user.role === 'GVCN' || user.lecturerProfile?.isHomeroomTeacher) {
    return 'GVCN';
  }
  return user.role;
}

export default function AccountsPage() {
  const allowed = useRequireRole('ADMIN');
  const currentUserId = useSession((s) => s.user?.id);
  const { page, setPage, pageSize, setPageSize } = usePagination();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const debouncedSearch = useDebouncedValue(search);

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<UserAccount | null>(null);
  const [editingProfile, setEditingProfile] = useState<UserAccount | null>(
    null,
  );
  const [locking, setLocking] = useState<UserAccount | null>(null);
  const [resetting, setResetting] = useState<UserAccount | null>(null);
  const [deleting, setDeleting] = useState<UserAccount | null>(null);

  const { data, isPending, error } = useUsers({
    page,
    limit: pageSize,
    search: debouncedSearch || undefined,
    role: role === 'ALL' ? undefined : (role as Role),
    isActive: status === 'ALL' ? undefined : status === 'true',
  });

  const lock = useDeactivateUser();
  const reset = useResetUserPassword();
  const hardDelete = useHardDeleteUser();
  const bulkLock = useBulkDeactivateUsers();
  const bulkReset = useBulkResetUsersPassword();
  const bulkDelete = useBulkDeleteUsers();

  const [bulkLockOpen, setBulkLockOpen] = useState(false);
  const [bulkResetOpen, setBulkResetOpen] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const users = useMemo(() => data?.data ?? [], [data?.data]);
  const selectableUsers = useMemo(
    () => users.filter((u) => u.id !== currentUserId),
    [users, currentUserId],
  );
  const {
    selectedItems,
    selectedIds,
    selectedCount,
    allOnPageSelected,
    isSelected,
    toggleRow,
    toggleAllOnPage,
    clearSelection,
  } = useTableSelection(selectableUsers);

  const selectedActiveIds = useMemo(
    () => selectedItems.filter((u) => u.isActive).map((u) => u.id),
    [selectedItems],
  );

  if (!allowed) return null;

  const filtering =
    debouncedSearch !== '' || role !== 'ALL' || status !== 'ALL';

  function refilter(apply: () => void) {
    apply();
    setPage(1);
  }

  return (
    <div className="flex flex-col gap-3 md:max-h-[calc(100dvh-6.5rem)]">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => refilter(() => setSearch(event.target.value))}
            placeholder="Tìm theo tên hoặc email…"
            className="pl-8 h-9 text-xs"
            aria-label="Tìm tài khoản"
          />
        </div>

        <Select
          value={role}
          onValueChange={(value) => refilter(() => setRole(value as string))}
        >
          <SelectTrigger className="w-40 h-9 text-xs font-medium" aria-label="Lọc theo vai trò">
            <SelectValue>
              {(value) =>
                ROLE_FILTERS.find((option) => option.value === value)?.label
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {ROLE_FILTERS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={status}
          onValueChange={(value) => refilter(() => setStatus(value as string))}
        >
          <SelectTrigger className="w-44 h-9 text-xs font-medium" aria-label="Lọc theo trạng thái">
            <SelectValue>
              {(value) =>
                STATUS_FILTERS.find((option) => option.value === value)?.label
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {STATUS_FILTERS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="ml-auto flex items-center gap-2">
          {data && (
            <span className="text-sm font-medium text-slate-600 dark:text-neutral-400 select-none">
              <strong className="text-primary font-bold text-sm">
                {data.meta.total}
              </strong>{' '}
              tài khoản
            </span>
          )}
          <UserImportDialog />
          <Button onClick={() => setCreating(true)}>
            <Plus />
            Thêm tài khoản
          </Button>
        </div>
      </div>

      {error && (
        <p className="text-sm text-destructive">
          Không tải được danh sách tài khoản.
        </p>
      )}

      <BulkActionBar
        variant="floating"
        count={selectedCount}
        itemName="tài khoản"
        onClear={clearSelection}
      >
        {selectedActiveIds.length > 0 && (
          <BulkIconAction
            tone="warning"
            label={`Khoá tài khoản (${selectedActiveIds.length})`}
            icon={<Lock className="size-4" />}
            disabled={bulkLock.isPending}
            onClick={() => setBulkLockOpen(true)}
          />
        )}

        <BulkIconAction
          label={`Cấp lại mật khẩu (${selectedCount})`}
          icon={<KeyRound className="size-4" />}
          disabled={bulkReset.isPending}
          onClick={() => setBulkResetOpen(true)}
        />

        <BulkIconAction
          tone="danger"
          label={`Xóa tài khoản (${selectedCount})`}
          icon={<Trash2 className="size-4" />}
          disabled={bulkDelete.isPending}
          onClick={() => setBulkDeleteOpen(true)}
        />
      </BulkActionBar>

      <div className="flex-auto min-h-0 flex flex-col rounded-xl border border-slate-300 dark:border-neutral-700 bg-white dark:bg-[#1e1e1e] shadow-2xs overflow-hidden">
        <div className="flex-auto min-h-0 overflow-auto">
          <Table containerClassName="overflow-visible">
            <TableHeader sticky>
              <TableRow>
                <TableHead className="w-11 px-3 text-center">
                  <Checkbox
                    checked={allOnPageSelected}
                    onCheckedChange={toggleAllOnPage}
                    disabled={selectableUsers.length === 0}
                    aria-label="Chọn tất cả tài khoản trên trang"
                  />
                </TableHead>
                <TableHead className="min-w-56">Người dùng</TableHead>
                <TableHead className="w-32">Mã</TableHead>
                <TableHead className="w-32">Vai trò</TableHead>
                <TableHead className="w-36">Trạng thái</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((user) => {
                const isSelf = user.id === currentUserId;
                const checked = isSelected(user.id);
                return (
                <TableRow
                  key={user.id}
                  data-state={checked ? 'selected' : undefined}
                >
                  <TableCell className="w-11 px-3 text-center">
                    <Checkbox
                      checked={checked}
                      disabled={isSelf}
                      onCheckedChange={(val) => {
                        if (!isSelf) toggleRow(user, val);
                      }}
                      aria-label={`Chọn tài khoản ${nameOf(user)}`}
                    />
                  </TableCell>
                  <TableCell className="font-medium">
                    <span
                      onClick={() => setEditing(user)}
                      className="font-semibold text-slate-900 dark:text-neutral-100 hover:text-primary transition-colors cursor-pointer"
                    >
                      {nameOf(user)}
                    </span>
                    <a
                      href={`mailto:${user.email}`}
                      className="mt-0.5 block text-xs font-mono text-primary hover:underline hover:text-primary/80 transition-colors w-fit"
                    >
                      {user.email}
                    </a>
                  </TableCell>
                  <TableCell className="tabular-nums">
                    <span className="font-mono text-xs font-semibold text-primary">
                      {codeOf(user) ?? '—'}
                    </span>
                    {user.studentProfile?.class && (
                      <span className="mt-0.5 block text-xs font-medium text-slate-700 dark:text-neutral-300">
                        {user.studentProfile.class}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {(() => {
                      const displayRole = effectiveRole(user);
                      if (displayRole === 'ADMIN') {
                        return (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60">
                            Quản trị viên
                          </span>
                        );
                      }
                      if (displayRole === 'GVCN') {
                        return (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                            {ROLE_LABEL.GVCN}
                          </span>
                        );
                      }
                      return (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700 dark:bg-neutral-800 dark:text-neutral-300 border border-slate-200/80 dark:border-neutral-700/80">
                          {ROLE_LABEL[displayRole]}
                        </span>
                      );
                    })()}
                  </TableCell>
                  <TableCell>
                    {user.isActive ? (
                      <StatusPill label="Hoạt động" tone="success" />
                    ) : (
                      <StatusPill label="Đã khoá" tone="idle" />
                    )}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Hành động cho ${nameOf(user)}`}
                          >
                            <MoreHorizontal />
                          </Button>
                        }
                      />
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setEditing(user)}>
                          <UserCog />
                          Sửa tài khoản
                        </DropdownMenuItem>
                        {user.role !== 'ADMIN' && (
                          <DropdownMenuItem
                            onClick={() => setEditingProfile(user)}
                          >
                            <IdCard />
                            Sửa hồ sơ
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => setResetting(user)}>
                          <KeyRound />
                          Cấp lại mật khẩu
                        </DropdownMenuItem>
                        {user.isActive && (
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => setLocking(user)}
                          >
                            <Lock />
                            Khoá tài khoản
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => setDeleting(user)}
                        >
                          <Trash2 />
                          Xóa tài khoản
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        {isPending &&
          Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex gap-4 border-t px-4 py-3">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-4 w-6 ml-auto" />
            </div>
          ))}

        {!isPending && users.length === 0 && (
          <EmptyState
            icon={Users}
            title={
              filtering
                ? 'Không có tài khoản nào khớp bộ lọc.'
                : 'Chưa có tài khoản nào ngoài tài khoản của bạn.'
            }
          />
        )}
      </div>

      <div className="shrink-0">
        <PaginationBar
          page={data?.meta.page ?? page}
          totalPages={data?.meta.totalPages ?? 1}
          total={data?.meta.total}
          pageSize={pageSize}
          itemName="tài khoản"
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {creating && <CreateUserDialog onClose={() => setCreating(false)} />}
      {editingProfile && (
        <UserProfileDialog
          user={editingProfile}
          onClose={() => setEditingProfile(null)}
        />
      )}
      {editing && (
        <EditUserDialog user={editing} onClose={() => setEditing(null)} />
      )}

      <ConfirmDialog
        open={locking !== null}
        onOpenChange={(open) => !open && setLocking(null)}
        title="Khoá tài khoản?"
        description={`Tài khoản ${locking?.email} sẽ bị chặn đăng nhập. Dữ liệu vẫn được giữ nguyên.`}
        confirmLabel="Khoá tài khoản"
        onConfirm={async () => {
          await lock.mutateAsync(locking!.id);
          toast.success(`Đã khóa tài khoản ${locking!.email}.`);
          setLocking(null);
        }}
      />

      <ConfirmDialog
        open={resetting !== null}
        onOpenChange={(open) => !open && setResetting(null)}
        title="Cấp lại mật khẩu?"
        description={`Hệ thống sẽ tạo mật khẩu tạm mới cho ${resetting?.email} và gửi qua email.`}
        confirmLabel="Cấp lại"
        onConfirm={async () => {
          await reset.mutateAsync(resetting!.id);
          toast.success(`Đã gửi mật khẩu mới đến ${resetting!.email}.`);
          setResetting(null);
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Xóa tài khoản vĩnh viễn?"
        description={`Tài khoản ${deleting?.email} sẽ bị xóa hoàn toàn khỏi hệ thống. Toàn bộ dữ liệu liên quan (hồ sơ, đề tài…) cũng bị xóa theo và KHÔNG THỂ khôi phục.`}
        confirmLabel="Xóa vĩnh viễn"
        onConfirm={async () => {
          await hardDelete.mutateAsync(deleting!.id);
          toast.success(`Đã xóa tài khoản ${deleting!.email}.`);
          setDeleting(null);
        }}
      />

      <ConfirmDialog
        open={bulkLockOpen}
        onOpenChange={setBulkLockOpen}
        title={`Khoá ${selectedActiveIds.length} tài khoản đã chọn?`}
        description="Các tài khoản này sẽ bị chặn đăng nhập ngay lập tức. Dữ liệu vẫn được giữ nguyên."
        confirmLabel="Khoá hàng loạt"
        onConfirm={async () => {
          const res = await bulkLock.mutateAsync(selectedActiveIds);
          toast.success(`Đã khoá ${res.count} tài khoản.`);
          clearSelection();
          setBulkLockOpen(false);
        }}
      />

      <ConfirmDialog
        open={bulkResetOpen}
        onOpenChange={setBulkResetOpen}
        title={`Cấp lại mật khẩu cho ${selectedCount} tài khoản?`}
        description="Hệ thống sẽ tạo mật khẩu tạm mới cho từng tài khoản và gửi qua email."
        confirmLabel="Cấp lại hàng loạt"
        confirmVariant="default"
        onConfirm={async () => {
          const res = await bulkReset.mutateAsync(selectedIds);
          toast.success(`Đã gửi mật khẩu mới đến ${res.count} tài khoản.`);
          clearSelection();
          setBulkResetOpen(false);
        }}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title={`Xóa vĩnh viễn ${selectedCount} tài khoản?`}
        description="Toàn bộ các tài khoản được chọn và dữ liệu liên quan sẽ bị xóa hoàn toàn khỏi hệ thống và KHÔNG THỂ khôi phục."
        confirmLabel="Xóa vĩnh viễn"
        onConfirm={async () => {
          const res = await bulkDelete.mutateAsync(selectedIds);
          toast.success(`Đã xóa ${res.count} tài khoản.`);
          clearSelection();
          setBulkDeleteOpen(false);
        }}
      />
    </div>
  );
}

function EditUserDialog({
  user,
  onClose,
}: {
  user: UserAccount;
  onClose: () => void;
}) {
  const update = useUpdateUser();
  const initialRole = effectiveRole(user);
  const [email, setEmail] = useState(user.email);
  const [role, setRole] = useState<Role>(initialRole);
  const [isActive, setIsActive] = useState(user.isActive);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    try {
      await update.mutateAsync({
        id: user.id,
        ...(email.trim() !== user.email && { email: email.trim() }),
        ...(role !== initialRole && { role }),
        ...(isActive !== user.isActive && { isActive }),
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Không kết nối được máy chủ',
      );
    }
  }

  const changed =
    email.trim() !== user.email ||
    role !== initialRole ||
    isActive !== user.isActive;

  return (
    <Dialog
      open
      onOpenChange={(next) => !next && !update.isPending && onClose()}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Sửa tài khoản</DialogTitle>
          <DialogDescription>{nameOf(user)}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <FormError message={error} />

          <div className="space-y-2">
            <Label htmlFor="edit-email">Email</Label>
            <Input
              id="edit-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-role">Vai trò</Label>
            <Select
              value={role}
              onValueChange={(value) => setRole(value as Role)}
            >
              <SelectTrigger id="edit-role" className="w-full">
                <SelectValue>
                  {(value) => ROLE_LABEL[value as Role]}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="STUDENT">Sinh viên</SelectItem>
                <SelectItem value="LECTURER">Giảng viên</SelectItem>
                <SelectItem value="GVCN">GV Chủ nhiệm</SelectItem>
                <SelectItem value="ADMIN">Quản trị</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <label className="flex items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={isActive}
              onChange={(event) => setIsActive(event.target.checked)}
            />
            <span>Cho phép đăng nhập</span>
          </label>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            disabled={update.isPending}
            onClick={onClose}
          >
            Huỷ
          </Button>
          <Button disabled={!changed || update.isPending} onClick={submit}>
            {update.isPending && <Loader2 className="animate-spin" />}
            Lưu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
