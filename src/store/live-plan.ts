import {buildPreview, proposedRenames} from '@/domain/preview/build-preview';
import {compileSteps} from '@/domain/steps/compile-steps';
import {errorMessage} from '@/ipc/command-error';
import * as commands from '@/ipc/commands';
import type {Plan, ProposedRename} from '@/ipc/contracts';
import {activeFolderMoves} from '@/store/folder-moves';
import {useSession} from '@/store/session-store';

export const planningDelayMs = 150;

type SettledPlan =
  | {kind: 'planned'; plan: Plan}
  | {kind: 'failed'; message: string};

export type LivePlan =
  | {kind: 'nothingToPlan'}
  | {kind: 'planning'}
  | SettledPlan;

export type PlanResult = {key: string; plan: SettledPlan};

let latestRevision = 0;
let pendingRequest: ReturnType<typeof setTimeout> | undefined;

export function planKey(
  renames: Array<ProposedRename>,
  destination: string | null,
  diskGeneration: number
): string {
  return JSON.stringify([diskGeneration, destination, renames]);
}

export function livePlanFor(
  renames: Array<ProposedRename>,
  destination: string | null,
  diskGeneration: number,
  planResult: PlanResult | null
): LivePlan {
  if (renames.length === 0) return {kind: 'nothingToPlan'};
  return planResult?.key === planKey(renames, destination, diskGeneration)
    ? planResult.plan
    : {kind: 'planning'};
}

export function followPlanning(): () => void {
  return useSession.subscribe((state, previous) => {
    if (
      state.files === previous.files &&
      state.lookups.files === previous.lookups.files &&
      state.steps === previous.steps &&
      state.folderMoves === previous.folderMoves &&
      state.rowEdits === previous.rowEdits &&
      state.diskGeneration === previous.diskGeneration
    )
      return;
    clearTimeout(pendingRequest);
    pendingRequest = setTimeout(() => void requestPlan(), planningDelayMs);
  });
}

async function requestPlan(): Promise<void> {
  const revision = ++latestRevision;
  const {
    files,
    parsedNames,
    companions,
    lookups,
    steps,
    folderMoves,
    rowEdits,
    diskGeneration,
    planResult,
  } = useSession.getState();
  const moves = activeFolderMoves(folderMoves, steps.folderTemplates);
  const destination = moves?.destination ?? null;
  const renames = proposedRenames(
    buildPreview(
      files,
      parsedNames,
      companions,
      lookups.files,
      compileSteps(steps).pipeline,
      rowEdits,
      moves
    )
  );
  const key = planKey(renames, destination, diskGeneration);
  if (renames.length === 0 || planResult?.key === key) return;

  let plan: SettledPlan;
  try {
    plan = {
      kind: 'planned',
      plan: await commands.plan({revision, renames, destination}),
    };
  } catch (error) {
    plan = {kind: 'failed', message: errorMessage(error)};
  }
  if (revision === latestRevision) {
    useSession.getState().setPlanResult({key, plan});
  }
}
