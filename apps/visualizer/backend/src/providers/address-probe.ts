import { requestJson, transportFailureInWords, type HttpEndpoint } from './http.js';
import { normalizeBaseUrlInput } from './base-url.js';

export interface AddressProbeResult {
  answered: boolean;
  /** Full URL of the models listing that responded. */
  url: string | null;
  error: string | null;
}

/**
 * Try `{base}/v1/models`, then `{base}/models` (only the latter when the base already ends in `/v1`),
 * using the provider's auth headers.
 *
 * `storedBase` is the literal value from `providers.json`; probe paths are built
 * from it, not from `resolveBaseUrl`, so a host-only Ollama address still hits `/v1`.
 */
export async function runAddressProbe(
  endpoint: Omit<HttpEndpoint, 'baseUrl'>,
  storedBase: string,
): Promise<AddressProbeResult> {
  const { answered, url, error } = await askModelList(endpoint, storedBase);
  return { answered, url, error };
}

export interface OfferedModels {
  /** The server answered its models listing. */
  answers: boolean;
  /** Model ids it lists, in its order. */
  models: string[];
  error: string | null;
}

/** The models a server lists at the address the probe uses: OpenAI's `data[].id`, or Ollama's `models[].name`. */
export async function listOfferedModels(endpoint: Omit<HttpEndpoint, 'baseUrl'>, storedBase: string): Promise<OfferedModels> {
  const { answered, error, body } = await askModelList(endpoint, storedBase);
  if (!answered) return { answers: false, models: [], error };
  const record = (body ?? {}) as { data?: unknown; models?: unknown };
  const rows = Array.isArray(record.data) ? record.data : Array.isArray(record.models) ? record.models : [];
  const ids = rows
    .map((row) => {
      const r = (row ?? {}) as { id?: unknown; name?: unknown };
      return typeof r.id === 'string' ? r.id : typeof r.name === 'string' ? r.name : null;
    })
    .filter((id): id is string => id !== null && id.trim() !== '');
  return { answers: true, models: [...new Set(ids)], error: null };
}

async function askModelList(
  endpoint: Omit<HttpEndpoint, 'baseUrl'>,
  storedBase: string,
): Promise<AddressProbeResult & { body: unknown }> {
  const root = normalizeBaseUrlInput(storedBase).replace(/\/+$/, '');
  const probeEndpoint: HttpEndpoint = { ...endpoint, baseUrl: root };
  const paths = root.endsWith('/v1') ? ['/models'] : ['/v1/models', '/models'];
  let lastError: string | null = null;
  for (const path of paths) {
    try {
      const body = await requestJson(probeEndpoint, path, {
        onHttpError: (res) => new Error(`${res.status} ${res.statusText}`),
        onTransportError: (e) => new Error(transportFailureInWords(e)),
      });
      return { answered: true, url: `${root}${path}`, error: null, body };
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  return { answered: false, url: null, error: lastError, body: null };
}

/**
 * After a successful address probe, pick the literal `base_url` to store.
 *
 * Uses which models URL answered; when nothing answered, keeps the trimmed input.
 */
export function storedLiteralBaseAfterProbe(
  trimmedBase: string,
  probe: Pick<AddressProbeResult, 'answered' | 'url'>,
): string {
  const trimmed = normalizeBaseUrlInput(trimmedBase).replace(/\/+$/, '');
  if (!probe.answered || !probe.url) return trimmed;
  if (probe.url.endsWith('/v1/models')) {
    if (trimmed.endsWith('/v1')) return trimmed;
    return `${trimmed}/v1`;
  }
  if (probe.url.endsWith('/models')) {
    return trimmed;
  }
  return trimmed;
}
