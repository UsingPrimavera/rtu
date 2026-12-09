/** What the mode argument asks for: a real run, a dry-run, or encrypting the password. */
export type Mode = "run" | "dry-run" | "encrypt";

/**
 * Reads the mode argument (argv[3]). Only no mode, "dry-run" and "encrypt" are accepted, exactly as
 * written: anything else is an error, so a mistyped mode never starts a real transformation.
 */
export function parseMode(arg: string | undefined): { mode: Mode } | { error: string } {
  if (arg === undefined || arg === "") return { mode: "run" };
  if (arg === "dry-run" || arg === "encrypt") return { mode: arg };
  return {
    error: `RTU could not start: unknown mode "${arg}" (use dry-run or encrypt, or no mode for a real run)`
  };
}

/** settings.yaml, .env and curves.json all sit in the same folder. */
export function runPaths(baseDir: string) {
  return {
    settingsPath: `${baseDir}/settings.yaml`,
    envPath: `${baseDir}/.env`,
    curvesPath: `${baseDir}/curves.json`
  };
}
