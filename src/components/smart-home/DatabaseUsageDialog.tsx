import { useCallback, useEffect, useState } from 'react';
import { Database, Gauge, RefreshCw } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/db/supabase';

export type DatabaseUsageView = 'usage' | 'limit';

interface UsageTable { name: string; total_bytes: number; approx_rows: number }
interface Usage {
  database_bytes: number;
  storage_bytes: number;
  tables: UsageTable[];
  checked_at: string;
}

const LIMIT_KEY = 'db_limit_mb';
const DEFAULT_LIMIT_MB = 500; // Supabase Free plan database size

export const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
};

const readLimitMb = () => {
  try {
    const v = Number(localStorage.getItem(LIMIT_KEY));
    return Number.isFinite(v) && v > 0 ? v : DEFAULT_LIMIT_MB;
  } catch {
    return DEFAULT_LIMIT_MB;
  }
};

interface Props {
  open: boolean;
  view: DatabaseUsageView;
  onOpenChange: (open: boolean) => void;
}

export default function DatabaseUsageDialog({ open, view, onOpenChange }: Props) {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limitMb, setLimitMb] = useState<number>(readLimitMb);
  const [limitInput, setLimitInput] = useState<string>(String(readLimitMb()));

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('get_database_usage');
    if (rpcError) {
      setError(
        rpcError.message.includes('get_database_usage')
          ? 'The database function is missing. Run migration 00071_add_database_usage_function.sql in Supabase first.'
          : rpcError.message
      );
      setUsage(null);
    } else {
      setUsage(data as Usage);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const saveLimit = () => {
    const v = Number(limitInput);
    if (!Number.isFinite(v) || v <= 0) return;
    setLimitMb(v);
    try { localStorage.setItem(LIMIT_KEY, String(v)); } catch { /* storage unavailable */ }
  };

  const limitBytes = limitMb * 1024 * 1024;
  const used = usage?.database_bytes ?? 0;
  const remaining = Math.max(limitBytes - used, 0);
  const pct = limitBytes > 0 ? Math.min((used / limitBytes) * 100, 100) : 0;
  const barColor = pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-green-500';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {view === 'usage' ? <Database className="w-5 h-5" /> : <Gauge className="w-5 h-5" />}
            {view === 'usage' ? 'Database Usage' : 'Database Remaining Limit'}
          </DialogTitle>
          <DialogDescription>
            {view === 'usage'
              ? 'How much space the database uses right now, table by table.'
              : 'How much of your database limit is left.'}
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertTitle>Could not read database usage</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {usage && (
          <div className="space-y-5">
            {/* progress: used vs limit (shown in both views) */}
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span>Used: <strong>{formatBytes(used)}</strong></span>
                <span>Limit: <strong>{formatBytes(limitBytes)}</strong></span>
              </div>
              <div className="h-3 w-full rounded-full bg-muted overflow-hidden">
                <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
              </div>
              <div className="flex justify-between text-sm">
                <span>{pct.toFixed(1)}% used</span>
                <span className="font-semibold">Remaining: {formatBytes(remaining)}</span>
              </div>
              {used > limitBytes && (
                <p className="text-sm text-red-600">The database is over the limit you set.</p>
              )}
            </div>

            {view === 'limit' && (
              <div className="space-y-2 rounded-md border p-4">
                <Label htmlFor="db-limit">Your database limit (MB)</Label>
                <div className="flex gap-2">
                  <Input
                    id="db-limit"
                    type="number"
                    min={1}
                    value={limitInput}
                    onChange={(e) => setLimitInput(e.target.value)}
                  />
                  <Button onClick={saveLimit}>Save</Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  The app cannot read your Supabase plan, so set the limit once. Default 500 MB (Supabase Free).
                  Pro plan includes 8192 MB (8 GB). It is remembered on this browser.
                </p>
              </div>
            )}

            {view === 'usage' && (
              <>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-md border p-3">
                    <div className="text-muted-foreground">Database size</div>
                    <div className="text-lg font-semibold">{formatBytes(usage.database_bytes)}</div>
                  </div>
                  <div className="rounded-md border p-3">
                    <div className="text-muted-foreground">Stored files</div>
                    <div className="text-lg font-semibold">{formatBytes(usage.storage_bytes)}</div>
                  </div>
                </div>

                <div className="max-h-72 overflow-y-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Table</TableHead>
                        <TableHead className="text-right">Rows (approx.)</TableHead>
                        <TableHead className="text-right">Size</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {usage.tables.map((t) => (
                        <TableRow key={t.name}>
                          <TableCell className="font-mono text-xs">{t.name}</TableCell>
                          <TableCell className="text-right">{t.approx_rows.toLocaleString()}</TableCell>
                          <TableCell className="text-right">{formatBytes(t.total_bytes)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <p className="text-xs text-muted-foreground">
                  Database size also includes system tables, so it is larger than the sum of the tables above.
                </p>
              </>
            )}

            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">
                Checked at {new Date(usage.checked_at).toLocaleString()}
              </span>
              <Button variant="outline" size="sm" onClick={load} disabled={loading}>
                <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>
          </div>
        )}

        {!usage && !error && loading && <p className="text-sm text-muted-foreground">Loading...</p>}
      </DialogContent>
    </Dialog>
  );
}
