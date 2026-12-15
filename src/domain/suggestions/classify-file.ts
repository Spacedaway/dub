import type {ParsedName} from '@/domain/parsing/parsed-name';

export type FileKind =
  | 'tvEpisode'
  | 'datedEpisode'
  | 'numberedEpisode'
  | 'film'
  | 'generic';

export const fileKinds: Array<FileKind> = [
  'tvEpisode',
  'datedEpisode',
  'numberedEpisode',
  'film',
  'generic',
];

export function mapFileKinds<Value>(
  valueFor: (kind: FileKind) => Value
): Record<FileKind, Value> {
  return {
    tvEpisode: valueFor('tvEpisode'),
    datedEpisode: valueFor('datedEpisode'),
    numberedEpisode: valueFor('numberedEpisode'),
    film: valueFor('film'),
    generic: valueFor('generic'),
  };
}

export function hasEveryKind<Value>(
  record: Record<FileKind, Value | null>
): record is Record<FileKind, Value> {
  return fileKinds.every(kind => record[kind] !== null);
}

export function classifyFile(parsed: ParsedName | null): FileKind {
  if (parsed === null || parsed.name === null) return 'generic';
  if (parsed.season !== null && parsed.episodes.length > 0) return 'tvEpisode';
  if (parsed.airDate !== null) return 'datedEpisode';
  if (parsed.episodes.length > 0) return 'numberedEpisode';
  if (parsed.year !== null && parsed.season === null && !parsed.nameFromFolder)
    return 'film';
  return 'generic';
}
