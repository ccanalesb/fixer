/**
 * Provider registry — loads `providers.json` and resolves credentials.
 *
 * `providers.json` is gitignored and owned by the user's machine, so it is treated
 * as untrusted input in one specific way: a `defaults` block may name a resolution
 * kind that has since been retired, and those keys are dropped on load with a
 * warning rather than failing — the same courtesy `load_config` extends to
 * `config.yaml`.
 *
 * Connection health checks use plain `fetch` against OpenAI-compatible endpoints.
 * Those requests do not retry.
 */
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { config, providersExamplePath } from '../config.js';
import { openDb } from '../db/connection.js';
import { initJobsDb } from '../db/jobs/jobs.js';
import {
  addUserModel,
  clearProviderImageRefusalMarks,
  deleteAllProviderModels,
  listProviderModels,
  visionFromRow,
  type ProviderModelRow,
} from '../db/jobs/provider-models.js';
import { deleteProviderAddressProbe } from '../db/jobs/provider-probes.js';
import { clearCullingStagesUsingProvider } from './cull-stage-usage.js';
import { firstPhotoProvider, providerDisplayName } from './usability.js';
import { providerWhere, type ProviderWhere } from './where.js';
import { writePrivateFile } from '../utils/private-file.js';
import { requestJson, transportFailureInWords, type HttpEndpoint } from './http.js';
import {
  getProviderAddressProbe,
  upsertProviderAddressProbe,
} from '../db/jobs/provider-probes.js';
import { listOfferedModels, runAddressProbe, storedLiteralBaseAfterProbe, type OfferedModels } from './address-probe.js';
import {
  normalizeBaseUrlInput,
  providerAddressesEquivalent,
  providerHostKey,
} from './base-url.js';
import { migrateProvidersConfigIfNeeded } from './migrate-providers.js';
import { deriveProviderId } from './provider-id.js';
import type { ProviderClient } from './vision-client.js';
import type {
  CreateProviderInput,
  DefaultsEntry,
  ProviderAddressProbeSummary,
  ProviderAuthSummary,
  ProviderConfig,
  ProviderModelEntry,
  ProviderSummary,
  RegistryConfig,
  UpdateProviderInput,
  ValueRef,
} from './registry-types.js';

/** The shipped template the registry bootstraps from on first use. */
function examplePath(): string {
  return providersExamplePath();
}

/**
 * The only resolution kinds a `defaults` block may declare.
 *
 * Retired kinds still appear in files written before they were removed.
 */
const DEFAULTS_KEYS = new Set(['description']);

export type {
  CreateProviderInput,
  DefaultsEntry,
  ProviderAddressProbeSummary,
  ProviderAuthSummary,
  ProviderConfig,
  ProviderModelEntry,
  ProviderSummary,
  RegistryConfig,
  UpdateProviderInput,
  ValueRef,
} from './registry-types.js';

/** Raised for caller mistakes the API maps to 404 (unknown provider). */
export class UnknownProviderError extends Error {
  constructor(providerId: string) {
    super(`Unknown provider: ${providerId}`);
    this.name = 'UnknownProviderError';
  }
}

/** Raised when create would duplicate another provider's address; the API maps to 409. */
export class ProviderAddressConflictError extends Error {
  readonly existingName: string;

  constructor(existingName: string) {
    super(`There is already a provider at this address: ${existingName}`);
    this.name = 'ProviderAddressConflictError';
    this.existingName = existingName;
  }
}

export class ProviderRegistry {
  private readonly configPath: string;
  private config: RegistryConfig;

  constructor(configPath: string = config.LT_PROVIDERS_JSON) {
    this.configPath = configPath;
    const example = examplePath();
    if (!existsSync(this.configPath) && existsSync(example)) {
      copyFileSync(example, this.configPath);
    }
    migrateProvidersConfigIfNeeded(this.configPath, config.VISUALIZER_DB);
    this.config = JSON.parse(readFileSync(this.configPath, 'utf8')) as RegistryConfig;
    this.dropUnknownDefaults();
  }

  private get providers(): Record<string, ProviderConfig> {
    return this.config.providers;
  }

