import { Badge } from '@/components/ui/badge';

/** Coloured status pill shared by the quotations list and the Analytics panels. */
export function StatusBadge({ status }: { status: string }) {
  const cfg: Record<string, { cls: string; label: string }> = {
    'Invoiced':        { cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border-0', label: 'Invoiced' },
    'Partially Paid':  { cls: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border-0',            label: 'Partially Paid' },
    'Fully Paid':      { cls: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300 border-0',        label: 'Fully Paid' },
    'Approved':        { cls: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300 border-0',    label: 'Approved' },
    'Pipeline':        { cls: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300 border-0',    label: 'Pipeline' },
    'Declined':        { cls: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 border-0',               label: 'Declined' },
    'Draft':           { cls: 'bg-secondary text-secondary-foreground border-0',                                       label: 'Draft' },
  };
  const c = cfg[status] ?? { cls: 'bg-secondary text-secondary-foreground border-0', label: status };
  return <Badge className={`${c.cls} text-[11px] whitespace-nowrap`}>{c.label}</Badge>;
}

export default StatusBadge;
