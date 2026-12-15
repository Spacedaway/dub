import {templateSources} from '@/domain/suggestions/default-templates';
import {
  builtInFolderTemplates,
  parseFolderTemplate,
  parseFolderTemplates,
} from '@/domain/suggestions/folder-templates';
import {saveFolderTemplates} from '@/store/folder-templates';
import {useSession} from '@/store/session-store';
import {describeTemplateError} from '@/features/step-editor/template-error';
import {TemplatesDialog} from '@/features/step-editor/templates-dialog';

export function FolderTemplatesDialog({onClose}: {onClose: () => void}) {
  return (
    <TemplatesDialog
      title="Folder templates"
      description="Each file moves into the folders its template makes, inside the destination. Put / between folders. Leave a template empty to keep those files where they are."
      initialSources={templateSources(
        useSession.getState().steps.folderTemplates
      )}
      builtInSources={templateSources(builtInFolderTemplates)}
      sourceError={sourceError}
      parse={parseFolderTemplates}
      onSave={templates => void saveFolderTemplates(templates)}
      onClose={onClose}
    />
  );
}

function sourceError(source: string): string | null {
  const result = parseFolderTemplate(source);
  return result.kind === 'invalid' ? describeTemplateError(result.error) : null;
}
