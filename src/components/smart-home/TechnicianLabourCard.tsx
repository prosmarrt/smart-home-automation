import { useEffect, useMemo, useState } from 'react';
import type { Quotation } from '@/types/types';
import { REVENUE_STATUSES } from '@/types/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { HardHat, Plus, Trash2, RotateCcw } from 'lucide-react';

const STORAGE_KEY = 'quotation_labour_cost_v1';
const ALL_SCOPE = 'all';

interface TechRow {
  id: string;
  name: string;
  rate: string;
}

interface LabourState {
  scope: string;
  days: string;
  techs: TechRow[];
}

function newId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function emptyRow(): TechRow {
  return { id: newId(), name: '', rate: '' };
}

function defaultState(): LabourState {
  return { scope: ALL_SCOPE, days: '1', techs: [emptyRow()] };
}

function loadState(): LabourState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LabourState>;
      const techs = Array.isArray(parsed.techs) && parsed.techs.length > 0
        ? parsed.techs.map(t => ({
            id: typeof t?.id === 'string' ? t.id : newId(),
            name: typeof t?.name === 'string' ? t.name : '',
            rate: typeof t?.rate === 'string' ? t.rate : '',
          }))
        : [emptyRow()];
      return {
        scope: typeof parsed.scope === 'string' ? parsed.scope : ALL_SCOPE,
        days: typeof parsed.days === 'string' ? parsed.days : '1',
        techs,
      };
    }
  } catch {
    /* storage unavailable or unreadable - fall back to defaults */
  }
  return defaultState();
}

