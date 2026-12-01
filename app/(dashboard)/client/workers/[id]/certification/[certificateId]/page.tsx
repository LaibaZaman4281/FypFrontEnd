'use client';

/**
 * Port of `assets/components/Client/WorkerCertificateRecordDetail.js`.
 *
 * The RN screen receives the whole record through navigation params, which works
 * on mobile but would make this page un-bookmarkable on the web. So the record is
 * re-fetched instead: `GetWorkerCertificates/{workerId}` returns the merged list
 * and the row is picked by `certificateId` from the URL. There is no
 * `GetWorkerCertificate/{type}/{id}` endpoint — `GetWorkerCertificateDetail` only
 * ever returns a single company certification, which is why course certificates
 * need the list.
 *
 * Layout matches RN exactly: the certificate "seal" card, then Certificate
 * information (record type, issuer, issue date, and the course-only rows —
 * course period, inclusive duration, completion date, certificate code — or the
 * company-only training/evaluation notes), then Course description, the bulleted
 * Course syllabus, and finally "Open certificate file", which RN only offers for
 * course certificates that actually carry a `certificateUrl`.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Award,
  ExternalLink,
  GraduationCap,
  FileDown,
  UserRound,
} from 'lucide-react';
import Avatar from '@/components/ui/Avatar';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import PageHeader from '@/components/ui/PageHeader';
import { EmptyState, Loader } from '@/components/ui/States';
import { DirectoryService } from '@/lib/api/services';
import NotificationHelper from '@/lib/hooks/useNotification';
import {
  calculateCourseDuration,
  formatCertificateDate,
  formatCoursePeriod,
  getCertificateFileUrl,
  getCertificateImageUri,
  isCourseCertificate,
  splitSyllabus,
} from '@/lib/utils/certificates';
import { cn } from '@/lib/utils/cn';
import type { WorkerCertificateRecord } from '@/types';

/** RN's `DetailRow`: label + selectable value, rendered only when there is one. */
function DetailRow({ label, value, mono = false }: { label: string; value?: string | null; mono?: boolean }) {
  if (!value) return null;
  return (
    <div className="flex flex-col gap-0.5 border-b border-line py-2.5 last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
      <span className="shrink-0 text-xs font-bold uppercase tracking-wide text-muted">{label}</span>
      <span
        className={cn(
          'select-text text-sm leading-relaxed text-ink sm:text-right',
          mono && 'font-mono text-[13px]',
        )}
      >
        {value}
      </span>
    </div>
  );
}

