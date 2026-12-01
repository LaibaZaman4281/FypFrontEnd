/**
 * Interview skill selection — port of `assets/components/Client/SelectInterviewSkills.js`
 * plus the skill half of `assets/components/Client/InterviewSelectionScreen.js`.
 *
 * Backend contract (Controllers/DashboardController.cs):
 *
 *   GET  api/Dashboard/GetSkillsForInterview?workerId=   [Authorize(Roles = "Client")]
 *        -> [{ categoryId, categoryName, skillsId, skillName }]
 *        only the Worker_Category ⋈ Skills pairs this worker has actually offered
 *        400 "Worker is required." / 404 "Worker not found."
 *   POST api/Dashboard/BookInterview  { ..., SelectedSkillIds: number[] }
 *        -> 400 "Select at least one valid skill offered by this worker."  when empty
 *        -> 400 "One or more selected skills are not offered by this worker.
 *                Refresh the skill list and try again."                    when an id is foreign
 *        on success the ids are snapshotted into Interview_Skill
 *
 * The snapshot is what every later screen reads back: `selectedSkills` (string[])
 * on the request/job/hiring projections, and `GetReviewCriteria.selectedSkills`
 * for the closing review, where `BuildSkillRatingsAsync` then demands one score
 * per snapshotted skill. So the picker is the start of a chain, not a detail.
 *
 * Rules kept identical to the RN screens (any drift surfaces as a 400):
 *   - ids are coerced with Number() at every boundary (they used to go out as strings)
 *   - offered rows without a positive categoryId *and* skillsId are dropped
 *   - de-duplicated by skillsId, first occurrence wins (Map insertion order = server order)
 *   - previously chosen ids are re-ticked only if this worker still offers them
 *   - at least one skill is required before the request can be sent
 */

import { api, ApiError } from '@/lib/api/client';
import { API_DASHBOARD } from '@/lib/config';
import type { OfferedSkill, OfferedSkillGroup, SelectedInterviewSkill } from '@/types';

/** One row of the GetSkillsForInterview response, in either casing. */
type RawSkillRow = Record<string, unknown>;

/** BookInterview's own validation is instant; this only covers a hung socket. */
const TIMEOUT_MS = 12000;

/** Thrown when `fetchOfferedSkills` gives up, so callers can word it differently. */
export class SkillRequestTimeout extends Error {
  readonly isTimeout = true;

  constructor(seconds: number) {
    super(`Timed out after ${seconds}s.`);
    this.name = 'SkillRequestTimeout';
  }
}

