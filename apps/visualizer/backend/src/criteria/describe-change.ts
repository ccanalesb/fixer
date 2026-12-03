/**
 * What changed between two versions of a criterion, in the photographer's words. Pure: no database.
 */
import type { ProfileRule } from '../cull/types.js';
import {
  sameContent,
  type CriterionContentByKind,
  type CriterionKind,
  type ForecastContent,
  type PerspectiveContent,
  type ProfileContent,
} from './content.js';

const pct = (p: number): string => `${Math.round(p * 1000) / 10}%`;

function namedListChanges<T>(
  before: readonly T[],
  after: readonly T[],
  id: (x: T) => string,
  name: (x: T) => string,
  noun: string,
): string[] {
  const out: string[] = [];
  const old = new Map(before.map((x) => [id(x), x]));
  const next = new Map(after.map((x) => [id(x), x]));
  for (const [key, x] of next) {
    const was = old.get(key);
    if (!was) out.push(`added ${noun} “${name(x)}”`);
    else if (!sameContent(was, x)) out.push(`changed ${noun} “${name(x)}”`);
  }
  for (const [key, x] of old) if (!next.has(key)) out.push(`removed ${noun} “${name(x)}”`);
  return out;
}

function ruleChanges(before: ProfileRule, after: ProfileRule): string[] {
  const out: string[] = [];
  const sets = Object.keys(after.level_sets);
  for (const id of sets) {
    const was = before.level_sets[id];
    const now = after.level_sets[id]!;
    if (!was) continue;
    const on = sets.length > 1 ? ` on the ${id}-level scale` : '';
    if (was.fails_at_most !== now.fails_at_most) {
      out.push(`a question fails at level ${now.fails_at_most} or below${on}, instead of ${was.fails_at_most}`);
    }
    if (was.strong_at_least !== now.strong_at_least) {
      out.push(`a question is strong from level ${now.strong_at_least}${on}, instead of ${was.strong_at_least}`);
    }
  }
  if (before.combine !== after.combine) {
    out.push(after.combine === 'any' ? 'sets aside when any scale fails' : 'sets aside only when every scale fails');
  }
  if (!sameContent(before.filter_rule, after.filter_rule)) out.push('changed which failing questions set a photo aside');
  if (out.length === 0 && !sameContent(before, after)) out.push('changed the rule');
  return out;
}

function profileChanges(before: ProfileContent, after: ProfileContent): string[] {
  const out: string[] = [];
  if (before.name !== after.name) out.push(`renamed to “${after.name}”`);
  out.push(
    ...namedListChanges(
      before.definition.dimensions,
      after.definition.dimensions,
      (d) => d.slug,
      (d) => d.name,
      'question',
    ),
  );
  if (!sameContent(before.definition.level_sets, after.definition.level_sets)) {
    const dims = new Set(before.definition.dimensions.map((d) => d.slug));
    const sameDims =
      after.definition.dimensions.length === dims.size && after.definition.dimensions.every((d) => dims.has(d.slug));
    if (sameDims) out.push('changed the levels');
  }
  out.push(...ruleChanges(before.rule, after.rule));
  return out;
}

function forecastChanges(before: ForecastContent, after: ForecastContent): string[] {
  const out: string[] = [];
  if (before.enabled !== after.enabled) out.push(after.enabled ? 'turned on' : 'turned off');
  if (before.high_from_level !== after.high_from_level) {
    out.push(`aims at ${after.high_from_level}+ instead of ${before.high_from_level}+`);
  }
  if (before.threshold !== after.threshold) {
    out.push(`keeps photos with at least a ${pct(after.threshold)} chance, instead of ${pct(before.threshold)}`);
  }
  out.push(...namedListChanges(before.questions, after.questions, (q) => q.id, (q) => q.name, 'question'));
  return out;
}

function perspectiveChanges(before: PerspectiveContent, after: PerspectiveContent): string[] {
  const out: string[] = [];
  if (before.display_name !== after.display_name) out.push(`renamed to “${after.display_name}”`);
  if (before.description !== after.description) out.push('changed the description');
  if (before.prompt_markdown !== after.prompt_markdown) out.push('changed the rubric');
  return out;
}

export function describeChange<K extends CriterionKind>(
  kind: K,
  before: CriterionContentByKind[K],
  after: CriterionContentByKind[K],
): string {
  const parts =
    kind === 'culling_profile'
      ? profileChanges(before as ProfileContent, after as ProfileContent)
      : kind === 'forecast'
        ? forecastChanges(before as ForecastContent, after as ForecastContent)
        : perspectiveChanges(before as PerspectiveContent, after as PerspectiveContent);
  const text = parts.length > 0 ? parts.join('; ') : 'saved without changes';
  return text[0]!.toUpperCase() + text.slice(1);
}
