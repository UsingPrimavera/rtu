import { jest } from "@jest/globals";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import inquirer from "inquirer";
import { Low } from "lowdb";
import { tmpdir } from "os";
import { join } from "path";

// P6 is never contacted: every src/ws/ module main reaches is mocked, plus the settings/client helpers.
const readUDFValues = jest.fn<(...args: any[]) => Promise<any[]>>();
const readUDFTypeByTitle = jest.fn<(...args: any[]) => Promise<number>>();
const readUDFTypes = jest.fn<(...args: any[]) => Promise<any[]>>();
const readResources = jest.fn<(...args: any[]) => Promise<any[]>>();
const readProjectCodeAssignments = jest.fn<(...args: any[]) => Promise<any[]>>();
const readBaselineProjects = jest.fn<(...args: any[]) => Promise<any[]>>();
const readResourceAssignments = jest.fn<(...args: any[]) => Promise<any[]>>();
const readResourceAssignmentPeriodActuals = jest.fn<(...args: any[]) => Promise<any[]>>();
const createUDFValues = jest.fn<(...args: any[]) => Promise<any[]>>();
const deleteUDFValues = jest.fn<(...args: any[]) => Promise<any[]>>();
const updateResourceAssignments = jest.fn<(...args: any[]) => Promise<any[]>>();
const updateResourceAssignmentPeriodActuals = jest.fn<(...args: any[]) => Promise<any[]>>();
const deleteResourceAssignmentPeriodActuals = jest.fn<(...args: any[]) => Promise<any[]>>();
const getP6Settings = jest.fn<(...args: any[]) => Promise<any>>();
const createP6Client = jest.fn<(...args: any[]) => any>();

jest.unstable_mockModule("./ws/UDFValue/readUDFValues.js", () => ({ readUDFValues }));
jest.unstable_mockModule("./ws/UDFType/readUDFTypes.js", () => ({ readUDFTypeByTitle, readUDFTypes }));
jest.unstable_mockModule("./ws/Resource/readResources.js", () => ({ readResources }));
jest.unstable_mockModule("./ws/Project/ProjectCodeAssignment/readProjectCodeAssignments.js", () => ({
  readProjectCodeAssignments
}));
jest.unstable_mockModule("./ws/BaselineProject/readBaselineProjects.js", () => ({ readBaselineProjects }));
jest.unstable_mockModule("./ws/ResourceAssignment/readResourceAssignments.js", () => ({ readResourceAssignments }));
jest.unstable_mockModule("./ws/ResourceAssignmentPeriodActual/readResourceAssignmentPeriodActuals.js", () => ({
  readResourceAssignmentPeriodActuals
}));
jest.unstable_mockModule("./ws/UDFValue/createUDFValues.js", () => ({ createUDFValues }));
jest.unstable_mockModule("./ws/UDFValue/deleteUDFValues.js", () => ({ deleteUDFValues }));
jest.unstable_mockModule("./ws/ResourceAssignment/updateResourceAssignments.js", () => ({ updateResourceAssignments }));
jest.unstable_mockModule("./ws/ResourceAssignmentPeriodActual/updateResourceAssignmentPeriodActuals.js", () => ({
  updateResourceAssignmentPeriodActuals
}));
jest.unstable_mockModule("./ws/ResourceAssignmentPeriodActual/deleteResourceAssignmentPeriodActuals.js", () => ({
  deleteResourceAssignmentPeriodActuals
}));
jest.unstable_mockModule("./getP6Settings.js", () => ({ getP6Settings }));
jest.unstable_mockModule("./createP6Client.js", () => ({ createP6Client }));

const { main } = await import("./main.js");
// curves.json lives in the per-test folder, as index.ts would pass it
const runMain = (logger: any, settings: any, isDryRun?: boolean) => main(logger, settings, isDryRun, undefined, curvesPath);
const { exitCodeFor } = await import("./runOutcome.js");

const FIXTURE = `${process.cwd()}/tests/fixtures/abort-test/curves.json`;
const writeMocks = [
  createUDFValues,
  deleteUDFValues,
  updateResourceAssignments,
  updateResourceAssignmentPeriodActuals,
  deleteResourceAssignmentPeriodActuals
];

const P6_RESOURCES = [
  { ObjectId: 1, Id: "OLD-ELEC-01" },
  { ObjectId: 2, Id: "OLD-ELEC-02" },
  { ObjectId: 10, Id: "NEW-ELEC" }
];

