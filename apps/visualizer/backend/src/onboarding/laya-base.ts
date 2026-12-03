/**
 * laya-base, the culling model setup offers for Set aside frames: what it is, where it comes from,
 * its licence and size, said before anything is downloaded; and its state on this Mac.
 *
 * Whether it is offered at all is one switch (`offer_laya_base` in `config.yaml`, off by default).
 * When it is off, setup says there is no culling model Fixer can offer yet and offers adding one's own.
 */
import { config, loadLibraryConfig, updateConfigYamlCullingModel } from '../config.js';
import { APP_MODEL_INSTALL_JOB_TYPE, addAppModel, listAppModels } from '../app-models/install.js';
import type { Db } from '../db/connection.js';
import { THIS_APP_ENDPOINT } from '../systemone/client.js';

export const LAYA_BASE = {
  /** The name it is installed and chosen under in this app. */
  name: 'laya-base',
  /** The Hugging Face id and revision it is converted from. */
  source: 'thaitea/laya-vision@8b318c9',
  repository: 'thaitea/laya-vision',
  source_url: 'https://huggingface.co/thaitea/laya-vision',
  licence: 'CC BY-NC-SA 4.0',
  licence_url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
  licence_terms: 'Non-commercial use, with attribution; shared alike.',
  download_mb: 800,
  tools: 'several GB of tools to prepare it, once',
} as const;

export type LayaBaseStatus = 'not_added' | 'preparing' | 'ready';

export interface LayaBaseOffer {
  offered: boolean;
  status: LayaBaseStatus;
  /** The job preparing it, while it prepares. */
  job_id: string | null;
  /** Why the last preparation failed, when it did and it is not prepared. */
  last_error: string | null;
  name: string;
  repository: string;
  source_url: string;
  licence: string;
  licence_url: string;
  licence_terms: string;
  download_mb: number;
  tools: string;
}

export const layaBaseOffered = (): boolean => loadLibraryConfig(config.LT_CONFIG_YAML).offerLayaBase;

const modelsDir = (): string => loadLibraryConfig(config.LT_CONFIG_YAML).appModelsDir;

function lastFailedInstall(jobsDb: Db): string | null {
  const last = jobsDb
    .prepare(
      `SELECT status, error FROM jobs WHERE type = ?
         AND (CASE WHEN json_valid(metadata) THEN json_extract(metadata, '$.name') END) = ?
       ORDER BY created_at DESC, rowid DESC LIMIT 1`,
    )
    .get(APP_MODEL_INSTALL_JOB_TYPE, LAYA_BASE.name) as { status: string; error: string | null } | undefined;
  return last?.status === 'failed' ? (last.error ?? 'Preparing it failed.') : null;
}

export function layaBaseOffer(jobsDb: Db): LayaBaseOffer {
  const model = listAppModels(modelsDir(), jobsDb).find((m) => m.name === LAYA_BASE.name);
  const status: LayaBaseStatus = model ? (model.status === 'ready' ? 'ready' : 'preparing') : 'not_added';
  const { source: _source, ...facts } = LAYA_BASE;
  return {
    ...facts,
    offered: layaBaseOffered(),
    status,
    job_id: status === 'preparing' ? model!.job_id : null,
    last_error: status === 'not_added' ? lastFailedInstall(jobsDb) : null,
  };
}

/**
 * The photographer accepted laya-base: queue its download and preparation unless it is there or on
 * its way, and make it the model of both culling stages (it answers the Forecast too).
 */
export function acceptLayaBase(jobsDb: Db): { job_id: string | null } {
  const before = layaBaseOffer(jobsDb);
  let jobId = before.job_id;
  if (before.status === 'not_added') {
    jobId = addAppModel(jobsDb, modelsDir(), LAYA_BASE.source, { name: LAYA_BASE.name }).job_id;
  }
  const choice = { endpoint: THIS_APP_ENDPOINT, model: LAYA_BASE.name };
  updateConfigYamlCullingModel(config.LT_CONFIG_YAML, 'culling_profile', choice);
  updateConfigYamlCullingModel(config.LT_CONFIG_YAML, 'score_forecast', choice);
  return { job_id: jobId };
}
