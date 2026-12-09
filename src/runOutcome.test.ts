import { jest } from "@jest/globals";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { AppError } from "./AppError.js";
import { createRunOutcome, exitCodeFor, runWithExitLayer } from "./runOutcome.js";

const failed = { projectId: "PROJ-1", projectName: "Project 1", isBaseline: false, error: "read failed" };

function realRunReachedTransformation() {
  const outcome = createRunOutcome(false);
  outcome.reachedTransformation = true;
  return outcome;
}

describe("exitCodeFor", () => {
  test("no failures and no unfinished entries map to 0", () => {
    expect(exitCodeFor(realRunReachedTransformation(), 0)).toBe(0);
  });

  test("one failed project and no unfinished entries map to 2", () => {
    const outcome = realRunReachedTransformation();
    outcome.failedProjects.push(failed);
    expect(exitCodeFor(outcome, 0)).toBe(2);
  });

  test("any unfinished entry maps to 3, even with an empty failure list (as after a crash)", () => {
    const outcome = realRunReachedTransformation();
    outcome.fatalError = "AppError: crashed";
    expect(exitCodeFor(outcome, 1)).toBe(3);
    expect(exitCodeFor(realRunReachedTransformation(), 1)).toBe(3);
  });

  test("a crash after transformation started with no unfinished entries is non-zero", () => {
    const outcome = realRunReachedTransformation();
    outcome.fatalError = "AppError: crashed";
    expect(exitCodeFor(outcome, 0)).toBe(2);
  });

  test("a startup-problem outcome maps to 1", () => {
    const outcome = createRunOutcome(false);
    outcome.startupProblems.push("Temp Actuals UDF type not found");
    expect(exitCodeFor(outcome, 0)).toBe(1);
  });

  test("a stopped-by-prompt outcome maps to 1", () => {
    const outcome = createRunOutcome(false);
    outcome.stoppedByPrompt = true;
    expect(exitCodeFor(outcome, 0)).toBe(1);
  });

  test("a stopped-by-prompt outcome with unfinished entries still maps to 1, not 3", () => {
    const outcome = createRunOutcome(false);
    outcome.stoppedByPrompt = true;
    expect(exitCodeFor(outcome, 2)).toBe(1);
  });

  test("a dry-run outcome that hits a thrown error while unfinished entries exist maps to 1", () => {
    const outcome = createRunOutcome(true);
    outcome.fatalError = "AppError: P6 unreachable";
    expect(exitCodeFor(outcome, 2)).toBe(1);
  });

  test("a clean dry-run maps to 0 and a dry-run with a failed plan maps to 2, ignoring unfinished entries", () => {
    expect(exitCodeFor(createRunOutcome(true), 2)).toBe(0);
    const outcome = createRunOutcome(true);
    outcome.failedProjects.push(failed);
    expect(exitCodeFor(outcome, 2)).toBe(2);
  });

  test("a real run that errors before reaching transformation maps to 1", () => {
    const outcome = createRunOutcome(false);
    outcome.fatalError = "AppError: login failed";
    expect(exitCodeFor(outcome, 1)).toBe(1);
  });
});

