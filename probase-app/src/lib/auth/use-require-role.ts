'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import type { Role } from '@/lib/api/types';
import { homePathFor, useSession } from '@/lib/auth/session';
import { useMyPermissions } from '@/lib/api/permissions';

export function useRequireRole(role: Role | Role[]): boolean {
  const router = useRouter();
  const user = useSession((state) => state.user);
  const roles = Array.isArray(role) ? role : [role];
  const allowed = user ? roles.includes(user.role) : false;

  useEffect(() => {
    if (user && !allowed) router.replace(homePathFor(user.role));
  }, [user, allowed, router]);

  return allowed;
}

export function useRequirePermission(permission: string | string[]): {
  allowed: boolean;
  isLoading: boolean;
  permissions: string[];
  isAdmin: boolean;
} {
  const router = useRouter();
  const user = useSession((state) => state.user);
  const isAdmin = user?.role === 'ADMIN';
  const required = Array.isArray(permission) ? permission : [permission];

  const { data: myPermissions, isLoading: isPermsLoading } = useMyPermissions({
    enabled: Boolean(user) && !isAdmin,
  });

  const permissions = myPermissions ?? [];
  const allowed =
    isAdmin || required.some((perm) => permissions.includes(perm));
  const isLoading = Boolean(user) && !isAdmin && isPermsLoading;

  useEffect(() => {
    if (user && !isLoading && !allowed) {
      router.replace(homePathFor(user.role));
    }
  }, [user, isLoading, allowed, router]);

  return { allowed, isLoading, permissions, isAdmin };
}

export function useRequireGvcnOrAdmin(permission?: string | string[]): {
  allowed: boolean;
  isLoading: boolean;
} {
  const { allowed, isLoading } = useRequirePermission(
    permission ?? ['TOPIC_REGISTRY', 'STUDENT_ALLOCATION'],
  );

  return { allowed, isLoading };
}
