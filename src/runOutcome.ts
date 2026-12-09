import { existsSync, readFileSync } from "fs";
import { isExitPromptError } from "./isInteractive.js";
import { SagaStage } from "./types/types.js";

/** R11 exit codes: 0 success, 1 stopped before any P6 change, 2 failures but nothing left part-way, 3 P6 partly changed. */
export type ExitCode = 0 | 1 | 2 | 3;

/** What each exit code means (R11), for messages; the code itself is decided only by exitCodeFor. */
export const EXIT_CODE_MEANINGS: Record<ExitCode, string> = {
  0: "success: every project processed",
  1: "stopped before any P6 change",
  2: "finished, but one or more projects or baselines failed before any P6 change was made to them",
  3: "at least one project is left part-way transformed: P6 is partly changed, so run again to resume"
};

export type FailedProject = {
  projectId: string;
  projectName: string;
  isBaseline: boolean;
  /** for a baseline, the project it belongs to (unknown for a baseline resumed from curves.json) */
  baselineOf?: { projectId: string; projectName: string };
  /** last curves.json stage the project reached, if any */
  stage?: SagaStage;
  error: string;
};

/** Everything the exit code is decided from (KTD1). main fills it in; the exit layer in index.ts reads it. */
export type RunOutcome = {
  isDryRun: boolean;
  /** problems found before any P6 change that stop a real run */
  startupProblems: string[];
  failedProjects: FailedProject[];
  /** a person (or the lack of one) stopped the run at a prompt, e.g. Abort */
  stoppedByPrompt: boolean;
  /** a real run got past the startup checks and the Resume/Abort step and started transforming projects */
  reachedTransformation: boolean;
  /** an error that ended the run early */
  fatalError?: string;
};

export function createRunOutcome(isDryRun = false): RunOutcome {
  return {
    isDryRun,
    startupProblems: [],
    failedProjects: [],
    stoppedByPrompt: false,
    reachedTransformation: false
  };
}

/** Only a real run that reached transformation is judged by what is left in curves.json. */
export function needsUnfinishedCheck(outcome: RunOutcome): boolean {
  return (
    !outcome.isDryRun &&
    outcome.startupProblems.length === 0 &&
    !outcome.stoppedByPrompt &&
    outcome.reachedTransformation
  );
}

/**
 * Maps a run outcome to its exit code (KTD1). Stops and dry-run are decided first;
 * only then is the number of unfinished curves.json entries considered.
 */
export function exitCodeFor(outcome: RunOutcome, unfinishedEntries: number): ExitCode {
  if (outcome.startupProblems.length > 0 || outcome.stoppedByPrompt) return 1;

  if (outcome.isDryRun) {
    if (outcome.fatalError !== undefined) return 1;
    return outcome.failedProjects.length > 0 ? 2 : 0;
  }

  if (!outcome.reachedTransformation) {
    // nothing in P6 was touched by this run
    return outcome.fatalError !== undefined ? 1 : 0;
  }

  if (unfinishedEntries > 0) return 3;
  if (outcome.failedProjects.length > 0 || outcome.fatalError !== undefined) return 2;
  return 0;
}

/**
 * Counts projects left in curves.json. If the file exists but can't be read, P6 may still be
 * partly changed, so it is counted as one unfinished entry rather than reported as clean.
 */
export function countUnfinishedEntries(curvesPath: string): number {
  if (!existsSync(curvesPath)) return 0;
  try {
    const data = JSON.parse(readFileSync(curvesPath, "utf8"));
    return Array.isArray(data?.projects) ? data.projects.length : 0;
  } catch {
    return 1;
  }
}

type ExitLogger = {
  error: (entry: { label: string; message: string }) => unknown;
  info: (entry: { label: string; message: string }) => unknown;
  on: (event: "finish", listener: () => void) => unknown;
  end: () => unknown;
};

function describeError(error: unknown): string {
  return error instanceof Error ? `${error}\n${error.stack ?? ""}` : `${JSON.stringify(error) ?? error}`;
}

/**
 * The single process-exit layer (KTD2). Runs `run`, routes thrown errors, unhandled rejections and
 * uncaught exceptions through the same mapping, sets process.exitCode, then ends the logger and
 * waits for it to finish. It never calls process.exit, so the process ends when its work drains.
 */
export async function runWithExitLayer(
  run: () => Promise<unknown>,
  outcome: RunOutcome,
  logger: ExitLogger,
  curvesPath: string
): Promise<ExitCode> {
  let loggerEnded = false;

  const applyExitCode = (): ExitCode => {
    const unfinished = needsUnfinishedCheck(outcome) ? countUnfinishedEntries(curvesPath) : 0;
    const code = exitCodeFor(outcome, unfinished);
    process.exitCode = code;
    return code;
  };

  const onFatal = (error: unknown) => {
    const message = `run ended by an unexpected error: ${describeError(error)}`;
    if (loggerEnded) console.error(message);
    else logger.error({ label: "exit", message });
    outcome.fatalError ??= `${error}`;
    // set the code now in case the run never settles after this error
    applyExitCode();
  };
  process.on("unhandledRejection", onFatal);
  process.on("uncaughtException", onFatal);

  try {
    await run();
  } catch (error) {
    if (isExitPromptError(error)) {
      // Ctrl+C at a prompt: the person chose to stop, like Abort (R11 exit 1)
      logger.info({ label: "exit", message: "stopped at a prompt (Ctrl+C) — no changes made" });
      outcome.stoppedByPrompt = true;
    } else {
      logger.error({ label: "exit", message: `run ended with an error: ${describeError(error)}` });
      outcome.fatalError ??= `${error}`;
    }
  }

  const code = applyExitCode();
  logger.info({ label: "exit", message: `exit code ${code}` });
  await new Promise<void>((resolve) => {
    logger.on("finish", () => resolve());
    logger.end();
  });
  loggerEnded = true;
  return code;
}
