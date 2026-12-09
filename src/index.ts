import dotenv from "dotenv";
import { Mode, parseMode, runPaths } from "./cliArgs.js";
import { createLogger } from "./createLogger.js";
import { runEncryptMode } from "./encryption.js";
import { main } from "./main.js";
import { createRunOutcome, runWithExitLayer } from "./runOutcome.js";
import { getSettings } from "./Settings.js";
import { validateSettings } from "./validateSettings.js";

const baseDir = process.argv[2] || process.cwd();
const { settingsPath, envPath, curvesPath } = runPaths(baseDir);

//an unknown mode stops before settings are read or P6 is touched, so a typo never starts a real run
const parsedMode = parseMode(process.argv[3]);
if ("error" in parsedMode) {
  console.error(parsedMode.error);
  process.exitCode = 1;
} else {
  start(parsedMode.mode);
}

function start(mode: Mode) {
  //.env next to settings.yaml; a RES_PRIVATE_KEY already set in the environment is kept
  dotenv.config({ path: envPath });

  //load settings from the settings file either from same directory as the application, or specified via command line.
  //They are checked before logging starts, so problems with them, or with reading the file, go to the console.
  let rawSettings;
  let settings;
  let settingsWarnings: string[] = [];
  let logger;
  try {
    rawSettings = getSettings(settingsPath);
    const validation = validateSettings(rawSettings);
    settingsWarnings = validation.warnings;
    if (validation.settings) {
      settings = validation.settings;
      logger = createLogger(settings);
    } else {
      console.error(
        `RTU could not start. Fix these problems in ${settingsPath}:\n` +
          [...validation.problems, ...validation.warnings].map((line) => `  - ${line}`).join("\n")
      );
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(`RTU could not start: ${error}`);
    process.exitCode = 1;
  }

  if (logger) {
    //unknown setting names were kept until the logger existed
    settingsWarnings.forEach((warning) => logger.warn({ label: "settings", message: warning }));

    const outcome = createRunOutcome(mode === "dry-run");
    void runWithExitLayer(
      async () => {
        if (mode === "encrypt") {
          //write back what the file holds, not the typed copy, so the file keeps its own values and names
          await runEncryptMode(settingsPath, rawSettings, outcome, logger);
        } else {
          await main(logger, settings, outcome.isDryRun, outcome, curvesPath);
        }
      },
      outcome,
      logger,
      curvesPath
    );
  }
}