describe("runWithExitLayer", () => {
  function fakeLogger() {
    const listeners: Record<string, () => void> = {};
    return {
      error: jest.fn(),
      info: jest.fn(),
      on: (event: string, cb: () => void) => {
        listeners[event] = cb;
      },
      end: () => listeners.finish?.()
    };
  }

  const savedExitCode = process.exitCode;
  afterEach(() => {
    process.exitCode = savedExitCode;
  });

  test("a thrown error from main is logged and produces a non-zero exit code instead of an unhandled rejection", async () => {
    const logger = fakeLogger();
    const outcome = createRunOutcome(false);
    const dir = mkdtempSync(join(tmpdir(), "rtu-"));

    const code = await runWithExitLayer(
      async () => {
        throw new AppError("main", "boom");
      },
      outcome,
      logger,
      join(dir, "curves.json")
    );

    expect(code).toBe(1);
    expect(process.exitCode).toBe(1);
    expect(JSON.stringify(logger.error.mock.calls)).toContain("boom");
  });

  test("a crash after transformation started, with an unfinished curves.json entry, exits 3 (R14)", async () => {
    const logger = fakeLogger();
    const outcome = createRunOutcome(false);
    const dir = mkdtempSync(join(tmpdir(), "rtu-"));
    const curvesPath = join(dir, "curves.json");
    writeFileSync(curvesPath, JSON.stringify({ projects: [{ ProjectId: 1, Stage: "TEMP_UDFS_CREATED" }] }));

    const code = await runWithExitLayer(
      async () => {
        outcome.reachedTransformation = true;
        throw new Error("crash mid-project");
      },
      outcome,
      logger,
      curvesPath
    );

    expect(code).toBe(3);
    expect(process.exitCode).toBe(3);
  });

  test("a run that finishes cleanly exits 0", async () => {
    const logger = fakeLogger();
    const outcome = createRunOutcome(false);
    const dir = mkdtempSync(join(tmpdir(), "rtu-"));

    const code = await runWithExitLayer(
      async () => {
        outcome.reachedTransformation = true;
      },
      outcome,
      logger,
      join(dir, "curves.json")
    );

    expect(code).toBe(0);
    expect(process.exitCode).toBe(0);
  });

  test("Ctrl+C at any prompt (inquirer's ExitPromptError) is a stop at a prompt: exit 1, not reported as a crash", async () => {
    const logger = fakeLogger();
    const outcome = createRunOutcome(false);
    const dir = mkdtempSync(join(tmpdir(), "rtu-"));

    const code = await runWithExitLayer(
      async () => {
        throw Object.assign(new Error("User force closed the prompt with SIGINT"), { name: "ExitPromptError" });
      },
      outcome,
      logger,
      join(dir, "curves.json")
    );

    expect(code).toBe(1);
    expect(process.exitCode).toBe(1);
    expect(outcome.stoppedByPrompt).toBe(true);
    expect(outcome.fatalError).toBeUndefined();
    expect(logger.error).not.toHaveBeenCalled();
  });

  const proc: any = process;
  test("removes its process listeners once the run has settled, also after a thrown error", async () => {
    const events = ["unhandledRejection", "uncaughtException"] as const;
    const before = events.map((event) => proc.listenerCount(event));
    const dir = mkdtempSync(join(tmpdir(), "rtu-"));
    let during: number[] = [];

    await runWithExitLayer(
      async () => {
        during = events.map((event) => proc.listenerCount(event));
        throw new Error("boom");
      },
      createRunOutcome(false),
      fakeLogger(),
      join(dir, "curves.json")
    );

    expect(during).toEqual(before.map((n) => n + 1));
    expect(events.map((event) => proc.listenerCount(event))).toEqual(before);
  });

  describe.each(["unhandledRejection", "uncaughtException"] as const)("%s handler", (event) => {
    test("is registered by the exit layer, records a fatal error, logs it and sets a non-zero exit code", async () => {
      const logger = fakeLogger();
      const outcome = createRunOutcome(false);
      const dir = mkdtempSync(join(tmpdir(), "rtu-"));
      const before = proc.listeners(event);
      // jest registers its own handlers for these events; keep them out of the way while we emit
      before.forEach((listener) => proc.removeListener(event, listener as any));
      let added: Function[] = [];
      let afterRun: Function[] = [];
      try {
        await runWithExitLayer(
          async () => {
            added = proc.listeners(event);
            if (event === "unhandledRejection") proc.emit(event, new Error("x"), Promise.resolve());
            else proc.emit(event, new Error("y"), "uncaughtException");
          },
          outcome,
          logger,
          join(dir, "curves.json")
        );
        afterRun = proc.listeners(event);
      } finally {
        before.forEach((listener) => proc.on(event, listener as any));
      }

      // active while the run is in progress, removed once it has settled
      expect(added).toHaveLength(1);
      expect(afterRun).toEqual([]);
      expect(outcome.fatalError).toBe(event === "unhandledRejection" ? "Error: x" : "Error: y");
      expect(logger.error).toHaveBeenCalled();
      expect(JSON.stringify(logger.error.mock.calls)).toContain(event === "unhandledRejection" ? "x" : "y");
      expect(process.exitCode).toBeGreaterThan(0);
      expect(proc.listeners(event)).toEqual(before);
    });
  });
});
