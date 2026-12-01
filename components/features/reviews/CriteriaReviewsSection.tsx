// 'use client';

// /**
//  * Port of `assets/components/helpers/CriteriaReviewSection.js`.
//  *
//  * Per-criterion star rows for a closing review (resignation confirmation /
//  * contract termination). The criteria list comes from
//  * `GET /api/Dashboard/GetReviewCriteria?interviewId=`, which resolves the
//  * worker's profession from Interview -> Worker -> Worker_Category and returns
//  * the common set plus one group per category the worker holds.
//  *
//  * CONTROLLED component: the parent owns the scores object and is told about
//  * every change via onScoreChange(criteriaId, score) and about the total
//  * required count via onLoaded(totalRequired), so the parent can validate
//  * before submit (every criterion is mandatory — `allMandatory`).
//  */

// import { useEffect, useState } from 'react';
// import { DashboardService } from '@/lib/api/services';
// import { RatingInput } from '@/components/ui/Rating';
// import type { ReviewCriteriaData, ReviewCriteriaItem } from '@/types';

// export default function CriteriaReviewSection({
//   interviewId,
//   scores,
//   onScoreChange,
//   onLoaded,
// }: {
//   interviewId: number;
//   scores: Record<number, number>;
//   onScoreChange: (criteriaId: number, score: number) => void;
//   onLoaded: (totalRequired: number) => void;
// }) {
//   const [data, setData] = useState<ReviewCriteriaData | null>(null);
//   const [failed, setFailed] = useState(false);

//   useEffect(() => {
//     let cancelled = false;
//     (async () => {
//       try {
//         const json = await DashboardService.getReviewCriteria(interviewId);
//         if (!cancelled) {
//           setData(json);
//           onLoaded && onLoaded(json.totalCriteria || 0);
//         }
//       } catch {
//         if (!cancelled) setFailed(true);
//       }
//     })();
//     return () => {
//       cancelled = true;
//     };
//     // eslint-disable-next-line react-hooks/exhaustive-deps
//   }, [interviewId]);

//   const starRow = (c: ReviewCriteriaItem) => {
//     const current = scores[c.criteriaId] || 0;
//     return (
//       <div
//         key={c.criteriaId}
//         className="mb-1.5 flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
//       >
//         <span className="mr-2 flex-1 text-[13px] text-slate-700">{c.name}</span>
//         <RatingInput value={current} onChange={(s) => onScoreChange(c.criteriaId, s)} size={21} />
//       </div>
//     );
//   };

//   if (failed) {
//     return (
//       <p className="my-2.5 text-[13px] text-red-700">Could not load the review criteria. Please go back and retry.</p>
//     );
//   }
//   if (!data) {
//     return <div className="my-4 text-sm font-semibold text-subtle">Loading review criteria…</div>;
//   }

//   return (
//     <div>
//       <p className="mb-1 text-[15px] font-extrabold text-ink">Rate the following</p>

//       <p className="mb-1.5 mt-3 text-[11px] font-extrabold uppercase tracking-wider text-brand">Basics</p>
//       {data.common.map(starRow)}

//       {data.professions.map((p) => (
//         <div key={p.categoryId}>
//           <p className="mb-1.5 mt-3 text-[11px] font-extrabold uppercase tracking-wider text-brand">{p.categoryName}</p>
//           {p.criteria.map(starRow)}
//         </div>
//       ))}
//     </div>
//   );
// }

'use client';

/**
 * Port of `assets/components/helpers/CriteriaReviewSection.js`.
 *
 * Renders the common criteria **and the skills selected for this interview** for
 * a closing review (resignation confirmation / contract termination). Both lists
 * come from `GET /api/Dashboard/GetReviewCriteria?interviewId=`: `common` is the
 * criteria set, `selectedSkills` is read from the immutable Interview_Skill
 * snapshot taken when the interview was booked.
 *
 * CONTROLLED component: the parent owns both score maps and is told about every
 * change via onScoreChange(criteriaId, score) / onSkillScoreChange(skillsId, score),
 * and about the two required counts via onLoaded(totalCriteria) and
 * onSkillsLoaded(totalSkills), so the parent can validate before submit.
 *
 * Both sets are mandatory — the backend derives Reviews.Rating from the criteria
 * scores and persists skill scores separately (`BuildSkillRatingsAsync` rejects a
 * submission that misses any snapshotted skill with 400 "Please rate every skill
 * selected for this interview."), so `requiredSkillTotal` is not optional either.
 */

import { useEffect, useState } from 'react';
import { DashboardService } from '@/lib/api/services';
import { RatingInput } from '@/components/ui/Rating';
import type { ReviewCriteriaData, ReviewCriteriaItem, SelectedSkillItem } from '@/types';