function makeSettings(overrides: any = {}) {
  return {
    P6: {
      url: "http://p6.example/p6ws",
      username: "user",
      password: "encrypted",
      databaseInstanceId: 1,
      tempActualsUDFTitle: "Temp Actuals",
      transformProjectCodeTitle: "Transform",
      transformProjectCodeValue: "Yes",
      newResourceUDFTitle: "New Resource",
      nonce: true,
      timestamp: false,
      created: true
    },
    Log: { filepath: "logs" },
    Settings: { loggingLevel: "info", logToConsole: false, updatePeriods: true },
    credentialsPromptNeeded: false,
    ...overrides
  } as any;
}

function makeLogger() {
  return { info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() };
}

// Jest runs without a console, so tests that expect the prompt arrange a person being present.
const savedTTY = { stdin: process.stdin.isTTY, stdout: process.stdout.isTTY };
// the key is only checked for being set; getP6Settings (which uses it) is mocked
const savedKey = process.env.RES_PRIVATE_KEY;
function setPersonPresent(present: boolean) {
  process.stdin.isTTY = present as true;
  process.stdout.isTTY = present as true;
}

let dir: string;
let curvesPath: string;
let printed: string;
let dbWrite: ReturnType<typeof jest.spyOn>;

/** runs in a fresh folder; with `unfinished` it holds a copy of a curves.json left at ACTUALS_ZEROED */
function useFolder(unfinished: boolean) {
  if (unfinished) copyFileSync(FIXTURE, curvesPath);
  return unfinished ? readFileSync(curvesPath) : undefined;
}

beforeEach(() => {
  jest.clearAllMocks();
  process.env.RES_PRIVATE_KEY = "test-key";
  dir = mkdtempSync(join(tmpdir(), "rtu-main-test-"));
  curvesPath = join(dir, "curves.json");
  printed = "";
  jest.spyOn(console, "log").mockImplementation((...args: any[]) => {
    printed += `${args.join(" ")}\n`;
  });
  dbWrite = jest.spyOn(Low.prototype, "write");
  setPersonPresent(false);
  // @ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ choice: "abort" });

  getP6Settings.mockImplementation(async (settings) => ({ ...settings.P6, password: "plain" }));
  createP6Client.mockReturnValue({});
  readUDFValues.mockImplementation(async (_c, _f, filter: string) =>
    filter.includes("UDFTypeSubjectArea")
      ? [
          { ForeignObjectId: 1, Text: "NEW-ELEC" },
          { ForeignObjectId: 2, Text: "NEW-ELEC" }
        ]
      : [
          { ForeignObjectId: 100, Double: 5 },
          { ForeignObjectId: 101, Double: 5 }
        ]
  );
  readUDFTypeByTitle.mockResolvedValue(99);
  readResources.mockImplementation(async (_c, _f, filter: string) => {
    const values = [...filter.matchAll(/'([^']*)'/g)].map((m) => m[1]);
    if (/^\s*ObjectId IN/i.test(filter)) {
      const ids = (filter.match(/\(([^)]*)\)/)?.[1] ?? "").split(",").map(Number);
      return P6_RESOURCES.filter((r) => ids.includes(r.ObjectId));
    }
    return P6_RESOURCES.filter((r) => values.includes(r.Id));
  });
  readProjectCodeAssignments.mockResolvedValue([{ ProjectObjectId: 500, ProjectId: "P-1", ProjectName: "Project 1" }]);
  readBaselineProjects.mockResolvedValue([]);
  readResourceAssignments.mockImplementation(async (_c, _f, filter: string) =>
    filter.includes("ActualUnits = 0")
      ? [
          { ObjectId: 100, ResourceObjectId: 1 },
          { ObjectId: 101, ResourceObjectId: 2 }
        ]
      : [
          { ObjectId: 100, ResourceObjectId: 1, ActualUnits: 5, ActualCurve: "" },
          { ObjectId: 101, ResourceObjectId: 2, ActualUnits: 5, ActualCurve: "" }
        ]
  );
  readResourceAssignmentPeriodActuals.mockResolvedValue([]);
  for (const write of writeMocks) write.mockResolvedValue([]);
});

