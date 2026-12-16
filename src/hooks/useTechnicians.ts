import { useCallback, useEffect, useState } from 'react';
import {
  isMissingTechniciansTable,
  techniciansApi,
  type Technician,
} from '@/db/techniciansApi';

export type TechniciansState = 'loading' | 'ready' | 'missing' | 'error';

/**
 * Loads the technician list once per component and keeps it in step after any
 * change, so a name added in the manager shows up in the pickers immediately.
 */
export function useTechnicians() {
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [state, setState] = useState<TechniciansState>('loading');

  const reload = useCallback(async () => {
    try {
      const list = await techniciansApi.listAll();
      setTechnicians(list);
      setState('ready');
    } catch (error) {
      setTechnicians([]);
      setState(isMissingTechniciansTable(error) ? 'missing' : 'error');
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const create = useCallback(
    async (name: string, dailyRate: number) => {
      await techniciansApi.create({ name, dailyRate });
      await reload();
    },
    [reload],
  );

  const update = useCallback(
    async (id: string, patch: { name?: string; dailyRate?: number; isActive?: boolean }) => {
      await techniciansApi.update(id, patch);
      await reload();
    },
    [reload],
  );

  return {
    technicians,
    active: technicians.filter(t => t.isActive),
    state,
    reload,
    create,
    update,
  };
}
