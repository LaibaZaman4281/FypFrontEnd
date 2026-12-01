'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Briefcase, CalendarCheck, CheckCircle2, FileText, Lock, Quote, Sparkles } from 'lucide-react';
import Avatar from '@/components/ui/Avatar';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import PageHeader from '@/components/ui/PageHeader';
import { Textarea } from '@/components/ui/Field';
import { RatingStars } from '@/components/ui/Rating';
import { Loader } from '@/components/ui/States';
import CriteriaBreakdown from '@/components/features/reviews/CriteriaBreakdown';
import CriteriaReviewSection from '@/components/features/reviews/CriteriaReviewsSection';
import ReviewEndReason from '@/components/features/reviews/ReviewEndReason';
import { DashboardService } from '@/lib/api/services';
import NotificationHelper from '@/lib/hooks/useNotification';
import type { ResignationDetail } from '@/types/resignations';

/**
 * Port of `assets/components/Client/ResignationScreen.js`.
 *
 * The acceptance/review split is the newer workflow (backend resignation v2):
 *   - `isAccepted`     the seven-day notice period ended, manually or automatically
 *   - `reviewSubmitted` the CLIENT has left a closing review
 *   - `canAccept`      the contract is still open, so confirming is meaningful
 *
 * Only the client's own review counts as "this resignation has been reviewed";
 * the review the WORKER writes while resigning used to satisfy that check, which
 * is why this screen once froze itself before the client had done anything.
 *
 * CLOSING REVIEW SCOPE: this submission scores BOTH the common criteria (which
 * the backend averages into Reviews.Rating) AND the skills snapshotted onto the
 * interview when it was booked (`SelectedSkillIds` -> Interview_Skill), which are
 * stored separately as ReviewSkillRating rows and surfaced in the worker's skill
 * averages. Both sets are mandatory: ConfirmResignation -> BuildSkillRatingsAsync
 * rejects a payload that omits any snapshotted skill, so the two "x/y rated"
 * guards below keep the failure client-side instead of a 400 after the user
 * filled in half the form.
 */