  /**
   * Ignore defaults for resolution kinds that no longer exist.
   *
   * In memory only — the file is left untouched, so nothing is destroyed on load.
   * `updateDefaults` merges onto the cleaned object, so a retired kind cannot be
   * written back either.
   */
  private dropUnknownDefaults(): void {
    const defaults = this.config.defaults;
    if (!defaults || typeof defaults !== 'object') return;
    const unknown = Object.keys(defaults).filter((k) => !DEFAULTS_KEYS.has(k));
    if (unknown.length === 0) return;
    for (const key of unknown) delete defaults[key];
    process.stderr.write(
      `Ignoring unknown defaults ${[...unknown].sort().join(', ')} in ` +
        `${this.configPath} (retired resolution kinds)\n`,
    );
  }

  get fallbackOrder(): string[] {
    const order = this.config.fallback_order ?? Object.keys(this.providers);
    return order.filter((id) => this.providers[id]?.protocol !== 'system_one');
  }

  get defaults(): Record<string, DefaultsEntry> {
    return this.config.defaults ?? {};
  }

  get providerIds(): string[] {
    return Object.keys(this.providers);
  }

  hasProvider(providerId: string): boolean {
    return Object.hasOwn(this.providers, providerId);
  }

  providerConfig(providerId: string): ProviderConfig | undefined {
    return this.providers[providerId];
  }

  providerConfigs(): Record<string, ProviderConfig> {
    return this.providers;
  }

  providerHasKey(cfg: ProviderConfig): boolean {
    if (cfg.auth.mode === 'none') return false;
    const secret = cfg.auth.secret;
    if (!secret) return false;
    if (secret.from === 'literal') return secret.value.length > 0;
    return Boolean(process.env[secret.value]);
  }

  isEnabled(providerId: string): boolean {
    const cfg = this.providers[providerId];
    if (!cfg) return false;
    return cfg.enabled !== false;
  }

  /** The provider's custom model order, or `[]`. */
  modelOrderFor(providerId: string): string[] {
    return this.providers[providerId]?.model_order ?? [];
  }

  /** Every provider with its availability and configured tool-calling flag. */
  async listProviders(): Promise<ProviderSummary[]> {
    const out: ProviderSummary[] = [];
    for (const [id, cfg] of Object.entries(this.providers)) {
      out.push(await this.buildProviderSummary(id, cfg));
    }
    return out;
  }

  async createProvider(input: CreateProviderInput): Promise<ProviderSummary> {
    const name = input.name.trim();
    if (!name) throw new RangeError('name is required');
    const base = normalizeBaseUrlInput(input.base_url);
    if (!base) throw new RangeError('base_url is required');
    const protocol = input.protocol ?? 'openai';
    if (protocol !== 'openai' && protocol !== 'system_one') {
      throw new RangeError('protocol must be openai or system_one');
    }
    const modelIds =
      protocol === 'system_one'
        ? (input.model_ids ?? []).map((id) => id.trim()).filter(Boolean)
        : [];
    if (protocol === 'system_one' && modelIds.length === 0) {
      throw new RangeError('at least one model id is required for a System One provider');
    }

    const conflict = this.findProviderAtAddress(base);
    if (conflict) {
      throw new ProviderAddressConflictError(conflict.name);
    }

    const id = deriveProviderId(name, new Set(Object.keys(this.providers)));
    const cfg: ProviderConfig = {
      name,
      protocol,
      enabled: true,
      base_url: { from: 'literal', value: base },
      auth: this.authFromCreateInput(input.auth),
      ...(input.extra_headers ? { extra_headers: { ...input.extra_headers } } : {}),
    };
    this.providers[id] = cfg;
    if (protocol === 'openai') {
      const order = this.fallbackOrder;
      if (!order.includes(id)) {
        this.config.fallback_order = [...order, id];
      }
    }
    this.saveConfig();
    if (protocol === 'system_one') {
      this.withJobsDbWrite((db) => {
        for (const modelId of modelIds) {
          addUserModel(db, id, modelId, modelId, true);
        }
      });
    }
    await this.runAndPersistAddressProbe(id, base);
    return await this.buildProviderSummary(id, cfg);
  }

