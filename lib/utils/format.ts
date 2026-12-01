/** Formatting helpers shared by every screen (ported from inline RN helpers). */

export function formatDate(value?: string | Date | null, fallback = 'Not set'): string {
  if (!value) return fallback;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value : fallback;
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(value?: string | Date | null, fallback = 'Not set'): string {
  if (!value) return fallback;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value : fallback;
  return `${formatDate(date)} · ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

/** "14:30:00" | "02:30 PM" -> "14:30" (same logic as helpers/SlotTimeLabel.js). */
export function toHHMM(value?: string | null): string | null {
  if (!value || typeof value !== 'string') return null;
  const match = value.match(/(\d{2}):(\d{2})/);
  return match ? `${match[1]}:${match[2]}` : null;
}

export function toInputDate(value?: string | Date | null): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().split('T')[0];
}

export function initials(name?: string | null): string {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function currency(value?: string | number | null): string {
  if (value === null || value === undefined || value === '') return 'Not Set';
  const text = String(value);
  return text.startsWith('Rs') ? text : `Rs. ${text}`;
}

/**
 * The interview's snapshotted skill names as one comma-joined line.
 *
 * Every list projection (`GetWorkerRequests`, `GetAcceptedWorkerRequests`,
 * `GetJobConfirmations`, `GetClientRequests`, `GetHiringDecisions`,
 * `GetClientDashboard`) carries `selectedSkills` as a string[] of SkillName,
 * ordered by name — the Interview_Skill rows written when the client booked.
 * Interviews booked before that column existed simply have none, which the RN
 * screens render as "Not specified" rather than hiding the row.
 */
export function formatSelectedSkills(
  skills?: string[] | null,
  fallback = 'Not specified',
): string {
  if (!Array.isArray(skills) || skills.length === 0) return fallback;
  return skills
    .map((skill) => String(skill ?? '').trim())
    .filter(Boolean)
    .join(', ') || fallback;
}

/** True when any of the snapshot skill names matches the search box (RN parity). */
export function matchesSkillSearch(skills: unknown, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle || !Array.isArray(skills)) return false;
  return skills.some((skill) => String(skill ?? '').toLowerCase().includes(needle));
}
