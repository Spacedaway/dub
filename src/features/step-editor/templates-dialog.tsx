import {useId, useState} from 'react';

import type {FileKind} from '@/domain/suggestions/classify-file';
import type {TemplateSources} from '@/domain/suggestions/default-templates';
import {Button} from '@/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/ui/dialog';
import {StepInput} from '@/features/step-editor/field-controls';

const fields: Array<{kind: FileKind; label: string; example: string | null}> = [
  {kind: 'tvEpisode', label: 'TV episodes', example: 'Show.Name.S01E02.mkv'},
  {
    kind: 'datedEpisode',
    label: 'Dated episodes',
    example: 'Show.Name.2026.11.05.mkv',
  },
  {
    kind: 'numberedEpisode',
    label: 'Numbered episodes',
    example: '[Group] Show Name - 012.mkv',
  },
  {kind: 'film', label: 'Films', example: 'Film.Name.2019.1080p.mkv'},
  {kind: 'generic', label: 'Other files', example: null},
];

export function TemplatesDialog<Templates>({
  title,
  description,
  initialSources,
  builtInSources,
  sourceError,
  parse,
  onSave,
  onClose,
}: {
  title: string;
  description: string;
  initialSources: TemplateSources;
  builtInSources: TemplateSources;
  sourceError: (source: string) => string | null;
  parse: (sources: TemplateSources) => Templates | null;
  onSave: (templates: Templates) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initialSources);
  const formId = useId();
  const templates = parse(draft);

  function save() {
    if (templates === null) return;
    onSave(templates);
    onClose();
  }

  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open) onClose();
      }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          id={formId}
          onSubmit={event => {
            event.preventDefault();
            save();
          }}
          className="flex flex-col gap-3">
          {fields.map(field => (
            <TemplateSourceField
              key={field.kind}
              label={field.label}
              example={field.example}
              source={draft[field.kind]}
              error={sourceError(draft[field.kind])}
              onChange={source => setDraft({...draft, [field.kind]: source})}
            />
          ))}
        </form>
        <DialogFooter>
          <Button
            variant="ghost"
            className="sm:mr-auto"
            onClick={() => setDraft(builtInSources)}>
            Reset to built-in
          </Button>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={templates === null}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TemplateSourceField({
  label,
  example,
  source,
  error,
  onChange,
}: {
  label: string;
  example: string | null;
  source: string;
  error: string | null;
  onChange: (source: string) => void;
}) {
  const inputId = useId();
  const exampleId = useId();
  const errorId = useId();
  const describedBy = [
    example === null ? null : exampleId,
    error === null ? null : errorId,
  ].filter(id => id !== null);

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline gap-2">
        <label htmlFor={inputId} className="text-sm">
          {label}
        </label>
        {example !== null && (
          <span
            id={exampleId}
            className="font-mono text-caption text-muted-foreground">
            {example}
          </span>
        )}
      </div>
      <StepInput
        id={inputId}
        value={source}
        onChange={event => onChange(event.target.value)}
        aria-invalid={error !== null}
        aria-describedby={
          describedBy.length === 0 ? undefined : describedBy.join(' ')
        }
      />
      {error !== null && (
        <p id={errorId} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
