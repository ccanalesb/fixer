/**
 * Explicit command registry for the CLI (ADR-0006).
 *
 * One list, greppable, no auto-discovery.
 */
import type { LibraryConfig } from '../config.js';
import type { FlagSpec, ParsedArgs } from './parse.js';
import { cmdScan, cmdSync } from './commands/catalog.js';
import { cmdCullCheck } from './commands/cull.js';
import { cmdEnrichCatalog } from './commands/enrich.js';
import { cmdEvalEvaluate, cmdEvalSample } from './commands/eval.js';
import { cmdExport, cmdSearch, cmdStats } from './commands/query.js';

export interface CommandContext {
  args: ParsedArgs;
  config: LibraryConfig;
  /** Injected so tests can read what a command printed without capturing stdout. */
  out: (line: string) => void;
}

/**
 * A command returns its process exit code: 0 for success, 1 for failure.
 *
 * `enrich-catalog` is async; `run` awaits either.
 */
export type CommandHandler = (ctx: CommandContext) => number | Promise<number>;

export interface CliCommand {
  name: string;
  help: string;
  flags: readonly FlagSpec[];
  handler: CommandHandler;
}

/** `--db`, which every command that touches the library declares. */
const DB_FLAG: FlagSpec = {
  name: 'db',
  kind: 'string',
  help: 'Path to SQLite database (overrides global)',
};

const CATALOG_FLAG: FlagSpec = {
  name: 'catalog',
  kind: 'string',
  help: 'Path to a .lrcat file or a folder',
};

const LIMIT_FLAG: FlagSpec = { name: 'limit', kind: 'int', help: 'Limit results' };

export const COMMANDS: readonly CliCommand[] = [
  {
    name: 'scan',
    help: 'Scan catalog, index all images',
    flags: [
      CATALOG_FLAG,
      DB_FLAG,
      { name: 'workers', kind: 'int', help: 'Parallel workers (no effect)' },
      { name: 'limit', kind: 'int', help: 'Limit number of images to process' },
    ],
    handler: cmdScan,
  },
  {
    name: 'sync',
    help: 'Incremental catalog sync — add missing images to library.db',
    flags: [
      CATALOG_FLAG,
      DB_FLAG,
      {
        name: 'backfill-keywords',
        kind: 'boolean',
        help: 'Re-read keywords for rows already in library.db',
      },
    ],
    handler: cmdSync,
  },
  {
    name: 'search',
    help: 'Search indexed images',
    flags: [
      DB_FLAG,
      CATALOG_FLAG,
      { name: 'keyword', kind: 'string', help: 'Search by keyword' },
      { name: 'rating', kind: 'int', help: 'Minimum rating (0-5)' },
      { name: 'color-label', kind: 'string', help: 'Filter by color label' },
      { name: 'date-start', kind: 'string', help: 'Start date (ISO format)' },
      { name: 'date-end', kind: 'string', help: 'End date (ISO format)' },
      LIMIT_FLAG,
    ],
    handler: cmdSearch,
  },
  {
    name: 'export',
    help: 'Export to JSON/CSV',
    flags: [
      DB_FLAG,
      CATALOG_FLAG,
      { name: 'output', short: 'o', kind: 'string', help: 'Output file path', required: true },
      {
        name: 'format',
        kind: 'string',
        choices: ['json', 'csv'],
        help: 'Export format (default: json)',
      },
      { name: 'keyword', kind: 'string', help: 'Export only images matching keyword' },
      { name: 'rating', kind: 'int', help: 'Export only images with minimum rating' },
      LIMIT_FLAG,
    ],
    handler: cmdExport,
  },
  {
    name: 'stats',
    help: 'Show database statistics',
    flags: [DB_FLAG, CATALOG_FLAG],
    handler: cmdStats,
  },
  {
    name: 'enrich-catalog',
    help: 'Warm the vision cache for catalog images',
    flags: [
      DB_FLAG,
      CATALOG_FLAG,
      { name: 'limit', kind: 'int', help: 'Limit number of images to process' },
      { name: 'cache-only', kind: 'boolean', help: 'Warm vision cache only (always on)' },
    ],
    handler: cmdEnrichCatalog,
  },
  {
    name: 'cull-check',
    help: "Check culling's stages: each endpoint and model from config.yaml, one test image",
    flags: [{ name: 'photo', kind: 'string', help: "Also answer this photo and print each stage's probabilities" }],
    handler: cmdCullCheck,
  },
  {
    name: 'eval-sample',
    help: 'Draw the frozen held-out evaluation snapshot into evaluation.db',
    flags: [
      DB_FLAG,
      {
        name: 'eval-db',
        kind: 'string',
        help: 'Path to the evaluation store (default: evaluation.db next to the library)',
      },
      { name: 'seed', kind: 'string', help: 'Sampling seed (default: fixer)' },
      { name: 'size', kind: 'int', help: 'Target snapshot size (default: 260)' },
    ],
    handler: cmdEvalSample,
  },
  {
    name: 'eval-evaluate',
    help: 'Report Gates A–C and E over a snapshot, signal and model version',
    flags: [
      DB_FLAG,
      {
        name: 'eval-db',
        kind: 'string',
        help: 'Path to the evaluation store (default: evaluation.db next to the library)',
      },
      { name: 'snapshot', kind: 'string', help: 'Snapshot id to evaluate' },
      { name: 'signal', kind: 'string', help: 'Signal id (e.g. sharpness)' },
      { name: 'model-version', kind: 'string', help: 'Signal model version (e.g. v1)' },
    ],
    handler: cmdEvalEvaluate,
  },
];
