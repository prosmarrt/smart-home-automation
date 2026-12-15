import { supabase } from './supabase';
import type { LabourRecord } from '@/utils/technicianLabour';

/**
 * Technician labour cost per quotation, stored in the database so the figures
 * are the same on every device and for every signed-in user.
 *
 * Internal data: nothing here is read by the quotation, PDF or Excel-for-client
 * code. Table and policies: supabase/migrations/00075_create_quotation_labour.sql
 */

const TABLE = 'quotation_labour';

export type QuotationLabourRecord = LabourRecord;

interface QuotationLabourRow {
  quotation_id: string;
  days: number | string | null;
  technicians: unknown;
}

/** True when the table has not been created in this project yet. */
export function isMissingTableError(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code === '42P01' || e.code === 'PGRST205') return true;
  return typeof e.message === 'string' && /does not exist|schema cache/i.test(e.message);
}

function toRecord(row: QuotationLabourRow): QuotationLabourRecord {
  const techs = Array.isArray(row.technicians) ? row.technicians : [];
  return {
    quotationId: row.quotation_id,
    days: Number(row.days ?? 0) || 0,
    technicians: techs
      .map(t => {
        const entry = t as { name?: unknown; rate?: unknown };
        return {
          name: typeof entry?.name === 'string' ? entry.name : '',
          rate: Number(entry?.rate ?? 0) || 0,
        };
      })
      .filter(t => t.rate > 0),
  };
}

export const quotationLabourApi = {
  async listAll(): Promise<QuotationLabourRecord[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('quotation_id, days, technicians');

    if (error) throw error;
    return Array.isArray(data) ? data.map(toRecord) : [];
  },

  /** One job's figures, or null when nothing has been entered for it. */
  async get(quotationId: string): Promise<QuotationLabourRecord | null> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('quotation_id, days, technicians')
      .eq('quotation_id', quotationId)
      .maybeSingle();

    if (error) throw error;
    return data ? toRecord(data) : null;
  },

  async upsert(record: QuotationLabourRecord): Promise<void> {
    const { error } = await supabase
      .from(TABLE)
      .upsert(
        {
          quotation_id: record.quotationId,
          days: record.days,
          technicians: record.technicians,
        },
        { onConflict: 'quotation_id' },
      );

    if (error) throw error;
  },

  async remove(quotationId: string): Promise<void> {
    const { error } = await supabase
      .from(TABLE)
      .delete()
      .eq('quotation_id', quotationId);

    if (error) throw error;
  },
};