afterEach(() => {
  jest.restoreAllMocks();
  process.stdin.isTTY = savedTTY.stdin;
  process.stdout.isTTY = savedTTY.stdout;
  if (savedKey === undefined) delete process.env.RES_PRIVATE_KEY;
  else process.env.RES_PRIVATE_KEY = savedKey;
  rmSync(dir, { recursive: true, force: true });
});

function expectNothingWritten(before?: Buffer) {
  for (const write of writeMocks) expect(write).not.toHaveBeenCalled();
  expect(dbWrite).not.toHaveBeenCalled();
  if (before) expect(readFileSync(curvesPath)).toEqual(before);
  else expect(existsSync(curvesPath)).toBe(false);
}

describe("real run", () => {
  test("AE1: bad mappings and a missing Temp Actuals UDF type are reported together; exit 1, nothing written", async () => {
    readUDFValues.mockResolvedValue([
      { ForeignObjectId: 1, Text: "NO-SUCH-1" },
      { ForeignObjectId: 2, Text: "NO-SUCH-2" }
    ]);
    readUDFTypeByTitle.mockRejectedValue(new Error("0 UDFTypes returned, expected 1."));
    const logger = makeLogger();

    const outcome = await runMain(logger, makeSettings());

    expect(outcome.startupProblems).toHaveLength(3);
    expect(exitCodeFor(outcome, 0)).toBe(1);
    expect(outcome.reachedTransformation).toBe(false);
    // one report naming every problem
    const reports = logger.error.mock.calls.map((c: any) => c[0].message as string);
    expect(reports.filter((m) => m.includes("NO-SUCH-1") && m.includes("NO-SUCH-2") && m.includes("Temp Actuals"))).toHaveLength(1);
    expect(inquirer.prompt).not.toHaveBeenCalled();
    expectNothingWritten();
  });

  test("a startup problem stops the run before the Resume/Abort question, leaving unfinished entries untouched", async () => {
    setPersonPresent(true);
    const before = useFolder(true);
    readUDFTypeByTitle.mockRejectedValue(new Error("0 UDFTypes returned, expected 1."));
    const logger = makeLogger();

    const outcome = await runMain(logger, makeSettings());

    expect(exitCodeFor(outcome, 1)).toBe(1);
    expect(inquirer.prompt).not.toHaveBeenCalled();
    expect(logger.error.mock.calls.map((c: any) => c[0].message).join("\n")).toContain("unfinished project");
    expectNothingWritten(before);
  });

  test("AE3: two old resources merged onto one new resource pass the checks and are both transformed to it", async () => {
    const outcome = await runMain(makeLogger(), makeSettings());

    expect(outcome.startupProblems).toEqual([]);
    expect(outcome.reachedTransformation).toBe(true);
    const finalUpdate = updateResourceAssignments.mock.calls.at(-1)![1] as any[];
    expect(finalUpdate.map((ra) => [ra.ObjectId, ra.ResourceObjectId])).toEqual([
      [100, 10],
      [101, 10]
    ]);
    // the spy used by expectNothingWritten does see curves.json writes
    expect(dbWrite).toHaveBeenCalled();
  });

  test("R22: no projects marked for transformation is a warning and the run exits 0", async () => {
    readProjectCodeAssignments.mockResolvedValue([]);
    const logger = makeLogger();

    const outcome = await runMain(logger, makeSettings());

    expect(outcome.startupProblems).toEqual([]);
    expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining("no projects are marked") }));
    expect(exitCodeFor(outcome, 0)).toBe(0);
  });

  test("abort (R17): after the checks pass, Abort exits 1 with no P6 writes or curves.json change", async () => {
    setPersonPresent(true);
    const before = useFolder(true);

    const outcome = await runMain(makeLogger(), makeSettings());

    expect(inquirer.prompt).toHaveBeenCalledTimes(1);
    expect(outcome.stoppedByPrompt).toBe(true);
    expect(outcome.reachedTransformation).toBe(false);
    expect(exitCodeFor(outcome, 1)).toBe(1);
    expectNothingWritten(before);
  });

  test("AE6 (R16): unfinished entries with nobody present stop the run with exit 1, no prompt, no change", async () => {
    const before = useFolder(true);

    const outcome = await runMain(makeLogger(), makeSettings());

    expect(inquirer.prompt).not.toHaveBeenCalled();
    expect(outcome.stoppedByPrompt).toBe(true);
    expect(exitCodeFor(outcome, 1)).toBe(1);
    expectNothingWritten(before);
  });

  test("Ctrl+C at the Resume/Abort prompt rejects with inquirer's ExitPromptError, not a wrapped AppError", async () => {
    setPersonPresent(true);
    useFolder(true);
    const ctrlC = Object.assign(new Error("User force closed the prompt with SIGINT"), { name: "ExitPromptError" });
    // @ts-ignore
    inquirer.prompt = jest.fn().mockRejectedValue(ctrlC);

    await expect(runMain(makeLogger(), makeSettings())).rejects.toMatchObject({ name: "ExitPromptError" });
  });
});

