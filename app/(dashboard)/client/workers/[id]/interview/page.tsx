'use client';

/**
 * Port of `assets/components/Client/InterviewSelectionScreen.js`.
 *
 * Preserved: the `GetWorkerAvailableSlots/{workerId}?date=YYYY-MM-DD` call on
 * every date change, the part-time banner (radius + distance), the residence
 * toggle for full-time bookings, the slot requirement for part-time bookings,
 * the exact BookInterview body (WorkerId, InterviewDate as local ISO without
 * timezone, Address, Status 'Pending', SlotId, SelectedSkillIds,
 * IsResidenceProvided, IsExclusive) and the redirect to the client dashboard on
 * success.
 *
 * Added for RN parity — the skill selection the web port was missing:
 * `SelectedSkillIds` is **mandatory** on the backend (`BookInterview` returns
 * 400 "Select at least one valid skill offered by this worker." without it, and
 * 400 again if an id is not one this worker offers), so every booking from this
 * page used to fail. The picker itself is `SelectInterviewSkills.js`, opened as
 * a dialog rather than a route — see components/features/interviews.
 * The ids are snapshotted into Interview_Skill, which is what the request cards
 * (`selectedSkills`) and the closing review (`GetReviewCriteria.selectedSkills`
 * + `SkillScores`) read back later.
 */

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { ClipboardCheck, CalendarDays, ChevronRight, Clock4, Home, Lock, MapPin } from 'lucide-react';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Modal from '@/components/ui/Modal';
import PageHeader from '@/components/ui/PageHeader';
import Toggle from '@/components/ui/Toggle';
import { Input } from '@/components/ui/Field';
import SkillPickerDialog from '@/components/features/interviews/SkillPickerDialog';
import { API_DASHBOARD } from '@/lib/config';
import { apiFetch } from '@/lib/api/client';
import NotificationHelper from '@/lib/hooks/useNotification';
import {
  normalizeSelectedSkills,
  selectedSkillIds as toSelectedSkillIds,
  SKILL_COPY,
  summarizeSelectedSkills,
} from '@/lib/interviewSkills';
import Storage from '@/lib/storage';
import { cn } from '@/lib/utils/cn';
import { jobTypeLabel } from '@/lib/utils/status';
import { ACTIVE_FULL_TIME_JOB, EXCLUSIVE_COPY } from '@/lib/utils/exclusiveJob';
import type { SelectedInterviewSkill } from '@/types';

