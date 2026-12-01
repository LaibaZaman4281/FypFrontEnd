'use client';

/**
 * Port of `assets/components/helpers/SkillRatingsGroup.js`.
 *
 * Read-only presentation of one service category plus its sub-skill averages.
 * Both profiles use it: the worker's own dashboard (so a worker can see how
 * clients actually rate each service they offer) and the client's worker detail
 * page. The backend builds it in `GetWorkerDetail` — `BuildSkillRatingRows` +
 * `SummarizeCategoryRatings` average ONLY client closing-review scores, rounded
 * to one decimal, and return null when no client has rated the skill yet.
 *
 * `skills` accepts either the rated rows (`[{ skillsId, name, averageRating,
 * ratingCount }]`) or the legacy name list (`['Cooking', 'Cleaning']`) that the
 * API still returns for profiles with no reviews — strings are normalised to
 * unrated rows so the two shapes render identically, exactly as in RN.
 */

import { Star } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import type { SkillRatingRow } from '@/types';

export interface SkillRatingsGroupProps {
  /** Small uppercase eyebrow above the category name, e.g. "Primary service". */
  categoryLabel?: string;
  categoryName?: string | null;
  /** Category-level average across all of its sub-skills, or null when unrated. */
  averageRating?: number | null;
  ratingCount?: number | null;
  skills?: (SkillRatingRow | string)[] | null;
  className?: string;
}

/** A skill name with no rating data behind it (legacy `primarySkills` list). */
interface UnratedSkill {
  name: string;
  averageRating: null;
  ratingCount: number;
  key: string;
}

type NormalizedSkill = (SkillRatingRow & { key?: string }) | UnratedSkill;

function normalizeSkills(skills?: (SkillRatingRow | string)[] | null): NormalizedSkill[] {
  if (!Array.isArray(skills)) return [];
  return skills.map((skill, index) =>
    typeof skill === 'string'
      ? { name: skill, averageRating: null, ratingCount: 0, key: `${skill}-${index}` }
      : { ...skill, key: String(skill?.skillsId ?? `${skill?.name || 'skill'}-${index}`) },
  );
}

/**
 * The amber "4.5 /5 · 3 ratings" pill, or the grey "Not rated" chip when the
 * category/skill has no client scores yet. `compact` is the per-skill size.
 */
function RatingValue({
  averageRating,
  ratingCount,
  compact = false,
}: {
  averageRating?: number | null;
  ratingCount?: number | null;
  compact?: boolean;
}) {
  const count = Number(ratingCount) || 0;
  const average = Number(averageRating);
  const isRated =
    count > 0 && averageRating !== null && averageRating !== undefined && Number.isFinite(average);

  if (!isRated) {
    return (
      <span
        className={cn(
          'shrink-0 rounded-full bg-slate-200 font-bold text-slate-500',
          compact ? 'px-1.5 py-1 text-[9px]' : 'px-2 py-1 text-[10px]',
        )}
      >
        Not rated
      </span>
    );
  }

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 font-extrabold text-ink',
        compact ? 'px-1.5 py-1' : 'px-2 py-1.5',
      )}
    >
      <Star size={compact ? 11 : 13} className="fill-amber-400 text-amber-400" />
      <span className={compact ? 'text-[11px]' : 'text-xs'}>{average.toFixed(1)}</span>
      <span className={cn('font-semibold text-slate-500', compact ? 'text-[9px]' : 'text-[10px]')}>/5</span>
      <span className={cn('font-semibold text-slate-500', compact ? 'text-[8px]' : 'text-[9px]')}>
        {count} {count === 1 ? 'rating' : 'ratings'}
      </span>
    </span>
  );
}

export default function SkillRatingsGroup({
  categoryLabel,
  categoryName,
  averageRating,
  ratingCount,
  skills = [],
  className,
}: SkillRatingsGroupProps) {
  const items = normalizeSkills(skills);

  return (
    <div className={cn('mb-2.5 rounded-[13px] border border-line bg-canvas px-3 py-2.5', className)}>
      <div className="mb-0.5 flex items-center justify-between gap-2 border-b border-line pb-2.5">
        <div className="min-w-0 flex-1">
          {categoryLabel && (
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{categoryLabel}</p>
          )}
          <p className="mt-0.5 truncate text-sm font-extrabold text-ink">{categoryName || 'Service category'}</p>
        </div>
        <RatingValue averageRating={averageRating} ratingCount={ratingCount} />
      </div>

      {items.length > 0 ? (
        items.map((skill, index) => (
          <div
            key={skill.key ?? `${skill.name || 'skill'}-${index}`}
            className="flex items-center gap-2 border-b border-slate-200/70 pb-1 pt-2 last:border-b-0"
          >
            <RatingValue averageRating={skill.averageRating} ratingCount={skill.ratingCount} compact />
            <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-600">
              {skill.name || 'Skill'}
            </span>
          </div>
        ))
      ) : (
        <p className="py-2 text-xs text-slate-500">No subskills listed.</p>
      )}
    </div>
  );
}
