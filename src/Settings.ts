import { readFileSync, writeFileSync } from "fs";
import yaml from "yaml";
import { AppError } from "./AppError.js";

const {parse, stringify} = yaml


export const LOGGING_LEVELS = ["error", "info", "debug"] as const;
export type LoggingLevel = (typeof LOGGING_LEVELS)[number];

/**
 * The settings file as parsed: failsafe YAML, so every value is a string and blanks are "".
 * Unchecked, so pass it to validateSettings before use. Left as `any` so callers that still pass
 * parsed settings straight through (some tests) keep compiling.
 */
export type RawSettings = any;

/** Settings after validateSettings has checked them and converted them to real types. */
export interface Settings {
  P6: {
    url: string; //P6 web services url, checked to be an http(s) address. Runs separately to the P6 deployment
    username: string; //P6 username, "" when left blank
    password: string; //P6 password (encrypted in the file), "" when left blank
    databaseInstanceId: number; //P6 databaseInstanceId from adminpv
    tempActualsUDFTitle: string;
    transformProjectCodeTitle: string;
    transformProjectCodeValue: string;
    newResourceUDFTitle: string;
    nonce: boolean;
    timestamp: boolean;
    created: boolean;
  };
  Log: {
    filepath: string; //checked to exist, or be creatable, and be writable
  };
  Settings: {
    loggingLevel: LoggingLevel;
    logToConsole: boolean; //false when left out
    updatePeriods: boolean; //false when left out
  };
  /** username or password left blank, so they must be asked for at startup (R19) */
  credentialsPromptNeeded: boolean;
}

/**
 *
 * @param path file directory of the settings.yaml file
 * @returns the file as parsed, not yet validated. Pass it to validateSettings before use.
 */
export function getSettings(path: string): RawSettings {
  try {
    let settings = parse(readFileSync(path, "utf-8"), {schema: "failsafe"});
    
    return settings;
  } catch (error) {
    throw new AppError("getSettings", `${error}`);
  }
}

/**
 *
 * @param path file directory of the settings.yaml file
 * @returns a JSON object version of the file
 */
export function writeSettings(path: string, data: RawSettings): void {
  try {
    writeFileSync(`${path}`, stringify(data));
  } catch (error) {
    /*istanbul ignore next - difficult to test*/
    throw new AppError("writeSettings", `${error}`);
  }
}
