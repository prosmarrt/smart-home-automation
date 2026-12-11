import { useState, useEffect, useCallback } from 'react';
import { categorySettingsApi } from '@/db/api';
import type { DeviceCategory } from '@/types/types';

import { CATEGORY_LABELS as DEFAULT_LABELS } from '@/utils/categoryLabels';

export function useCategoryLabels() {
  const [labels, setLabels] = useState<Record<string, string>>(DEFAULT_LABELS);
  const [loading, setLoading] = useState(true);

  const fetchLabels = useCallback(async () => {
    try {
      setLoading(true);
      const dbLabels = await categorySettingsApi.getAll();
      setLabels(prev => ({ ...prev, ...dbLabels }));
    } catch (error) {
      console.error('Error fetching category labels:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLabels();
  }, [fetchLabels]);

  const getLabel = useCallback((category: string) => {
    return labels[category] || DEFAULT_LABELS[category] || category;
  }, [labels]);

  const updateLabel = async (category: string, label: string) => {
    await categorySettingsApi.update(category, label);
    setLabels(prev => ({ ...prev, [category]: label }));
  };

  const updateBulk = async (updates: Array<{ category: string, display_label: string }>) => {
    await categorySettingsApi.updateBulk(updates);
    const newLabels = { ...labels };
    updates.forEach(u => {
      newLabels[u.category] = u.display_label;
    });
    setLabels(newLabels);
  };

  return {
    labels,
    loading,
    getLabel,
    updateLabel,
    updateBulk,
    refresh: fetchLabels
  };
}
