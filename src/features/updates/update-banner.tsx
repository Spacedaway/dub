import {useState} from 'react';
import {CircleArrowUpIcon, XIcon} from 'lucide-react';

import type {Update} from '@/ipc/updates';
import {useSession, type UpdateStatus} from '@/store/session-store';
import {downloadUpdate, restartToUpdate} from '@/store/updates';
import {Button} from '@/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/ui/dialog';
import {LabelledProgress} from '@/shared/components/labelled-progress';
import {ReleaseNotes} from '@/features/updates/release-notes';

export function UpdateBanner() {
  const status = useSession(state => state.update);
  const isBusy = useSession(state => state.activity.kind !== 'idle');
  const [isDismissed, setIsDismissed] = useState(false);
  const [isNotesOpen, setIsNotesOpen] = useState(false);
  if (status.kind === 'none' || isDismissed) return null;

  const {update} = status;
  return (
    <section
      aria-label="Update"
      className="flex shrink-0 items-center gap-3 border-b bg-muted/50 px-4 py-2">
      <CircleArrowUpIcon className="size-4 shrink-0 text-primary" />
      <div className="flex min-w-0 flex-1 flex-col">
        {status.kind === 'downloading' ? (
          <LabelledProgress
            label={`Downloading Dub ${update.version}`}
            completed={status.receivedBytes}
            total={status.totalBytes}
            detail={downloadedAmount(status.receivedBytes, status.totalBytes)}
          />
        ) : (
          <>
            <p className="text-body">{headline(status, update)}</p>
            <p className="text-xs text-muted-foreground">
              {explanation(status, isBusy)}
            </p>
          </>
        )}
      </div>
      {update.body !== undefined && update.body.trim() !== '' && (
        <Button variant="ghost" size="xs" onClick={() => setIsNotesOpen(true)}>
          What's new
        </Button>
      )}
      {status.kind === 'available' && (
        <>
          <Button size="xs" onClick={() => void downloadUpdate()}>
            Update
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Dismiss"
            onClick={() => setIsDismissed(true)}>
            <XIcon />
          </Button>
        </>
      )}
      {status.kind === 'downloaded' && (
        <Button
          size="xs"
          disabled={isBusy}
          onClick={() => void restartToUpdate()}>
          Restart
        </Button>
      )}
      {isNotesOpen && (
        <ReleaseNotesDialog
          update={update}
          onClose={() => setIsNotesOpen(false)}
        />
      )}
    </section>
  );
}

function headline(status: UpdateStatus, update: Update): string {
  return status.kind === 'downloaded'
    ? `Dub ${update.version} is ready to install.`
    : `Dub ${update.version} is available.`;
}

function explanation(status: UpdateStatus, isBusy: boolean): string {
  if (status.kind !== 'downloaded')
    return 'Update downloads it in the background. Dub restarts only when you choose.';
  if (isBusy) return 'Restart once the current task finishes.';
  return 'Restarting clears the file list and any steps not saved as a preset.';
}

function downloadedAmount(
  receivedBytes: number,
  totalBytes: number | null
): string {
  return totalBytes === null
    ? `${megabytes(receivedBytes)} MB`
    : `${megabytes(receivedBytes)} of ${megabytes(totalBytes)} MB`;
}

function megabytes(bytes: number): string {
  return (bytes / 1_000_000).toFixed(1);
}

function ReleaseNotesDialog({
  update,
  onClose,
}: {
  update: Update;
  onClose: () => void;
}) {
  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open) onClose();
      }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>What's new in Dub {update.version}</DialogTitle>
          <DialogDescription>
            You have Dub {update.currentVersion}.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-y-auto">
          <ReleaseNotes markdown={update.body ?? ''} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
