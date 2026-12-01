'use client';

/**
 * Port of `assets/components/Client/SelectInterviewSkills.js` (245 lines).
 *
 * The React Native app pushed this as its own stack screen and handed the chosen
 * skills back through route params. The web port opens it as a dialog inside
 * `/client/workers/[id]/interview` — the same substitution already used for the
 * signup map picker and skills builder (see MIGRATION_NOTES.md), which also
 * removes the "reused route carries one worker's skills to another" hazard the
 * mobile screen had to defend against with `navigation.setParams({ … undefined })`.
 *
 * Faithful details:
 *  - GET Dashboard/GetSkillsForInterview?workerId= with the bearer token
 *  - normalisation (Number coercion, positive ids only, de-dupe by skillsId)
 *  - skills grouped per category, chips with a check/plus glyph
 *  - the previously selected ids are pre-ticked, but only those still offered
 *  - loading / error (with Retry) / empty states, each with the RN copy
 *  - "N skills selected · at least 1 required" and a disabled Save while loading
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, PlusCircle, Shapes } from 'lucide-react';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { EmptyState, Loader } from '@/components/ui/States';
import NotificationHelper from '@/lib/hooks/useNotification';
import {
  fetchOfferedSkills,
  groupOfferedSkills,
  resolveSkillLoadError,
  SKILL_COPY,
} from '@/lib/interviewSkills';
import { cn } from '@/lib/utils/cn';
import type { OfferedSkill, SelectedInterviewSkill } from '@/types';

export default function SkillPickerDialog({
  open,
  onClose,
  workerId,
  workerName,
  initialSelectedSkillIds = [],
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  workerId: number | string;
  workerName?: string | null;
  /** Ids already attached to this draft request, re-ticked when still offered. */
  initialSelectedSkillIds?: number[];
  onSave: (skills: SelectedInterviewSkill[]) => void;
}) {
  const [offeredSkills, setOfferedSkills] = useState<OfferedSkill[]>([]);
  const [selectedSkillIds, setSelectedSkillIds] = useState<number[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  /* Guards against a stale response overwriting a newer one (the same counter
     pattern the rest of the app uses) — a dialog closed mid-flight must not
     repopulate the next worker's picker. */
  const requestVersion = useRef(0);
  const active = useRef(false);

  /* The parent passes a fresh array literal on every render, so this is kept in
     a ref instead of a `load` dependency: depending on it directly would refetch
     (and wipe the user's in-progress ticks) on any unrelated parent re-render.
     The no-deps effect just keeps the ref current. */
  const initialIdsRef = useRef<number[]>([]);
  useEffect(() => {
    initialIdsRef.current = Array.isArray(initialSelectedSkillIds)
      ? initialSelectedSkillIds.map(Number)
      : [];
  });

  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    setIsLoading(true);
    setLoadError('');

    try {
      const skills = await fetchOfferedSkills(workerId);
      if (version !== requestVersion.current || !active.current) return;

      setOfferedSkills(skills);

      /* Only ids this worker still offers are pre-ticked — a stale id would make
         BookInterview fail with "not offered by this worker". */
      const availableIds = new Set(skills.map((skill) => skill.skillsId));
      setSelectedSkillIds(
        Array.from(new Set(initialIdsRef.current.filter((id) => availableIds.has(id)))),
      );
    } catch (error) {
      if (version !== requestVersion.current || !active.current) return;
      /* RN used two different fallbacks depending on how the call failed. */
      setLoadError(resolveSkillLoadError(error));
      setOfferedSkills([]);
      setSelectedSkillIds([]);
    } finally {
      if (version === requestVersion.current && active.current) setIsLoading(false);
    }
  }, [workerId]);

  /* Open -> fetch. Close -> invalidate anything still in flight. */
  useEffect(() => {
    if (!open) {
      requestVersion.current++;
      active.current = false;
      return;
    }

    active.current = true;
    void load();

    return () => {
      active.current = false;
      requestVersion.current++;
    };
  }, [open, load]);

  const toggleSkill = (skillsId: number) => {
    setSelectedSkillIds((current) =>
      current.includes(skillsId) ? current.filter((id) => id !== skillsId) : [...current, skillsId],
    );
  };

  const handleSave = () => {
    const selected = offeredSkills.filter((skill) => selectedSkillIds.includes(skill.skillsId));

    if (selected.length === 0) {
      NotificationHelper.showError(SKILL_COPY.saveRequiresSelection);
      return;
    }

    onSave(
      selected.map((skill) => ({
        categoryId: skill.categoryId,
        categoryName: skill.categoryName,
        skillsId: skill.skillsId,
        skillName: skill.skillName,
      })),
    );
  };

  const groups = groupOfferedSkills(offeredSkills);
  const saveDisabled = isLoading || offeredSkills.length === 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={SKILL_COPY.dialogTitle}
      description={SKILL_COPY.dialogSubtitleFor(workerName)}
      footer={
        <>
          <p className="mr-auto self-center text-xs font-semibold text-subtle">
            {SKILL_COPY.selectionCount(selectedSkillIds.length)}
          </p>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saveDisabled}>
            Save Skills
          </Button>
        </>
      }
    >
      <div className="mb-4 flex items-start gap-2.5 rounded-xl bg-brand-light px-3.5 py-3">
        <Info size={17} className="mt-0.5 shrink-0 text-brand" />
        <p className="text-[13px] leading-relaxed text-brand-dark">{SKILL_COPY.intro}</p>
      </div>

      {isLoading ? (
        <Loader label="Loading this worker's skills…" />
      ) : loadError ? (
        <div className="flex flex-col items-center rounded-2xl border border-amber-200 bg-amber-50 px-6 py-10 text-center">
          <AlertCircle size={30} className="text-warn" />
          <p className="mt-3 text-sm font-semibold text-amber-900">{loadError}</p>
          <Button variant="secondary" size="sm" className="mt-4" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      ) : offeredSkills.length === 0 ? (
        <EmptyState title="No selectable skills" message={SKILL_COPY.emptyCatalogue} icon={<Shapes size={24} />} />
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <div key={group.categoryId} className="rounded-2xl border border-line bg-white p-4">
              <p className="mb-3 flex items-center gap-2 text-sm font-extrabold text-ink">
                <Shapes size={16} className="text-brand" />
                {group.categoryName}
              </p>

              <div className="flex flex-wrap gap-2">
                {group.skills.map((skill) => {
                  const selected = selectedSkillIds.includes(skill.skillsId);
                  return (
                    <button
                      key={skill.skillsId}
                      type="button"
                      role="checkbox"
                      aria-checked={selected}
                      onClick={() => toggleSkill(skill.skillsId)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-semibold transition',
                        selected
                          ? 'border-brand bg-brand text-white shadow-sm'
                          : 'border-line bg-white text-subtle hover:border-brand-border hover:bg-canvas',
                      )}
                    >
                      {selected ? (
                        <CheckCircle2 size={15} className="text-white" />
                      ) : (
                        <PlusCircle size={15} className="text-muted" />
                      )}
                      {skill.skillName}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
