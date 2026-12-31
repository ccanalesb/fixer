import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useQuery, keys, providersChanged } from '../../data';
import {
  JobsAPI,
  ProvidersAPI,
  CullingModelsAPI,
  type ProviderModel,
} from '../../services/api';
import {
  OpenAiProvidersGroup,
  SystemOneProvidersGroup,
  ProviderRemoveConfirm,
  TaskAssignmentsBlock,
  type CreateProviderPayload,
} from '../providers';
import type { CreateSystemOneProviderPayload } from '../providers/AddSystemOneProviderCard';
import type { ProviderEditValues } from '../providers/ProviderEditForm';
import { THIS_APP_SECTION_ID } from '../../constants/strings';
import { useScrollToId } from '../../hooks/useScrollToId';

export function ProvidersTab() {
  const bundle = useQuery(
    keys.providers.tabBundle(),
    async () => {
      const [providerList, fallback, defaults] = await Promise.all([
        ProvidersAPI.list(),
        ProvidersAPI.getFallbackOrder(),
        ProvidersAPI.getDefaults(),
      ]);
      return {
        providers: providerList,
        fallbackOrder: fallback.order,
        defaults,
      };
    },
  );

  const cullingModels = useQuery(keys.cullingModels(), () => CullingModelsAPI.get());

  const activeJobs = useQuery(keys.jobs.active(), () => JobsAPI.getActive(), {
    initialValue: [],
  });

  const { providers, fallbackOrder } = bundle;
  const openAiProviders = useMemo(
    () => providers.filter(p => p.protocol !== 'system_one'),
    [providers],
  );
  const systemOneProviders = useMemo(
    () => providers.filter(p => p.protocol === 'system_one'),
    [providers],
  );

  const cullingStagesByProvider = useMemo(() => {
    const map: Record<string, string[]> = {};
    const cm = cullingModels;
    const add = (providerId: string, label: string) => {
      if (!providerId || providerId === 'this_app') return;
      map[providerId] = [...(map[providerId] ?? []), label];
    };
    if (cm.culling_profile.endpoint !== 'this_app') {
      add(cm.culling_profile.endpoint, 'Decide profile');
    }
    if (cm.score_forecast.endpoint !== 'this_app') {
      add(cm.score_forecast.endpoint, 'Score forecast');
    }
    return map;
  }, [cullingModels]);

  const thisAppTaskUsage = useMemo(() => {
    const cm = cullingModels;
    if (!cm) return { cullingProfile: false, scoreForecast: false };
    return {
      cullingProfile: cm.culling_profile.endpoint === 'this_app',
      scoreForecast: cm.score_forecast.endpoint === 'this_app',
    };
  }, [cullingModels]);

  const thisAppStages = useMemo(() => {
    const cm = cullingModels;
    return {
      culling_profile: cm.culling_profile.endpoint === 'this_app' ? cm.culling_profile.model : null,
      score_forecast: cm.score_forecast.endpoint === 'this_app' ? cm.score_forecast.model : null,
    };
  }, [cullingModels]);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [modelCache, setModelCache] = useState<Record<string, ProviderModel[]>>({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [checkingIds, setCheckingIds] = useState<ReadonlySet<string>>(() => new Set());
  const checkedOnOpen = useRef(false);
  const [defaultsNotice, setDefaultsNotice] = useState<string | null>(null);
  const [removeTargetId, setRemoveTargetId] = useState<string | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [addressImpactByProvider, setAddressImpactByProvider] = useState<
    Record<string, { photos: number; stageNames: string[] } | null>
  >({});

  const { hash } = useLocation();
  useScrollToId(hash === '#system-one-providers' || hash === `#${THIS_APP_SECTION_ID}` ? hash.slice(1) : null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const next: Record<string, { photos: number; stageNames: string[] } | null> = {};
      await Promise.all(
        systemOneProviders.map(async p => {
          try {
            const impact = await ProvidersAPI.addressChangeImpact(p.id);
            next[p.id] = {
              photos: impact.photos,
              stageNames: impact.stages.map(s => s.name),
            };
          } catch {
            next[p.id] = null;
          }
        }),
      );
      if (!cancelled) setAddressImpactByProvider(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [systemOneProviders]);

  // A server that answered when it was added may be down now: ask each one in use again on opening.
  useEffect(() => {
    if (checkedOnOpen.current || providers.length === 0) return;
    checkedOnOpen.current = true;
    const ids = providers.filter(p => p.enabled).map(p => p.id);
    setCheckingIds(new Set(ids));
    for (const id of ids) {
      ProvidersAPI.probe(id)
        .catch(() => {})
        .finally(() =>
          setCheckingIds(previous => {
            const next = new Set(previous);
            next.delete(id);
            return next;
          }),
        );
    }
  }, [providers]);

  useEffect(() => {
    for (const provider of providers) {
      if (modelCache[provider.id]) continue;
      ProvidersAPI.listModels(provider.id)
        .then(models => setModelCache(previous => ({ ...previous, [provider.id]: models })))
        .catch(console.error);
    }
  }, [providers, modelCache]);

  const refreshModelsForProvider = useCallback(async (providerId: string) => {
    const models = await ProvidersAPI.listModels(providerId);
    setModelCache(previous => ({ ...previous, [providerId]: models }));
  }, []);

  useEffect(() => {
    if (!expandedId || modelCache[expandedId]) return;
    refreshModelsForProvider(expandedId).catch(console.error);
  }, [expandedId, modelCache, refreshModelsForProvider]);

  const handleCreateOpenAi = useCallback(
    async (payload: CreateProviderPayload) => {
      const created = await ProvidersAPI.create(payload);
      setExpandedId(created.id);
      await refreshModelsForProvider(created.id);
    },
    [refreshModelsForProvider],
  );

  const handleCreateSystemOne = useCallback(
    async (payload: CreateSystemOneProviderPayload) => {
      const created = await ProvidersAPI.create(payload);
      setExpandedId(created.id);
      await refreshModelsForProvider(created.id);
    },
    [refreshModelsForProvider],
  );

  const handleSaveProvider = useCallback(
    async (providerId: string, values: ProviderEditValues) => {
      await ProvidersAPI.update(providerId, {
        name: values.name,
        base_url: values.base_url,
        auth: {
          mode: values.auth_mode,
          header_name: values.auth_mode === 'header' ? values.header_name : undefined,
          key: values.key || undefined,
        },
      });
    },
    [],
  );

  const handleSetEnabled = useCallback(
    async (providerId: string, enabled: boolean) => {
      const result = await ProvidersAPI.update(providerId, { enabled });
      if (result.defaults_notice) setDefaultsNotice(result.defaults_notice);
    },
    [],
  );

  const handleConfirmRemove = useCallback(async () => {
    if (!removeTargetId) return;
    setRemoveBusy(true);
    try {
      const result = await ProvidersAPI.remove(removeTargetId);
      if (result.defaults_notice) setDefaultsNotice(result.defaults_notice);
      setRemoveTargetId(null);
      if (expandedId === removeTargetId) setExpandedId(null);
    } catch (e) {
      console.error(e);
    } finally {
      setRemoveBusy(false);
    }
  }, [removeTargetId, expandedId]);

  const handleTestConnection = useCallback(
    async (providerId: string) => {
      setTestingId(providerId);
      try {
        await ProvidersAPI.probe(providerId);
      } finally {
        setTestingId(null);
      }
    },
    [],
  );

  const handleAddModel = useCallback(
    async (providerId: string, model: { id: string; name: string; vision: boolean }) => {
      await ProvidersAPI.addModel(providerId, model);
      await refreshModelsForProvider(providerId);
    },
    [refreshModelsForProvider],
  );

  const handleRemoveModel = useCallback(
    async (providerId: string, modelId: string) => {
      await ProvidersAPI.removeModel(providerId, modelId);
      await refreshModelsForProvider(providerId);
    },
    [refreshModelsForProvider],
  );

  const handleRetryModelImages = useCallback(
    async (providerId: string, modelId: string) => {
      await ProvidersAPI.retryModelImages(providerId, modelId);
      await refreshModelsForProvider(providerId);
    },
    [refreshModelsForProvider],
  );

  const handleReorderModel = useCallback(
    async (providerId: string, modelId: string, direction: 'up' | 'down') => {
      const models = modelCache[providerId] ?? [];
      const index = models.findIndex(m => m.id === modelId);
      if (index === -1) return;

      const newModels = [...models];
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= newModels.length) return;

      [newModels[index], newModels[targetIndex]] = [newModels[targetIndex], newModels[index]];
      const newOrder = newModels.map(m => m.id);

      setModelCache(previous => ({ ...previous, [providerId]: newModels }));

      try {
        await ProvidersAPI.reorderModels(providerId, newOrder);
      } catch {
        await refreshModelsForProvider(providerId);
      }
    },
    [modelCache, refreshModelsForProvider],
  );

  const removeTarget = removeTargetId ? providers.find(p => p.id === removeTargetId) : null;

  const sharedCardContext = {
    allProviders: providers,
    fallbackOrder,
    modelCache,
    activeJobs,
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-card-title text-text mb-2">AI Model Providers</h3>
        <p className="text-sm text-text-secondary">
          Who answers each task, then the servers that provide those models
        </p>
      </div>

      <TaskAssignmentsBlock
        openAiProviders={openAiProviders}
        fallbackOrder={fallbackOrder}
        modelCache={modelCache}
        defaults={bundle.defaults}
        defaultsNotice={defaultsNotice}
        onRefreshBundle={providersChanged}
      />

      <OpenAiProvidersGroup
        providers={openAiProviders}
        expandedId={expandedId}
        testingId={testingId}
        checkingIds={checkingIds}
        onToggle={id => setExpandedId(previous => (previous === id ? null : id))}
        onCreate={handleCreateOpenAi}
        onSaveProvider={handleSaveProvider}
        onTestConnection={handleTestConnection}
        onAddModel={handleAddModel}
        onRemoveModel={(providerId, modelId) => {
          handleRemoveModel(providerId, modelId).catch(console.error);
        }}
        onReorderModel={(providerId, modelId, direction) => {
          handleReorderModel(providerId, modelId, direction).catch(console.error);
        }}
        onRetryModelImages={(providerId, modelId) => {
          handleRetryModelImages(providerId, modelId).catch(console.error);
        }}
        {...sharedCardContext}
        onSetEnabled={handleSetEnabled}
        onRequestRemove={setRemoveTargetId}
      />

      <SystemOneProvidersGroup
        providers={systemOneProviders}
        cullingStagesByProvider={cullingStagesByProvider}
        cullingProfileUsesThisApp={thisAppTaskUsage.cullingProfile}
        scoreForecastUsesThisApp={thisAppTaskUsage.scoreForecast}
        thisAppStages={thisAppStages}
        expandedId={expandedId}
        testingId={testingId}
        checkingIds={checkingIds}
        addressImpactByProvider={addressImpactByProvider}
        onToggle={id => setExpandedId(previous => (previous === id ? null : id))}
        onCreate={handleCreateSystemOne}
        onSaveProvider={handleSaveProvider}
        onTestConnection={handleTestConnection}
        onAddModel={handleAddModel}
        onRemoveModel={(providerId, modelId) => {
          handleRemoveModel(providerId, modelId).catch(console.error);
        }}
        onReorderModel={(providerId, modelId, direction) => {
          handleReorderModel(providerId, modelId, direction).catch(console.error);
        }}
        {...sharedCardContext}
        onSetEnabled={handleSetEnabled}
        onRequestRemove={setRemoveTargetId}
      />

      {removeTarget ? (
        <ProviderRemoveConfirm
          provider={removeTarget}
          models={modelCache[removeTarget.id] ?? []}
          activeJobs={activeJobs}
          isDescriptionDefault={bundle.defaults.description?.provider === removeTarget.id}
          cullingStageNames={cullingStagesByProvider[removeTarget.id]}
          onConfirm={() => {
            handleConfirmRemove().catch(console.error);
          }}
          onCancel={() => setRemoveTargetId(null)}
          busy={removeBusy}
        />
      ) : null}
    </div>
  );
}
