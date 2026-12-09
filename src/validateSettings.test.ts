import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { getSettings } from "./Settings.js";
import { validateSettings } from "./validateSettings.js";

/** a complete, valid settings object as the failsafe YAML parser returns it: every value a string */
function validRaw(): any {
  return {
    P6: {
      url: "https://example.com/p6ws",
      username: "user",
      password: "secret",
      databaseInstanceId: "1",
      tempActualsUDFTitle: "Temp Actual",
      transformProjectCodeTitle: "Transform",
      transformProjectCodeValue: "Yes",
      newResourceUDFTitle: "New Resource ID",
      nonce: "true",
      timestamp: "true",
      created: "true"
    },
    Log: { filepath: tmpdir() },
    Settings: { loggingLevel: "info", logToConsole: "true", updatePeriods: "false" }
  };
}

test("a valid file gives typed settings, no problems and no warnings", () => {
  const result = validateSettings(validRaw());
  expect(result.problems).toEqual([]);
  expect(result.warnings).toEqual([]);
  expect(result.settings).toEqual({
    P6: {
      url: "https://example.com/p6ws",
      username: "user",
      password: "secret",
      databaseInstanceId: 1,
      tempActualsUDFTitle: "Temp Actual",
      transformProjectCodeTitle: "Transform",
      transformProjectCodeValue: "Yes",
      newResourceUDFTitle: "New Resource ID",
      nonce: true,
      timestamp: true,
      created: true
    },
    Log: { filepath: tmpdir() },
    Settings: { loggingLevel: "info", logToConsole: true, updatePeriods: false },
    credentialsPromptNeeded: false
  });
});

test("AE7: an unknown key updatePeriod gives one warning naming it and no problem", () => {
  const raw = validRaw();
  raw.Settings.updatePeriod = "true";
  const result = validateSettings(raw);
  expect(result.problems).toEqual([]);
  expect(result.warnings).toHaveLength(1);
  expect(result.warnings[0]).toContain("Settings.updatePeriod");
  expect(result.settings).toBeDefined();
});

test("an unknown section is a warning, not a problem", () => {
  const raw = validRaw();
  raw.Extra = { a: "1" };
  const result = validateSettings(raw);
  expect(result.problems).toEqual([]);
  expect(result.warnings).toEqual([expect.stringContaining("Extra")]);
});

test("every required P6 key missing gives one problem per key, in a single result", () => {
  const raw = validRaw();
  raw.P6 = {};
  const result = validateSettings(raw);
  const required = [
    "url",
    "databaseInstanceId",
    "tempActualsUDFTitle",
    "transformProjectCodeTitle",
    "transformProjectCodeValue",
    "newResourceUDFTitle",
    "nonce",
    "timestamp",
    "created"
  ];
  expect(result.problems).toHaveLength(required.length);
  required.forEach((key) =>
    expect(result.problems).toContainEqual(expect.stringContaining(`P6.${key}`))
  );
  expect(result.settings).toBeUndefined();
});

test("a blank required value is a problem", () => {
  const raw = validRaw();
  raw.P6.tempActualsUDFTitle = "";
  expect(validateSettings(raw).problems).toEqual([
    expect.stringContaining("P6.tempActualsUDFTitle")
  ]);
});

test("missing sections are reported, and an empty file is a problem", () => {
  expect(validateSettings({}).problems).toEqual(
    expect.arrayContaining([
      expect.stringContaining("P6.url"),
      expect.stringContaining("Log.filepath"),
      expect.stringContaining("Settings.loggingLevel")
    ])
  );
  expect(validateSettings(null).problems).toHaveLength(1);
  expect(validateSettings("just text").problems).toHaveLength(1);
});

test("databaseInstanceId: abc gives a 'must be a number' problem", () => {
  const raw = validRaw();
  raw.P6.databaseInstanceId = "abc";
  const result = validateSettings(raw);
  expect(result.problems).toEqual([expect.stringMatching(/P6\.databaseInstanceId must be a number/)]);
});

test("nonce: false arrives as boolean false; nonce: maybe is a problem", () => {
  const raw = validRaw();
  raw.P6.nonce = "false";
  raw.P6.timestamp = "False";
  expect(validateSettings(raw).settings?.P6.nonce).toBe(false);
  expect(validateSettings(raw).settings?.P6.timestamp).toBe(false);

  raw.P6.nonce = "maybe";
  const result = validateSettings(raw);
  expect(result.problems).toEqual([expect.stringMatching(/P6\.nonce must be true or false/)]);
});

