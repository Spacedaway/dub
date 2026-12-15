import {baseName} from '@/domain/files/base-name';
import type {ScannedFile} from '@/ipc/contracts';

export type FileLocation = Pick<ScannedFile, 'directory' | 'folderName'>;

export function parentDirectory(file: FileLocation): string | null {
  if (!file.directory.endsWith(file.folderName)) return null;
  const parent = file.directory
    .slice(0, file.directory.length - file.folderName.length)
    .replace(/(?<=.)[\\/]+$/, '');
  return parent === '' ? null : parent;
}

export function locationOf(path: string): FileLocation {
  const directory = path.replace(/[\\/][^\\/]*$/, '');
  return {directory, folderName: baseName(directory)};
}

export function joinPath(directory: string, names: Array<string>): string {
  const separator = directory.startsWith('/') ? '/' : '\\';
  return [directory.replace(/[\\/]+$/, ''), ...names].join(separator);
}

export function sameDirectory(left: string, right: string): boolean {
  return comparableDirectory(left) === comparableDirectory(right);
}

function comparableDirectory(directory: string): string {
  return directory
    .normalize('NFC')
    .toLowerCase()
    .replace(/(?<=.)[\\/]+$/, '');
}
