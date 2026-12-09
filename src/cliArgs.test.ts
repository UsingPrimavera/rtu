import { parseMode, runPaths } from "./cliArgs.js";

describe("parseMode", () => {
  test.each([undefined, ""])("no mode (%p) is a real run", (arg) => {
    expect(parseMode(arg)).toEqual({ mode: "run" });
  });

  test.each(["dry-run", "encrypt"] as const)("%s is accepted", (arg) => {
    expect(parseMode(arg)).toEqual({ mode: arg });
  });

  test.each(["dryrun", "Dry-Run", "ENCRYPT", "dry_run", " dry-run", "run"])("%p is rejected with a message", (arg) => {
    expect(parseMode(arg)).toEqual({
      error: `RTU could not start: unknown mode "${arg}" (use dry-run or encrypt, or no mode for a real run)`
    });
  });
});

describe("runPaths", () => {
  test("settings.yaml, .env and curves.json all sit in the given folder", () => {
    expect(runPaths("/data/rtu")).toEqual({
      settingsPath: "/data/rtu/settings.yaml",
      envPath: "/data/rtu/.env",
      curvesPath: "/data/rtu/curves.json"
    });
  });
});