const toDateKey = (value: Date) => {
  const year = value.getFullYear();
  const month = `${value.getMonth() + 1}`.padStart(2, '0');
  const day = `${value.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
};

interface Slot {
  id: number;
  startTime: string;
  endTime: string;
}

function InterviewSelection() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();

  const workerId = params.id;
  const workerName = searchParams.get('name') || 'this worker';

  const now = new Date();
  const [dateKey, setDateKey] = useState(toDateKey(now));
  const [timeValue, setTimeValue] = useState(
    `${`${now.getHours()}`.padStart(2, '0')}:${`${now.getMinutes()}`.padStart(2, '0')}`,
  );

  const [isLoading, setIsLoading] = useState(false);
  const [clientAddress, setClientAddress] = useState('');
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(true);
  const [hasSlots, setHasSlots] = useState(true);
  const [isPartTime, setIsPartTime] = useState(false);
  const [isResidenceProvided, setIsResidenceProvided] = useState(false);
  const [radius, setRadius] = useState<number | null>(null);
  const [distanceKm, setDistanceKm] = useState<number | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<number | null>(null);
  /* "Worker Exclusive Job" (RN a70d626): an exclusive full-time booking locks the
     worker against other full-time work once the client confirms hiring. */
  const [isExclusive, setIsExclusive] = useState(false);
  const [jobTypeResolved, setJobTypeResolved] = useState(false);
  const [availabilityError, setAvailabilityError] = useState(false);
  const [exclusiveConflict, setExclusiveConflict] = useState(false);

  /* Skills chosen for THIS request (RN: SelectInterviewSkills → route params).
     Re-normalised on the way in so a stale object can never carry another
     worker's skills into this booking. */
  const [selectedSkills, setSelectedSkills] = useState<SelectedInterviewSkill[]>([]);
  const [skillsOpen, setSkillsOpen] = useState(false);

  const submittingRef = useRef(false);

  useEffect(() => {
    const addr = Storage.getItem('userAddress');
    if (addr) setClientAddress(addr);
  }, []);

  const fetchSlots = useCallback(async () => {
    try {
      setSlotsLoading(true);
      const data: any = await apiFetch(`${API_DASHBOARD}/GetWorkerAvailableSlots/${workerId}?date=${dateKey}`);
      setSlots(Array.isArray(data?.slots) ? data.slots : []);
      setHasSlots(!!data?.hasSlots);
      if (typeof data?.isPartTimeAvailable === 'boolean') {
        setIsPartTime(data.isPartTimeAvailable);
        setJobTypeResolved(true);
      } else {
        // Without a verdict we cannot know whether a slot is required, so the
        // booking stays blocked instead of silently booking the wrong type.
        setAvailabilityError(true);
      }
      setRadius(data?.radius ?? null);
      setDistanceKm(data?.distanceKm ?? null);
    } catch {
      setSlots([]);
      setAvailabilityError(true);
    } finally {
      setSlotsLoading(false);
    }
  }, [workerId, dateKey]);

  useEffect(() => {
    fetchSlots();
  }, [fetchSlots]);

  useEffect(() => {
    setSelectedSlotId(null);
  }, [dateKey]);

  const selectedSlot = slots.find((slot) => slot.id === selectedSlotId) || null;
  const bookingBlockedBySlots = jobTypeResolved && isPartTime && !slotsLoading && (!hasSlots || slots.length === 0);
  const needsSlot = isPartTime && !bookingBlockedBySlots;
  const chosenSkillIds = toSelectedSkillIds(selectedSkills);
  const selectedSkillSummary = summarizeSelectedSkills(selectedSkills);
  const canConfirm =
    jobTypeResolved &&
    !isLoading &&
    !slotsLoading &&
    !bookingBlockedBySlots &&
    chosenSkillIds.length > 0 &&
    (!needsSlot || !!selectedSlot);

  const handleConfirmInterview = async (forceNonExclusive = false) => {
    if (submittingRef.current) return;

    if (!jobTypeResolved) {
      NotificationHelper.showError(
        'Still checking whether this is a part-time or full-time booking. Please try again.',
      );
      return;
    }

    if (bookingBlockedBySlots) {
      NotificationHelper.showError('This worker has not published any time slots yet.');
      return;
    }

    /* RN order: job type -> slots -> skills -> chosen slot. The backend rejects an
       empty SelectedSkillIds, so this is the guard that keeps the 400 client-side. */
    if (chosenSkillIds.length === 0) {
      NotificationHelper.showError(SKILL_COPY.submitRequiresSelection);
      setSkillsOpen(true);
      return;
    }

    if (needsSlot && !selectedSlot) {
      NotificationHelper.showError("Please pick one of the worker's time slots.");
      return;
    }

    const isForcedNonExclusive = forceNonExclusive === true;
    const requestedExclusive = !isPartTime && isExclusive && !isForcedNonExclusive;

    submittingRef.current = true;
    setIsLoading(true);

    try {
      // Same local-ISO (no timezone suffix) format the mobile app sent
      const [hours, minutes] = timeValue.split(':').map(Number);
      const composed = new Date(`${dateKey}T00:00:00`);
      composed.setHours(hours || 0, minutes || 0, 0, 0);
      const offset = composed.getTimezoneOffset() * 60000;
      const localISOTime = new Date(composed.getTime() - offset).toISOString().slice(0, 19);

      const data: any = await apiFetch(`${API_DASHBOARD}/BookInterview`, {
        method: 'POST',
        body: {
          WorkerId: parseInt(String(workerId), 10),
          InterviewDate: localISOTime,
          Address: clientAddress,
          Status: 'Pending',
          SlotId: isPartTime && selectedSlot ? selectedSlot.id : null,
          /* Snapshotted into Interview_Skill; the closing review must score exactly these. */
          SelectedSkillIds: chosenSkillIds,
          IsResidenceProvided: !isPartTime ? isResidenceProvided : false,
          IsExclusive: requestedExclusive,
        },
      });

      const typeLabel = data?.jobType ? jobTypeLabel(data.jobType) : '';
      const slotLabel = isPartTime && selectedSlot ? ` (${selectedSlot.startTime} - ${selectedSlot.endTime})` : '';

      NotificationHelper.showSuccess(`${typeLabel} interview request sent to ${workerName}${slotLabel}!`);

      if (requestedExclusive && data?.isExclusive !== true) {
        NotificationHelper.showError(
          'The interview was created, but the server did not confirm exclusivity. Please verify the backend deployment before relying on this condition.',
        );
      }

      router.replace('/client/dashboard');
    } catch (error: any) {
      // The backend refuses an exclusive booking when the worker already holds an
      // active full-time job. Offer the same two choices the mobile app did.
      if (error?.status === 409 && error?.code === ACTIVE_FULL_TIME_JOB && isExclusive && !isForcedNonExclusive) {
        setExclusiveConflict(true);
      } else {
        NotificationHelper.showError(error?.message || 'Failed to book interview.');
      }
    } finally {
      submittingRef.current = false;
      setIsLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Select Date & Time" subtitle={`When do you need to interview ${workerName}?`} back />

      {availabilityError && (
        <div role="alert" className="mb-5 rounded-xl bg-rose-50 p-3 text-xs leading-relaxed text-danger">
          Could not confirm whether this worker takes part-time or full-time bookings, so the request is disabled.
          Refresh the page to try again.
        </div>
      )}

      {isPartTime && (
        <Card className="mb-5 border-amber-200 bg-amber-50">
          <div className="flex flex-wrap items-center gap-2">
            <MapPin size={16} className="text-warn" />
            <span className="text-xs font-extrabold uppercase tracking-wide text-warn">Part-time booking</span>
            {distanceKm !== null && <span className="text-xs font-semibold text-amber-800">{distanceKm} km away</span>}
          </div>
          <p className="mt-2 text-sm text-amber-900">
            You are inside this worker&apos;s {radius ?? 5} km radius.
            {hasSlots
              ? ' Pick the time window you need the worker for from the list below.'
              : ' This worker has not published time slots yet.'}
          </p>
        </Card>
      )}

      <div className="space-y-5">
        <Card>
          <h2 className="mb-4 text-base font-bold text-ink">Interview schedule</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Interview Date"
              type="date"
              value={dateKey}
              min={toDateKey(new Date())}
              onChange={(e) => setDateKey(e.target.value)}
              icon={<CalendarDays size={18} />}
            />
            <Input
              label="Preferred Time"
              type="time"
              value={timeValue}
              onChange={(e) => setTimeValue(e.target.value)}
              icon={<Clock4 size={18} />}
              disabled={isPartTime}
              hint={isPartTime ? 'Part-time bookings use the worker’s published slot' : undefined}
            />
          </div>

          <Input
            label="Interview Address"
            value={clientAddress}
            onChange={(e) => setClientAddress(e.target.value)}
            icon={<Home size={18} />}
            className="mt-4"
            hint="Defaults to the address on your profile."
          />
        </Card>

        {/* ---------- Skills for this request (RN: SelectInterviewSkills) ---------- */}
        <Card>
          <h2 className="text-base font-bold text-ink">{SKILL_COPY.sectionHeading}</h2>
          <p className="mt-0.5 mb-4 text-sm text-subtle">{SKILL_COPY.sectionHint}</p>

          <button
            type="button"
            onClick={() => setSkillsOpen(true)}
            className="flex w-full items-center gap-3 rounded-xl border border-line bg-canvas px-4 py-3.5 text-left transition hover:border-brand-border hover:bg-brand-light"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-light text-brand">
              <ClipboardCheck size={19} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-ink">{SKILL_COPY.selectorLabel}</span>
              <span className="block truncate text-xs font-semibold text-subtle">
                {selectedSkills.length > 0 ? SKILL_COPY.selectorValue(selectedSkills.length) : SKILL_COPY.selectorPlaceholder}
              </span>
            </span>
            <ChevronRight size={20} className="shrink-0 text-muted" />
          </button>

          {selectedSkills.length > 0 ? (
            <p className="mt-3 text-[13px] leading-relaxed text-subtle">{selectedSkillSummary}</p>
          ) : (
            <p className="mt-3 text-xs font-semibold text-warn">{SKILL_COPY.requiredWarning}</p>
          )}
        </Card>

        {isPartTime ? (
          <Card>
            <h2 className="mb-1 text-base font-bold text-ink">Available time slots</h2>
            <p className="mb-4 text-sm text-subtle">Slots are checked against this date — booked windows disappear.</p>

            {slotsLoading ? (
              <p className="text-sm text-subtle">Loading slots…</p>
            ) : slots.length === 0 ? (
              <p className="rounded-xl bg-rose-50 p-4 text-sm font-semibold text-danger">
                This worker has not published any time slots yet.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {slots.map((slot) => {
                  const active = selectedSlotId === slot.id;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => setSelectedSlotId(slot.id)}
                      className={cn(
                        'flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold transition',
                        active ? 'border-brand bg-brand text-white' : 'border-line bg-white text-ink hover:border-brand-border',
                      )}
                    >
                      <Clock4 size={16} className={active ? 'text-white' : 'text-brand'} />
                      {slot.startTime} - {slot.endTime}
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        ) : (
          <>
            <Card>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-ink">Residence provided</h2>
                  <p className="mt-0.5 text-sm text-subtle">
                    Turn this on if the worker will live at your residence (full-time hiring only).
                  </p>
                </div>
                <Toggle checked={isResidenceProvided} onChange={setIsResidenceProvided} label="Residence provided" />
              </div>
            </Card>

            {/* Full-Time Exclusivity — RN commit a70d626 */}
            <Card>
              <div className="flex items-start justify-between gap-4">
                <div className="flex gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                    <Lock size={18} />
                  </span>
                  <div>
                    <h2 className="text-base font-bold text-ink">Exclusive full-time work?</h2>
                    <p className="mt-0.5 text-sm text-subtle">
                      {isExclusive ? EXCLUSIVE_COPY.toggleOn : EXCLUSIVE_COPY.toggleOff}
                    </p>
                  </div>
                </div>
                <Toggle checked={isExclusive} onChange={setIsExclusive} label="Exclusive full-time work" />
              </div>
            </Card>
          </>
        )}

        <Button size="lg" fullWidth loading={isLoading} disabled={!canConfirm} onClick={() => handleConfirmInterview(false)}>
          Confirm Interview Request
        </Button>
      </div>

      <Modal
        open={exclusiveConflict}
        onClose={() => setExclusiveConflict(false)}
        title={EXCLUSIVE_COPY.conflictTitle}
        description={EXCLUSIVE_COPY.conflictMessage}
      >
        <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
          <Button
            fullWidth
            onClick={() => {
              setExclusiveConflict(false);
              void handleConfirmInterview(true);
            }}
          >
            Proceed non-exclusive
          </Button>
          <Button
            fullWidth
            variant="outline"
            onClick={() => {
              setExclusiveConflict(false);
              router.push('/client/find-service');
            }}
          >
            Find another worker
          </Button>
        </div>
      </Modal>

      <SkillPickerDialog
        open={skillsOpen}
        onClose={() => setSkillsOpen(false)}
        workerId={workerId}
        workerName={workerName === 'this worker' ? null : workerName}
        initialSelectedSkillIds={selectedSkills.map((skill) => skill.skillsId)}
        onSave={(skills) => {
          /* Re-normalised so the booking can never carry a stale or foreign id. */
          setSelectedSkills(normalizeSelectedSkills(skills));
          setSkillsOpen(false);
        }}
      />
    </div>
  );
}

export default function InterviewSelectionPage() {
  return (
    <Suspense fallback={null}>
      <InterviewSelection />
    </Suspense>
  );
}