/**
 * Races `promise` against a deadline WITHOUT `Promise.race`.
 *
 * `Promise.race([promise, timeoutPromise])` never cancels the loser: when the
 * request resolves first (the normal case) the timer still fires later and
 * rejects a promise nobody is listening to any more, which the browser reports
 * as "Uncaught (in promise) Error: Timed out after 12s." Here the timer is
 * cleared as soon as the request settles, and a late rejection is swallowed by
 * the attached handler instead of escaping as an unhandled rejection.
 */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new SkillRequestTimeout(Math.round(ms / 1000)));
    }, ms);

    promise.then(
      (value) => {
        if (settled) return; // the deadline already won; drop the late value
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        if (settled) return; // likewise for a late failure — never re-reject
        settled = true;
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** `Number()` that never yields NaN, matching RN's `Number(x ?? 0)` coercion. */
function asId(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Text field with a fallback; blank/whitespace counts as missing. */
function asText(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const text = value.trim();
  return text.length > 0 ? text : fallback;
}

/** Reads `camelCase` first, then the `PascalCase` some projections still use. */
function either(row: RawSkillRow, camelKey: string, pascalKey: string): unknown {
  const value = row[camelKey];
  return value === undefined || value === null ? row[pascalKey] : value;
}

/** Copy shared by the picker dialog and the booking form so wording never drifts. */
export const SKILL_COPY = {
  dialogTitle: 'Select Skills',
  dialogSubtitleFor: (workerName?: string | null) =>
    workerName ? `Skills offered by ${workerName}` : 'Skills offered by this worker',
  intro:
    'Choose one or more of the sub-skills this worker has listed. Only selected skills will be attached to this interview request.',
  emptyCatalogue:
    'This worker has not listed any sub-skills that can be selected for an interview yet.',
  /** RN's fallback when the response is not OK and carries no `message`. */
  loadFailed: 'Could not load the skills offered by this worker.',
  /** RN's fallback when the request itself throws (offline, DNS, timeout). */
  networkFailed: 'Could not connect to the server.',
  missingWorker: 'Worker information is missing. Please return to the worker profile.',
  saveRequiresSelection: 'Select at least one skill offered by this worker.',

  sectionHeading: 'Skills for this request',
  sectionHint: 'Choose one or more of the skills this worker has offered. At least one is required.',
  selectorLabel: 'Worker-offered sub-skills',
  selectorPlaceholder: 'Select skills',
  selectorValue: (count: number) => `${count} skill${count === 1 ? '' : 's'} selected`,
  requiredWarning: 'Select at least one skill before sending the request.',
  submitRequiresSelection: 'Please select at least one skill this worker offers.',
  selectionCount: (count: number) =>
    `${count} skill${count === 1 ? '' : 's'} selected · at least 1 required`,
} as const;

/**
 * `SelectInterviewSkills` normalisation: accepts either casing, coerces with
 * Number(), drops incomplete rows and de-duplicates by skillsId.
 */
export function normalizeOfferedSkills(raw: unknown): OfferedSkill[] {
  const list: unknown[] = Array.isArray(raw) ? raw : [];

  const normalized = list
    .filter((entry): entry is RawSkillRow => !!entry && typeof entry === 'object')
    .map((row) => ({
      categoryId: asId(either(row, 'categoryId', 'CategoryId')),
      categoryName: asText(either(row, 'categoryName', 'CategoryName'), 'Other'),
      skillsId: asId(either(row, 'skillsId', 'SkillsId')),
      skillName: asText(either(row, 'skillName', 'SkillName'), 'Skill'),
    }))
    /* RN: `.filter(item => item.categoryId > 0 && item.skillsId > 0)`. Both ids
       must be real, or BookInterview answers "not offered by this worker". */
    .filter((skill) => skill.categoryId > 0 && skill.skillsId > 0);

  return Array.from(new Map(normalized.map((skill) => [skill.skillsId, skill])).values());
}

/** Group by category, preserving the server's ordering (categoryId, skillName). */
export function groupOfferedSkills(skills: OfferedSkill[]): OfferedSkillGroup[] {
  const groups = new Map<number, OfferedSkillGroup>();

  (Array.isArray(skills) ? skills : []).forEach((skill) => {
    const existing = groups.get(skill.categoryId);
    if (existing) {
      existing.skills.push(skill);
      return;
    }
    groups.set(skill.categoryId, {
      categoryId: skill.categoryId,
      categoryName: skill.categoryName,
      skills: [skill],
    });
  });

  return Array.from(groups.values());
}

/**
 * `InterviewSelectionScreen` normalisation of what comes back from the picker.
 * A reused route/dialog must not carry one worker's skills to another, so every
 * field is re-checked rather than trusted. Only `skillsId` is required to be
 * positive here — that is the only value the backend validates on booking.
 */
export function normalizeSelectedSkills(raw: unknown): SelectedInterviewSkill[] {
  const list: unknown[] = Array.isArray(raw) ? raw : [];

  const normalized = list
    .filter((entry): entry is RawSkillRow => !!entry && typeof entry === 'object')
    .map((row) => ({
      categoryId: asId(either(row, 'categoryId', 'CategoryId')),
      categoryName: asText(either(row, 'categoryName', 'CategoryName'), ''),
      skillsId: asId(either(row, 'skillsId', 'SkillsId')),
      skillName: asText(either(row, 'skillName', 'SkillName'), 'Skill'),
    }))
    .filter((skill) => skill.skillsId > 0);

  return Array.from(new Map(normalized.map((skill) => [skill.skillsId, skill])).values());
}

/** The ids that go out as `SelectedSkillIds`. */
export function selectedSkillIds(skills: SelectedInterviewSkill[]): number[] {
  return (Array.isArray(skills) ? skills : [])
    .map((skill) => Number(skill?.skillsId))
    .filter((id) => Number.isFinite(id) && id > 0);
}

/** `selectedSkillSummary` from the RN screen: "Cooking (Cook), Driving (Driver)". */
export function summarizeSelectedSkills(skills: SelectedInterviewSkill[]): string {
  return (Array.isArray(skills) ? skills : [])
    .map((skill) => (skill.categoryName ? `${skill.skillName} (${skill.categoryName})` : skill.skillName))
    .join(', ');
}

/**
 * Fetch the worker's offered skills. Resolves to `[]` when the worker has none;
 * throws when the request fails, so the caller decides how to word it (see
 * `resolveSkillLoadError`).
 *
 * The GET lives here rather than in `lib/api/services.ts` on purpose: this module
 * is the endpoint's only consumer, the RN screen fetched inline for the same
 * reason, and keeping the call local means the file compiles standalone — no
 * companion edit to the services layer can be forgotten. `encodeURIComponent`
 * matches the RN URL building.
 */
export async function fetchOfferedSkills(workerId: number | string): Promise<OfferedSkill[]> {
  const id = Number(workerId);
  if (!Number.isFinite(id) || id <= 0) {
    throw new Error(SKILL_COPY.missingWorker);
  }

  const data = await withTimeout(
    api.get<OfferedSkill[]>(
      `${API_DASHBOARD}/GetSkillsForInterview?workerId=${encodeURIComponent(id)}`,
    ),
    TIMEOUT_MS,
  );
  return normalizeOfferedSkills(data);
}

/**
 * Browser network failures carry no useful detail, and the exact wording differs
 * per engine — none of it should reach the user.
 */
const NETWORK_NOISE =
  /^(failed to fetch|load failed|network request failed|networkerror when attempting to fetch resource\.?)$/i;

/**
 * RN picked the message with two different fallbacks depending on how the call
 * failed, and this reproduces both:
 *   - a backend answer (`ApiError`) -> the server's own message, except the
 *     generic "Request failed (500)" the wrapper invents when the body carries
 *     none, which becomes `loadFailed`
 *   - our deadline, or a thrown network error (offline, DNS, CORS) -> `networkFailed`
 * Any other Error keeps its message, so `missingWorker` still tells the user to
 * go back to the profile instead of retrying.
 */
export function resolveSkillLoadError(error: unknown): string {
  if (error instanceof SkillRequestTimeout) return SKILL_COPY.networkFailed;

  if (error instanceof ApiError) {
    const message = error.message?.trim();
    if (!message || /^Request failed \(\d{3}\)$/i.test(message)) return SKILL_COPY.loadFailed;
    return message;
  }

  if (error instanceof Error) {
    const message = error.message?.trim();
    if (!message || NETWORK_NOISE.test(message)) return SKILL_COPY.networkFailed;
    return message;
  }

  return SKILL_COPY.networkFailed;
}