test.each([false, true])(
  "AE10 (R19): blank credentials with nobody present is a startup problem, exit 1, no prompt or P6 call (dry-run %p)",
  async (isDryRun) => {
    const outcome = await runMain(makeLogger(), makeSettings({ credentialsPromptNeeded: true }), isDryRun);

    expect(inquirer.prompt).not.toHaveBeenCalled();
    expect(getP6Settings).not.toHaveBeenCalled();
    expect(outcome.startupProblems).toHaveLength(1);
    expect(outcome.startupProblems[0]).toContain("username");
    expect(exitCodeFor(outcome, 0)).toBe(1);
    expectNothingWritten();
  }
);

test("Ctrl+C at the credentials prompt rejects with inquirer's ExitPromptError", async () => {
  setPersonPresent(true);
  const ctrlC = Object.assign(new Error("User force closed the prompt with SIGINT"), { name: "ExitPromptError" });
  getP6Settings.mockRejectedValue(ctrlC);

  await expect(runMain(makeLogger(), makeSettings({ credentialsPromptNeeded: true }), true)).rejects.toMatchObject({
    name: "ExitPromptError"
  });
});

describe("dry-run", () => {
  test("a clean plan exits 0, shows the true/false settings in effect, and has no incomplete banner", async () => {
    const outcome = await runMain(makeLogger(), makeSettings(), true);

    expect(exitCodeFor(outcome, 0)).toBe(0);
    expect(printed).toContain("PROJECT: P-1");
    expect(printed).toContain("nonce / timestamp / created : true / false / true");
    expect(printed).toMatch(/updatePeriods\s+: true/);
    expect(printed).toMatch(/logToConsole\s+: false/);
    expect(printed).not.toContain("PLAN INCOMPLETE");
    expectNothingWritten();
  });

  test("AE5: a missing Temp Actuals UDF type still prints per-project plans, marked incomplete, exit 1", async () => {
    readUDFTypeByTitle.mockRejectedValue(new Error("0 UDFTypes returned, expected 1."));

    const outcome = await runMain(makeLogger(), makeSettings(), true);

    expect(exitCodeFor(outcome, 0)).toBe(1);
    expect(printed).toContain("PROJECT: P-1");
    expect(printed).toContain("Temp Actuals UDF type 'Temp Actuals' was not found");
    expect(printed).toContain("PLAN INCOMPLETE");
    expectNothingWritten();
  });

  test("P6 unreachable: prints configuration and problems only, exit 1", async () => {
    readUDFValues.mockRejectedValue(new Error("readUDFValues: Error: connect ECONNREFUSED 127.0.0.1:1"));

    const outcome = await runMain(makeLogger(), makeSettings(), true);

    expect(exitCodeFor(outcome, 0)).toBe(1);
    expect(printed).toContain("Configuration:");
    expect(printed).toContain("can't be reached");
    expect(printed).not.toContain("PROJECT:");
    expect(printed).not.toContain("SUMMARY");
    expect(printed).toContain("PLAN INCOMPLETE");
    expectNothingWritten();
  });

  test("AE11 (R20): an unfinished entry is listed, exit 1, no prompt, curves.json unchanged byte-for-byte", async () => {
    setPersonPresent(true);
    const before = useFolder(true);

    const outcome = await runMain(makeLogger(), makeSettings(), true);

    expect(exitCodeFor(outcome, 0)).toBe(1);
    expect(printed).toContain("PROJ-001 — Test Project — last stage: ACTUALS_ZEROED");
    expect(printed).toContain("PLAN INCOMPLETE");
    expect(inquirer.prompt).not.toHaveBeenCalled();
    expectNothingWritten(before);
  });

  test("a project whose plan fails is recorded so the dry-run exits 2", async () => {
    readResourceAssignments.mockRejectedValue(new Error("readResourceAssignments: boom"));

    const outcome = await runMain(makeLogger(), makeSettings(), true);

    expect(outcome.failedProjects).toEqual([expect.objectContaining({ projectId: "P-1", isBaseline: false })]);
    expect(exitCodeFor(outcome, 0)).toBe(2);
    expect(printed).toContain("PLAN INCOMPLETE");
    expectNothingWritten();
  });

  test("R22: no marked projects is a warning and the dry-run exits 0", async () => {
    readProjectCodeAssignments.mockResolvedValue([]);

    const outcome = await runMain(makeLogger(), makeSettings(), true);

    expect(exitCodeFor(outcome, 0)).toBe(0);
    expect(printed).toContain("⚠ no projects are marked");
    expect(printed).not.toContain("PLAN INCOMPLETE");
    expectNothingWritten();
  });
});

