import type { Quotation } from '@/types/types';
import { REVENUE_STATUSES } from '@/types/types';

/**
 * Technician labour cost - ProSmart's own crew cost.
 *
 * Shared by the Analytics panel and the Excel export so both show the same
 * figures. This data is internal: it is never written into a quotation, a
 * device, a client-facing PDF or any other client document.
 */

export const LABOUR_STORAGE_KEY = 'quotation_labour_cost_v1';
export const ALL_SCOPE = 'all';

export interface TechRow {
  id: string;
  name: string;
  rate: string;
}

export interface LabourState {
  scope: string;
  days: string;
  techs: TechRow[];
}

export interface LabourSummary {
  /** Human label for the job the figures are calculated against. */
  scopeLabel: string;
  /** Project code of the selected job, or null when all revenue quotations are in scope. */
  scopeCode: string | null;
  scopeStatus: string | null;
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

function newId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function newTechRow(): TechRow {
  return { id: newId(), name: '', rate: '' };
}

export function defaultLabourState(): LabourState {
  return { scope: ALL_SCOPE, days: '1', techs: [newTechRow()] };
}

export function loadLabourState(): LabourState {
  try {
    const raw = localStorage.getItem(LABOUR_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LabourState>;
      const techs = Array.isArray(parsed.techs) && parsed.techs.length > 0
        ? parsed.techs.map(t => ({
            id: typeof t?.id === 'string' ? t.id : newId(),
            name: typeof t?.name === 'string' ? t.name : '',
            rate: typeof t?.rate === 'string' ? t.rate : '',
          }))
        : [newTechRow()];
      return {
        scope: typeof parsed.scope === 'string' ? parsed.scope : ALL_SCOPE,
        days: typeof parsed.days === 'string' ? parsed.days : '1',
        techs,
      };
    }
  } catch {
    /* storage unavailable or unreadable - fall back to defaults */
  }
  return defaultLabourState();
}

export function saveLabourState(state: LabourState): void {
  try {
    localStorage.setItem(LABOUR_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable - the panel still works for this session */
  }
}

/** Positive amount from an input string, 0 for anything empty or invalid. */
export function parseAmount(v: string): number {
  const n = Number.parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function summariseLabour(state: LabourState, quotations: Quotation[]): LabourSummary {
  const selected = state.scope === ALL_SCOPE
    ? null
    : quotations.find(q => q.id === state.scope) ?? null;

  const revenueQuotations = quotations.filter(q => REVENUE_STATUSES.includes(q.status));

  const installationRevenue = selected
    ? selected.installation_price ?? 0
    : revenueQuotations.reduce((s, q) => s + (q.installation_price ?? 0), 0);

  const technicians = state.techs.map(t => ({ name: t.name.trim(), rate: parseAmount(t.rate) }));
  const dailyRate = technicians.reduce((s, t) => s + t.rate, 0);
  const days = parseAmount(state.days);
  const labourCost = dailyRate * days;
  const difference = installationRevenue - labourCost;

  return {
    scopeLabel: selected
      ? `${selected.project_code}${selected.client_name ? ` - ${selected.client_name}` : ''}`
      : 'All revenue quotations (Invoiced + Partially Paid)',
    scopeCode: selected ? selected.project_code : null,
    scopeStatus: selected ? selected.status : null,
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
