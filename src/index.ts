import dotenv from "dotenv";
import { createLogger } from "./createLogger.js";
import { encryptPassword } from "./encryption.js";
import { main } from "./main.js";
import { getSettings } from "./Settings.js";

let settingsPath = `${process.argv[2] || process.cwd()}/settings.yaml`;
let encryptFlag = process.argv[3];
let envPath = `${settingsPath}/.env`;

dotenv.config({ path: envPath });

//load settings from the settings file either from same directory as the application, or specified via command line
const settings = getSettings(settingsPath);

const logger = createLogger(settings);

if (encryptFlag === "encrypt") {
  encryptPassword(settingsPath, settings);
} else {
  main(logger, settings, encryptFlag === "dry-run");
}
