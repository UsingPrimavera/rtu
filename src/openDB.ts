import { existsSync, readFileSync } from "fs";
import { Low } from "lowdb";
import { JSONFile } from "lowdb/node";
import { Data, DataProject } from "./types/types.js";

/**
 * creates a json file if it doesn't exist, then opens and returns it to persist necessary project data
 * @returns lowdb instance
 */
export async function openDB(path): Promise<Low<Data>> {
  const adapter = new JSONFile<Data>(path);
  const db = new Low(adapter, { projects: [] });
  await db.read();
  db.data ||= { projects: [] };
  return db;
}

/**
 * Reads the projects in curves.json for a dry-run. It returns plain data and has no write path, so a
 * dry-run can't change the file (R20). A missing file means no unfinished projects; a file that can't
 * be read or parsed throws, because P6 may be partly changed and the caller must not report it as clean.
 */
export function readProjectsReadOnly(path: string): DataProject[] {
  if (!existsSync(path)) return [];
  const data = JSON.parse(readFileSync(path, "utf8"));
  return Array.isArray(data?.projects) ? data.projects : [];
}
