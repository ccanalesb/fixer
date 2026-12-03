import { afterEach, describe, expect, it, vi } from 'vitest';
import { runAddressProbe, storedLiteralBaseAfterProbe } from '../src/providers/address-probe.js';

describe('runAddressProbe', () => {
  afterEach(() => vi.unstubAllGlobals());

  const probed = async (base: string): Promise<string[]> => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (input: string | URL | Request) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response('nope', { status: 404, statusText: 'Not Found' });
    });
    await runAddressProbe({ apiKey: '', authMode: 'none', timeoutMs: 1000 }, base);
    return urls;
  };

  it('asks a host for /v1/models, then /models', async () => {
    expect(await probed('http://127.0.0.1:11500')).toEqual([
      'http://127.0.0.1:11500/v1/models',
      'http://127.0.0.1:11500/models',
    ]);
  });

  it('asks an address that ends in /v1 for its /models only', async () => {
    expect(await probed('http://127.0.0.1:11500/v1/')).toEqual(['http://127.0.0.1:11500/v1/models']);
  });
});

describe('storedLiteralBaseAfterProbe', () => {
  it('adds /v1 when the v1 models path answered', () => {
    expect(
      storedLiteralBaseAfterProbe('https://host', {
        answered: true,
        url: 'https://host/v1/models',
      }),
    ).toBe('https://host/v1');
  });

  it('keeps bare base when /models answered', () => {
    expect(
      storedLiteralBaseAfterProbe('https://host', {
        answered: true,
        url: 'https://host/models',
      }),
    ).toBe('https://host');
  });

  it('keeps typed value when nothing answered', () => {
    expect(
      storedLiteralBaseAfterProbe('https://host/custom', { answered: false, url: null }),
    ).toBe('https://host/custom');
  });
});
