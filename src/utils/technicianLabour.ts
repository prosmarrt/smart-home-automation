import type { Quotation } from '@/types/types';
import { REVENUE_STATUSES } from '@/types/types';

/**
 * Technician labour cost, kept per quotation - ProSmart's own crew cost.
 *
 * Shared by the Analytics panel and the Excel export so both show the same
 * figures. This data is internal: it is never written into a quotation, a
 * device, a client-facing PDF or any other client document.
 */

export const LABOUR_STORAGE_KEY = 'quotation_labour_cost_v2';

export interface TechRow {
  id: string;
  name: string;
  rate: string;
}

export interface JobLabour {
  days: string;
  techs: TechRow[];
}

/** The shape a job's labour takes in the database (table quotation_labour). */
export interface LabourRecord {
  quotationId: string;
  days: number;
  technicians: { name: string; rate: number }[];
}

/** Job form state -> database record. Rows without a rate are dropped. */
export function toLabourRecord(quotationId: string, job: JobLabour): LabourRecord {
  return {
    quotationId,
    days: parseAmount(job.days),
    technicians: job.techs
      .map(t => ({ name: t.name.trim(), rate: parseAmount(t.rate) }))
      .filter(t => t.rate > 0),
  };
}

/** Database record -> job form state. */
export function jobFromLabourRecord(record: LabourRecord): JobLabour {
  return {
    days: String(record.days || 0),
    techs: record.technicians.length > 0
      ? record.technicians.map(t => ({ ...newTechRow(), name: t.name, rate: String(t.rate) }))
      : [newTechRow()],
  };
}

export interface LabourStore {
  /** Keyed by quotation id. A quotation with no entry has no labour cost. */
  jobs: Record<string, JobLabour>;
  /** Last job opened in the Analytics panel. */
  selectedId?: string;
}

export interface JobSummary {
  quotationId: string;
  projectCode: string;
  clientName: string;
  status: string;
  days: number;
  technicians: { name: string; rate: number }[];
  technicianCount: number;
  /** Sum of every technician's daily rate. */
  dailyRate: number;
  labourCost: number;
  installationRevenue: number;
  difference: number;
  marginPct: number;
}

export interface LabourTotals {
  /** Every quotation with labour entered, newest first. */
  jobs: JobSummary[];
  totalInstallationRevenue: number;
  totalLabourCost: number;
  totalDifference: number;
  totalMarginPct: number;
  /** Revenue quotations with no labour entered - their installation revenue is not in the totals. */
  missingRevenueJobs: Quotation[];
  missingRevenueValue: number;
}

function newId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function newTechRow(): TechRow {
  return { id: newId(), name: '', rate: '' };
}

export function emptyJob(): JobLabour {
  return { days: '1', techs: [newTechRow()] };
}

/** Positive amount from an input string, 0 for anything empty or invalid. */
export function parseAmount(v: string): number {
  const n = Number.parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function normaliseJob(raw: unknown): JobLabour {
  const job = (raw ?? {}) as Partial<JobLabour>;
  const techs = Array.isArray(job.techs) && job.techs.length > 0
    ? job.techs.map(t => ({
        id: typeof t?.id === 'string' ? t.id : newId(),
        name: typeof t?.name === 'string' ? t.name : '',
        rate: typeof t?.rate === 'string' ? t.rate : '',
      }))
    : [newTechRow()];
  return { days: typeof job.days === 'string' ? job.days : '1', techs };
}

export function loadLabourStore(): LabourStore {
  try {
    const raw = localStorage.getItem(LABOUR_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LabourStore>;
      const jobs: Record<string, JobLabour> = {};
      if (parsed.jobs && typeof parsed.jobs === 'object') {
        for (const [id, job] of Object.entries(parsed.jobs)) {
          jobs[id] = normaliseJob(job);
        }
      }
      return {
        jobs,
        selectedId: typeof parsed.selectedId === 'string' ? parsed.selectedId : undefined,
      };
    }
  } catch {
    /* storage unavailable or unreadable - fall back to an empty store */
  }
  return { jobs: {} };
}

export function saveLabourStore(store: LabourStore): void {
  try {
    localStorage.setItem(LABOUR_STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* storage unavailable - the panel still works for this session */
  }
}

export function getJobLabour(store: LabourStore, quotationId: string): JobLabour {
  return store.jobs[quotationId] ?? emptyJob();
}

export function setJobLabour(store: LabourStore, quotationId: string, job: JobLabour): LabourStore {
  return { ...store, jobs: { ...store.jobs, [quotationId]: job }, selectedId: quotationId };
}

export function clearJobLabour(store: LabourStore, quotationId: string): LabourStore {
  const jobs = { ...store.jobs };
  delete jobs[quotationId];
  return { ...store, jobs, selectedId: quotationId };
}

/** True when the job has any technician rate entered. */
export function hasLabour(job: JobLabour): boolean {
  return job.techs.some(t => parseAmount(t.rate) > 0);
}

export function summariseJob(job: JobLabour, q: Quotation): JobSummary {
  const technicians = job.techs.map(t => ({ name: t.name.trim(), rate: parseAmount(t.rate) }));
  const dailyRate = technicians.reduce((s, t) => s + t.rate, 0);
  const days = parseAmount(job.days);
  const labourCost = dailyRate * days;
  const installationRevenue = q.installation_price ?? 0;
  const difference = installationRevenue - labourCost;

  return {
    quotationId: q.id,
    projectCode: q.project_code,
    clientName: q.client_name ?? '',
    status: q.status,
    days,
    technicians,
    technicianCount: technicians.filter(t => t.rate > 0).length,
    dailyRate,
    labourCost,
    installationRevenue,
    difference,
    marginPct: installationRevenue > 0 ? Math.round((difference / installationRevenue) * 100) : 0,
  };
}

export function summariseAll(store: LabourStore, quotations: Quotation[]): LabourTotals {
  const newestFirst = [...quotations].sort(
    (a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''),
  );

  const jobs: JobSummary[] = [];
  for (const q of newestFirst) {
    const job = store.jobs[q.id];
    if (job && hasLabour(job)) {
      jobs.push(summariseJob(job, q));
    }
  }

  const totalInstallationRevenue = jobs.reduce((s, j) => s + j.installationRevenue, 0);
  const totalLabourCost = jobs.reduce((s, j) => s + j.labourCost, 0);
  const totalDifference = totalInstallationRevenue - totalLabourCost;

  const missingRevenueJobs = newestFirst.filter(
    q => REVENUE_STATUSES.includes(q.status) && !(store.jobs[q.id] && hasLabour(store.jobs[q.id])),
  );

  return {
    jobs,
    totalInstallationRevenue,
    totalLabourCost,
    totalDifference,
    totalMarginPct: totalInstallationRevenue > 0
      ? Math.round((totalDifference / totalInstallationRevenue) * 100)
      : 0,
    missingRevenueJobs,
    missingRevenueValue: missingRevenueJobs.reduce((s, q) => s + (q.installation_price ?? 0), 0),
  };
}
