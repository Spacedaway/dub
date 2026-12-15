import {companionSuffix} from '@/domain/files/companions';
import {joinPath, sameDirectory} from '@/domain/files/parent-directory';
import type {FileLookup} from '@/domain/lookups/derive-lookups';
import type {ParsedName} from '@/domain/parsing/parsed-name';
import {
  sanitiseCompanionSuffix,
  sanitiseFileName,
} from '@/domain/sanitising/sanitise-file-name';
import {applyTextStep} from '@/domain/steps/apply-text-step';
import type {NameStart, StepPipeline} from '@/domain/steps/compile-steps';
import type {StepKind} from '@/domain/steps/step';
import {classifyFile, type FileKind} from '@/domain/suggestions/classify-file';
import {
  renderFolders,
  type FolderTemplates,
} from '@/domain/suggestions/folder-templates';
import {fileTagValues, parsedTagValues} from '@/domain/tags/file-tags';
import type {TagName, TagValues} from '@/domain/tags/tags';
import {
  renderTemplate,
  type CounterIndexes,
  type RenderedTemplate,
} from '@/domain/templates/render-template';
import {collapseSpaces} from '@/domain/text/spaces';
import type {ProposedRename, ScannedFile} from '@/ipc/contracts';

export type NameProposal =
  | {kind: 'unchanged'}
  | {kind: 'renamed'; name: string; directory: string | null}
  | {kind: 'emptyName'}
  | {kind: 'stepInvalid'}
  | {kind: 'excluded'};

export type TraceEntry = {step: StepKind; number: number; text: string};

export type PreviewRow = {
  file: ScannedFile;
  parsed: ParsedName | null;
  kind: FileKind;
  proposal: NameProposal;
  missingTags: Array<TagName>;
  trace: Array<TraceEntry>;
  companionOf: string | null;
  lookup: FileLookup | null;
  override: string | null;
};

export type RowEdits = {
  excluded: ReadonlySet<string>;
  overrides: ReadonlyMap<string, string>;
};

export const noRowEdits: RowEdits = {excluded: new Set(), overrides: new Map()};

export type FolderMoves = {destination: string; templates: FolderTemplates};

export function buildPreview(
  files: Array<ScannedFile>,
  parsedNames: ReadonlyMap<string, ParsedName | null>,
  companions: ReadonlyMap<string, string>,
  lookups: ReadonlyMap<string, FileLookup>,
  pipeline: StepPipeline,
  rowEdits: RowEdits,
  folderMoves: FolderMoves | null
): Array<PreviewRow> {
  const mainFiles = files.filter(file => !companions.has(file.path));
  const includedFiles = mainFiles.filter(
    file => !rowEdits.excluded.has(file.path)
  );
  const mainRows = new Map(
    withCounters(includedFiles).map(({file, counter}) => [
      file.path,
      mainRow(
        file,
        parsedNames.get(file.path) ?? null,
        lookups.get(file.path) ?? null,
        pipeline,
        counter,
        rowEdits.overrides.get(file.path) ?? null,
        folderMoves
      ),
    ])
  );
  for (const file of mainFiles) {
    if (!mainRows.has(file.path))
      mainRows.set(
        file.path,
        unrenderedRow(
          file,
          parsedNames.get(file.path) ?? null,
          lookups.get(file.path) ?? null,
          {kind: 'excluded'},
          rowEdits.overrides.get(file.path) ?? null
        )
      );
  }

  return files.map(
    file =>
      mainRows.get(file.path) ??
      companionRow(file, mainRows.get(companions.get(file.path) ?? ''))
  );
}

function mainRow(
  file: ScannedFile,
  parsed: ParsedName | null,
  lookup: FileLookup | null,
  pipeline: StepPipeline,
  counter: CounterIndexes,
  override: string | null,
  folderMoves: FolderMoves | null
): PreviewRow {
  if (pipeline.kind === 'invalid')
    return unrenderedRow(file, parsed, lookup, {kind: 'stepInvalid'}, override);

  const kind = classifyFile(parsed);
  const values = {
    ...fileTagValues(file),
    ...parsedTagValues(parsed),
    ...(lookup?.kind === 'resolved' ? lookup.tags : {}),
  };
  const start = renderStart(pipeline.start, file, kind, values, counter);
  let text = start.text.normalize('NFC');
  const trace: Array<TraceEntry> =
    pipeline.start.kind === 'original'
      ? []
      : [{step: 'template', number: 1, text}];
  for (const step of pipeline.textSteps) {
    text = applyTextStep(step, text).normalize('NFC');
    trace.push({step: step.kind, number: step.number, text});
  }
  const folder = targetFolder(folderMoves, kind, values, counter);
  const missingTags = [
    ...(override === null ? start.missingTags : []),
    ...folder.missingTags,
  ];
  return {
    file,
    parsed,
    kind,
    proposal: propose(file, override ?? text, folder.directory),
    missingTags: [...new Set(missingTags)],
    trace,
    companionOf: null,
    lookup,
    override,
  };
}

