import {Progress, ProgressLabel, ProgressValue} from '@/ui/progress';

export function LabelledProgress({
  label,
  completed,
  total,
  detail = `${completed} of ${total}`,
}: {
  label: string;
  completed: number;
  total: number | null;
  detail?: string;
}) {
  const isMeasurable = total !== null && total > 0;
  return (
    <Progress
      value={isMeasurable ? completed : null}
      max={isMeasurable ? total : undefined}
      className="gap-1">
      <ProgressLabel className="text-xs font-normal text-muted-foreground">
        {label}…
      </ProgressLabel>
      <ProgressValue className="text-xs">{() => detail}</ProgressValue>
    </Progress>
  );
}