function fmt(n: number) {
  return new Intl.NumberFormat('en-EG', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(n);
}

function num(v: string) {
  const n = Number.parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Internal technician labour cost calculator.
 *
 * This is ProSmart's own cost, never the client's: nothing entered here is
 * written into a quotation, a saved device, an exported PDF/Excel or any
 * client-facing document. It only lives in this panel (and in this browser's
 * local storage so the figures survive a refresh).
 *
 * Installation revenue is read straight from the quotations (ICU units x 300,
 * as priced) and is not affected by anything entered here.
 */
export default function TechnicianLabourCard({ quotations }: { quotations: Quotation[] }) {
  const [state, setState] = useState<LabourState>(loadState);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* storage unavailable - the panel still works for this session */
    }
  }, [state]);

  const revenueQuotations = useMemo(
    () => quotations.filter(q => REVENUE_STATUSES.includes(q.status)),
    [quotations],
  );

  const scopeQuotations = useMemo(
    () => [...quotations].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')),
    [quotations],
  );

  const selectedQuotation = state.scope === ALL_SCOPE
    ? null
    : quotations.find(q => q.id === state.scope) ?? null;

  // A quotation that was deleted (or a stale saved scope) falls back to "all".
  useEffect(() => {
    if (state.scope !== ALL_SCOPE && !selectedQuotation) {
      setState(p => ({ ...p, scope: ALL_SCOPE }));
    }
  }, [state.scope, selectedQuotation]);

  const installationRevenue = selectedQuotation
    ? selectedQuotation.installation_price ?? 0
    : revenueQuotations.reduce((s, q) => s + (q.installation_price ?? 0), 0);

  const days = num(state.days);
  const dailyRate = state.techs.reduce((s, t) => s + num(t.rate), 0);
  const technicianCount = state.techs.filter(t => num(t.rate) > 0).length;
  const labourCost = dailyRate * days;
  const difference = installationRevenue - labourCost;
  const marginPct = installationRevenue > 0 ? Math.round((difference / installationRevenue) * 100) : 0;

  const updateTech = (id: string, patch: Partial<TechRow>) => {
    setState(p => ({ ...p, techs: p.techs.map(t => (t.id === id ? { ...t, ...patch } : t)) }));
  };

  const addTech = () => {
    setState(p => ({ ...p, techs: [...p.techs, emptyRow()] }));
  };

  const removeTech = (id: string) => {
    setState(p => ({
      ...p,
      techs: p.techs.length > 1 ? p.techs.filter(t => t.id !== id) : [emptyRow()],
    }));
  };

  const reset = () => setState(p => ({ ...defaultState(), scope: p.scope }));

  return (
    <Card className="border-amber-200 dark:border-amber-900">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <HardHat className="h-4 w-4 text-amber-600" />
            Technician Labour Cost — Internal Only
          </CardTitle>
          <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border-0 text-[11px]">
            Not shown on quotations
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          Your own crew cost for a job. Nothing entered here goes into the quotation, the PDF or anything the
          client sees, and the installation charge itself is untouched (it stays ICU units × 300 as priced on
          each quotation).
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Scope + days */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">Job</label>
            <Select value={state.scope} onValueChange={v => setState(p => ({ ...p, scope: v }))}>
              <SelectTrigger className="h-8 text-sm">
                <SelectValue placeholder="All revenue quotations" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_SCOPE}>All revenue quotations (Invoiced + Partially Paid)</SelectItem>
                {scopeQuotations.map(q => (
                  <SelectItem key={q.id} value={q.id}>
                    {q.project_code}
                    {q.client_name ? ` — ${q.client_name}` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="labour-days" className="text-xs font-medium text-muted-foreground">Days on site</label>
            <Input
              id="labour-days"
              type="number"
              min="0"
              step="1"
              className="h-8 text-sm"
              value={state.days}
              onChange={e => setState(p => ({ ...p, days: e.target.value }))}
            />
          </div>
        </div>

        {/* Technicians */}
        <div className="space-y-2">
          <div className="grid grid-cols-[1.25rem_1fr_8.5rem_2rem] items-center gap-2 text-[11px] font-medium text-muted-foreground">
            <span className="text-right">#</span>
            <span>Technician</span>
            <span>Daily rate (EGP)</span>
            <span />
          </div>
          {state.techs.map((t, i) => (
            <div key={t.id} className="grid grid-cols-[1.25rem_1fr_8.5rem_2rem] items-center gap-2">
              <span className="text-xs text-muted-foreground text-right tabular-nums">{i + 1}</span>
              <Input
                className="h-8 text-sm"
                placeholder={`Technician ${i + 1} name (optional)`}
                value={t.name}
                onChange={e => updateTech(t.id, { name: e.target.value })}
              />
              <Input
                type="number"
                min="0"
                step="50"
                className="h-8 text-sm tabular-nums"
                placeholder="0"
                value={t.rate}
                onChange={e => updateTech(t.id, { rate: e.target.value })}
              />
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                onClick={() => removeTech(t.id)}
                title="Remove technician"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
          <div className="flex items-center justify-between pt-1">
            <Button variant="outline" size="sm" className="h-7 gap-1.5 text-xs" onClick={addTech}>
              <Plus className="h-3.5 w-3.5" />
              Add technician
            </Button>
            <Button variant="ghost" size="sm" className="h-7 gap-1.5 text-xs text-muted-foreground" onClick={reset}>
              <RotateCcw className="h-3.5 w-3.5" />
              Clear
            </Button>
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          <strong>{technicianCount}</strong> technician{technicianCount !== 1 ? 's' : ''} ×{' '}
          <strong>EGP {fmt(dailyRate)}</strong> per day × <strong>{days}</strong> day{days !== 1 ? 's' : ''}
        </p>

        {/* Installation revenue vs labour cost */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 p-3 text-center">
            <p className="text-[10px] uppercase tracking-wide font-semibold text-emerald-700 dark:text-emerald-400 mb-1">
              Installation Revenue
            </p>
            <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              EGP {fmt(installationRevenue)}
            </p>
            <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
              {selectedQuotation
                ? `${selectedQuotation.project_code} · ${selectedQuotation.status}`
                : `${revenueQuotations.length} revenue quotation${revenueQuotations.length !== 1 ? 's' : ''}`}
            </p>
          </div>
          <div className="rounded-lg bg-destructive/10 dark:bg-destructive/20 p-3 text-center">
            <p className="text-[10px] uppercase tracking-wide font-semibold text-destructive mb-1">
              Technician Cost
            </p>
            <p className="text-xl font-bold text-destructive tabular-nums">EGP {fmt(labourCost)}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Internal — never billed to the client</p>
          </div>
          <div
            className={`rounded-lg p-3 text-center ${
              difference >= 0 ? 'bg-primary/10 dark:bg-primary/20' : 'bg-destructive/10 dark:bg-destructive/20'
            }`}
          >
            <p
              className={`text-[10px] uppercase tracking-wide font-semibold mb-1 ${
                difference >= 0 ? 'text-primary' : 'text-destructive'
              }`}
            >
              Difference (Installation − Labour)
            </p>
            <p
              className={`text-xl font-bold tabular-nums ${
                difference >= 0 ? 'text-primary' : 'text-destructive'
              }`}
            >
              EGP {fmt(difference)}
            </p>
            <p className="text-[10px] text-muted-foreground mt-0.5">
              {installationRevenue > 0 ? `${marginPct}% of installation revenue` : 'No installation revenue in scope'}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
