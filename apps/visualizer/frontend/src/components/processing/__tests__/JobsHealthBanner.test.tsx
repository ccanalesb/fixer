import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ComponentProps } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { deleteMatching } from '../../../data/cache';
import { JobsHealthBanner } from '../JobsHealthBanner';

const mockHealth = vi.fn();

vi.mock('../../../services/api', () => ({
  JobsAPI: {
    health: () => mockHealth(),
  },
}));

function renderBanner(props: ComponentProps<typeof JobsHealthBanner> = {}) {
  return render(
    <MemoryRouter>
      <JobsHealthBanner pollIntervalMs={0} {...props} />
    </MemoryRouter>,
  );
}

describe('JobsHealthBanner', () => {
  beforeEach(() => {
    deleteMatching(() => true);
    mockHealth.mockReset();
  });

  it('renders nothing when catalog is available', async () => {
    mockHealth.mockResolvedValue({
      library_db: { path: '/tmp/library.db', source: 'env', exists: true, reason: null },
      jobs_requiring_catalog: ['batch_describe'],
      catalog_available: true,
    });

    const { container } = renderBanner();
    await waitFor(() => expect(mockHealth).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });

  it('names the problem in plain words, with the internals under technical details', async () => {
    mockHealth.mockResolvedValue({
      library_db: {
        path: '/missing/library.db',
        source: 'env',
        exists: false,
        reason: 'LIBRARY_DB points to a missing file.',
      },
      jobs_requiring_catalog: ['batch_describe', 'batch_embed_image'],
      catalog_available: false,
    });

    renderBanner();
    const banner = await screen.findByTestId('jobs-health-banner-unavailable');
    expect(banner).toBeTruthy();
    expect(banner.textContent).toContain("Your photos aren't available");
    expect(screen.getByRole('link', { name: 'Choose where your photos are in Settings' })).toBeTruthy();
    expect(banner.querySelector('details')?.textContent).toContain('batch_describe');
    expect(banner.textContent).toContain('LIBRARY_DB points to a missing file.');
    expect(banner.textContent).toContain('batch_describe');
    expect(banner.textContent).toContain('batch_embed_image');
    expect(banner.textContent).toContain('/missing/library.db');
  });

  it('renders an error banner when the health endpoint itself fails', async () => {
    mockHealth.mockRejectedValue(new Error('network down'));

    renderBanner();
    const banner = await screen.findByTestId('jobs-health-banner-error');
    expect(banner.textContent).toContain('network down');
  });
});
