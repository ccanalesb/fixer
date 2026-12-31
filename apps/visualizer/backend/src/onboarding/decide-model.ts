/**
 * The Decide model setup offers for Set aside frames: SenseNova-Decision-4B, its source, licence and
 * size said before anything is downloaded, and its state on this Mac.
 *
 * Fixer offers it whenever setup needs a Decide model; what is downloaded is the Q4 GGUF files and
 * the bundled engine runs them in this app.
 */
import { config, loadLibraryConfig, updateConfigYamlCullingModel } from '../config.js';
import { APP_MODEL_INSTALL_JOB_TYPE, addAppModel, listAppModels } from '../app-models/install.js';
import type { Db } from '../db/connection.js';
import { THIS_APP_ENDPOINT } from '../systemone/client.js';

export const DECIDE_MODEL = {
  /** The name it is installed and chosen under in this app. */
  name: 'sensenova-decision-4b',
  /** The Hugging Face id and revision its weights are read from. */
  source: 'sensenova/SenseNova-Decision-4B-GGUF-Q4@017e641316c3999ecac2ffcd88f678a0280994ce',
  repository: 'sensenova/SenseNova-Decision-4B-GGUF-Q4',
  source_url: 'https://huggingface.co/sensenova/SenseNova-Decision-4B-GGUF-Q4',
  licence: 'Apache-2.0',
  licence_url: 'https://www.apache.org/licenses/LICENSE-2.0',
  licence_terms: 'Commercial use allowed, with attribution and the license text.',
  download_mb: 3435,
  tools: '',
} as const;

export const DECIDE_MODEL_STATUSES = ['not_added', 'preparing', 'ready'] as const;
export type DecideModelStatus = (typeof DECIDE_MODEL_STATUSES)[number];

export interface DecideModelOffer {
  offered: boolean;
  status: DecideModelStatus;
  /** The job installing it, while it installs. */
  job_id: string | null;
  /** Why the last install failed, when it did and it is not installed. */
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

export const decideModelOffered = (): boolean => true;

const modelsDir = (): string => loadLibraryConfig(config.LT_CONFIG_YAML).appModelsDir;

function lastFailedInstall(jobsDb: Db): string | null {
  const last = jobsDb
    .prepare(
      `SELECT status, error FROM jobs WHERE type = ?
         AND (CASE WHEN json_valid(metadata) THEN json_extract(metadata, '$.name') END) = ?
       ORDER BY created_at DESC, rowid DESC LIMIT 1`,
    )
    .get(APP_MODEL_INSTALL_JOB_TYPE, DECIDE_MODEL.name) as { status: string; error: string | null } | undefined;
  return last?.status === 'failed' ? (last.error ?? 'Installing it failed.') : null;
}

export function decideModelOffer(jobsDb: Db): DecideModelOffer {
  const model = listAppModels(modelsDir(), jobsDb).find((m) => m.name === DECIDE_MODEL.name);
  const status: DecideModelStatus = model ? (model.status === 'ready' ? 'ready' : 'preparing') : 'not_added';
  const { source: _source, ...facts } = DECIDE_MODEL;
  return {
    ...facts,
    offered: decideModelOffered(),
    status,
    job_id: status === 'preparing' ? model!.job_id : null,
    last_error: status === 'not_added' ? lastFailedInstall(jobsDb) : null,
  };
}

/**
 * The photographer accepted the Decide model: queue its download unless it is there or on its way,
 * and make it the model of both culling stages (it answers the Forecast too).
 */
export function acceptDecideModel(jobsDb: Db): { job_id: string | null } {
  const before = decideModelOffer(jobsDb);
  let jobId = before.job_id;
  if (before.status === 'not_added') {
    jobId = addAppModel(jobsDb, modelsDir(), DECIDE_MODEL.source, {
      name: DECIDE_MODEL.name,
      kind: 'sensenova',
    }).job_id;
  }
  const choice = { endpoint: THIS_APP_ENDPOINT, model: DECIDE_MODEL.name };
  updateConfigYamlCullingModel(config.LT_CONFIG_YAML, 'culling_profile', choice);
  updateConfigYamlCullingModel(config.LT_CONFIG_YAML, 'score_forecast', choice);
  return { job_id: jobId };
}