export interface CriteriaReviewSectionProps {
  /**
   * Accepts either form on purpose: the terminate screen passes
   * `Number(interviewId)` from its query string while the resignation screen
   * passes the numeric `data.interviewId`, and `getReviewCriteria` builds the
   * query from whichever it gets. Typing this as `number` only made half-merged
   * checkouts fail at the call site.
   */
  interviewId: number | string;
  scores: Record<number, number>;
  onScoreChange: (criteriaId: number, score: number) => void;
  onLoaded?: (totalRequired: number) => void;
  /** Selected-skill scores, keyed by skillsId — persisted separately from criteria. */
  skillScores?: Record<number, number>;
  onSkillScoreChange?: (skillsId: number, score: number) => void;
  /** How many skills this interview snapshotted; the parent validates against it. */
  onSkillsLoaded?: (totalRequiredSkills: number) => void;
}

export default function CriteriaReviewSection({
  interviewId,
  scores = {},
  onScoreChange,
  onLoaded,
  skillScores = {},
  onSkillScoreChange,
  onSkillsLoaded,
}: CriteriaReviewSectionProps) {
  const [data, setData] = useState<ReviewCriteriaData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setFailed(false);
        const json = await DashboardService.getReviewCriteria(interviewId);
        if (!cancelled && json) {
          setData(json);
          if (onLoaded) {
            onLoaded(json.totalCriteria || 0);
          }
          /* RN reads `totalSkills`, falling back to the array length. */
          if (onSkillsLoaded) {
            const selectedSkillTotal =
              Number(json.totalSkills) ||
              (Array.isArray(json.selectedSkills) ? json.selectedSkills.length : 0);
            onSkillsLoaded(selectedSkillTotal);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setFailed(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [interviewId, onLoaded, onSkillsLoaded]);

  const starRow = (c: ReviewCriteriaItem) => {
    if (!c || !c.criteriaId) return null;
    const current = scores[c.criteriaId] || 0;
    return (
      <div
        key={c.criteriaId}
        className="mb-1.5 flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
      >
        <span className="mr-2 flex-1 text-[13px] text-slate-700">{c.name}</span>
        <RatingInput
          value={current}
          onChange={(s) => onScoreChange && onScoreChange(c.criteriaId, s)}
          size={21}
        />
      </div>
    );
  };

  const skillRow = (skill: SelectedSkillItem) => {
    const skillsId = Number(skill?.skillsId);
    if (!Number.isFinite(skillsId) || skillsId <= 0) return null;
    const current = skillScores[skillsId] || 0;
    const label = skill?.name || 'Skill';

    return (
      <div
        key={skillsId}
        className="mb-1.5 flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
      >
        <span className="mr-2 flex-1">
          <span className="block text-[13px] text-slate-700">{label}</span>
          {skill?.categoryName && (
            <span className="block truncate text-[11px] font-semibold text-muted">{skill.categoryName}</span>
          )}
        </span>
        <RatingInput
          value={current}
          onChange={(score) => onSkillScoreChange && onSkillScoreChange(skillsId, score)}
          size={21}
        />
      </div>
    );
  };

  if (failed) {
    return (
      <p className="my-2.5 text-[13px] font-medium text-red-700">
        Could not load the review criteria and selected skills. Please go back and retry.
      </p>
    );
  }

  if (!data) {
    return (
      <div className="my-4 text-sm font-semibold text-slate-500">
        Loading review criteria…
      </div>
    );
  }

  const selectedSkills = Array.isArray(data.selectedSkills) ? data.selectedSkills : [];

  return (
    <div>
      <p className="mb-1 text-[15px] font-extrabold text-slate-900">
        Rate the following
      </p>

      {/* Basic Criteria */}
      {Array.isArray(data.common) && data.common.length > 0 && (
        <>
          <p className="mb-1.5 mt-3 text-[11px] font-extrabold uppercase tracking-wider text-blue-600">
            Common criteria
          </p>
          {data.common.map(starRow)}
        </>
      )}

      {/* Profession Specific Criteria (the backend keeps this array empty now) */}
      {Array.isArray(data.professions) &&
        data.professions.map((p) => (
          <div key={p.categoryId}>
            <p className="mb-1.5 mt-3 text-[11px] font-extrabold uppercase tracking-wider text-blue-600">
              {p.categoryName}
            </p>
            {Array.isArray(p.criteria) && p.criteria.map(starRow)}
          </div>
        ))}

      {/* Skills snapshotted onto this interview — each one is mandatory */}
      <p className="mb-1.5 mt-3 text-[11px] font-extrabold uppercase tracking-wider text-blue-600">
        Skills selected for this job
      </p>
      {selectedSkills.length > 0 ? (
        selectedSkills.map(skillRow)
      ) : (
        <p className="rounded-xl bg-canvas px-3 py-2.5 text-xs leading-relaxed text-subtle">
          No selected skills were recorded for this older interview. Only the common criteria apply.
        </p>
      )}
    </div>
  );
}