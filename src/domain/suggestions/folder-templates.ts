import {sanitiseFileName} from '@/domain/sanitising/sanitise-file-name';
import {
  hasEveryKind,
  mapFileKinds,
  type FileKind,
} from '@/domain/suggestions/classify-file';
import type {TemplateSources} from '@/domain/suggestions/default-templates';
import type {TagName, TagValues} from '@/domain/tags/tags';
import {parseTemplate} from '@/domain/templates/parse-template';
import {
  renderTemplate,
  type CounterIndexes,
} from '@/domain/templates/render-template';
import type {Template, TemplateError} from '@/domain/templates/template';

export type FolderTemplate = {source: string; levels: Array<Template>};

export type FolderTemplates = Record<FileKind, FolderTemplate>;

export type FolderTemplateResult =
  | {kind: 'parsed'; template: FolderTemplate}
  | {kind: 'invalid'; error: TemplateError};

export type RenderedFolders = {
  folders: Array<string>;
  missingTags: Array<TagName>;
};

export const builtInFolderTemplates: FolderTemplates = {
  tvEpisode: parsedBuiltIn('<Name>/Season <Season:00>'),
  datedEpisode: parsedBuiltIn('<Name>'),
  numberedEpisode: parsedBuiltIn('<Name>'),
  film: parsedBuiltIn('<Name> (<Year>)'),
  generic: parsedBuiltIn(''),
};

export function parseFolderTemplate(source: string): FolderTemplateResult {
  const levels: Array<Template> = [];
  let offset = 0;
  for (const part of source.split('/')) {
    if (part.trim() !== '') {
      const result = parseTemplate(part);
      if (result.kind === 'invalid')
        return {
          kind: 'invalid',
          error: {...result.error, position: result.error.position + offset},
        };
      levels.push(result.template);
    }
    offset += part.length + 1;
  }
  return {kind: 'parsed', template: {source, levels}};
}

export function parseFolderTemplates(
  sources: TemplateSources
): FolderTemplates | null {
  const templates = mapFileKinds(kind => {
    const result = parseFolderTemplate(sources[kind]);
    return result.kind === 'parsed' ? result.template : null;
  });
  return hasEveryKind(templates) ? templates : null;
}

export function renderFolders(
  template: FolderTemplate,
  values: TagValues,
  counter: CounterIndexes
): RenderedFolders {
  const folders: Array<string> = [];
  const missingTags: Array<TagName> = [];
  for (const level of template.levels) {
    const rendered = renderTemplate(level, values, counter);
    missingTags.push(...rendered.missingTags);
    const folder = sanitiseFileName(rendered.text, '');
    if (folder !== '') folders.push(folder);
  }
  return {folders, missingTags};
}

function parsedBuiltIn(source: string): FolderTemplate {
  const result = parseFolderTemplate(source);
  if (result.kind === 'invalid')
    throw new Error(`Invalid folder template: ${source}`);
  return result.template;
}
