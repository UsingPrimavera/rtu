import CryptoJS from "crypto-js";
import inquirer from "inquirer";
import { AppError } from "./AppError.js";
import { isInteractive } from "./isInteractive.js";
import { RunOutcome } from "./runOutcome.js";
import { writeSettings } from "./Settings.js";

const encryptNeedsPerson =
  "Encrypt mode needs a person at the console to type the password, and nobody is present. The settings file was not changed.";
const encryptNeedsKey = "RES_PRIVATE_KEY is not set, so the password can't be encrypted. settings.yaml was not changed.";

/** True when RES_PRIVATE_KEY is missing or blank, so nothing can be encrypted or decrypted with it. */
export function isPrivateKeyBlank(): boolean {
  return (process.env.RES_PRIVATE_KEY ?? "").trim() === "";
}

/**
 *
 * @param key AES key
 * @param iv IV to encrypt with
 * @param text string to encrypt
 * @returns encrypted text value
 */
export function encrypt(key: string, iv: CryptoJS.lib.WordArray, text: string): string {
  let encrypted = CryptoJS.AES.encrypt(text, CryptoJS.enc.Utf8.parse(key), { iv });
  return encrypted.toString();
}

/**
 *
 * @param key AES key
 * @param iv IV the string is encrypted with
 * @param encrypted encrypted string
 * @returns unencrypted string
 */
export function decrypt(key: string, iv: string, encrypted: string): CryptoJS.lib.WordArray {
  let decrypted = CryptoJS.AES.decrypt(encrypted, CryptoJS.enc.Utf8.parse(key), {
    iv: CryptoJS.enc.Hex.parse(iv)
  });

  return decrypted;
}

/**
 *
 * @param settings application settings object
 * @returns settings object with encrypted password
 */
export async function doEncrypt(settings) {
  if (!isInteractive()) {
    throw new AppError("encrypt", encryptNeedsPerson);
  }
  try {
    let input = await inquirer.prompt([
      {
        type: "password",
        message: "enter password",
        name: "pass",
        mask: "*"
      }
    ]);

    let iv = CryptoJS.lib.WordArray.random(128 / 8);
    /*istanbul ignore next*/
    let newSettings = {
      ...settings,
      P6: {
        ...settings.P6,
        password: iv.toString() + encrypt(process.env.RES_PRIVATE_KEY || "", iv, input.pass)
      }
    };
    return newSettings;
  } catch (error) {
    throw error;
  }
}

export async function encryptPassword(settingsPath, settings) {
  const newSettings = await doEncrypt(settings);
  writeSettings(settingsPath, newSettings);
}

/**
 * Encrypt mode: with nobody present, or with no RES_PRIVATE_KEY to encrypt with, it records a
 * startup problem (exit 1) and never prompts or writes the settings file.
 */
export async function runEncryptMode(
  settingsPath: string,
  settings,
  outcome: RunOutcome,
  logger: { error: (entry: { label: string; message: string }) => unknown }
) {
  if (!isInteractive()) {
    outcome.startupProblems.push(encryptNeedsPerson);
    logger.error({ label: "encrypt", message: encryptNeedsPerson });
    return;
  }
  if (isPrivateKeyBlank()) {
    outcome.startupProblems.push(encryptNeedsKey);
    logger.error({ label: "encrypt", message: encryptNeedsKey });
    return;
  }
  await encryptPassword(settingsPath, settings);
}
