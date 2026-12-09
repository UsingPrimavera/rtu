import dotenv from "dotenv";
import { createLogger } from "./createLogger.js";
import { encryptPassword } from "./encryption.js";
import { main } from "./main.js";
import { createRunOutcome, runWithExitLayer } from "./runOutcome.js";
import { getSettings } from "./Settings.js";

const baseDir = process.argv[2] || process.cwd();
let settingsPath = `${baseDir}/settings.yaml`;
let mode = process.argv[3];
let envPath = `${settingsPath}/.env`;
const curvesPath = `${baseDir}/curves.json`;

dotenv.config({ path: envPath });

//load settings from the settings file either from same directory as the application, or specified via command line.
//Logging can't start without them, so a failure here goes to the console.
let settings;
let logger;
try {
  settings = getSettings(settingsPath);
  logger = createLogger(settings);
} catch (error) {
  console.error(`RTU could not start: ${error}`);
  process.exitCode = 1;
}

if (logger) {
  const outcome = createRunOutcome(mode === "dry-run");
  void runWithExitLayer(
    async () => {
      if (mode === "encrypt") {
        await encryptPassword(settingsPath, settings);
      } else {
        await main(logger, settings, outcome.isDryRun, outcome);
      }
    },
    outcome,
    logger,
    curvesPath
  );
}
