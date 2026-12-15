import {parentDirectory} from '@/domain/files/parent-directory';
import {isVideoExtension} from '@/domain/parsing/parse-file-name';
import type {ScannedFile} from '@/ipc/contracts';

const subtitleFolderNames = /^(?:subs?|subtitles?)$/i;

export function findCompanions(
  files: Array<ScannedFile>
): ReadonlyMap<string, string> {
  return pairCompanions(
    files.filter(isVideo),
    files.filter(file => !isVideo(file))
  );
}

export function companionsOf(
  videos: Array<ScannedFile>,
  folderFiles: Array<ScannedFile>
): Array<ScannedFile> {
  const pairs = findCompanions(folderFiles);
  const videoPaths = new Set(videos.map(video => video.path));
  return folderFiles.filter(file => videoPaths.has(pairs.get(file.path) ?? ''));
}

export function orderCompanionsAfterVideos(
  files: Array<ScannedFile>,
  companions: ReadonlyMap<string, string>
): Array<ScannedFile> {
  const byVideo = companionsByVideo(files, companions);
  return files.flatMap(file =>
    companions.has(file.path) ? [] : [file, ...(byVideo.get(file.path) ?? [])]
  );
}

export function companionsByVideo(
  files: Array<ScannedFile>,
  companions: ReadonlyMap<string, string>
): ReadonlyMap<string, Array<ScannedFile>> {
  const byVideo = new Map<string, Array<ScannedFile>>();
  for (const file of files) {
    const video = companions.get(file.path);
    if (video === undefined) continue;
    const videoCompanions = byVideo.get(video);
    if (videoCompanions === undefined) byVideo.set(video, [file]);
    else videoCompanions.push(file);
  }
  return byVideo;
}

function pairCompanions(
  videos: Array<ScannedFile>,
  candidates: Array<ScannedFile>
): Map<string, string> {
  const videosByStem = new Map<string, string>();
  for (const video of videos) {
    const key = stemKey(video.directory, video.stem);
    if (!videosByStem.has(key)) videosByStem.set(key, video.path);
  }

  const videosByFolder = new Map<string, Array<string>>();
  for (const video of videos) {
    const folderVideos = videosByFolder.get(video.directory);
    if (folderVideos === undefined)
      videosByFolder.set(video.directory, [video.path]);
    else folderVideos.push(video.path);
  }

  const pairs = new Map<string, string>();
  for (const candidate of candidates) {
    const videoFolder = subtitleFolderParent(candidate);
    const video =
      longestMatchingVideo(candidate, candidate.directory, videosByStem) ??
      (videoFolder === null
        ? undefined
        : (longestMatchingVideo(candidate, videoFolder, videosByStem) ??
          onlyVideo(videosByFolder.get(videoFolder))));
    if (video !== undefined) pairs.set(candidate.path, video);
  }
  return pairs;
}

function longestMatchingVideo(
  candidate: ScannedFile,
  directory: string,
  videosByStem: ReadonlyMap<string, string>
): string | undefined {
  const name = candidate.name.normalize('NFC');
  for (let end = name.length - 1; end > 0; end -= 1) {
    if (name[end] !== '.' && name[end] !== '-') continue;
    const video = videosByStem.get(stemKey(directory, name.slice(0, end)));
    if (video !== undefined) return video;
  }
  return undefined;
}

function onlyVideo(paths: Array<string> | undefined): string | undefined {
  return paths?.length === 1 ? paths[0] : undefined;
}

function subtitleFolderParent(file: ScannedFile): string | null {
  return subtitleFolderNames.test(file.folderName)
    ? parentDirectory(file)
    : null;
}

export function companionSuffix(
  companionName: string,
  videoStem: string
): string {
  const name = companionName.normalize('NFC');
  const stem = videoStem.normalize('NFC');
  const next = name.charAt(stem.length);
  const followsStem =
    name.slice(0, stem.length).toLowerCase() === stem.toLowerCase() &&
    (next === '.' || next === '-');
  return followsStem ? name.slice(stem.length) : `.${name}`;
}

function stemKey(directory: string, stem: string): string {
  return `${directory}\0${stem.normalize('NFC').toLowerCase()}`;
}

function isVideo(file: ScannedFile): boolean {
  return isVideoExtension(file.extension);
}
