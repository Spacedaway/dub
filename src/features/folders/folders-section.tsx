import {useState} from 'react';
import {FolderInputIcon, FolderTreeIcon} from 'lucide-react';

import {baseName} from '@/domain/files/base-name';
import {chooseDestination} from '@/store/folder-moves';
import {useSession} from '@/store/session-store';
import {Button} from '@/ui/button';
import {Switch} from '@/ui/switch';
import {FolderTemplatesDialog} from '@/features/folders/folder-templates-dialog';
import {SectionHeading} from '@/features/sidebar/section-heading';

export function FoldersSection() {
  const {enabled, destination} = useSession(state => state.folderMoves);
  const isBusy = useSession(state => state.activity.kind !== 'idle');
  const [isEditingTemplates, setIsEditingTemplates] = useState(false);

  return (
    <section className="flex flex-col gap-2 px-4 pb-5">
      <div className="flex items-center justify-between">
        <SectionHeading>Folders</SectionHeading>
        <Switch
          size="sm"
          checked={enabled}
          disabled={isBusy}
          onCheckedChange={checked =>
            useSession.getState().setFolderMovesEnabled(checked)
          }
          aria-label="Move files into folders"
          title="Move files into folders"
        />
      </div>
      {enabled ? (
        <>
          <p
            className="truncate text-body text-sidebar-foreground"
            title={destination ?? undefined}>
            {destination === null
              ? 'Choose where to move files to.'
              : `Into ${baseName(destination) || destination}`}
          </p>
          <div className="flex gap-1.5">
            <Button
              variant="outline"
              size="sm"
              disabled={isBusy}
              onClick={() => void chooseDestination()}>
              <FolderInputIcon />
              {destination === null ? 'Destination…' : 'Change…'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsEditingTemplates(true)}>
              <FolderTreeIcon /> Folder templates…
            </Button>
          </div>
        </>
      ) : (
        <p className="text-body text-muted-foreground">
          Files stay in their folders.
        </p>
      )}
      {isEditingTemplates && (
        <FolderTemplatesDialog onClose={() => setIsEditingTemplates(false)} />
      )}
    </section>
  );
}
