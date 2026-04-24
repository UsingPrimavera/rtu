import { readFileSync, writeFileSync } from "fs";
import yaml from "yaml";
import { AppError } from "./AppError.js";

const {parse, stringify} = yaml


export interface Settings {
  P6: {
    url: string; //P6 web services url. Runs separately to the P6 deployment
    username: string; //P6 username
    password: string; //P6 password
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
    filepath: string;
  };
  Settings: {
    loggingLevel: "error" | "info" | "debug";
    logToConsole: string;
    updatePeriods?: string;
  };
}

/**
 *
 * @param path file directory of the settings.yaml file
 * @returns a JSON object version of the file
 */
export function getSettings(path: string): Settings {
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
export function writeSettings(path: string, data: Settings): void {
  try {
    writeFileSync(`${path}`, stringify(data));
  } catch (error) {
    /*istanbul ignore next - difficult to test*/
    throw new AppError("writeSettings", `${error}`);
  }
}
