import {toast} from 'sonner';

import type {FileKind} from '@/domain/suggestions/classify-file';
import {
  readTemplateSources,
  sameSources,
  templateSources,
  type TemplateSources,
} from '@/domain/suggestions/default-templates';
import * as cache from '@/ipc/cache-db';
import {errorMessage} from '@/ipc/command-error';

export type TemplateSetting<
  Templates extends Record<FileKind, {source: string}>,
> = {
  key: string;
  description: string;
  builtIns: Templates;
  parse: (sources: TemplateSources) => Templates | null;
  current: () => Templates;
  apply: (templates: Templates) => void;
};

const persisting = new Map<string, Promise<void>>();

export async function loadTemplateSetting<
  Templates extends Record<FileKind, {source: string}>,
>(setting: TemplateSetting<Templates>): Promise<void> {
  const before = setting.current();
  let stored: Templates | null = null;
  try {
    const value = await cache.readSetting(setting.key);
    if (value === null) return;
    const sources = readTemplateSources(JSON.parse(value));
    stored = sources === null ? null : setting.parse(sources);
    if (stored === null)
      console.warn(`Ignored unreadable ${setting.description}`, value);
  } catch (error) {
    console.warn(`Couldn't read the ${setting.description}`, error);
  }
  if (stored !== null && setting.current() === before) setting.apply(stored);
}

export async function persistTemplateSetting<
  Templates extends Record<FileKind, {source: string}>,
>(setting: TemplateSetting<Templates>, templates: Templates): Promise<void> {
  const next = (persisting.get(setting.key) ?? Promise.resolve()).then(() =>
    writeTemplateSetting(setting, templates)
  );
  persisting.set(setting.key, next);
  await next;
}

async function writeTemplateSetting<
  Templates extends Record<FileKind, {source: string}>,
>(setting: TemplateSetting<Templates>, templates: Templates): Promise<void> {
  const sources = templateSources(templates);
  try {
    if (sameSources(sources, templateSources(setting.builtIns)))
      await cache.deleteSetting(setting.key);
    else await cache.writeSetting(setting.key, JSON.stringify(sources));
  } catch (error) {
    toast.warning(
      `Couldn't save the ${setting.description}, so they only last until Dub restarts: ${errorMessage(error)}`
    );
  }
}