  async updateProvider(
    providerId: string,
    input: UpdateProviderInput,
  ): Promise<{ provider: ProviderSummary; defaultsNotice: string | null }> {
    const cfg = this.providers[providerId];
    if (!cfg) throw new UnknownProviderError(providerId);

    const prevBase = cfg.base_url.value;
    let nextBase = prevBase;
    if (input.base_url !== undefined) {
      nextBase = normalizeBaseUrlInput(input.base_url);
      if (!nextBase) throw new RangeError('base_url must not be empty');
    }

    const hostChanged =
      input.base_url !== undefined &&
      providerHostKey(prevBase) !== providerHostKey(nextBase);
    const addressChanged =
      input.base_url !== undefined && !providerAddressesEquivalent(prevBase, nextBase);

    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name) throw new RangeError('name must not be empty');
      cfg.name = name;
    }
    if (input.base_url !== undefined) {
      cfg.base_url = { ...cfg.base_url, from: 'literal', value: nextBase };
    }
    if (input.enabled !== undefined) {
      cfg.enabled = input.enabled;
    }
    if (input.extra_headers !== undefined) {
      cfg.extra_headers = { ...input.extra_headers };
    }
    if (input.auth) {
      this.applyAuthUpdate(cfg, input.auth, hostChanged);
    } else if (hostChanged) {
      this.clearAuthSecret(cfg);
    }
    // The agreement was to send photos to the service at the old host, not to whatever is there now.
    if (hostChanged) delete cfg.photo_consent_at;

    if (addressChanged) {
      this.withJobsDbWrite((db) => clearProviderImageRefusalMarks(db, providerId));
    }

    let defaultsNotice: string | null = null;
    if (input.enabled === false) {
      defaultsNotice = await this.repointDescriptionDefaultIfNeeded(providerId);
    }

    this.saveConfig();

    const togglingEnabledOnly =
      input.enabled !== undefined &&
      input.name === undefined &&
      input.base_url === undefined &&
      input.extra_headers === undefined &&
      input.auth === undefined;

    if (!togglingEnabledOnly) {
      const probeTrimmed =
        input.base_url !== undefined ? normalizeBaseUrlInput(input.base_url) : undefined;
      await this.runAndPersistAddressProbe(providerId, probeTrimmed);
    }
    return {
      provider: await this.buildProviderSummary(providerId, cfg),
      defaultsNotice,
    };
  }

  /**
   * Remove a provider from `providers.json` and drop its model and probe rows.
   * Ids left in `fallback_order` without a config entry are ignored elsewhere.
   */
  async deleteProvider(
    providerId: string,
  ): Promise<{ defaultsNotice: string | null }> {
    const cfg = this.providers[providerId];
    if (!cfg) throw new UnknownProviderError(providerId);

    const defaultsNotice =
      cfg.protocol === 'system_one'
        ? null
        : await this.repointDescriptionDefaultIfNeeded(providerId);
    if (cfg.protocol === 'system_one') {
      clearCullingStagesUsingProvider(providerId);
    }
    delete this.providers[providerId];
    if (this.config.fallback_order) {
      this.config.fallback_order = this.config.fallback_order.filter((id) => id !== providerId);
    }

    this.withJobsDbWrite((db) => {
      deleteAllProviderModels(db, providerId);
      deleteProviderAddressProbe(db, providerId);
    });

    this.saveConfig();
    return { defaultsNotice };
  }

  /** Move the description default off a provider that was parked or removed. */
  async repointDescriptionDefaultIfNeeded(affectedId: string): Promise<string | null> {
    const entry = this.config.defaults?.description;
    if (!entry || entry.provider !== affectedId) return null;

    const affectedName = providerDisplayName(this, affectedId);
    const nextId = await firstPhotoProvider(this, { skipId: affectedId });
    if (!nextId) {
      const nextDefaults = { ...(this.config.defaults ?? {}) };
      delete nextDefaults.description;
      this.config.defaults = nextDefaults;
      return `${affectedName} was your default for descriptions. No provider left that can read a photo — descriptions will not run until you add one.`;
    }

    const models = await this.listModels(nextId);
    const firstModel = models.find((m) => m.vision !== false && !m.image_refused_reason);
    this.config.defaults = {
      ...(this.config.defaults ?? {}),
      description: { provider: nextId, model: firstModel?.id ?? entry.model ?? null },
    };
    const nextName = providerDisplayName(this, nextId);
    return `${affectedName} was your default for descriptions. Now using ${nextName}.`;
  }

  /** Where the provider's address points. */
  providerWhere(providerId: string): ProviderWhere {
    const cfg = this.providers[providerId];
    if (!cfg) return 'online';
    return providerWhere(this.resolveBaseUrl(cfg));
  }

  /** An online provider photos may not be sent to yet. */
  needsPhotoConsent(providerId: string): boolean {
    const cfg = this.providers[providerId];
    if (!cfg) return false;
    return this.providerWhere(providerId) === 'online' && !cfg.photo_consent_at;
  }

  /** Record or withdraw the photographer's agreement to send photos to this provider. */
  setPhotoConsent(providerId: string, given: boolean): void {
    const cfg = this.providers[providerId];
    if (!cfg) throw new UnknownProviderError(providerId);
    if (given) cfg.photo_consent_at = cfg.photo_consent_at ?? new Date().toISOString();
    else delete cfg.photo_consent_at;
    this.saveConfig();
  }

  /** Whether any cascade-eligible provider can still read a photo. */
  async hasPhotoReadingProvider(): Promise<boolean> {
    return (await firstPhotoProvider(this)) !== null;
  }

  /** Run the address probe and store the outcome in `visualizer.db`. */
  async runAndPersistAddressProbe(
    providerId: string,
    trimmedBaseOverride?: string,
  ): Promise<ProviderAddressProbeSummary> {
    const cfg = this.providers[providerId];
    if (!cfg) throw new UnknownProviderError(providerId);
    const probeBase = trimmedBaseOverride ?? cfg.base_url.value;
    const http = this.buildHttpEndpoint(cfg);
    const { answered, url, error } = await runAddressProbe(
      {
        apiKey: http.apiKey,
        authMode: http.authMode,
        authHeaderName: http.authHeaderName,
        extraHeaders: http.extraHeaders,
        timeoutMs: 5000,
      },
      probeBase,
    );
    if (cfg.base_url.from === 'literal' && cfg.protocol !== 'system_one') {
      const stored = storedLiteralBaseAfterProbe(probeBase, { answered, url });
      if (stored !== cfg.base_url.value) {
        cfg.base_url.value = stored;
        this.saveConfig();
      }
    }
    const row: ProviderAddressProbeSummary = {
      answered,
      url,
      probed_at: new Date().toISOString(),
      error,
    };
    this.withJobsDbWrite((db) =>
      upsertProviderAddressProbe(db, {
        provider_id: providerId,
        answered,
        answered_url: url,
        probed_at: row.probed_at,
        error,
      }),
    );
    return row;
  }

  /** The models the provider's server lists, asked now. */
  async listOfferedModels(providerId: string): Promise<OfferedModels> {
    const cfg = this.providers[providerId];
    if (!cfg) throw new UnknownProviderError(providerId);
    const http = this.buildHttpEndpoint(cfg);
    return listOfferedModels(
      {
        apiKey: http.apiKey,
        authMode: http.authMode,
        authHeaderName: http.authHeaderName,
        extraHeaders: http.extraHeaders,
        timeoutMs: 5000,
      },
      cfg.base_url.value,
    );
  }

  readStoredAddressProbe(providerId: string): ProviderAddressProbeSummary | null {
    if (!existsSync(config.VISUALIZER_DB)) return null;
    const db = openDb(config.VISUALIZER_DB, { readonly: true, vec: false });
    try {
      const row = getProviderAddressProbe(db, providerId);
      if (!row) return null;
      return {
        answered: row.answered,
        url: row.answered_url,
        probed_at: row.probed_at,
        error: row.error,
      };
    } finally {
      db.close();
    }
  }

  private async buildProviderSummary(id: string, cfg: ProviderConfig): Promise<ProviderSummary> {
    return {
      id,
      name: cfg.name,
      protocol: cfg.protocol,
      available: this.isAvailable(cfg),
      tool_calling: cfg.protocol === 'system_one' ? false : Boolean(cfg.tool_calling),
      enabled: cfg.enabled !== false,
      base_url: { from: cfg.base_url.from, value: cfg.base_url.value },
      auth: this.authSummary(cfg),
      address_probe: this.readStoredAddressProbe(id),
      where: this.providerWhere(id),
      photo_consent_at: cfg.photo_consent_at ?? null,
    };
  }

  private authSummary(cfg: ProviderConfig): ProviderAuthSummary {
    const auth = cfg.auth;
    if (auth.mode === 'none') {
      return { mode: 'none', has_key: false };
    }
    const secret = auth.secret;
    if (!secret) {
      return { mode: auth.mode, header_name: auth.header_name, has_key: false };
    }
    if (secret.from === 'env') {
      const set = Boolean(process.env[secret.value]);
      return {
        mode: auth.mode,
        header_name: auth.header_name,
        has_key: set,
        secret_from: 'env',
        env_var: secret.value,
        env_set: set,
      };
    }
    return {
      mode: auth.mode,
      header_name: auth.header_name,
      has_key: secret.value.length > 0,
      secret_from: 'literal',
    };
  }

  private authFromCreateInput(auth: CreateProviderInput['auth']): ProviderConfig['auth'] {
    if (auth.mode === 'none') return { mode: 'none' };
    const key = auth.key?.trim() ?? '';
    if (!key) {
      return { mode: auth.mode, header_name: auth.header_name };
    }
    return {
      mode: auth.mode,
      header_name: auth.header_name,
      secret: { from: 'literal', value: key },
    };
  }

  private applyAuthUpdate(
    cfg: ProviderConfig,
    patch: NonNullable<UpdateProviderInput['auth']>,
    hostChanged: boolean,
  ): void {
    if (patch.mode !== undefined) {
      cfg.auth.mode = patch.mode;
    }
    if (patch.header_name !== undefined) {
      cfg.auth.header_name = patch.header_name;
    }
    if (patch.clear_key) {
      delete cfg.auth.secret;
    }
    if (patch.key !== undefined) {
      const key = patch.key.trim();
      if (key) {
        cfg.auth.secret = { from: 'literal', value: key };
      } else {
        delete cfg.auth.secret;
      }
    } else if (hostChanged) {
      this.clearAuthSecret(cfg);
    }
    // The agreement was to send photos to the service at the old host, not to whatever is there now.
    if (hostChanged) delete cfg.photo_consent_at;
    if (cfg.auth.mode === 'none') {
      delete cfg.auth.secret;
      delete cfg.auth.header_name;
    }
  }

  private clearAuthSecret(cfg: ProviderConfig): void {
    if (cfg.auth.mode === 'none') return;
    delete cfg.auth.secret;
  }

  private withJobsDbWrite<T>(fn: (db: ReturnType<typeof initJobsDb>) => T): T {
    const db = initJobsDb(config.VISUALIZER_DB);
    try {
      return fn(db);
    } finally {
      db.close();
    }
  }

  /** Models stored for this provider in `visualizer.db`. */
  async listModels(providerId: string): Promise<ProviderModelEntry[]> {
    const cfg = this.providers[providerId];
    if (!cfg) throw new UnknownProviderError(providerId);

    const rows = this.readModelRows(providerId);
    const models: ProviderModelEntry[] = rows.map((row) => rowToEntry(row));
    return applyModelOrder(models, cfg.model_order ?? []);
  }

  private readModelRows(providerId: string): ProviderModelRow[] {
    if (!existsSync(config.VISUALIZER_DB)) return [];
    const db = openDb(config.VISUALIZER_DB, { readonly: true, vec: false });
    try {
      return listProviderModels(db, providerId);
    } finally {
      db.close();
    }
  }

  /**
   * Whether the provider's API answers a models-list call.
   *
   * Returns the failure reason rather than throwing, because "unreachable" is a
   * normal answer the UI displays. Throws only for an unknown provider id.
   */
  async probeConnection(providerId: string): Promise<{ ok: boolean; detail: string | null }> {
    const cfg = this.providers[providerId];
    if (!cfg) throw new UnknownProviderError(providerId);
    try {
      await this.fetchJson(cfg, '/models', { timeoutMs: 5000 });
      return { ok: true, detail: null };
    } catch (e) {
      return { ok: false, detail: e instanceof Error ? e.message : String(e) };
    }
  }

  /** A resolved endpoint for the vision client. */
  getClient(providerId: string): ProviderClient {
    const cfg = this.providers[providerId];
    if (!cfg) throw new UnknownProviderError(providerId);
    const endpoint = this.buildHttpEndpoint(cfg);
    return {
      providerId,
      baseUrl: endpoint.baseUrl,
      apiKey: endpoint.apiKey,
      authMode: endpoint.authMode,
      authHeaderName: endpoint.authHeaderName,
      extraHeaders: cfg.extra_headers ?? {},
      timeoutMs: Number(cfg.request_timeout_seconds ?? 120) * 1000,
    };
  }

  /** Merged retry config for a provider. Consumed by the job engine, not the API. */
  getRetryConfig(providerId: string): Record<string, unknown> {
    const cfg = this.providers[providerId];
    if (!cfg) throw new UnknownProviderError(providerId);
    return { ...(this.config.retry_defaults ?? {}), ...(cfg.retry ?? {}) };
  }

  /** Replace the fallback order, de-duplicated, preserving first occurrence. */
  updateFallbackOrder(order: unknown): void {
    if (!Array.isArray(order) || order.length === 0) {
      throw new RangeError('fallback order must not be empty');
    }
    const ids = order.map(String);
    const unknown = ids.filter((id) => !this.hasProvider(id));
    if (unknown.length > 0) {
      throw new RangeError(`Unknown provider id(s): [${unknown.map((u) => `'${u}'`).join(', ')}]`);
    }
    const cullingOnly = ids.filter((id) => this.providers[id]?.protocol === 'system_one');
    if (cullingOnly.length > 0) {
      throw new RangeError(`Provider(s) for culling only: [${cullingOnly.map((u) => `'${u}'`).join(', ')}]`);
    }
    this.config.fallback_order = [...new Set(ids)];
    this.saveConfig();
  }

  /** Merge a defaults patch, validating each entry names a real provider. */
  updateDefaults(defaults: unknown): void {
    if (!defaults || typeof defaults !== 'object' || Object.keys(defaults).length === 0) {
      throw new RangeError('defaults must include description');
    }
    for (const [key, value] of Object.entries(defaults as Record<string, unknown>)) {
      if (!DEFAULTS_KEYS.has(key)) throw new RangeError(`Unknown defaults key: '${key}'`);
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new RangeError(`${key} must be an object`);
      }
      const entry = value as Record<string, unknown>;
      if (!('provider' in entry)) throw new RangeError(`${key} requires provider`);
      const providerId = String(entry.provider);
      if (!this.hasProvider(providerId)) {
        throw new RangeError(`Unknown provider: ${providerId}`);
      }
      if (this.providers[providerId]?.protocol === 'system_one') {
        throw new RangeError(`Provider '${providerId}' is for culling only`);
      }
    }
    this.config.defaults = {
      ...(this.config.defaults ?? {}),
      ...(defaults as Record<string, DefaultsEntry>),
    };
    this.saveConfig();
  }

  /** Remove a model row from `visualizer.db`. Returns whether one went. */
  removeModel(providerId: string, modelId: string): boolean {
    const cfg = this.providers[providerId];
    if (!cfg) throw new UnknownProviderError(providerId);
    if (!existsSync(config.VISUALIZER_DB)) return false;
    const db = openDb(config.VISUALIZER_DB, { readonly: false, vec: false });
    try {
      const info = db
        .prepare('DELETE FROM provider_models WHERE provider_id = ? AND model_id = ?')
        .run(providerId, modelId);
      return info.changes > 0;
    } finally {
      db.close();
    }
  }

  /**
   * Reorder a provider's models.
   *
   * Entries already in `model_order` but absent from the new list are appended
   * rather than dropped — the UI does not know about every cloud model, and a
   * reorder from a partial view must not silently forget the rest.
   */
  reorderModels(providerId: string, modelOrder: unknown): boolean {
    const cfg = this.providers[providerId];
    if (!cfg) throw new UnknownProviderError(providerId);
    if (!Array.isArray(modelOrder)) throw new RangeError('order must be a list');
    const ids = modelOrder.map(String);
    const newSet = new Set(ids);
    const tail = (cfg.model_order ?? []).filter((mid) => !newSet.has(mid));
    cfg.model_order = [...ids, ...tail];
    this.saveConfig();
    return true;
  }

  /** Another provider already using this normalized address, if any. */
  private findProviderAtAddress(candidateBase: string): ProviderConfig | null {
    for (const cfg of Object.values(this.providers)) {
      const existing = this.storedBaseForAddressCompare(cfg);
      if (!existing) continue;
      if (providerAddressesEquivalent(candidateBase, existing)) return cfg;
    }
    return null;
  }

  /**
   * Literal or env-resolved base URL for duplicate-address checks.
   *
   * Env references with no value set are skipped — nothing to compare yet.
   */
  private storedBaseForAddressCompare(cfg: ProviderConfig): string | null {
    const raw = this.resolveValueRef(cfg.base_url);
    if (!raw.trim()) return null;
    return normalizeBaseUrlInput(raw);
  }

  private saveConfig(): void {
    writePrivateFile(this.configPath, `${JSON.stringify(this.config, null, 2)}\n`);
  }

  /**
   * A provider is available when it is enabled and a credential can be resolved.
   */
  private isAvailable(cfg: ProviderConfig): boolean {
    if (cfg.enabled === false) return false;
    return this.authResolvable(cfg.auth);
  }

  /** Used by the fallback cascade — credentials plus `enabled`. */
  isCascadeEligible(providerId: string): boolean {
    const cfg = this.providers[providerId];
    if (!cfg || cfg.enabled === false || cfg.protocol === 'system_one') return false;
    return this.authResolvable(cfg.auth);
  }

  private authResolvable(auth: ProviderConfig['auth']): boolean {
    if (auth.mode === 'none') return true;
    const secret = auth.secret;
    if (!secret) return false;
    if (secret.from === 'literal') return secret.value.length > 0;
    return Boolean(process.env[secret.value]);
  }

  resolveValueRef(ref: ValueRef): string {
    if (ref.from === 'literal') return ref.value;
    return process.env[ref.value] ?? '';
  }

  resolveBaseUrl(cfg: ProviderConfig): string {
    const host = this.resolveValueRef(cfg.base_url);
    if (!host) return '';
    const base = host.replace(/\/+$/, '');
    if (cfg.protocol === 'system_one') return base;
    if (cfg.base_url.from === 'env') {
      return base.endsWith('/v1') ? base : `${base}/v1`;
    }
    return base;
  }

  /** Base URL for System One requests (`GET /v1/models`, `POST /v1/systemone`). */
  resolveSystemOneBaseUrl(cfg: ProviderConfig): string {
    return this.resolveBaseUrl(cfg);
  }

  resolveApiKey(cfg: ProviderConfig): string {
    const auth = cfg.auth;
    if (auth.mode === 'none') return '';
    return auth.secret ? this.resolveValueRef(auth.secret) : '';
  }

  private buildHttpEndpoint(cfg: ProviderConfig): HttpEndpoint {
    return {
      baseUrl: this.resolveBaseUrl(cfg),
      apiKey: this.resolveApiKey(cfg),
      authMode: cfg.auth.mode,
      authHeaderName: cfg.auth.header_name,
      extraHeaders: cfg.extra_headers ?? {},
      timeoutMs: Number(cfg.request_timeout_seconds ?? 120) * 1000,
    };
  }

  /**
   * One OpenAI-compatible request, with the provider's headers and timeout.
   *
   * Failures stay plain `Error`s carrying the status line: every caller here is a
   * probe, and `probeConnection` puts this message straight in front of the user
   * as the reason a provider is unavailable.
   */
  private async fetchJson(
    cfg: ProviderConfig,
    path: string,
    opts: { timeoutMs: number; method?: string; body?: unknown },
  ): Promise<unknown> {
    return requestJson(this.buildHttpEndpoint(cfg), path, {
      method: opts.method ?? 'GET',
      body: opts.body,
      onHttpError: (res) => new Error(`${res.status} ${res.statusText}`),
      onTransportError: (e) => new Error(transportFailureInWords(e)),
    });
  }
}

function rowToEntry(row: ProviderModelRow): ProviderModelEntry {
  return {
    id: row.model_id,
    name: row.model_name,
    vision: visionFromRow(row),
    source: row.origin === 'user' ? 'user' : 'config',
    image_refused_reason: row.image_refused_at ? row.image_refused_reason : null,
  };
}

/**
 * Apply a custom model order, appending anything the order does not mention.
 *
 * Newly added models are not in `model_order` yet and must still appear, or a
 * hand-entered model would be invisible in the UI.
 */
export function applyModelOrder(
  models: readonly ProviderModelEntry[],
  modelOrder: readonly string[],
): ProviderModelEntry[] {
  if (modelOrder.length === 0) return [...models];
  const byId = new Map(models.map((m) => [m.id, m]));
  const ordered: ProviderModelEntry[] = [];
  for (const modelId of modelOrder) {
    const model = byId.get(modelId);
    if (model) ordered.push(model);
  }
  const known = new Set(modelOrder);
  for (const model of models) {
    if (!known.has(model.id)) ordered.push(model);
  }
  return ordered;
}