export default function ResignationDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const resignationId = params?.id;

  const [isLoading, setIsLoading] = useState(true);
  const [data, setData] = useState<ResignationDetail | null>(null);
  const [scores, setScores] = useState<Record<number, number>>({});
  const [requiredTotal, setRequiredTotal] = useState(0);
  /* Skill scores are stored separately and never affect the overall rating —
     they are persisted as ReviewSkillRating rows against the interview's
     Interview_Skill snapshot, and the backend requires one per snapshot skill. */
  const [skillScores, setSkillScores] = useState<Record<number, number>>({});
  const [requiredSkillTotal, setRequiredSkillTotal] = useState(0);
  const [remarks, setRemarks] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);
  const detailVersion = useRef(0);

  const isAccepted = typeof data?.isAccepted === 'boolean' ? data.isAccepted : data?.isConfirmed === true;
  const hasClientReview = data?.reviewSubmitted === true || !!data?.clientReview;
  const canAccept = typeof data?.canAccept === 'boolean' ? data.canAccept : !data?.isConfirmed;
  const canSubmit = canAccept || (isAccepted && !hasClientReview);

  const shownRating = data?.clientReview?.rating ?? 0;
  const ratedCount = Object.values(scores).filter((value) => value > 0).length;
  const ratedSkillCount = Object.values(skillScores).filter((value) => value > 0).length;

  const fetchResignationDetail = useCallback(async () => {
    const version = ++detailVersion.current;
    try {
      const json = (await DashboardService.getResignationDetail(resignationId)) as unknown as ResignationDetail;
      if (version !== detailVersion.current) return;
      setData(json);
    } catch {
      if (version !== detailVersion.current) return;
      NotificationHelper.showError('Failed to load details.');
      router.back();
    } finally {
      if (version === detailVersion.current) setIsLoading(false);
    }
  }, [resignationId, router]);

  useEffect(() => {
    if (!resignationId) {
      NotificationHelper.showError('This resignation could not be opened.');
      router.back();
      return;
    }

    setData(null);
    setScores({});
    setSkillScores({});
    setRemarks('');
    setRequiredTotal(0);
    setRequiredSkillTotal(0);
    setIsLoading(true);
    submittingRef.current = false;
    setIsSubmitting(false);
    void fetchResignationDetail();

    return () => {
      detailVersion.current++;
    };
  }, [resignationId, fetchResignationDetail, router]);

  const handleScoreChange = (criteriaId: number, score: number) =>
    setScores((previous) => ({ ...previous, [criteriaId]: score }));

  const handleSkillScoreChange = (skillsId: number, score: number) =>
    setSkillScores((previous) => ({ ...previous, [skillsId]: score }));

  const handleConfirmResignation = async () => {
    if (submittingRef.current || !data?.interviewId || !canSubmit) return;

    if (!hasClientReview && !remarks.trim()) {
      NotificationHelper.showError('Please enter some remarks before confirming.');
      return;
    }
    if (!hasClientReview && requiredTotal === 0) {
      NotificationHelper.showError('Review criteria are still loading. Please wait a moment.');
      return;
    }
    if (!hasClientReview && ratedCount < requiredTotal) {
      NotificationHelper.showError(`Please rate every common criterion (${ratedCount}/${requiredTotal} rated).`);
      return;
    }
    /* Every snapshotted skill is mandatory — the backend rejects the whole
       submission otherwise, so validate before spending a POST. */
    if (!hasClientReview && ratedSkillCount < requiredSkillTotal) {
      NotificationHelper.showError(`Please rate every selected skill (${ratedSkillCount}/${requiredSkillTotal} rated).`);
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    const version = detailVersion.current;

    try {
      await DashboardService.confirmResignation({
        InterviewId: data.interviewId,
        ResignationId: data.resignationId,
        Comment: remarks,
        CriteriaScores: Object.entries(scores).map(([criteriaId, score]) => ({
          CriteriaId: Number(criteriaId),
          Score: score,
        })),
        SkillScores: Object.entries(skillScores).map(([skillsId, score]) => ({
          SkillsId: Number(skillsId),
          Score: score,
        })),
      });

      if (version !== detailVersion.current) return;
      NotificationHelper.showSuccess(
        isAccepted ? 'Your review of the worker was saved.' : 'Resignation confirmed. Your review of the worker was saved.',
      );
      router.push('/client/resignations');
    } catch (error) {
      if (version !== detailVersion.current) return;
      NotificationHelper.showError(error instanceof Error ? error.message : 'Failed to confirm.');
    } finally {
      if (version === detailVersion.current) {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    }
  };

  if (isLoading) return <Loader label="Loading resignation…" />;
  if (!data) return null;

  const progressPercent = Math.min(Math.max((data.progress || 0) * 100, 0), 100);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Resignation" back backHref="/client/resignations" />

      {data.acceptanceMode === 'Automatic' && (
        <Card className="mb-5 border-emerald-200 bg-emerald-50">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Sparkles size={17} />
            </span>
            <div>
              <p className="text-sm font-bold text-emerald-900">Automatically accepted</p>
              <p className="mt-1 text-sm leading-relaxed text-emerald-800">
                The seven-day notice period ended. This worker is now in Past.{' '}
                {hasClientReview ? 'Your review is saved.' : 'You can still submit your rating and review below.'}
              </p>
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* ---- Who is resigning ---- */}
        <Card className="lg:col-span-2">
          <div className="flex items-center gap-4">
            <Avatar src={data.workerPicture ?? null} name={data.workerName} size="lg" />
            <div className="min-w-0">
              <h2 className="truncate text-lg font-extrabold text-ink">{data.workerName}</h2>
              <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-brand-light px-2.5 py-1 text-xs font-bold text-brand">
                <Briefcase size={13} />
                {data.workerRole || 'Worker'}
              </span>
            </div>
          </div>
        </Card>

        {/* ---- Notice period ---- */}
        <Card className="overflow-hidden p-0">
          <div className="flex items-center justify-between bg-brand px-5 py-4 text-white">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-white/75">Official Notice Period</p>
              <p className="text-lg font-extrabold">{data.totalNoticeDays || 7} Days Total</p>
            </div>
            <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-bold">
              {isAccepted ? 'Accepted' : `${data.remainingDays} left`}
            </span>
          </div>
          <div className="px-5 py-4">
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="font-semibold text-subtle">Notice Period Status</span>
              <span className="text-subtle">
                Remaining Days: <span className="font-bold text-brand">{isAccepted ? 0 : data.remainingDays}</span>
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-brand" style={{ width: `${progressPercent}%` }} />
            </div>
          </div>
        </Card>

        {/* ---- Dates & reason ---- */}
        <Card>
          <div className="flex gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-light text-brand">
              <CalendarCheck size={17} />
            </span>
            <div>
              <p className="label-xs">
                {data.acceptedAtUtc ? 'Job Ended' : data.noticeEndsAtUtc ? 'Notice Deadline' : 'Last Working Day'}
              </p>
              <p className="text-sm font-bold text-ink">
                {data.acceptedAtUtc
                  ? new Date(data.acceptedAtUtc).toLocaleString()
                  : data.noticeEndsAtUtc
                    ? new Date(data.noticeEndsAtUtc).toLocaleString()
                    : data.lastWorkingDate}
              </p>
            </div>
          </div>

          <div className="my-4 divider" />

          <div className="flex gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-light text-brand">
              <FileText size={17} />
            </span>
            <div>
              <p className="label-xs">Reason for Leaving</p>
              <p className="text-sm text-subtle">{data.reason || 'Reason not provided.'}</p>
            </div>
          </div>
        </Card>

        {/* ---- Worker's review of the client ---- */}
        {data.workerReview && (
          <Card className="lg:col-span-2">
            <div className="mb-2 flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-light text-brand">
                <Quote size={14} />
              </span>
              <h3 className="truncate text-sm font-bold text-ink">{data.workerName}&apos;s review of you</h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <RatingStars value={data.workerReview.rating} size={16} />
              <span className="text-sm font-bold text-ink">{Number(data.workerReview.rating || 0).toFixed(1)}</span>
              <span className="text-xs text-subtle">· {data.workerReview.date}</span>
            </div>
            <ReviewEndReason
              endType={data.workerReview.endReasonType || data.workerReview.endType || data.status}
              reason={data.workerReview.endReason}
            />
            {data.workerReview.comment && (
              <p className="mt-2 text-sm italic text-subtle">&quot;{data.workerReview.comment}&quot;</p>
            )}
            {data.workerReview.workedPeriod && (
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-brand">
                <Briefcase size={12} /> Worked: {data.workerReview.workedPeriod}
              </p>
            )}
            {data.workerReview.criteria && data.workerReview.criteria.length > 0 && (
              <CriteriaBreakdown criteria={data.workerReview.criteria} />
            )}
          </Card>
        )}

        {/* ---- Your review ---- */}
        <Card className="lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-base font-bold text-ink">Your Review</h3>
            {hasClientReview && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                <CheckCircle2 size={13} /> Saved
              </span>
            )}
          </div>

          {hasClientReview ? (
            <div>
              <div className="flex items-center gap-2">
                <RatingStars value={shownRating} size={18} />
                <span className="text-sm font-bold text-ink">{Number(shownRating || 0).toFixed(1)}</span>
                {data.clientReview?.date && <span className="text-xs text-subtle">· {data.clientReview.date}</span>}
              </div>
              <ReviewEndReason
                endType={data.clientReview?.endReasonType || data.status}
                reason={data.clientReview?.endReason}
              />
              {data.clientReview?.comment && (
                <p className="mt-3 text-sm italic text-subtle">&quot;{data.clientReview.comment}&quot;</p>
              )}
              {data.clientReview?.criteria && data.clientReview.criteria.length > 0 && (
                <CriteriaBreakdown criteria={data.clientReview.criteria} />
              )}
              {data.clientReview?.skillRatings && data.clientReview.skillRatings.length > 0 && (
                <CriteriaBreakdown criteria={data.clientReview.skillRatings} title="Selected skill ratings" />
              )}
              <p className="mt-3 inline-flex items-start gap-1.5 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">
                <Lock size={13} className="mt-0.5 shrink-0" />
                <span>
                  Your review was saved
                  {data.clientReview?.date ? ` on ${data.clientReview.date}` : ''}. It can no longer be changed.
                </span>
              </p>
            </div>
          ) : canSubmit ? (
            <>
              <p className="mb-3 text-sm text-subtle">
                Rate the common criteria and each selected skill for {data.workerName}, then write your remarks.
              </p>
              <CriteriaReviewSection
                interviewId={data.interviewId}
                scores={scores}
                onScoreChange={handleScoreChange}
                onLoaded={setRequiredTotal}
                skillScores={skillScores}
                onSkillScoreChange={handleSkillScoreChange}
                onSkillsLoaded={setRequiredSkillTotal}
              />
              <Textarea
                className="mt-4"
                label="Remarks"
                placeholder="Enter your remarks here"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
              />
              <Button className="mt-4" size="lg" loading={isSubmitting} onClick={handleConfirmResignation}>
                {isAccepted ? 'Submit Review' : 'Confirm Resignation'}
              </Button>
            </>
          ) : (
            <p className="text-sm text-subtle">This contract has closed. No resignation action is available.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
