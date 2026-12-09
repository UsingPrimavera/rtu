import { jest } from "@jest/globals";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

// P6 Web Services are mocked: these tests check what handleProject sends to P6 and what it keeps in curves.json.
const OLD_A = 100;
const NEW_A = 200;
const NEW_B = 300;
const OTHER_OLD = 101;
const OTHER_NEW = 201;
const PROJECT = { ObjectId: 1, Id: "PRJ-1", Name: "Project One" };
const RA = 10;

const readResourceAssignments = jest.fn<(...args: any[]) => Promise<any[]>>();
const updateResourceAssignments = jest.fn<(...args: any[]) => Promise<any>>();
const readResourceAssignmentPeriodActuals = jest.fn<(...args: any[]) => Promise<any[]>>();
const updateResourceAssignmentPeriodActuals = jest.fn<(...args: any[]) => Promise<any>>();
const deleteResourceAssignmentPeriodActuals = jest.fn<(...args: any[]) => Promise<any>>();
const createUDFValues = jest.fn<(...args: any[]) => Promise<any[]>>();
const readUDFValues = jest.fn<(...args: any[]) => Promise<any[]>>();

jest.unstable_mockModule("./ws/ResourceAssignment/readResourceAssignments.js", () => ({ readResourceAssignments }));
jest.unstable_mockModule("./ws/ResourceAssignment/updateResourceAssignments.js", () => ({ updateResourceAssignments }));
jest.unstable_mockModule("./ws/ResourceAssignmentPeriodActual/readResourceAssignmentPeriodActuals.js", () => ({
  readResourceAssignmentPeriodActuals
}));
jest.unstable_mockModule("./ws/ResourceAssignmentPeriodActual/updateResourceAssignmentPeriodActuals.js", () => ({
  updateResourceAssignmentPeriodActuals
}));
jest.unstable_mockModule("./ws/ResourceAssignmentPeriodActual/deleteResourceAssignmentPeriodActuals.js", () => ({
  deleteResourceAssignmentPeriodActuals
}));
jest.unstable_mockModule("./ws/UDFValue/createUDFValues.js", () => ({ createUDFValues }));
jest.unstable_mockModule("./ws/UDFValue/readUDFValues.js", () => ({ readUDFValues }));

const { handleProject, resumeResourceMap } = await import("./handleProject.js");
const { openDB } = await import("./openDB.js");

const settings = { updatePeriods: false } as any;
const currentMap = [
  { ObjectId: OLD_A, newObjectId: NEW_B },
  { ObjectId: OTHER_OLD, newObjectId: OTHER_NEW }
];

function makeLogger() {
  return { info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() };
}

/** in-memory lowdb stand-in that records the data at every write */
function makeDb(projects: any[] = []) {
  const snapshots: any[] = [];
  const db: any = { data: { projects } };
  db.write = jest.fn(async () => {
    snapshots.push(JSON.parse(JSON.stringify(db.data)));
  });
  return { db, snapshots };
}

function savedEntry(stage: string, resourceMap?: any[]) {
  return {
    ProjectId: PROJECT.ObjectId,
    ProjectStringId: PROJECT.Id,
    ProjectName: PROJECT.Name,
    IsBaseline: false,
    Stage: stage,
    StageTimestamp: "2026-12-01T00:00:00.000Z",
    ResourceAssignments: [{ ObjectId: RA, ActualCurve: "CURVE-1" }],
    ...(resourceMap ? { ResourceMap: resourceMap } : {})
  };
}

/** the new ResourceObjectId values handleProject sent in its final assignment update */
function sentNewResources(): number[] {
  const last = updateResourceAssignments.mock.calls.at(-1)!;
  return (last[1] as any[]).map((ra) => ra.ResourceObjectId);
}

beforeEach(() => {
  jest.clearAllMocks();
  readResourceAssignments.mockImplementation(async (_c, _fields, filter: string) =>
    filter.includes("ActualUnits = 0")
      ? [{ ObjectId: RA, ResourceObjectId: OLD_A }]
      : [{ ObjectId: RA, ResourceObjectId: OLD_A, ActualUnits: 5, ActualCurve: "CURVE-1" }]
  );
  readResourceAssignmentPeriodActuals.mockResolvedValue([]);
  deleteResourceAssignmentPeriodActuals.mockResolvedValue([]);
  updateResourceAssignmentPeriodActuals.mockResolvedValue([]);
  createUDFValues.mockResolvedValue([]);
  readUDFValues.mockResolvedValue([{ ForeignObjectId: RA, Double: 5 }]);
  updateResourceAssignments.mockResolvedValue([]);
});

test("a new entry written at CURVES_SAVED includes the mapping pairs for the project", async () => {
  const { db, snapshots } = makeDb();
  await handleProject(settings, db, makeLogger(), {}, 1, currentMap, PROJECT, false);

  const first = snapshots[0].projects[0];
  expect(first.Stage).toBe("CURVES_SAVED");
  expect(first.ResourceMap).toEqual([{ ObjectId: OLD_A, newObjectId: NEW_B }]);
  expect(sentNewResources()).toEqual([NEW_B]);
  expect(db.data.projects).toEqual([]);
});

test("AE9: a resumed entry uses its saved mapping, not the current one", async () => {
  const { db } = makeDb([savedEntry("ACTUALS_ZEROED", [{ ObjectId: OLD_A, newObjectId: NEW_A }])]);
  const logger = makeLogger();
  const map = resumeResourceMap(db.data.projects[0], currentMap, logger);

  await handleProject(settings, db, logger, {}, 1, map, PROJECT, false);

  expect(sentNewResources()).toEqual([NEW_A]);
  expect((updateResourceAssignments.mock.calls.at(-1)![1] as any[])[0]).toMatchObject({
    ObjectId: RA,
    ActualUnits: 5,
    ActualCurve: "CURVE-1"
  });
  expect(logger.warn).not.toHaveBeenCalled();
  expect(db.data.projects).toEqual([]);
});

