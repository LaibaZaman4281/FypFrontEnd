/**
 * Certificate-record helpers — port of the four module-level functions at the top
 * of `assets/components/Client/WorkerCertificateRecordDetail.js` (and the two
 * duplicated in `WorkerCertificationDetail.js`).
 *
 * `GetWorkerCertificates/{workerId}` merges two tables into one list:
 *   certificateType "CompanyCertification" -> Worker_Certification (company-issued)
 *   certificateType "CourseCompletion"     -> Course_Completion_Certificate
 * The two carry different fields, so every formatter here is null-tolerant and
 * returns null/"Not available" rather than throwing on a partial record.
 */

import { SERVER_BASE } from '@/lib/config';

/** Bare "yyyy-MM-dd" dates must not be read as UTC midnight (they would show a day early). */
const BARE_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * RN's `formatDate`: local-locale date, or the raw string when it cannot be
 * parsed, or null when the record has no value at all.
 */
export function formatCertificateDate(value?: string | null): string | null {
  if (!value) return null;
  const text = String(value).trim();
  if (!text) return null;
  const date = new Date(BARE_DATE.test(text) ? `${text}T00:00:00` : text);
  if (Number.isNaN(date.getTime())) return text;
  return date.toLocaleDateString();
}

/** "Date not recorded" for the list card, which always renders the issued line. */
export function formatCertificateDateOr(value: string | null | undefined, fallback: string): string {
  return formatCertificateDate(value) ?? fallback;
}

/**
 * RN's `getUtcDay`: the UTC timestamp of a date's calendar day, ignoring any
 * time-of-day component (and rejecting impossible dates such as 2024-02-31).
 */
export function getUtcDay(value?: string | null): number | null {
  if (!value) return null;
  const text = String(value);

  const dateParts = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (dateParts) {
    const year = Number(dateParts[1]);
    const month = Number(dateParts[2]);
    const day = Number(dateParts[3]);
    const timestamp = Date.UTC(year, month - 1, day);
    const parsed = new Date(timestamp);
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      return null;
    }
    return timestamp;
  }

  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return null;
  return Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
}

/**
 * RN's `calculateCourseDuration`. Course dates are INCLUSIVE of both the first
 * and the last day, so a same-day course is "1 day". Returns null when either
 * date is missing/unparseable or when the range runs backwards.
 */
export function calculateCourseDuration(
  startDate?: string | null,
  endDate?: string | null,
): string | null {
  const startDay = getUtcDay(startDate);
  const endDay = getUtcDay(endDate);
  if (startDay === null || endDay === null || endDay < startDay) return null;

  const days = Math.round((endDay - startDay) / 86400000) + 1;
  return `${days} day${days === 1 ? '' : 's'}`;
}

/** "start – end" for the Course period row, or null when neither date exists. */
export function formatCoursePeriod(
  startDate?: string | null,
  endDate?: string | null,
): string | null {
  const start = formatCertificateDate(startDate);
  const end = formatCertificateDate(endDate);
  if (!start && !end) return null;
  return [start, end].filter(Boolean).join(' – ');
}

/**
 * RN's `getImageUri`: absolute URLs pass through; a rooted path is appended as
 * is; a path that already contains a folder gets a leading slash; a bare file
 * name is assumed to live in /Images.
 */
export function getCertificateImageUri(path?: string | null): string | null {
  if (!path) return null;
  const value = String(path).trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  const normalizedPath = value.startsWith('/')
    ? value
    : value.includes('/')
      ? `/${value}`
      : `/Images/${value}`;
  return `${SERVER_BASE}${normalizedPath}`;
}

/**
 * The downloadable certificate file. Unlike the avatar, this is never assumed to
 * live in /Images — RN joins it straight onto SERVER_BASE.
 */
export function getCertificateFileUrl(url?: string | null): string | null {
  if (!url) return null;
  const value = String(url).trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  return `${SERVER_BASE}${value.startsWith('/') ? '' : '/'}${value}`;
}

/** "Course completion" / "Company certification" — the list card's eyebrow. */
export function getCertificateTypeLabel(certificateType?: string | null): string {
  return certificateType === 'CourseCompletion' ? 'Course completion' : 'Company certification';
}

export function isCourseCertificate(certificateType?: string | null): boolean {
  return certificateType === 'CourseCompletion';
}

/** The syllabus is stored as one newline-separated blob; RN splits it into bullets. */
export function splitSyllabus(syllabus?: string | null): string[] {
  return String(syllabus || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}
