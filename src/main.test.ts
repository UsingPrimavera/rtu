import { jest } from "@jest/globals";
import { readFileSync } from "fs";
import inquirer from "inquirer";
import { AppError } from "./AppError.js";
import { createLogger } from "./createLogger.js";
import { compareResourceCount, main } from "./main.js";
import { exitCodeFor } from "./runOutcome.js";
import { getSettings } from "./Settings.js";

jest.setTimeout(60000);

jest.mock("inquirer");

// Jest runs without a console, so tests that expect the prompt arrange a person being present.
const savedTTY = { stdin: process.stdin.isTTY, stdout: process.stdout.isTTY };
function setPersonPresent(present: boolean) {
  process.stdin.isTTY = present as true;
  process.stdout.isTTY = present as true;
}
afterEach(() => {
  process.stdin.isTTY = savedTTY.stdin;
  process.stdout.isTTY = savedTTY.stdout;
});

test("index test", async () => {
  // process.argv[2] = "P:/P/resource-transformation-utility-sourcecode/sourcecode"
  const settings = getSettings(`${process.cwd()}/settings.yaml`);
  const logger = createLogger(settings);
  await expect(main(logger, settings)).resolves.not.toThrow();
});

test("no resources assigned with UDF", async () => {
  const settings = getSettings(`${process.cwd()}/tests/settings-test-res.yaml`);
  const logger = createLogger(settings);
  await expect(main(logger, settings)).rejects.toThrow(AppError);
});

test("different number of original and new resources", async () => {
  expect(() => compareResourceCount([{}], [])).toThrow(
    new AppError("main", "0 original resources returned, but 1 new resources returned")
  );
  expect(() => compareResourceCount([], [{ ForeignObjectId: 1, UDFTypeObjectId: 1 }])).toThrow(
    new AppError("main", "1 original resources returned, but 0 new resources returned")
  );
});

test("abort (R17): main returns an outcome that exits 1 and makes no P6 calls or curves.json changes", async () => {
  setPersonPresent(true);
  // @ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ choice: "abort" });

  const savedArgv = process.argv[2];
  process.argv[2] = `${process.cwd()}/tests/fixtures/abort-test`;
  const curvesPath = `${process.argv[2]}/curves.json`;
  const curvesBefore = readFileSync(curvesPath, "utf8");

  const settings = getSettings(`${process.cwd()}/settings.yaml`);
  const logger = createLogger(settings);
  try {
    // P6 is unreachable in tests, so any P6 call would make main reject rather than resolve.
    const outcome = await main(logger, settings);

    expect(outcome.stoppedByPrompt).toBe(true);
    expect(outcome.reachedTransformation).toBe(false);
    expect(exitCodeFor(outcome, 1)).toBe(1);
    expect(readFileSync(curvesPath, "utf8")).toBe(curvesBefore);
  } finally {
    process.argv[2] = savedArgv;
  }
});

test("dry-run: checkForResume is skipped even when curves.json has in-progress entries", async () => {
  // @ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ choice: "abort" });

  const savedArgv = process.argv[2];
  process.argv[2] = `${process.cwd()}/tests/fixtures/abort-test`;

  const settings = getSettings(`${process.cwd()}/settings.yaml`);
  const logger = createLogger(settings);
  // P6 reads will fail (no connection); suppress that error
  await main(logger, settings, true).catch(() => {});

  expect(inquirer.prompt).not.toHaveBeenCalled();
  process.argv[2] = savedArgv;
});

test("dry-run: rejects with AppError when P6 is unreachable", async () => {
  const settings = getSettings(`${process.cwd()}/tests/settings-invalid.yaml`);
  const logger = createLogger(settings);
  await expect(main(logger, settings, true)).rejects.toThrow(AppError);
});

test("AE6 (R16): unfinished entries with nobody present stop the run with exit 1, no prompt, no P6 calls, no curves.json change", async () => {
  setPersonPresent(false);
  // @ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ choice: "resume" });

  const savedArgv = process.argv[2];
  process.argv[2] = `${process.cwd()}/tests/fixtures/abort-test`;
  const curvesPath = `${process.argv[2]}/curves.json`;
  const curvesBefore = readFileSync(curvesPath, "utf8");

  const settings = getSettings(`${process.cwd()}/settings.yaml`);
  const logger = createLogger(settings);
  try {
    // P6 is unreachable in tests, so any P6 call would make main reject rather than resolve.
    const outcome = await main(logger, settings);

    expect(inquirer.prompt).not.toHaveBeenCalled();
    expect(outcome.stoppedByPrompt).toBe(true);
    expect(outcome.reachedTransformation).toBe(false);
    expect(exitCodeFor(outcome, 1)).toBe(1);
    expect(readFileSync(curvesPath, "utf8")).toBe(curvesBefore);
  } finally {
    process.argv[2] = savedArgv;
  }
});

test.each([false, true])(
  "AE10 (R19): blank credentials with nobody present is a startup problem, exit 1, no prompt (dry-run %p)",
  async (isDryRun) => {
    setPersonPresent(false);
    // @ts-ignore
    inquirer.prompt = jest.fn().mockResolvedValue({ username: "user", password: "pass" });

    const settings = { ...getSettings(`${process.cwd()}/tests/settings-invalid.yaml`), credentialsPromptNeeded: true };
    const logger = createLogger(settings);
    // P6 is unreachable in tests, so any P6 call would make main reject rather than resolve.
    const outcome = await main(logger, settings, isDryRun);

    expect(inquirer.prompt).not.toHaveBeenCalled();
    expect(outcome.startupProblems).toHaveLength(1);
    expect(outcome.startupProblems[0]).toContain("username");
    expect(outcome.reachedTransformation).toBe(false);
    expect(exitCodeFor(outcome, 0)).toBe(1);
  }
);

test("Ctrl+C at the Resume/Abort prompt rejects with inquirer's ExitPromptError, not a wrapped AppError", async () => {
  setPersonPresent(true);
  const ctrlC = Object.assign(new Error("User force closed the prompt with SIGINT"), { name: "ExitPromptError" });
  // @ts-ignore
  inquirer.prompt = jest.fn().mockRejectedValue(ctrlC);

  const savedArgv = process.argv[2];
  process.argv[2] = `${process.cwd()}/tests/fixtures/abort-test`;
  const settings = getSettings(`${process.cwd()}/settings.yaml`);
  const logger = createLogger(settings);
  try {
    await expect(main(logger, settings)).rejects.toMatchObject({ name: "ExitPromptError" });
  } finally {
    process.argv[2] = savedArgv;
  }
});

test("Ctrl+C at the credentials prompt rejects with inquirer's ExitPromptError", async () => {
  setPersonPresent(true);
  const ctrlC = Object.assign(new Error("User force closed the prompt with SIGINT"), { name: "ExitPromptError" });
  // @ts-ignore
  inquirer.prompt = jest.fn().mockRejectedValue(ctrlC);

  const settings = { ...getSettings(`${process.cwd()}/tests/settings-invalid.yaml`), credentialsPromptNeeded: true };
  const logger = createLogger(settings);
  await expect(main(logger, settings, true)).rejects.toMatchObject({ name: "ExitPromptError" });
});