test("logToConsole and updatePeriods default to false when left out", () => {
  const raw = validRaw();
  delete raw.Settings.logToConsole;
  delete raw.Settings.updatePeriods;
  const result = validateSettings(raw);
  expect(result.problems).toEqual([]);
  expect(result.settings?.Settings.logToConsole).toBe(false);
  expect(result.settings?.Settings.updatePeriods).toBe(false);
});

test("loggingLevel: verbose is a problem naming the allowed values", () => {
  const raw = validRaw();
  raw.Settings.loggingLevel = "verbose";
  const result = validateSettings(raw);
  expect(result.problems).toHaveLength(1);
  expect(result.problems[0]).toContain("Settings.loggingLevel");
  expect(result.problems[0]).toContain("error, info, debug");
});

test("a url that is not a web address is a problem", () => {
  const raw = validRaw();
  raw.P6.url = "ws url";
  expect(validateSettings(raw).problems).toEqual([expect.stringContaining("P6.url")]);
  raw.P6.url = "ftp://example.com/p6ws";
  expect(validateSettings(raw).problems).toEqual([expect.stringContaining("P6.url")]);
});

test("a blank password yields 'prompt needed', not a problem", () => {
  const raw = validRaw();
  raw.P6.password = "";
  const result = validateSettings(raw);
  expect(result.problems).toEqual([]);
  expect(result.settings?.credentialsPromptNeeded).toBe(true);
});

test("a missing username yields 'prompt needed', not a problem", () => {
  const raw = validRaw();
  delete raw.P6.username;
  const result = validateSettings(raw);
  expect(result.problems).toEqual([]);
  expect(result.settings?.credentialsPromptNeeded).toBe(true);
  expect(result.settings?.P6.username).toBe("");
});

describe("log folder", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "rtu-validate-"));
  });
  afterEach(() => {
    chmodSync(dir, 0o755);
    rmSync(dir, { recursive: true, force: true });
  });

  test("a folder that does not exist yet but can be created is fine", () => {
    const raw = validRaw();
    raw.Log.filepath = join(dir, "logs", "nested");
    expect(validateSettings(raw).problems).toEqual([]);
  });

  test("a relative folder is resolved against the given working directory", () => {
    const raw = validRaw();
    raw.Log.filepath = "logs";
    expect(validateSettings(raw, { cwd: dir }).problems).toEqual([]);
  });

  test("a path that is a file, not a folder, is a problem", () => {
    const file = join(dir, "afile");
    writeFileSync(file, "x");
    const raw = validRaw();
    raw.Log.filepath = file;
    expect(validateSettings(raw).problems).toEqual([expect.stringContaining("Log.filepath")]);
  });

  // root can write anywhere, so the permission check can't be shown when running as root
  const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
  (isRoot ? test.skip : test)("an unwritable log folder is a problem", () => {
    const locked = join(dir, "locked");
    mkdirSync(locked);
    chmodSync(locked, 0o555);
    const raw = validRaw();
    raw.Log.filepath = locked;
    expect(validateSettings(raw).problems).toEqual([
      expect.stringMatching(/Log\.filepath.*can't be written to/)
    ]);
    // and a folder that would have to be created inside it can't be created
    raw.Log.filepath = join(locked, "logs");
    expect(validateSettings(raw).problems).toEqual([
      expect.stringMatching(/Log\.filepath.*can't be created/)
    ]);
    chmodSync(locked, 0o755);
  });
});

test("all problems are reported together", () => {
  const raw = validRaw();
  raw.P6.databaseInstanceId = "abc";
  raw.P6.nonce = "maybe";
  raw.Settings.loggingLevel = "verbose";
  expect(validateSettings(raw).problems).toHaveLength(3);
});

test("the template settings file validates with no problems", () => {
  const raw = getSettings(`${process.cwd()}/settings - template.yaml`);
  const result = validateSettings(raw, { cwd: tmpdir() });
  expect(result.problems).toEqual([]);
  expect(result.warnings).toEqual([]);
  // the template leaves username and password blank
  expect(result.settings?.credentialsPromptNeeded).toBe(true);
});
