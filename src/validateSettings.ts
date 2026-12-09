import { accessSync, constants, existsSync, statSync } from "fs";
import { dirname, resolve } from "path";
import { LOGGING_LEVELS, LoggingLevel, Settings } from "./Settings.js";

export type SettingsValidation = {
  /** typed settings, present only when there are no problems */
  settings?: Settings;
  /** problems that stop the run before logging or any P6 connection (R3) */
  problems: string[];
  /** unknown setting names (R10); logged once the logger exists */
  warnings: string[];
};

type FieldKind = "text" | "credential" | "number" | "boolean" | "url" | "level" | "folder";
type Field = { kind: FieldKind; required: boolean };

const required = (kind: FieldKind): Field => ({ kind, required: true });
const optional = (kind: FieldKind): Field => ({ kind, required: false });

/** every setting the tool knows, by section */
const SHAPE: Record<string, Record<string, Field>> = {
  P6: {
    url: required("url"),
    username: optional("credential"),
    password: optional("credential"),
    databaseInstanceId: required("number"),
    tempActualsUDFTitle: required("text"),
    transformProjectCodeTitle: required("text"),
    transformProjectCodeValue: required("text"),
    newResourceUDFTitle: required("text"),
    nonce: required("boolean"),
    timestamp: required("boolean"),
    created: required("boolean")
  },
  Log: {
    filepath: required("folder")
  },
  Settings: {
    loggingLevel: required("level"),
    logToConsole: optional("boolean"),
    updatePeriods: optional("boolean")
  }
};

function isMap(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Checks that the log folder exists and can be written to, or, if it doesn't exist yet,
 * that the nearest existing folder above it can be written to so it can be created.
 */
function checkLogFolder(name: string, folder: string, cwd: string): string | undefined {
  const full = resolve(cwd, folder);
  let existing = full;
  while (!existsSync(existing)) {
    const parent = dirname(existing);
    if (parent === existing) return `${name}: no part of the path ${full} exists`;
    existing = parent;
  }
  if (!statSync(existing).isDirectory()) {
    return `${name}: ${existing} is a file, not a folder`;
  }
  try {
    accessSync(existing, constants.W_OK);
  } catch {
    return existing === full
      ? `${name}: the folder ${full} can't be written to`
      : `${name}: the folder ${full} can't be created because ${existing} can't be written to`;
  }
  return undefined;
}

/**
 * Validates settings as parsed by getSettings (YAML failsafe schema, so every value is a string and
 * blanks are "") and converts them to real types (KTD3). Pure apart from read-only checks on the log
 * folder. All problems are collected and returned together.
 */
export function validateSettings(raw: unknown, options: { cwd?: string } = {}): SettingsValidation {
  const cwd = options.cwd ?? process.cwd();
  const problems: string[] = [];
  const warnings: string[] = [];

  if (!isMap(raw)) {
    return {
      problems: ["the settings file is empty or is not a list of settings in P6, Log and Settings sections"],
      warnings
    };
  }

  const typed: Record<string, Record<string, unknown>> = {};

  for (const [section, fields] of Object.entries(SHAPE)) {
    const values = raw[section];
    if (values !== undefined && values !== null && values !== "" && !isMap(values)) {
      problems.push(`${section} must be a section containing settings`);
      continue;
    }
    const given = isMap(values) ? values : {};
    typed[section] = {};

    for (const [key, field] of Object.entries(fields)) {
      const name = `${section}.${key}`;
      const value = given[key];
      const text = typeof value === "string" ? value.trim() : undefined;

      if (value !== undefined && value !== null && typeof value !== "string") {
        problems.push(`${name} must be a single value`);
        continue;
      }
      if (text === undefined || text === "") {
        if (field.kind === "credential") typed[section][key] = "";
        else if (field.required) problems.push(`${name} is missing or blank`);
        else if (field.kind === "boolean") typed[section][key] = false;
        continue;
      }

      switch (field.kind) {
        case "text":
        case "credential":
          typed[section][key] = text;
          break;
        case "number":
          if (/^\d+$/.test(text)) typed[section][key] = Number(text);
          else problems.push(`${name} must be a number (it is "${text}")`);
          break;
        case "boolean": {
          const lower = text.toLowerCase();
          if (lower === "true" || lower === "false") typed[section][key] = lower === "true";
          else problems.push(`${name} must be true or false (it is "${text}")`);
          break;
        }
        case "level": {
          const lower = text.toLowerCase();
          if ((LOGGING_LEVELS as readonly string[]).includes(lower)) typed[section][key] = lower as LoggingLevel;
          else problems.push(`${name} must be one of ${LOGGING_LEVELS.join(", ")} (it is "${text}")`);
          break;
        }
        case "url": {
          let url: URL | undefined;
          try {
            url = new URL(text);
          } catch {
            url = undefined;
          }
          if (url && (url.protocol === "http:" || url.protocol === "https:")) typed[section][key] = text;
          else problems.push(`${name} must be a web address starting http:// or https:// (it is "${text}")`);
          break;
        }
        case "folder": {
          const problem = checkLogFolder(name, text, cwd);
          if (problem) problems.push(problem);
          else typed[section][key] = text;
          break;
        }
      }
    }

    for (const key of Object.keys(given)) {
      if (!(key in fields)) warnings.push(`unknown setting ${section}.${key} is ignored. Check its spelling`);
    }
  }

  for (const section of Object.keys(raw)) {
    if (!(section in SHAPE)) warnings.push(`unknown settings section ${section} is ignored. Check its spelling`);
  }

  if (problems.length > 0) return { problems, warnings };

  const p6 = typed.P6 as Settings["P6"];
  const settings: Settings = {
    P6: p6,
    Log: typed.Log as Settings["Log"],
    Settings: typed.Settings as Settings["Settings"],
    credentialsPromptNeeded: p6.username === "" || p6.password === ""
  };
  return { settings, problems, warnings };
}
