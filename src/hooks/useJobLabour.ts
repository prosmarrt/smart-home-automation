import { useCallback, useEffect, useRef, useState } from 'react';
import {
  emptyJob,
  getJobLabour,
  hasLabour,
  jobFromLabourRecord,
  loadLabourStore,
  saveLabourStore,
  setJobLabour,
  toLabourRecord,
  type JobLabour,
} from '@/utils/technicianLabour';
import { quotationLabourApi, isMissingTableError } from '@/db/quotationLabourApi';

export type JobLabourSync = 'loading' | 'shared' | 'device';

/**
 * Technician labour for one quotation, for the editor inside the quotation.
 *
 * Reads and writes the same row of quotation_labour that the Analytics panel
 * uses, so a figure entered in either place shows up in both. The browser copy
 * is kept in step as the fallback and for the Excel exports.
 */
export function useJobLabour(quotationId: string | null) {
  const [job, setJob] = useState<JobLabour>(
    () => (quotationId ? getJobLabour(loadLabourStore(), quotationId) : emptyJob()),
  );
  const [sync, setSync] = useState<JobLabourSync>('loading');
  const timer = useRef<number>(0);

  useEffect(() => {
    if (!quotationId) {
      setSync('device');
      return;
    }
    let live = true;
    // Show what this browser already has straight away; the database replaces it
    // as soon as it answers.
    setJob(getJobLabour(loadLabourStore(), quotationId));
    setSync('loading');
    (async () => {
      const cached = getJobLabour(loadLabourStore(), quotationId);
      try {
        const row = await quotationLabourApi.get(quotationId);
        if (!live) return;
        if (row) {
          const loaded = jobFromLabourRecord(row);
          setJob(loaded);
          saveLabourStore(setJobLabour(loadLabourStore(), quotationId, loaded));
        } else if (hasLabour(cached)) {
          // Entered in this browser before the figures moved to the database.
          setJob(cached);
          quotationLabourApi.upsert(toLabourRecord(quotationId, cached)).catch(() => {
            /* retried on the next change */
          });
        } else {
          setJob(cached);
        }
        setSync('shared');
      } catch (error) {
        if (!live) return;
        setJob(cached);
        setSync('device');
        if (!isMissingTableError(error)) {
          console.error('Technician labour: could not load this job', error);
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [quotationId]);

  const update = useCallback((next: JobLabour) => {
    setJob(next);
    if (!quotationId) return;
    saveLabourStore(setJobLabour(loadLabourStore(), quotationId, next));
    if (sync === 'device') return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const request = hasLabour(next)
        ? quotationLabourApi.upsert(toLabourRecord(quotationId, next))
        : quotationLabourApi.remove(quotationId);
      request.catch((error) => {
        console.error('Technician labour: could not save this job', error);
        setSync('device');
      });
    }, 700);
  }, [quotationId, sync]);

  return { job, sync, update };
}
