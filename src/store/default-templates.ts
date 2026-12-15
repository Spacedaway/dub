import {
  builtInDefaultTemplates,
  parseDefaultTemplates,
  type DefaultTemplates,
} from '@/domain/suggestions/default-templates';
import {useSession} from '@/store/session-store';
import {
  loadTemplateSetting,
  persistTemplateSetting,
  type TemplateSetting,
} from '@/store/template-settings';

const defaultTemplatesSetting: TemplateSetting<DefaultTemplates> = {
  key: 'defaultTemplates',
  description: 'default templates',
  builtIns: builtInDefaultTemplates,
  parse: parseDefaultTemplates,
  current() {
    return useSession.getState().steps.defaultTemplates;
  },
  apply(templates) {
    useSession.getState().setDefaultTemplates(templates);
  },
};

export function loadDefaultTemplates(): Promise<void> {
  return loadTemplateSetting(defaultTemplatesSetting);
}

export async function saveDefaultTemplates(
  templates: DefaultTemplates
): Promise<void> {
  useSession.getState().setDefaultTemplates(templates);
  await persistDefaultTemplates(templates);
}

export function persistDefaultTemplates(
  templates: DefaultTemplates
): Promise<void> {
  return persistTemplateSetting(defaultTemplatesSetting, templates);
}
