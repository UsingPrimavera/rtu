import { jest } from "@jest/globals";
import inquirer from "inquirer";
import { checkForResume } from "./checkForResume.js";
import { DataProject } from "./types/types.js";

jest.mock("inquirer");

function makeDb(projects: DataProject[]) {
  return { data: { projects } } as any;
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

test("returns 'none' and skips prompt when no in-progress entries", async () => {
  // @ts-ignore
  inquirer.prompt = jest.fn();
  const db = makeDb([]);
  const result = await checkForResume(db);
  expect(result).toBe("none");
  // @ts-ignore
  expect(inquirer.prompt).not.toHaveBeenCalled();
});

test("returns 'resume' when operator selects resume", async () => {
  // @ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ choice: "resume" });
  const db = makeDb([makeEntry({ Stage: "ACTUALS_ZEROED", IsBaseline: false })]);
  const result = await checkForResume(db);
  expect(result).toBe("resume");
});

test("returns 'abort' when operator selects abort", async () => {
  // @ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ choice: "abort" });
  const db = makeDb([makeEntry({ Stage: "CURVES_SAVED", IsBaseline: true })]);
  const result = await checkForResume(db);
  expect(result).toBe("abort");
});

test("prompt message includes (baseline) for baseline entries", async () => {
  // @ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ choice: "resume" });
  const db = makeDb([makeEntry({ IsBaseline: true })]);
  await checkForResume(db);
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
  await checkForResume(db);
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
  await expect(checkForResume(db)).rejects.toThrow("prompt error");
});
