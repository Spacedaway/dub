import {toast} from 'sonner';

import type {FolderMoves} from '@/domain/preview/build-preview';
import type {FolderTemplates} from '@/domain/suggestions/folder-templates';
import * as cache from '@/ipc/cache-db';
import {errorMessage} from '@/ipc/command-error';
import {pickDestination} from '@/ipc/dialogs';
import {useSession, type FolderMovesSetting} from '@/store/session-store';

const destinationSetting = 'folderDestination';

export function activeFolderMoves(
  setting: FolderMovesSetting,
  templates: FolderTemplates
): FolderMoves | null {
  return setting.enabled && setting.destination !== null
    ? {destination: setting.destination, templates}
    : null;
}

export async function loadDestination(): Promise<void> {
  try {
    const destination = await cache.readSetting(destinationSetting);
    if (
      destination !== null &&
      useSession.getState().folderMoves.destination === null
    )
      useSession.getState().setDestination(destination);
  } catch (error) {
    console.warn("Couldn't read the destination folder", error);
  }
}

export async function chooseDestination(): Promise<void> {
  const destination = await pickDestination(
    useSession.getState().folderMoves.destination
  );
  if (destination === null) return;
  useSession.getState().setDestination(destination);
  try {
    await cache.writeSetting(destinationSetting, destination);
  } catch (error) {
    toast.warning(
      `Couldn't save the destination, so it only lasts until Dub restarts: ${errorMessage(error)}`
    );
  }
}
