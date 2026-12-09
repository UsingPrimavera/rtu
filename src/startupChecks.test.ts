import { jest } from "@jest/globals";

// P6 is never contacted: every src/ws/ module the checks use is mocked, plus the settings/client helpers.
const readUDFValues = jest.fn<(...args: any[]) => Promise<any[]>>();
const readUDFTypeByTitle = jest.fn<(...args: any[]) => Promise<number>>();
const readUDFTypes = jest.fn<(...args: any[]) => Promise<any[]>>();
const readResources = jest.fn<(...args: any[]) => Promise<any[]>>();
const readProjectCodeAssignments = jest.fn<(...args: any[]) => Promise<any[]>>();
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

const { runStartupChecks } = await import("./startupChecks.js");

// old resources (ObjectId -> Id) and new resources that exist in P6
const OLD = { 1: "OLD-ELEC-01", 2: "OLD-ELEC-02", 3: "OLD-MECH-01" } as Record<number, string>;
const P6_RESOURCES = [
  { ObjectId: 1, Id: "OLD-ELEC-01" },
  { ObjectId: 2, Id: "OLD-ELEC-02" },
  { ObjectId: 3, Id: "OLD-MECH-01" },
  { ObjectId: 10, Id: "NEW-ELEC" },
  { ObjectId: 11, Id: "NEW-A" },
  { ObjectId: 12, Id: "ELEC-NEW-01" }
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
      timestamp: true,
      created: true
    },
    Log: { filepath: "logs" },
    Settings: { loggingLevel: "info", logToConsole: false, updatePeriods: false },
    credentialsPromptNeeded: false,
    ...overrides
  } as any;
}

function makeLogger() {
  return { info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() };
}

/** UDF values: [old ObjectId, text] */
function udf(pairs: [number, string][]) {
  return pairs.map(([ForeignObjectId, Text]) => ({ ForeignObjectId, Text }));
}

/** P6 resource reads answered from P6_RESOURCES; exact Id IN (...) is case-sensitive like Oracle */
function answerResourceReads() {
  readResources.mockImplementation(async (_client, _fields, filter: string) => {
    const values = [...filter.matchAll(/'([^']*)'/g)].map((m) => m[1]);
    if (/^\s*ObjectId IN/i.test(filter)) {
      const ids = (filter.match(/\(([^)]*)\)/)?.[1] ?? "").split(",").map(Number);
      return P6_RESOURCES.filter((r) => ids.includes(r.ObjectId));
    }
    if (/UPPER\(Id\)/i.test(filter)) {
      return P6_RESOURCES.filter((r) => values.includes(r.Id.toUpperCase()));
    }
    return P6_RESOURCES.filter((r) => values.includes(r.Id));
  });
}

const writeMocks = [
  createUDFValues,
  deleteUDFValues,
  updateResourceAssignments,
  updateResourceAssignmentPeriodActuals,
  deleteResourceAssignmentPeriodActuals
];

// the key is only checked for being set; getP6Settings (which uses it) is mocked
const savedEnv = { key: process.env.RES_PRIVATE_KEY, stdin: process.stdin.isTTY, stdout: process.stdout.isTTY };

beforeEach(() => {
  jest.clearAllMocks();
  process.env.RES_PRIVATE_KEY = "test-key";
  getP6Settings.mockImplementation(async (settings) => ({ ...settings.P6, password: "plain" }));
  createP6Client.mockReturnValue({});
  readUDFValues.mockResolvedValue(udf([[1, "NEW-ELEC"]]));
  readUDFTypeByTitle.mockResolvedValue(99);
  readProjectCodeAssignments.mockResolvedValue([{ ProjectObjectId: 500, ProjectId: "P-1", ProjectName: "Project 1" }]);
  answerResourceReads();
});

afterEach(() => {
  if (savedEnv.key === undefined) delete process.env.RES_PRIVATE_KEY;
  else process.env.RES_PRIVATE_KEY = savedEnv.key;
  process.stdin.isTTY = savedEnv.stdin;
  process.stdout.isTTY = savedEnv.stdout;
  for (const write of writeMocks) expect(write).not.toHaveBeenCalled();
});

test("AE1: two bad mappings plus a missing Temp Actuals UDF type give one report with three problems", async () => {
  readUDFValues.mockResolvedValue(udf([[1, "NO-SUCH-1"], [2, "NO-SUCH-2"]]));
  readUDFTypeByTitle.mockRejectedValue(new Error("0 UDFTypes returned, expected 1."));

  const report = await runStartupChecks({ settings: makeSettings(), logger: makeLogger(), unfinished: [] });

  expect(report.problems).toHaveLength(3);
  expect(report.problems.join("\n")).toContain("NO-SUCH-1");
  expect(report.problems.join("\n")).toContain("NO-SUCH-2");
  expect(report.problems.join("\n")).toContain(OLD[1]);
  expect(report.problems.join("\n")).toContain(OLD[2]);
  expect(report.problems.join("\n")).toContain("Temp Actuals");
  expect(report.tempActualUDFTypeObjectId).toBeUndefined();
  expect(report.resourceMap).toEqual([]);
});

