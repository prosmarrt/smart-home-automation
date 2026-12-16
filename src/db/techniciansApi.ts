import { supabase } from './supabase';

/**
 * The technician list: one row per technician with their current daily rate and
 * an active flag.
 *
 * It exists so a name and rate are picked instead of retyped on every
 * quotation. It is only a source of defaults: the figures a job keeps live in
 * quotation_labour, so changing a rate here never rewrites a quotation that was
 * already costed.
 *
 * Internal data, same as the labour cost itself: nothing here reaches a
 * quotation, a PDF or any client document.
 *
 * Table and policies: supabase/migrations/00078_create_technicians.sql
 */

const TABLE = 'technicians';

export interface Technician {
  id: string;
  name: string;
  /** Current default daily rate. A job's own saved rate always wins over this. */
  dailyRate: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface TechnicianRow {
  id: string;
  name: string | null;
  daily_rate: number | string | null;
  is_active: boolean | null;
  created_at: string | null;
  updated_at: string | null;
}

/** True when the table has not been created in this project yet. */
export function isMissingTechniciansTable(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code === '42P01' || e.code === 'PGRST205') return true;
  return typeof e.message === 'string' && /does not exist|schema cache/i.test(e.message);
}

function toTechnician(row: TechnicianRow): Technician {
  return {
    id: row.id,
    name: (row.name ?? '').trim(),
    dailyRate: Number(row.daily_rate ?? 0) || 0,
    isActive: row.is_active !== false,
    createdAt: row.created_at ?? '',
    updatedAt: row.updated_at ?? '',
  };
}

const SELECT = 'id, name, daily_rate, is_active, created_at, updated_at';

export const techniciansApi = {
  async listAll(): Promise<Technician[]> {
    const { data, error } = await supabase.from(TABLE).select(SELECT).order('name');

    if (error) throw error;
    return Array.isArray(data) ? (data as TechnicianRow[]).map(toTechnician) : [];
  },

  async create(input: { name: string; dailyRate: number }): Promise<Technician> {
    const { data, error } = await supabase
      .from(TABLE)
      .insert({ name: input.name.trim(), daily_rate: input.dailyRate })
      .select(SELECT)
      .single();

    if (error) throw error;
    return toTechnician(data as TechnicianRow);
  },

  async update(
    id: string,
    patch: { name?: string; dailyRate?: number; isActive?: boolean },
  ): Promise<Technician> {
    const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.name !== undefined) row.name = patch.name.trim();
    if (patch.dailyRate !== undefined) row.daily_rate = patch.dailyRate;
    if (patch.isActive !== undefined) row.is_active = patch.isActive;

    const { data, error } = await supabase
      .from(TABLE)
      .update(row)
      .eq('id', id)
      .select(SELECT)
      .single();

    if (error) throw error;
    return toTechnician(data as TechnicianRow);
  },
};
