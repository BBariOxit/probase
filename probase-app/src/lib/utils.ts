import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const COHORT_EPOCH = 1976;

/** Convert an admission year (e.g. "2022") to DLU cohort number (e.g. 46). */
export function khoaFromCohort(cohort: string): number | null {
  const year = Number(cohort);
  if (!Number.isInteger(year) || year <= COHORT_EPOCH) return null;
  return year - COHORT_EPOCH;
}

/** Build default CTK label from an admission year (e.g. "2022" -> "CTK46"). */
export function targetCohortFromYear(cohort: string): string {
  const khoa = khoaFromCohort(cohort);
  return khoa ? `CTK${khoa}` : '';
}

/** Format admission year with CTK label (e.g. "2022 (CTK46)"). */
export function formatCohortLabel(cohort: string): string {
  const ctk = targetCohortFromYear(cohort);
  return ctk ? `${cohort} (${ctk})` : cohort;
}

export function getRecentCohorts(
  count = 6,
  anchorYear = new Date().getFullYear(),
): { label: string; value: string }[] {
  return Array.from({ length: count }, (_, i) => {
    const value = String(anchorYear - i);
    return {
      label: formatCohortLabel(value),
      value,
    };
  });
}

export function formatDate(dateString?: string | null): string {
  if (!dateString) return '—';
  const d = new Date(dateString);
  return d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export interface SanitizedLecturer {
  fullName: string;
  title: string;
  displayName: string;
  departmentRole: string | null;
}

/**
 * Chuẩn hóa tên giảng viên:
 * - Tách chức danh/bộ môn trong ngoặc đơn (ví dụ: "Tổ trưởng BM Mạng máy tính")
 * - Loại bỏ học vị bị duplicate ở đầu chuỗi (ví dụ: "ThS. ThS. Chu Định" -> "ThS. Chu Định")
 * - Trả về displayName gọn gàng cho dropdown và 2 dòng chi tiết cho bảng
 */
export function sanitizeLecturerName(
  fullName: string = '',
  academicTitle?: string | null,
): SanitizedLecturer {
  let raw = (fullName ?? '').trim();
  let departmentRole: string | null = null;

  // Tách chức danh trong ngoặc đơn
  const roleMatch = raw.match(/\((.*?)\)/);
  if (roleMatch) {
    departmentRole = roleMatch[1].trim();
    raw = raw.replace(/\(.*?\)/, '').trim();
  }

  // Tách học vị ở đầu tên nếu có (dùng vòng lặp để bóc tách triệt để nếu bị duplicate: "ThS. ThS.")
  const titlePattern =
    /^(PGS\.TS|GS\.TS|ThS\.|TS\.|PGS\.|GS\.|ThS|TS|PGS|GS|Ths|Ts)\s+/i;
  let detectedTitle = (academicTitle ?? '').trim();

  while (titlePattern.test(raw)) {
    const match = raw.match(titlePattern);
    if (match && !detectedTitle) {
      detectedTitle = match[1].replace(/\.?$/, '.');
    }
    raw = raw.replace(titlePattern, '').trim();
  }

  if (detectedTitle && !detectedTitle.endsWith('.')) {
    detectedTitle += '.';
  }

  const displayName = detectedTitle ? `${detectedTitle} ${raw}` : raw;

  return {
    fullName: raw,
    title: detectedTitle,
    displayName,
    departmentRole,
  };
}

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: Array<Array<unknown>>,
) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Rút gọn tên học kỳ thành định dạng ngắn gọn: HK II - 2023-2024 hoặc HK I - 2026-2027
 */
export function formatSemesterShort(
  semester?: { name?: string; code?: string } | null,
): string {
  if (!semester) return '—';
  const name = (semester.name || '').trim();
  const toRoman = (term: string) => {
    const t = term.toUpperCase();
    if (t === '1' || t === 'I') return 'HK I';
    if (t === '2' || t === 'II') return 'HK II';
    if (t === '3' || t === 'III') return 'HK III';
    return `HK ${t}`;
  };

  const match = name.match(
    /Học kỳ\s*([0-9IVX]+)(?:\s*năm học\s*(\d{4})[-–/](\d{4}))?/i,
  );
  if (match) {
    const roman = toRoman(match[1]);
    if (match[2] && match[3]) {
      return `${roman} - ${match[2]}-${match[3]}`;
    }
    return roman;
  }

  const code = (semester.code || '').trim();
  const codeMatch = code.match(/^HK\s*([0-9IVX]+)[-_](\d{4})[-–/](\d{4})$/i);
  if (codeMatch) {
    return `${toRoman(codeMatch[1])} - ${codeMatch[2]}-${codeMatch[3]}`;
  }

  return code || name;
}

/**
 * Rút gọn loại đồ án: KLTN, ĐACN, ĐACS (tận dụng trường code trong DB)
 */
export function formatProjectTypeShort(
  projectType?: { name?: string; code?: string } | null,
): { short: string; full: string } {
  if (!projectType) return { short: '—', full: '' };
  const code = (projectType.code ?? '').toUpperCase();
  const name = projectType.name ?? '';

  if (
    code === 'DATN' ||
    code === 'KLTN' ||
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
  return { short: projectType.code || name || '—', full: name };
}

/**
 * Rút gọn chuyên ngành: KTPM, MMT (tận dụng trường code trong DB)
 */
export function formatMajorShort(
  major?: { name?: string; code?: string } | null,
): { short: string; full: string } {
  if (!major) return { short: 'Chung', full: 'Chung cho khoa' };
  const code = (major.code ?? '').toUpperCase();
  const name = major.name ?? '';
  if (
    code === 'CNPM' ||
    code === 'KTPM' ||
    code === 'PM' ||
    name.toLowerCase().includes('kỹ thuật phần mềm')
  ) {
    return { short: 'KTPM', full: name || 'Kỹ thuật phần mềm' };
  }
  if (code === 'MMT' || name.toLowerCase().includes('mạng máy tính')) {
    return { short: 'MMT', full: name || 'Mạng máy tính' };
  }
  return {
    short: major.code || name || '—',
    full: name || major.code || '',
  };
}
