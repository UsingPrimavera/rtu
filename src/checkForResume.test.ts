import { jest } from "@jest/globals";
import inquirer from "inquirer";
import { checkForResume } from "./checkForResume.js";
import { DataProject } from "./types/types.js";

jest.mock("inquirer");

function makeDb(projects: DataProject[]) {
  return { data: { projects } } as any;
}

function makeLogger() {
  return { error: jest.fn(), info: jest.fn() };
}

function makeEntry(overrides: Partial<DataProject> = {}): DataProject {
  return {
    ProjectId: 1001,
    ProjectStringId: "PROJ-001",
    ProjectName: "Test Project",
    IsBaseline: false,
    Stage: "ACTUALS_ZEROED",
    StageTimestamp: "2026-04-25T10:00:00.000Z",
    ResourceAssignments: [],
    ...overrides
  };
}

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

describe("with a person present", () => {
  beforeEach(() => setPersonPresent(true));

  test("returns 'none' and skips prompt when no in-progress entries", async () => {
    // @ts-ignore
    inquirer.prompt = jest.fn();
    const db = makeDb([]);
    const result = await checkForResume(db, makeLogger());
    expect(result).toBe("none");
    // @ts-ignore
    expect(inquirer.prompt).not.toHaveBeenCalled();
  });

  test("returns 'resume' when operator selects resume", async () => {
    // @ts-ignore
    inquirer.prompt = jest.fn().mockResolvedValue({ choice: "resume" });
    const db = makeDb([makeEntry({ Stage: "ACTUALS_ZEROED", IsBaseline: false })]);
    const result = await checkForResume(db, makeLogger());
    expect(result).toBe("resume");
    expect(inquirer.prompt).toHaveBeenCalledTimes(1);
  });

  test("returns 'abort' when operator selects abort", async () => {
    // @ts-ignore
    inquirer.prompt = jest.fn().mockResolvedValue({ choice: "abort" });
    const db = makeDb([makeEntry({ Stage: "CURVES_SAVED", IsBaseline: true })]);
    const result = await checkForResume(db, makeLogger());
    expect(result).toBe("abort");
  });

  test("prompt message includes (baseline) for baseline entries", async () => {
    // @ts-ignore
    inquirer.prompt = jest.fn().mockResolvedValue({ choice: "resume" });
    const db = makeDb([makeEntry({ IsBaseline: true })]);
    await checkForResume(db, makeLogger());
    const callArg = (inquirer.prompt as any).mock.calls[0][0] as any[];
    expect(callArg[0].message).toContain("(baseline)");
  });

  test("prompt message includes all project string IDs when multiple entries", async () => {
    // @ts-ignore
    inquirer.prompt = jest.fn().mockResolvedValue({ choice: "resume" });
    const db = makeDb([
      makeEntry({ ProjectId: 1001, ProjectStringId: "PROJ-001" }),
      makeEntry({ ProjectId: 1002, ProjectStringId: "PROJ-002" })
    ]);
    await checkForResume(db, makeLogger());
    const callArg = (inquirer.prompt as any).mock.calls[0][0] as any[];
    expect(callArg[0].message).toContain("PROJ-001");
    expect(callArg[0].message).toContain("PROJ-002");
  });

  test("propagates error when inquirer.prompt throws", async () => {
    // @ts-ignore
    inquirer.prompt = jest.fn().mockImplementation(() => {
      throw new Error("prompt error");
    });
    const db = makeDb([makeEntry()]);
    await expect(checkForResume(db, makeLogger())).rejects.toThrow("prompt error");
  });
});

describe("with nobody present (R16)", () => {
  beforeEach(() => setPersonPresent(false));

  test("AE6: entries present returns 'unattended-stop' and never calls the prompt", async () => {
    // @ts-ignore
    inquirer.prompt = jest.fn().mockResolvedValue({ choice: "resume" });
    const logger = makeLogger();
    const db = makeDb([
      makeEntry({ ProjectStringId: "PROJ-001", Stage: "ACTUALS_ZEROED" }),
      makeEntry({ ProjectId: 1002, ProjectStringId: "PROJ-002", Stage: "CURVES_SAVED", IsBaseline: true })
    ]);

    const result = await checkForResume(db, logger);

    expect(result).toBe("unattended-stop");
    expect(inquirer.prompt).not.toHaveBeenCalled();
    const logged = JSON.stringify(logger.error.mock.calls);
    expect(logged).toContain("PROJ-001");
    expect(logged).toContain("ACTUALS_ZEROED");
    expect(logged).toContain("PROJ-002");
    expect(logged).toContain("CURVES_SAVED");
    expect(logged).toContain("partly changed");
    expect(logged).toContain("resumed by hand");
  });

  test("only stdin being a console is not enough: still 'unattended-stop'", async () => {
    // @ts-ignore
    inquirer.prompt = jest.fn();
    process.stdin.isTTY = true;
    const result = await checkForResume(makeDb([makeEntry()]), makeLogger());
    expect(result).toBe("unattended-stop");
    expect(inquirer.prompt).not.toHaveBeenCalled();
  });

  test("no entries still returns 'none'", async () => {
    // @ts-ignore
    inquirer.prompt = jest.fn();
    expect(await checkForResume(makeDb([]), makeLogger())).toBe("none");
    expect(inquirer.prompt).not.toHaveBeenCalled();
  });
});
