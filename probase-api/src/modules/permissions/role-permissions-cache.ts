import { PrismaService } from '../../core/prisma/prisma.service';

const ROLE_PERMS_CACHE_TTL_MS = 15_000;

let rolePermsCache: Map<string, Set<string>> | null = null;
let cacheExpiresAt = 0;

export async function getCachedRolePermissions(
  prisma: PrismaService,
): Promise<Map<string, Set<string>>> {
  const now = Date.now();
  if (rolePermsCache && now < cacheExpiresAt) {
    return rolePermsCache;
  }

  const records = await prisma.rolePermission.findMany({
    select: { role: true, permission: true },
  });

  const map = new Map<string, Set<string>>();
  for (const r of records) {
    let set = map.get(r.role);
    if (!set) {
      set = new Set();
      map.set(r.role, set);
    }
    set.add(r.permission);
  }

  rolePermsCache = map;
  cacheExpiresAt = now + ROLE_PERMS_CACHE_TTL_MS;
  return map;
}

export function invalidateRolePermissionsCache(): void {
  rolePermsCache = null;
  cacheExpiresAt = 0;
}
