import {toast} from 'sonner';

import {errorMessage} from '@/ipc/command-error';
import * as updates from '@/ipc/updates';
import {useSession} from '@/store/session-store';

export async function checkForUpdate(): Promise<void> {
  // `tauri dev` runs a bare binary, so an update would have nothing to replace.
  if (import.meta.env.DEV) return;
  try {
    const update = await updates.findUpdate();
    if (update !== null)
      useSession.getState().setUpdate({kind: 'available', update});
  } catch (error) {
    console.warn(`Couldn't check for updates: ${errorMessage(error)}`);
  }
}

export async function downloadUpdate(): Promise<void> {
  const {update: status, setUpdate} = useSession.getState();
  if (status.kind !== 'available') return;

  const {update} = status;
  let receivedBytes = 0;
  let totalBytes: number | null = null;
  setUpdate({kind: 'downloading', update, receivedBytes, totalBytes});
  try {
    await update.download(event => {
      if (event.event === 'Started')
        totalBytes = event.data.contentLength ?? null;
      else if (event.event === 'Progress')
        receivedBytes += event.data.chunkLength;
      setUpdate({kind: 'downloading', update, receivedBytes, totalBytes});
    });
    setUpdate({kind: 'downloaded', update});
  } catch (error) {
    setUpdate({kind: 'available', update});
    toast.error(`Couldn't download the update: ${errorMessage(error)}`);
  }
}

export async function restartToUpdate(): Promise<void> {
  const {update: status, activity, setActivity} = useSession.getState();
  if (status.kind !== 'downloaded' || activity.kind !== 'idle') return;

  setActivity({kind: 'installingUpdate'});
  try {
    await updates.installAndRestart(status.update);
  } catch (error) {
    setActivity({kind: 'idle'});
    toast.error(`Couldn't install the update: ${errorMessage(error)}`);
  }
}