function targetFolder(
  folderMoves: FolderMoves | null,
  kind: FileKind,
  values: TagValues,
  counter: CounterIndexes
): {directory: string | null; missingTags: Array<TagName>} {
  if (folderMoves === null) return {directory: null, missingTags: []};
  const {folders, missingTags} = renderFolders(
    folderMoves.templates[kind],
    values,
    counter
  );
  return {
    directory:
      folders.length === 0 ? null : joinPath(folderMoves.destination, folders),
    missingTags,
  };
}

function unrenderedRow(
  file: ScannedFile,
  parsed: ParsedName | null,
  lookup: FileLookup | null,
  proposal: NameProposal,
  override: string | null
): PreviewRow {
  return {
    file,
    parsed,
    kind: classifyFile(parsed),
    proposal,
    missingTags: [],
    trace: [],
    companionOf: null,
    lookup,
    override,
  };
}

function renderStart(
  start: NameStart,
  file: ScannedFile,
  kind: FileKind,
  values: TagValues,
  counter: CounterIndexes
): RenderedTemplate {
  switch (start.kind) {
    case 'original':
      return {text: collapseSpaces(file.stem), missingTags: []};
    case 'suggested':
      return renderTemplate(start.templates[kind], values, counter);
    case 'template':
      return renderTemplate(start.template, values, counter);
  }
}

function companionRow(
  file: ScannedFile,
  video: PreviewRow | undefined
): PreviewRow {
  return {
    file,
    parsed: null,
    kind: 'generic',
    proposal:
      video === undefined ? {kind: 'unchanged'} : followVideo(file, video),
    missingTags: [],
    trace: [],
    companionOf: video?.file.path ?? null,
    lookup: null,
    override: null,
  };
}

function followVideo(file: ScannedFile, video: PreviewRow): NameProposal {
  if (video.proposal.kind === 'excluded') return {kind: 'excluded'};
  if (video.proposal.kind !== 'renamed') return {kind: 'unchanged'};
  const currentName = file.name.normalize('NFC');
  const suffix = sanitiseCompanionSuffix(
    companionSuffix(currentName, video.file.stem)
  );
  const name = (newStem(video) + suffix).normalize('NFC');
  const directory = companionDirectory(
    file,
    video.file,
    video.proposal.directory
  );
  return name === currentName && directory === null
    ? {kind: 'unchanged'}
    : {kind: 'renamed', name, directory};
}

function companionDirectory(
  file: ScannedFile,
  video: ScannedFile,
  videoDirectory: string | null
): string | null {
  if (videoDirectory === null) return null;
  return file.directory === video.directory
    ? videoDirectory
    : joinPath(videoDirectory, [file.folderName]);
}

export function newName(row: PreviewRow): string {
  return row.proposal.kind === 'renamed' ? row.proposal.name : row.file.name;
}

export function newStem(row: PreviewRow): string {
  return row.proposal.kind === 'renamed'
    ? stemOf(row.proposal.name, row.file.extension)
    : row.file.stem.normalize('NFC');
}

function stemOf(name: string, extension: string): string {
  return name.slice(0, name.length - extension.length);
}

function propose(
  file: ScannedFile,
  stem: string,
  directory: string | null
): NameProposal {
  const target =
    directory === null || sameDirectory(directory, file.directory)
      ? null
      : directory;
  const currentName = file.name.normalize('NFC');
  const name =
    comparableStem(stem) === comparableStem(file.stem)
      ? currentName
      : sanitiseFileName(stem, file.extension);
  if (name === '') return {kind: 'emptyName'};
  if (name === currentName && target === null) return {kind: 'unchanged'};
  return {kind: 'renamed', name, directory: target};
}

function comparableStem(stem: string): string {
  return collapseSpaces(stem.normalize('NFC'));
}

function withCounters(
  files: Array<ScannedFile>
): Array<{file: ScannedFile; counter: CounterIndexes}> {
  const seenPerFolder = new Map<string, number>();
  return files.map((file, batch) => {
    const folder = seenPerFolder.get(file.directory) ?? 0;
    seenPerFolder.set(file.directory, folder + 1);
    return {file, counter: {folder, batch}};
  });
}

export function proposedRenames(
  rows: Array<PreviewRow>
): Array<ProposedRename> {
  return rows.flatMap(row =>
    row.proposal.kind === 'renamed'
      ? [
          {
            rowId: row.file.path,
            source: row.file.path,
            target:
              row.proposal.directory === null
                ? {kind: 'sameFolder', name: row.proposal.name}
                : {
                    kind: 'folder',
                    directory: row.proposal.directory,
                    name: row.proposal.name,
                  },
            companionOf: row.companionOf,
          },
        ]
      : []
  );
}
