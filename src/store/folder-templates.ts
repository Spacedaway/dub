import {
  builtInFolderTemplates,
  parseFolderTemplates,
  type FolderTemplates,
} from '@/domain/suggestions/folder-templates';
import {useSession} from '@/store/session-store';
import {
  loadTemplateSetting,
  persistTemplateSetting,
  type TemplateSetting,
} from '@/store/template-settings';

const folderTemplatesSetting: TemplateSetting<FolderTemplates> = {
  key: 'folderTemplates',
  description: 'folder templates',
  builtIns: builtInFolderTemplates,
  parse: parseFolderTemplates,
  current() {
    return useSession.getState().steps.folderTemplates;
  },
  apply(templates) {
    useSession.getState().setFolderTemplates(templates);
  },
};

export function loadFolderTemplates(): Promise<void> {
  return loadTemplateSetting(folderTemplatesSetting);
}

export async function saveFolderTemplates(
  templates: FolderTemplates
): Promise<void> {
  useSession.getState().setFolderTemplates(templates);
  await persistFolderTemplates(templates);
}

export function persistFolderTemplates(
  templates: FolderTemplates
): Promise<void> {
  return persistTemplateSetting(folderTemplatesSetting, templates);
}
