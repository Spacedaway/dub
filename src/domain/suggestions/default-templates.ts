import {isObject} from '@/domain/json/json-guards';
import {
  fileKinds,
  hasEveryKind,
  mapFileKinds,
  type FileKind,
} from '@/domain/suggestions/classify-file';
import {parseTemplate} from '@/domain/templates/parse-template';
import type {Template, TemplateParseResult} from '@/domain/templates/template';

export type DefaultTemplates = Record<FileKind, Template>;

export type TemplateSources = Record<FileKind, string>;

export type DefaultTemplateResult = TemplateParseResult | {kind: 'blank'};

export const builtInDefaultTemplates: DefaultTemplates = {
  tvEpisode: parsedDefault(
    '<Name> - S<Season:00>E<Episode:00>{ - <Episode Title>}'
  ),
  datedEpisode: parsedDefault('<Name> - <Air Date>{ - <Episode Title>}'),
  numberedEpisode: parsedDefault(
    '<Name> - Episode <Episode:00>{ - <Episode Title>}'
  ),
  film: parsedDefault('<Name> (<Year>)'),
  generic: parsedDefault('<Original>'),
};

export function parseDefaultTemplate(source: string): DefaultTemplateResult {
  return source.trim() === '' ? {kind: 'blank'} : parseTemplate(source);
}

export function parseDefaultTemplates(
  sources: TemplateSources
): DefaultTemplates | null {
  const templates = mapFileKinds(kind => {
    const result = parseDefaultTemplate(sources[kind]);
    return result.kind === 'parsed' ? result.template : null;
  });
  return hasEveryKind(templates) ? templates : null;
}

export function readTemplateSources(value: unknown): TemplateSources | null {
  if (!isObject(value)) return null;
  const sources = mapFileKinds(kind => {
    const source = value[kind];
    return typeof source === 'string' ? source : null;
  });
  return hasEveryKind(sources) ? sources : null;
}

export function templateSources(
  templates: Record<FileKind, {source: string}>
): TemplateSources {
  return mapFileKinds(kind => templates[kind].source);
}

export function sameSources(
  left: TemplateSources,
  right: TemplateSources
): boolean {
  return fileKinds.every(kind => left[kind] === right[kind]);
}

function parsedDefault(source: string): Template {
  const result = parseTemplate(source);
  if (result.kind === 'invalid')
    throw new Error(`Invalid default template: ${source}`);
  return result.template;
}
