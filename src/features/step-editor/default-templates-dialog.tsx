import {
  builtInDefaultTemplates,
  parseDefaultTemplate,
  parseDefaultTemplates,
  templateSources,
} from '@/domain/suggestions/default-templates';
import {saveDefaultTemplates} from '@/store/default-templates';
import {useSession} from '@/store/session-store';
import {describeTemplateError} from '@/features/step-editor/template-error';
import {TemplatesDialog} from '@/features/step-editor/templates-dialog';

export function DefaultTemplatesDialog({onClose}: {onClose: () => void}) {
  return (
    <TemplatesDialog
      title="Default templates"
      description="While the Template step is empty, Dub names each file with the template for its kind."
      initialSources={templateSources(
        useSession.getState().steps.defaultTemplates
      )}
      builtInSources={templateSources(builtInDefaultTemplates)}
      sourceError={sourceError}
      parse={parseDefaultTemplates}
      onSave={templates => void saveDefaultTemplates(templates)}
      onClose={onClose}
    />
  );
}

function sourceError(source: string): string | null {
  const result = parseDefaultTemplate(source);
  switch (result.kind) {
    case 'parsed':
      return null;
    case 'blank':
      return "A default template can't be empty.";
    case 'invalid':
      return describeTemplateError(result.error);
  }
}