describe("U6: failure tracking and end-of-run summary", () => {
  /** the exit code the exit layer would set: exitCodeFor with the entries left in curves.json */
  function exitCode(outcome: any) {
    const left = existsSync(curvesPath) ? JSON.parse(readFileSync(curvesPath, "utf8")).projects.length : 0;
    return exitCodeFor(outcome, left);
  }
  function summary(logger: ReturnType<typeof makeLogger>) {
    const calls = [...logger.info.mock.calls, ...logger.error.mock.calls].map((c: any) => c[0]);
    const found = calls.filter((entry) => entry.label === "summary");
    expect(found).toHaveLength(1);
    return found[0].message as string;
  }
  const projectsOneToFive = [1, 2, 3, 4, 5].map((n) => ({
    ProjectObjectId: 500 + n,
    ProjectId: `P-${n}`,
    ProjectName: `Project ${n}`
  }));

  test("AE4: five projects, one fails reading its assignments before CURVES_SAVED: four transformed, summary names it, exit 2", async () => {
    readProjectCodeAssignments.mockResolvedValue(projectsOneToFive);
    const defaultRead = readResourceAssignments.getMockImplementation()!;
    readResourceAssignments.mockImplementation(async (c, f, filter: string) => {
      if (filter.includes("ProjectObjectId = 503")) throw new Error("readResourceAssignments: boom");
      return defaultRead(c, f, filter);
    });
    const logger = makeLogger();

    const outcome = await runMain(logger, makeSettings());

    expect(outcome.failedProjects).toEqual([
      expect.objectContaining({ projectId: "P-3", projectName: "Project 3", isBaseline: false, stage: undefined })
    ]);
    expect(logger.info).toHaveBeenCalledWith({ label: "P-1", message: "Finished" });
    expect(logger.info.mock.calls.filter((c: any) => c[0].message === "Finished")).toHaveLength(4);
    expect(exitCode(outcome)).toBe(2);
    const text = summary(logger);
    expect(text).toContain("P-3 — Project 3");
    expect(text).toContain("boom");
    expect(text).not.toContain("P-1 —");
    expect(text).toContain("exit code 2");
  });

  test("AE8: a project failing after TEMP_UDFS_CREATED keeps its curves.json entry; summary shows the stage; exit 3", async () => {
    createUDFValues.mockRejectedValue(new Error("createUDFValues: P6 refused"));
    const logger = makeLogger();

    const outcome = await runMain(logger, makeSettings());

    expect(JSON.parse(readFileSync(curvesPath, "utf8")).projects).toEqual([
      expect.objectContaining({ ProjectStringId: "P-1", Stage: "TEMP_UDFS_CREATED" })
    ]);
    expect(outcome.failedProjects).toEqual([expect.objectContaining({ projectId: "P-1", stage: "TEMP_UDFS_CREATED" })]);
    expect(exitCode(outcome)).toBe(3);
    const text = summary(logger);
    expect(text).toContain("P-1 — Project 1");
    expect(text).toContain("TEMP_UDFS_CREATED");
    expect(text).toContain("exit code 3");
  });

  test("a failed baseline shows nested under its successful parent project; exit 2", async () => {
    readBaselineProjects.mockResolvedValue([{ ObjectId: 600, Id: "P-1-BL", Name: "Baseline 1" }]);
    const defaultRead = readResourceAssignments.getMockImplementation()!;
    readResourceAssignments.mockImplementation(async (c, f, filter: string) => {
      if (filter.includes("ProjectObjectId = 600")) throw new Error("readResourceAssignments: baseline boom");
      return defaultRead(c, f, filter);
    });
    const logger = makeLogger();

    const outcome = await runMain(logger, makeSettings());

    expect(outcome.failedProjects).toEqual([
      expect.objectContaining({
        projectId: "P-1-BL",
        isBaseline: true,
        baselineOf: { projectId: "P-1", projectName: "Project 1" }
      })
    ]);
    expect(exitCode(outcome)).toBe(2);
    const lines = summary(logger).split("\n");
    const parent = lines.findIndex((l) => l.includes("P-1 — Project 1"));
    const baseline = lines.findIndex((l) => l.includes("P-1-BL — Baseline 1"));
    expect(parent).toBeGreaterThanOrEqual(0);
    expect(lines[parent]).toContain("succeeded");
    expect(baseline).toBe(parent + 1);
    // nested: indented further than its parent
    expect(lines[baseline].search(/\S/)).toBeGreaterThan(lines[parent].search(/\S/));
  });

  test("a failure in the resume loop is recorded like any other (entry left at ACTUALS_ZEROED: exit 3)", async () => {
    setPersonPresent(true);
    useFolder(true);
    // @ts-ignore
    inquirer.prompt = jest.fn().mockResolvedValue({ choice: "resume" });
    const defaultRead = readResourceAssignments.getMockImplementation()!;
    readResourceAssignments.mockImplementation(async (c, f, filter: string) => {
      if (filter.includes("ProjectObjectId = 1001")) throw new Error("readResourceAssignments: resume boom");
      return defaultRead(c, f, filter);
    });
    const logger = makeLogger();

    const outcome = await runMain(logger, makeSettings());

    expect(outcome.failedProjects).toEqual([
      expect.objectContaining({ projectId: "PROJ-001", projectName: "Test Project", isBaseline: false, stage: "ACTUALS_ZEROED" })
    ]);
    expect(exitCode(outcome)).toBe(3);
    const text = summary(logger);
    expect(text).toContain("PROJ-001 — Test Project");
    expect(text).toContain("ACTUALS_ZEROED");
    expect(text).toContain("resume boom");
  });

  test("Resume with an entry at NEW_RESOURCE_APPLIED removes it without re-running the project; exit 0", async () => {
    setPersonPresent(true);
    copyFileSync(FIXTURE, curvesPath);
    const data = JSON.parse(readFileSync(curvesPath, "utf8"));
    data.projects[0].Stage = "NEW_RESOURCE_APPLIED";
    writeFileSync(curvesPath, JSON.stringify(data));
    // @ts-ignore
    inquirer.prompt = jest.fn().mockResolvedValue({ choice: "resume" });
    const logger = makeLogger();

    const outcome = await runMain(logger, makeSettings());

    expect(inquirer.prompt).toHaveBeenCalledTimes(1);
    // handleProject never ran for the resumed project (ObjectId 1001)
    for (const call of readResourceAssignments.mock.calls) expect(call[2]).not.toContain("ProjectObjectId = 1001");
    expect(logger.info).not.toHaveBeenCalledWith({ label: "PROJ-001", message: "Resume: Finished" });
    expect(JSON.parse(readFileSync(curvesPath, "utf8")).projects).toEqual([]);
    expect(outcome.failedProjects).toEqual([]);
    expect(exitCode(outcome)).toBe(0);
  });

  test("all projects succeed: exit 0 and the summary says so", async () => {
    readProjectCodeAssignments.mockResolvedValue(projectsOneToFive);
    const logger = makeLogger();

    const outcome = await runMain(logger, makeSettings());

    expect(outcome.failedProjects).toEqual([]);
    expect(exitCode(outcome)).toBe(0);
    const text = summary(logger);
    expect(text).toContain("every project processed");
    expect(text).toContain("exit code 0");
  });

  test("a stop before transformation logs no run summary", async () => {
    readUDFTypeByTitle.mockRejectedValue(new Error("0 UDFTypes returned, expected 1."));
    const logger = makeLogger();

    await runMain(logger, makeSettings());

    const labels = [...logger.info.mock.calls, ...logger.error.mock.calls].map((c: any) => c[0].label);
    expect(labels).not.toContain("summary");
  });
});
