import { useEffect, useState } from 'react';
import { ProvidersAPI } from '../../services/api';

/** The model ids a provider's server lists, asked when `providerId` is set; empty when it does not answer. */
export function useOfferedModels(providerId: string | null): string[] {
  const [offered, setOffered] = useState<{ providerId: string; models: string[] } | null>(null);

  useEffect(() => {
    if (!providerId) return;
    let cancelled = false;
    ProvidersAPI.offeredModels(providerId)
      .then(res => {
        if (!cancelled) setOffered({ providerId, models: res.models });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [providerId]);

  return offered && offered.providerId === providerId ? offered.models : [];
}
