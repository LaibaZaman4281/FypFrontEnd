'use client';

/**
 * Port of `assets/components/Client/WorkerCertificationDetail.js`.
 *
 * The RN screen is a LIST, not a single record: `GET CompanyDirectory/
 * GetWorkerCertificates/{workerId}` merges the worker's company-issued
 * certifications (`Worker_Certification`) with their course completions
 * (`Course_Completion_Certificate`), newest issue date first, and each card
 * opens `WorkerCertificateRecordDetail`. The old single-record endpoint
 * (`GetWorkerCertificateDetail`) is kept by the backend only for backwards
 * compatibility and silently drops every course certificate, so a worker with
 * five course records showed one card here.
 *
 * Each card links to `/client/workers/{id}/certification/{certificateId}`; the
 * detail page re-fetches the list and picks the record by id, so the URL is
 * shareable/bookmarkable instead of relying on in-memory navigation params.
 *
 * Kept from RN: the intro card copy, the type icon + label, the issuer line,
 * "Issued {date}" with bare "yyyy-MM-dd" dates read as local midnight, the
 * loading / error+retry / empty states, and the refresh-on-focus behaviour
 * (here: a Refresh button, since the web shell has no focus event to hang on).
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  Award,
  CalendarDays,
  ChevronRight,
  GraduationCap,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import PageHeader from '@/components/ui/PageHeader';
import { EmptyState, Loader } from '@/components/ui/States';
import { DirectoryService } from '@/lib/api/services';
import {
  formatCertificateDateOr,
  getCertificateTypeLabel,
  isCourseCertificate,
} from '@/lib/utils/certificates';
import type { WorkerCertificateRecord } from '@/types';

export default function WorkerCertificatesPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const workerId = params.id;

  const [certificates, setCertificates] = useState<WorkerCertificateRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');

  const fetchCertificates = useCallback(
    async (showInitialLoader = true) => {
      if (!workerId) {
        setCertificates([]);
        setError('Worker information is unavailable.');
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      try {
        if (showInitialLoader) setIsLoading(true);
        else setIsRefreshing(true);
        setError('');
        const data = await DirectoryService.getWorkerCertificates(workerId);
        setCertificates(Array.isArray(data) ? data : []);
      } catch (fetchError) {
        setCertificates([]);
        setError(
          fetchError instanceof Error ? fetchError.message : 'Could not load training certificates.',
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [workerId],
  );

  useEffect(() => {
    void fetchCertificates();
  }, [fetchCertificates]);

  /* RN reads the name off the first record (the API returns workerName on every
     row) and falls back to the name passed in through navigation. */
  const displayName = certificates[0]?.workerName || null;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Verified Training"
        subtitle="Company certifications and course completions on record."
        back
        action={
          <Button
            variant="ghost"
            size="sm"
            icon={<RefreshCw size={14} className={isRefreshing ? 'animate-spin' : undefined} />}
            onClick={() => void fetchCertificates(false)}
            disabled={isLoading || isRefreshing}
          >
            Refresh
          </Button>
        }
      />

      {/* Intro card — same copy as the RN list header. */}
      <div className="mb-4 flex items-center gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white text-sky-700">
          <ShieldCheck size={24} />
        </span>
        <div className="min-w-0">
          <p className="text-base font-extrabold text-sky-900">Training certificates</p>
          <p className="mt-1 text-xs leading-relaxed text-sky-800">
            {displayName
              ? `Certificates and training records for ${displayName}.`
              : 'Certificates and training records provided for this worker.'}
          </p>
        </div>
      </div>

      {isLoading ? (
        <Loader label="Loading certificates…" />
      ) : error ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-200 text-slate-500">
            <WifiOff size={28} />
          </span>
          <p className="text-base font-extrabold text-ink">Certificates unavailable</p>
          <p className="max-w-sm text-sm leading-relaxed text-subtle">{error}</p>
          <Button className="mt-2" onClick={() => void fetchCertificates()}>
            Try again
          </Button>
        </Card>
      ) : certificates.length === 0 ? (
        <EmptyState
          title="No certificates found"
          message="There are no company-issued certifications or course-completion certificates on record for this worker."
          icon={<Award size={24} />}
          action={
            <Button variant="outline" onClick={() => router.back()}>
              Go back
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {certificates.map((item, index) => {
            const TypeIcon = isCourseCertificate(item.certificateType) ? GraduationCap : Award;
            const title = item.certificateTitle || 'Title not recorded';

            return (
              <Link
                key={`${item.certificateType || 'certificate'}-${item.certificateId ?? index}`}
                href={`/client/workers/${workerId}/certification/${item.certificateId}`}
                className="block rounded-2xl border border-line bg-white p-4 transition hover:border-brand-border hover:bg-brand-light/40"
                aria-label={`View ${title} details`}
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                    <TypeIcon size={21} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-extrabold text-slate-600">
                      {getCertificateTypeLabel(item.certificateType)}
                    </span>
                    {item.companyName && (
                      <span className="mt-0.5 block truncate text-[11px] text-muted">
                        {item.companyName}
                      </span>
                    )}
                  </span>
                </div>

                <p className="mt-3.5 text-lg font-extrabold leading-snug text-ink">{title}</p>

                <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-subtle">
                    <CalendarDays size={15} />
                    Issued {formatCertificateDateOr(item.issuedDate, 'Date not recorded')}
                  </span>
                  <ChevronRight size={22} className="text-muted" />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
