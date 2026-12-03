import { render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { providersChanged } from '../../../data';
import type { Provider } from '../../../services/api';
import {
  PROVIDER_STATUS_CHECKING,
  PROVIDERS_GROUP_OPENAI,
  PROVIDERS_GROUP_SYSTEM_ONE,
  TASK_ASSIGNMENTS_HEADING,
  THIS_APP_CARD_TITLE,
} from '../../../constants/strings';
import { ProvidersTab } from '../ProvidersTab';

vi.mock('../../ui/ProviderModelSelect', () => ({ ProviderModelSelect: () => null }));

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  getFallbackOrder: vi.fn(),
  getDefaults: vi.fn(),
  cullingGet: vi.fn(),
  addressChangeImpact: vi.fn(),
  getActive: vi.fn(),
  probe: vi.fn(),
}));

vi.mock('../../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/api')>();
  return {
    ...actual,
    ProvidersAPI: {
      ...actual.ProvidersAPI,
      list: mocks.list,
      getFallbackOrder: mocks.getFallbackOrder,
      getDefaults: mocks.getDefaults,
      addressChangeImpact: mocks.addressChangeImpact,
      create: vi.fn(),
      update: vi.fn(),
      probe: mocks.probe,
      listModels: vi.fn().mockResolvedValue([]),
      updateFallbackOrder: vi.fn(),
      updateDefaults: vi.fn(),
    },
    CullingModelsAPI: {
      ...actual.CullingModelsAPI,
      get: mocks.cullingGet,
      models: vi.fn().mockResolvedValue({ answers: true, models: [], error: null }),
    },
    CullingProfilesAPI: {
      ...actual.CullingProfilesAPI,
      getPipeline: vi.fn().mockResolvedValue({
        version: 1,
        config: {
          culling_profiles_enabled: true,
          culling_profiles_filter_enabled: true,
          culling_profiles: [],
          score_forecast: { enabled: true, threshold: 0.111, high_from_level: 8, excused_at: 0.5 },
        },
      }),
    },
    AppModelsAPI: {
      ...actual.AppModelsAPI,
      list: vi.fn().mockResolvedValue({ models: [], picker_available: false }),
    },
    ScoreForecastQuestionsAPI: {
      ...actual.ScoreForecastQuestionsAPI,
      get: vi.fn().mockResolvedValue({ questions: [], version: 0, perspectives: [] }),
    },
    JobsAPI: {
      ...actual.JobsAPI,
      getActive: mocks.getActive,
    },
  };
});

describe('ProvidersTab', () => {
  beforeEach(() => {
    mocks.list.mockResolvedValue([
      {
        id: 'ollama',
        name: 'Ollama',
        protocol: 'openai',
        available: true,
        tool_calling: false,
        enabled: true,
        base_url: { from: 'literal', value: 'http://localhost:11434' },
        auth: { mode: 'none', has_key: false },
        address_probe: null,
      },
      {
        id: 'studio',
        name: 'Studio',
        protocol: 'system_one',
        available: true,
        tool_calling: false,
        enabled: true,
        base_url: { from: 'literal', value: 'http://studio:8000' },
        auth: { mode: 'bearer', has_key: true, secret_from: 'literal' },
        address_probe: { answered: true, probed_at: '2020-01-01T00:00:00.000Z' },
      },
    ]);
    mocks.getFallbackOrder.mockResolvedValue({ order: ['ollama'] });
    mocks.getDefaults.mockResolvedValue({ description: { provider: 'ollama', model: null } });
    mocks.cullingGet.mockResolvedValue({
      culling_profile: {
        endpoint: 'studio',
        model: 'm1',
        answered: { photos: 0, model: null },
        usable: { problem: null, job_id: null, provider_name: null },
      },
      score_forecast: {
        endpoint: 'this_app',
        model: null,
        answered: { photos: 0, model: null },
        usable: { problem: 'no_model', job_id: null, provider_name: null },
      },
      total_photos: 0,
      system_one_providers: [],
    });
    mocks.addressChangeImpact.mockResolvedValue({
      photos: 12,
      stages: [{ kind: 'culling_profile', name: 'Culling profile' }],
    });
    mocks.getActive.mockResolvedValue([]);
    mocks.probe.mockReset().mockResolvedValue(undefined);
  });

  it('shows OpenAI-compatible and System One providers in separate groups', async () => {
    render(
      <MemoryRouter>
        <ProvidersTab />
      </MemoryRouter>,
    );
    expect(await screen.findByText(TASK_ASSIGNMENTS_HEADING, undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText(PROVIDERS_GROUP_OPENAI)).toBeInTheDocument();
    expect(screen.getByText(PROVIDERS_GROUP_SYSTEM_ONE)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: THIS_APP_CARD_TITLE, level: 3 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ollama Available/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Studio Available/ })).toBeInTheDocument();
    expect(screen.getByText(/Used by Culling profile/)).toBeInTheDocument();
  });

  it('asks each provider in use again on opening, rather than saying it was reachable when added', async () => {
    let answer: () => void = () => {};
    mocks.probe.mockImplementation(
      (id: string) =>
        new Promise<void>((resolve) => {
          if (id !== 'studio') return resolve();
          answer = () => {
            const before = mocks.list.getMockImplementation()!;
            const down = { answered: false, url: null, probed_at: '2026-12-03T00:00:00.000Z', error: 'nothing answered' };
            mocks.list.mockImplementation(async () =>
              ((await before()) as Provider[]).map((p) => (p.id === 'studio' ? { ...p, address_probe: down } : p)),
            );
            providersChanged();
            resolve();
          };
        }),
    );
    render(
      <MemoryRouter>
        <ProvidersTab />
      </MemoryRouter>,
    );
    const studio = await screen.findByRole('button', { name: /Studio Available/ }, { timeout: 3000 });
    await waitFor(() => expect(mocks.probe).toHaveBeenCalledWith('studio'), { timeout: 3000 });
    expect(within(studio).getByText(PROVIDER_STATUS_CHECKING)).toBeInTheDocument();
    expect(within(studio).queryByText('Reachable')).toBeNull();

    answer();
    await waitFor(
      () => expect(within(screen.getByRole('button', { name: /Studio Available/ })).getByText('Unreachable')).toBeInTheDocument(),
      { timeout: 3000 },
    );
    expect(screen.queryByText(PROVIDER_STATUS_CHECKING)).toBeNull();
  });
});
