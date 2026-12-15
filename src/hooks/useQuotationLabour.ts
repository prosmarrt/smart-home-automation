import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearJobLabour,
  hasLabour,
  loadLabourStore,
  newTechRow,
  parseAmount,
  saveLabourStore,
  setJobLabour,
  type JobLabour,
  type LabourStore,
} from '@/utils/technicianLabour';
import { quotationLabourApi, isMissingTableError, type QuotationLabourRecord } from '@/db/quotationLabourApi';

export type LabourSync = 'loading' | 'shared' | 'device';

function toRecord(quotationId: string, job: JobLabour): QuotationLabourRecord {
  return {
    quotationId,
    days: parseAmount(job.days),
    technicians: job.techs
      .map(t => ({ name: t.name.trim(), rate: parseAmount(t.rate) }))
      .filter(t => t.rate > 0),
  };
}

function jobFromRecord(record: QuotationLabourRecord): JobLabour {
  return {
    days: String(record.days || 0),
    techs: record.technicians.length > 0
      ? record.technicians.map(t => ({ ...newTechRow(), name: t.name, rate: String(t.rate) }))
      : [newTechRow()],
  };
}

/**
 * Technician labour cost per quotation, shared by the Analytics panels.
 *
 * The figures live in the database (table quotation_labour) so they are the
 * same on every device and for every signed-in user. The browser keeps a copy:
 * it feeds the Excel exports and is the fallback when the table cannot be
 * reached. Anything already entered in a browser is uploaded once, when the
 * database has nothing for that job.
 */
export function useQuotationLabour() {
  const [store, setStore] = useState<LabourStore>(loadLabourStore);
  const [sync, setSync] = useState<LabourSync>('loading');
  const timers = useRef<Record<string, number>>({});
  // Jobs edited while the shared figures were still loading: the edit wins over
  // whatever the database returned a moment later.
  const editedIds = useRef<Set<string>>(new Set());
  const storeRef = useRef(store);
  storeRef.current = store;

  // Keep the browser copy in step: the exports read it and it is the fallback.
  useEffect(() => {
    saveLabourStore(store);
  }, [store]);

  useEffect(() => {
    let live = true;
    (async () => {
      const local = loadLabourStore();
      try {
        const rows = await quotationLabourApi.listAll();
        const merged: LabourStore = { jobs: {}, selectedId: local.selectedId };
        for (const row of rows) {
          merged.jobs[row.quotationId] = jobFromRecord(row);
        }
        const onlyHere = Object.entries(local.jobs).filter(
          ([id, job]) => !merged.jobs[id] && hasLabour(job),
        );
        for (const [id, job] of onlyHere) {
          merged.jobs[id] = job;
          quotationLabourApi.upsert(toRecord(id, job)).catch(() => {
            /* stays in this browser and is retried on the next load */
          });
        }
        for (const id of editedIds.current) {
          const job = storeRef.current.jobs[id];
          if (job) {
            merged.jobs[id] = job;
            quotationLabourApi.upsert(toRecord(id, job)).catch(() => {
              /* retried on the next change */
            });
          }
        }
        if (live) {
          setStore(merged);
          setSync('shared');
        }
      } catch (error) {
        if (live) {
          setStore(local);
          setSync('device');
          if (!isMissingTableError(error)) {
            console.error('Technician labour: could not load the shared figures', error);
          }
        }
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const queueSave = useCallback((quotationId: string, job: JobLabour | null) => {
    if (sync === 'device') return;
    window.clearTimeout(timers.current[quotationId]);
    timers.current[quotationId] = window.setTimeout(() => {
      const request = job && hasLabour(job)
        ? quotationLabourApi.upsert(toRecord(quotationId, job))
        : quotationLabourApi.remove(quotationId);
      request.catch((error) => {
        console.error('Technician labour: could not save to the shared database', error);
        setSync('device');
      });
    }, 700);
  }, [sync]);

  const updateJob = useCallback((quotationId: string, job: JobLabour) => {
    editedIds.current.add(quotationId);
    setStore(s => setJobLabour(s, quotationId, job));
    queueSave(quotationId, job);
  }, [queueSave]);

  const clearJob = useCallback((quotationId: string) => {
    editedIds.current.add(quotationId);
    setStore(s => clearJobLabour(s, quotationId));
    queueSave(quotationId, null);
  }, [queueSave]);

  const selectJob = useCallback((quotationId: string) => {
    setStore(s => ({ ...s, selectedId: quotationId }));
  }, []);

  return { store, sync, updateJob, clearJob, selectJob };
}