test("AE2: a case-only difference is a mapping problem whose message suggests the P6 resource ID", async () => {
  readUDFValues.mockResolvedValue(udf([[1, "Elec-New-01"]]));

  const report = await runStartupChecks({ settings: makeSettings(), logger: makeLogger(), unfinished: [] });

  expect(report.problems).toHaveLength(1);
  expect(report.problems[0]).toContain('Did you mean "ELEC-NEW-01"');
  expect(report.problems[0]).toContain(OLD[1]);
  expect(report.resourceMap).toEqual([]);
});

test("AE2: the hint also works when P6 compares IDs case-insensitively (exact read returns the near-match)", async () => {
  readUDFValues.mockResolvedValue(udf([[1, "Elec-New-01"]]));
  readResources.mockImplementation(async (_c, _f, filter: string) =>
    /^\s*ObjectId IN/i.test(filter) ? [P6_RESOURCES[0]] : [{ ObjectId: 12, Id: "ELEC-NEW-01" }]
  );

  const report = await runStartupChecks({ settings: makeSettings(), logger: makeLogger(), unfinished: [] });

  expect(report.problems).toEqual([expect.stringContaining('Did you mean "ELEC-NEW-01"')]);
});

test("AE3: two old resources mapped to one existing new resource is a valid merge", async () => {
  readUDFValues.mockResolvedValue(udf([[1, "NEW-ELEC"], [2, "NEW-ELEC"]]));

  const report = await runStartupChecks({ settings: makeSettings(), logger: makeLogger(), unfinished: [] });

  expect(report.problems).toEqual([]);
  expect(report.resourceMap).toEqual([
    { ObjectId: 1, newObjectId: 10 },
    { ObjectId: 2, newObjectId: 10 }
  ]);
  expect(report.tempActualUDFTypeObjectId).toBe(99);
  expect(report.loggedIn).toBe(true);
});

test("a trailing space in the UDF value is a near-match problem", async () => {
  readUDFValues.mockResolvedValue(udf([[1, "NEW-A "]]));

  const report = await runStartupChecks({ settings: makeSettings(), logger: makeLogger(), unfinished: [] });

  expect(report.problems).toEqual([expect.stringContaining('Did you mean "NEW-A"')]);
});

test("if P6 rejects the near-match lookup the mapping is still a problem, just without a hint", async () => {
  readUDFValues.mockResolvedValue(udf([[1, "new-a"]]));
  readResources.mockImplementation(async (_c, _f, filter: string) => {
    if (/UPPER/.test(filter)) throw new Error("invalid filter");
    return /^\s*ObjectId IN/i.test(filter) ? [P6_RESOURCES[0]] : [];
  });

  const report = await runStartupChecks({ settings: makeSettings(), logger: makeLogger(), unfinished: [] });

  expect(report.problems).toEqual([expect.stringContaining('"new-a" does not match any P6 resource ID')]);
});

test("a chain (A→B, B→C) is a problem; a self-map (A→A) is a problem", async () => {
  // OLD-ELEC-01 -> OLD-ELEC-02 -> NEW-ELEC is a chain; OLD-MECH-01 -> OLD-MECH-01 maps to itself
  readUDFValues.mockResolvedValue(udf([[1, "OLD-ELEC-02"], [2, "NEW-ELEC"], [3, "OLD-MECH-01"]]));

  const report = await runStartupChecks({ settings: makeSettings(), logger: makeLogger(), unfinished: [] });

  expect(report.problems).toHaveLength(2);
  expect(report.problems).toContainEqual(expect.stringMatching(/OLD-ELEC-01 maps to OLD-ELEC-02.*Chains/));
  expect(report.problems).toContainEqual(expect.stringMatching(/OLD-MECH-01 is mapped to itself/));
  expect(report.resourceMap).toEqual([{ ObjectId: 2, newObjectId: 10 }]);
});

test("a UDF value containing a quote is a mapping problem and never reaches a P6 filter", async () => {
  readUDFValues.mockResolvedValue(udf([[1, "NEW'ELEC"], [2, "NEW-ELEC"]]));

  const report = await runStartupChecks({ settings: makeSettings(), logger: makeLogger(), unfinished: [] });

  expect(report.problems).toEqual([expect.stringContaining("contains a quote")]);
  for (const call of readResources.mock.calls) expect(call[2]).not.toContain("NEW'ELEC");
  expect(report.resourceMap).toEqual([{ ObjectId: 2, newObjectId: 10 }]);
});

