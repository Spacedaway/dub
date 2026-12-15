import type {ScannedFile} from '@/ipc/contracts';

export function parentDirectory(file: ScannedFile): string | null {
  if (!file.directory.endsWith(file.folderName)) return null;
  const parent = file.directory
    .slice(0, file.directory.length - file.folderName.length)
    .replace(/(?<=.)[\\/]+$/, '');
  return parent === '' ? null : parent;
}
