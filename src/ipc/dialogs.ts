import {open} from '@tauri-apps/plugin-dialog';

export async function pickFiles(): Promise<Array<string>> {
  return (
    (await open({multiple: true, directory: false, title: 'Add files'})) ?? []
  );
}

export async function pickFolders(): Promise<Array<string>> {
  return (
    (await open({multiple: true, directory: true, title: 'Add folders'})) ?? []
  );
}

export async function pickDestination(
  current: string | null
): Promise<string | null> {
  return open({
    directory: true,
    multiple: false,
    title: 'Move files into',
    defaultPath: current ?? undefined,
  });
}
