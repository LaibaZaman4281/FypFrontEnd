'use client';

/**
 * Port of `assets/components/Worker/WorkerCourseCatalogueScreen.js`.
 *
 * Same-for-same with the RN screen:
 *  - live search against GET /api/worker/courses?search=
 *  - the course card carries EVERYTHING the mobile card does: company logo box
 *    (with the agency's picture overlaid when one was published), course name,
 *    company name with the "Training provider" fallback, enrollment-status
 *    badge, date range, class timings, the FULL description (RN does not clamp
 *    it), and the syllabus block — bullets normalised (leading "•", "*", "1."
 *    stripped), the first three shown with a "Show N more" / "Show less"
 *    toggle, "Syllabus not provided." when the field is empty
 *  - "Enroll now" button (disabled with "Already enrolled" while the
 *    `enrollmentStatus` field is present) → POST /api/worker/courses/{id}/enroll
 *  - the server's message is shown in the success toast, then the list reloads
 *  - header action jumps to My Courses, like the RN header's book-check icon
 *
 * The backend projection (`WorkerCoursesController.Browse`) returns exactly the
 * fields this card reads: companyPicture, Syllabus, Description, ClassTimings,
 * StartDate/EndDate and enrollmentStatus for the authenticated worker.
 */

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BookOpenCheck,
  Building2,
  CalendarRange,
  ChevronDown,
  ChevronUp,
  Clock4,
  GraduationCap,
  List,
  Search,
} from 'lucide-react';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import PageHeader from '@/components/ui/PageHeader';
import { EmptyState, Loader } from '@/components/ui/States';
import { WorkerCourseService } from '@/lib/api/courses';
import { SERVER_BASE } from '@/lib/config';
import NotificationHelper from '@/lib/hooks/useNotification';
import type { CatalogueCourse } from '@/types/courses';

/** RN shows three bullets before collapsing the rest behind a toggle. */
const SYLLABUS_PREVIEW_ITEMS = 3;

/**
 * Port of the RN `resolveCompanyPicture`: trims, normalises backslashes, passes
 * absolute URLs through, and roots bare / "Images/…" names on the API server.
 */
function resolveCompanyPicture(path?: string | null): string | null {
  if (!path || typeof path !== 'string') return null;
  const clean = path.trim().replace(/\\/g, '/');
  if (!clean) return null;
  if (clean.startsWith('http://') || clean.startsWith('https://')) return clean;
  const relative = clean.startsWith('/')
    ? clean
    : clean.startsWith('Images/')
      ? `/${clean}`
      : `/Images/${clean}`;
  return `${SERVER_BASE}${relative}`;
}

/** RN `getSyllabusItems`: one bullet per line, list markers/numbers stripped. */
function getSyllabusItems(syllabus?: string | null): string[] {
  if (typeof syllabus !== 'string' || !syllabus.trim()) return [];
  return syllabus
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^(?:[•*▪◦-]\s*|\d+[.)]\s*)/, '').trim())
    .filter(Boolean);
}