test("R7: no UDF values at all is a problem and the resource lookup is skipped", async () => {
  readUDFValues.mockResolvedValue([]);

  const report = await runStartupChecks({ settings: makeSettings(), logger: makeLogger(), unfinished: [] });

  expect(report.problems).toEqual([expect.stringContaining("no resources have a value")]);
  expect(readResources).not.toHaveBeenCalled();
});

test("R9: an unreachable URL and a rejected login give different messages", async () => {
  readUDFValues.mockRejectedValueOnce(new Error("readUDFValues: Error: connect ECONNREFUSED 127.0.0.1:1"));
  const unreachable = await runStartupChecks({ settings: makeSettings(), logger: makeLogger(), unfinished: [] });

  readUDFValues.mockRejectedValueOnce(new Error("readUDFValues: Error: wsse:FailedAuthentication: Authentication failed"));
  const rejected = await runStartupChecks({ settings: makeSettings(), logger: makeLogger(), unfinished: [] });

  expect(unreachable.problems).toEqual([expect.stringContaining("can't be reached")]);
  expect(rejected.problems).toEqual([expect.stringContaining("rejected the login")]);
  expect(unreachable.loggedIn).toBe(false);
  expect(rejected.loggedIn).toBe(false);
  expect(readUDFTypeByTitle).not.toHaveBeenCalled();
});

test("R9: a password that fails to decrypt, or decrypts to nothing, points at the key and contacts no P6", async () => {
  getP6Settings.mockRejectedValueOnce(new Error("getSettings: Error: Malformed UTF-8 data"));
  const thrown = await runStartupChecks({ settings: makeSettings(), logger: makeLogger(), unfinished: [] });

  getP6Settings.mockImplementationOnce(async (settings) => ({ ...settings.P6, password: "" }));
  const empty = await runStartupChecks({ settings: makeSettings(), logger: makeLogger(), unfinished: [] });

  expect(thrown.problems).toEqual([expect.stringContaining("RES_PRIVATE_KEY")]);
  expect(empty.problems).toEqual([expect.stringContaining("RES_PRIVATE_KEY")]);
  expect(readUDFValues).not.toHaveBeenCalled();
});

test("R19: blank credentials with nobody present is a problem and nothing is asked for or read from P6", async () => {
  const report = await runStartupChecks({
    settings: makeSettings({ credentialsPromptNeeded: true }),
    logger: makeLogger(),
    unfinished: []
  });

  expect(report.problems).toEqual([expect.stringContaining("username or password is blank")]);
  expect(getP6Settings).not.toHaveBeenCalled();
  expect(readUDFValues).not.toHaveBeenCalled();
});

test("R22: no projects marked for transformation is a warning, not a problem", async () => {
  readProjectCodeAssignments.mockResolvedValue([]);

  const report = await runStartupChecks({ settings: makeSettings(), logger: makeLogger(), unfinished: [] });

  expect(report.problems).toEqual([]);
  expect(report.warnings).toEqual([expect.stringContaining("no projects are marked")]);
});

test.each([undefined, "", "  "])(
  "a settings-file password with RES_PRIVATE_KEY %p is a problem naming the key; nothing is decrypted or read from P6",
  async (key) => {
    if (key === undefined) delete process.env.RES_PRIVATE_KEY;
    else process.env.RES_PRIVATE_KEY = key;

    const report = await runStartupChecks({ settings: makeSettings(), logger: makeLogger(), unfinished: [] });

    expect(report.problems).toEqual([expect.stringContaining("RES_PRIVATE_KEY is not set")]);
    expect(getP6Settings).not.toHaveBeenCalled();
    expect(createP6Client).not.toHaveBeenCalled();
    expect(readUDFValues).not.toHaveBeenCalled();
  }
);

test("credentials typed at the prompt don't need RES_PRIVATE_KEY", async () => {
  delete process.env.RES_PRIVATE_KEY;
  process.stdin.isTTY = true;
  process.stdout.isTTY = true;
  getP6Settings.mockImplementationOnce(async (settings) => ({ ...settings.P6, password: "typed" }));

  const report = await runStartupChecks({
    settings: makeSettings({ credentialsPromptNeeded: true }),
    logger: makeLogger(),
    unfinished: []
  });

  expect(getP6Settings).toHaveBeenCalledTimes(1);
  expect(report.problems).toEqual([]);
});