export default function WorkerCertificateRecordPage() {
  const params = useParams<{ id: string; certificateId: string }>();
  const workerId = params.id;
  const certificateId = params.certificateId;

  const [certificate, setCertificate] = useState<WorkerCertificateRecord | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const fetchCertificate = useCallback(async () => {
    const id = Number(certificateId);
    if (!workerId || !Number.isFinite(id) || id <= 0) {
      setLoadError('This certificate record could not be opened.');
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      setLoadError('');
      const data = await DirectoryService.getWorkerCertificates(workerId);
      const list = Array.isArray(data) ? data : [];
      /* Both record types share the column name, so one id space is enough. */
      const match = list.find((record) => Number(record?.certificateId) === id) ?? null;
      setCertificate(match);
      if (!match) setLoadError('This certificate is no longer on record for this worker.');
    } catch (error) {
      setCertificate(null);
      setLoadError(
        error instanceof Error ? error.message : 'Could not load the certificate record.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [workerId, certificateId]);

  useEffect(() => {
    void fetchCertificate();
  }, [fetchCertificate]);

  const openCertificateFile = () => {
    const url = getCertificateFileUrl(certificate?.certificateUrl);
    if (!url) return;
    /* RN used Linking.openURL; on the web the same thing is a new tab, and the
       browser (not us) decides whether it renders or downloads. */
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (!opened) {
      NotificationHelper.showError('Your browser blocked the certificate file. Allow pop-ups and try again.');
    }
  };

  if (isLoading) return <Loader label="Loading certificate…" />;

  if (!certificate) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader
          title="Certificate details"
          back
          backHref={`/client/workers/${workerId}/certification`}
        />
        <EmptyState
          title="Certificate unavailable"
          message={loadError || 'This certificate record could not be loaded.'}
          icon={<Award size={24} />}
          action={
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button onClick={() => void fetchCertificate()}>Try again</Button>
              <Link href={`/client/workers/${workerId}/certification`}>
                <Button variant="outline">All certificates</Button>
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  const courseCert = isCourseCertificate(certificate.certificateType);
  const SealIcon = courseCert ? GraduationCap : Award;
  const workerPhoto = getCertificateImageUri(certificate.workerPicture);
  const courseDuration = calculateCourseDuration(
    certificate.courseStartDate,
    certificate.courseEndDate,
  );
  const coursePeriod = formatCoursePeriod(certificate.courseStartDate, certificate.courseEndDate);
  const issueDate = formatCertificateDate(certificate.issuedDate);
  const completionDate = formatCertificateDate(certificate.completionDateUtc);
  const evaluationNotes = certificate.evaluationNotes?.trim() || null;
  const courseDescription = certificate.courseDescription?.trim() || null;
  const syllabusItems = splitSyllabus(certificate.syllabus);
  const certificateFileUrl = courseCert ? getCertificateFileUrl(certificate.certificateUrl) : null;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Certificate details"
        back
        backHref={`/client/workers/${workerId}/certification`}
      />

      <div className="space-y-5">
        {/* ---------- The certificate itself ---------- */}
        <Card className="overflow-hidden p-0">
          <div className="m-3 rounded-2xl border-2 border-dashed border-sky-200 bg-white px-5 py-8 text-center sm:px-8">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-sky-50 text-sky-700">
              <SealIcon size={32} />
            </span>

            <p className="mt-4 text-[11px] font-extrabold uppercase tracking-[0.14em] text-sky-700">
              {courseCert ? 'Course completion certificate' : 'Company certification'}
            </p>
            <p className="mt-1 text-xs font-semibold text-muted">Record for</p>

            <div className="mt-3 flex items-center justify-center gap-3">
              {workerPhoto ? (
                <Avatar src={workerPhoto} name={certificate.workerName} size="sm" />
              ) : (
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-canvas text-slate-500">
                  <UserRound size={20} />
                </span>
              )}
              <span className="text-base font-extrabold text-ink">
                {certificate.workerName || 'Worker name not recorded'}
              </span>
            </div>

            <span className="mx-auto my-5 block h-px w-40 bg-brand-border" />

            <h2 className="text-xl font-extrabold leading-snug text-ink">
              {certificate.certificateTitle || 'Title not recorded'}
            </h2>
            {certificate.companyName && (
              <p className="mt-2 text-sm text-subtle">Issued by {certificate.companyName}</p>
            )}
          </div>
        </Card>

        {/* ---------- Certificate information ---------- */}
        <Card>
          <h3 className="mb-1 text-base font-bold text-ink">Certificate information</h3>
          <DetailRow
            label="Record type"
            value={courseCert ? 'Course completion' : 'Company-issued certification'}
          />
          <DetailRow label="Issuing company" value={certificate.companyName} />
          <DetailRow label="Issue date" value={issueDate} />

          {courseCert ? (
            <>
              <DetailRow label="Course period" value={coursePeriod} />
              {/* Inclusive of both the first and the last day, as in RN. */}
              <DetailRow label="Course duration" value={courseDuration || 'Not available'} />
              <DetailRow label="Completion date" value={completionDate} />
              <DetailRow label="Certificate code" value={certificate.certificateCode} mono />
            </>
          ) : (
            <DetailRow label="Training / evaluation notes" value={evaluationNotes} />
          )}
        </Card>

        {/* ---------- Course-only sections ---------- */}
        {courseCert && courseDescription && (
          <Card>
            <h3 className="mb-2 text-base font-bold text-ink">Course description</h3>
            <p className="whitespace-pre-line text-sm leading-relaxed text-subtle">{courseDescription}</p>
          </Card>
        )}

        {courseCert && syllabusItems.length > 0 && (
          <Card>
            <h3 className="mb-3 text-base font-bold text-ink">Course syllabus</h3>
            <ul className="space-y-2">
              {syllabusItems.map((item, index) => (
                <li key={`${index}-${item}`} className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                  <span className="text-sm leading-relaxed text-subtle">{item}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {certificateFileUrl && (
          <Button fullWidth size="lg" icon={<FileDown size={18} />} onClick={openCertificateFile}>
            Open certificate file
            <ExternalLink size={15} className="ml-1 opacity-80" />
          </Button>
        )}
      </div>
    </div>
  );
}