/** One catalogue row — mirrors the RN `CourseCard`, including its local expand state. */
function CourseCard({
  item,
  enrolling,
  onEnroll,
}: {
  item: CatalogueCourse;
  enrolling: boolean;
  onEnroll: (courseId: number | string) => void;
}) {
  const [showAllSyllabus, setShowAllSyllabus] = useState(false);
  const syllabusItems = getSyllabusItems(item.syllabus);
  const visibleSyllabus = showAllSyllabus
    ? syllabusItems
    : syllabusItems.slice(0, SYLLABUS_PREVIEW_ITEMS);
  const companyPicture = resolveCompanyPicture(item.companyPicture);
  const alreadyEnrolled = !!item.enrollmentStatus;

  return (
    <Card>
      {/* ---- top row: logo, titles, status badge ---- */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-course-pale text-course">
            <Building2 size={22} />
            {companyPicture && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={companyPicture}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-base font-extrabold text-course-ink">{item.courseName}</h3>
            <p className="truncate text-sm font-semibold text-course">
              {item.companyName || 'Training provider'}
            </p>
          </div>
        </div>
        {item.enrollmentStatus && (
          <span className="shrink-0 rounded-full bg-course-pale px-2.5 py-1 text-[11px] font-bold text-course">
            {item.enrollmentStatus}
          </span>
        )}
      </div>

      {/* ---- meta rows ---- */}
      <div className="mt-3 space-y-1.5 text-xs text-course-muted">
        <p className="flex items-center gap-1.5">
          <CalendarRange size={14} className="shrink-0 text-course" />
          {item.startDate} — {item.endDate}
        </p>
        <p className="flex items-center gap-1.5">
          <Clock4 size={14} className="shrink-0 text-course" />
          {item.classTimings}
        </p>
      </div>

      {/* ---- full description (RN renders it unclamped) ---- */}
      {item.description && (
        <p className="mt-2 text-sm leading-relaxed text-course-muted">{item.description}</p>
      )}

      {/* ---- syllabus: the block the web card was missing entirely ---- */}
      <div className="mt-3 rounded-xl border border-course-border bg-course-background p-3">
        <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-course">
          <List size={15} /> Syllabus
        </p>
        {syllabusItems.length > 0 ? (
          <>
            <ul className="mt-2 space-y-1">
              {visibleSyllabus.map((line, index) => (
                <li
                  key={`${index}-${line}`}
                  className="flex items-start gap-2 text-[13px] leading-relaxed text-course-ink"
                >
                  <span className="shrink-0 text-course">•</span>
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            {syllabusItems.length > SYLLABUS_PREVIEW_ITEMS && (
              <button
                type="button"
                onClick={() => setShowAllSyllabus((current) => !current)}
                className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-course hover:underline"
              >
                {showAllSyllabus
                  ? 'Show less'
                  : `Show ${syllabusItems.length - SYLLABUS_PREVIEW_ITEMS} more`}
                {showAllSyllabus ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
            )}
          </>
        ) : (
          <p className="mt-2 text-[13px] text-course-muted">Syllabus not provided.</p>
        )}
      </div>

      <Button
        className="mt-4"
        fullWidth
        disabled={alreadyEnrolled}
        loading={enrolling}
        onClick={() => onEnroll(item.courseId)}
      >
        {alreadyEnrolled ? 'Already enrolled' : 'Enroll now'}
      </Button>
    </Card>
  );
}

export default function WorkerCourseCataloguePage() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<CatalogueCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [enrollingId, setEnrollingId] = useState<number | string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const result = await WorkerCourseService.catalogue(q);
      setRows(Array.isArray(result) ? result : []);
    } catch (error: any) {
      NotificationHelper.showError(error?.message || 'Failed to load courses.');
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    load();
  }, [load]);

  const enroll = async (courseId: number | string) => {
    try {
      setEnrollingId(courseId);
      const result: any = await WorkerCourseService.enroll(courseId);
      NotificationHelper.showSuccess(result?.message || 'Enrolled successfully.');
      load();
    } catch (error: any) {
      NotificationHelper.showError(error?.message || 'Failed to enroll.');
    } finally {
      setEnrollingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Browse Courses"
        subtitle="Enroll in company training"
        back
        backHref="/worker/dashboard"
        action={
          <Button
            variant="outline"
            size="sm"
            icon={<BookOpenCheck size={14} />}
            onClick={() => router.push('/worker/my-courses')}
          >
            My Courses
          </Button>
        }
      />

      <div className="mb-5">
        <Input
          placeholder="Search courses…"
          icon={<Search size={17} />}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {loading ? (
        <Loader label="Loading courses…" />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No active courses found."
          icon={<GraduationCap size={24} />}
        />
      ) : (
        <div className="space-y-4">
          {rows.map((item) => (
            <CourseCard
              key={item.courseId}
              item={item}
              enrolling={enrollingId === item.courseId}
              onEnroll={enroll}
            />
          ))}
        </div>
      )}
    </div>
  );
}
