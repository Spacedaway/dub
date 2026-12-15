import {relaunch} from '@tauri-apps/plugin-process';
import {check, type Update} from '@tauri-apps/plugin-updater';

export type {Update};

export async function findUpdate(): Promise<Update | null> {
  return check({timeout: 30_000});
}

export async function installAndRestart(update: Update): Promise<void> {
  await update.install();
  await relaunch();
}