test("an entry without a saved mapping resumes with the current mapping and logs a warning", async () => {
  const { db } = makeDb([savedEntry("ACTUALS_ZEROED")]);
  const logger = makeLogger();
  const map = resumeResourceMap(db.data.projects[0], currentMap, logger);

  expect(map).toBe(currentMap);
  expect(logger.warn).toHaveBeenCalledTimes(1);
  await handleProject(settings, db, logger, {}, 1, map, PROJECT, false);
  expect(sentNewResources()).toEqual([NEW_B]);
});

test("an old curves.json without the mapping field still loads and resumes", async () => {
  const dir = mkdtempSync(join(tmpdir(), "rtu-curves-"));
  const path = join(dir, "curves.json");
  writeFileSync(path, JSON.stringify({ projects: [savedEntry("TEMP_UDFS_CREATED")] }));
  const db = await openDB(path);
  const logger = makeLogger();

  const map = resumeResourceMap(db.data!.projects[0], currentMap, logger);
  await handleProject(settings, db, logger, {}, 1, map, PROJECT, false);

  expect(logger.warn).toHaveBeenCalled();
  expect(sentNewResources()).toEqual([NEW_B]);
  expect((await openDB(path)).data!.projects).toEqual([]);
});

test("a failure while still at CURVES_SAVED removes the entry before rethrowing", async () => {
  readResourceAssignmentPeriodActuals.mockRejectedValue(new Error("P6 read failed"));
  const { db, snapshots } = makeDb();

  await expect(handleProject(settings, db, makeLogger(), {}, 1, currentMap, PROJECT, false)).rejects.toThrow(
    "P6 read failed"
  );
  expect(snapshots[0].projects[0].Stage).toBe("CURVES_SAVED");
  expect(db.data.projects).toEqual([]);
  expect(snapshots.at(-1).projects).toEqual([]);
});

test("with updatePeriods on, a failure after the period-actuals update starts leaves the entry", async () => {
  readResourceAssignmentPeriodActuals.mockResolvedValue([
    { ResourceAssignmentObjectId: RA, FinancialPeriodObjectId: 7 }
  ]);
  updateResourceAssignmentPeriodActuals.mockRejectedValue(new Error("P6 update failed"));
  const { db } = makeDb();

  await expect(
    handleProject({ updatePeriods: true } as any, db, makeLogger(), {}, 1, currentMap, PROJECT, false)
  ).rejects.toThrow("P6 update failed");
  expect(db.data.projects).toHaveLength(1);
  expect(db.data.projects[0].Stage).toBe("CURVES_SAVED");
});

test("a failure after PERIOD_ACTUALS_DELETED leaves the entry", async () => {
  readResourceAssignmentPeriodActuals.mockResolvedValue([
    { ResourceAssignmentObjectId: RA, FinancialPeriodObjectId: 7 }
  ]);
  deleteResourceAssignmentPeriodActuals.mockRejectedValue(new Error("P6 delete failed"));
  const { db, snapshots } = makeDb();

  await expect(handleProject(settings, db, makeLogger(), {}, 1, currentMap, PROJECT, false)).rejects.toThrow(
    "P6 delete failed"
  );
  expect(db.data.projects).toHaveLength(1);
  expect(db.data.projects[0].Stage).toBe("PERIOD_ACTUALS_DELETED");
  expect(snapshots.at(-1).projects[0].Stage).toBe("PERIOD_ACTUALS_DELETED");
});

test("dry-run never writes curves.json, including the mapping, even on failure", async () => {
  const { db } = makeDb();
  await handleProject(settings, db, makeLogger(), {}, 1, currentMap, PROJECT, false, true);
  readResourceAssignmentPeriodActuals.mockRejectedValue(new Error("P6 read failed"));
  await expect(handleProject(settings, db, makeLogger(), {}, 1, currentMap, PROJECT, false, true)).rejects.toThrow();

  expect(db.write).not.toHaveBeenCalled();
  expect(db.data.projects).toEqual([]);
  expect(updateResourceAssignments).not.toHaveBeenCalled();
});

test("a failed final swap leaves the entry at ACTUALS_ZEROED so a resume re-runs the project", async () => {
  // the zeroing update succeeds; the final swap to the new resource fails
  updateResourceAssignments.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("P6 swap failed"));
  const { db, snapshots } = makeDb();

  await expect(handleProject(settings, db, makeLogger(), {}, 1, currentMap, PROJECT, false)).rejects.toThrow(
    "P6 swap failed"
  );
  expect(updateResourceAssignments).toHaveBeenCalledTimes(2);
  expect(db.data.projects).toHaveLength(1);
  expect(db.data.projects[0].Stage).toBe("ACTUALS_ZEROED");
  expect(snapshots.map((s) => s.projects[0]?.Stage)).not.toContain("NEW_RESOURCE_APPLIED");
});

test("a successful final swap removes the entry", async () => {
  const { db, snapshots } = makeDb();

  await handleProject(settings, db, makeLogger(), {}, 1, currentMap, PROJECT, false);

  expect(updateResourceAssignments).toHaveBeenCalledTimes(2);
  expect(db.data.projects).toEqual([]);
  expect(snapshots.at(-1).projects).toEqual([]);
});
