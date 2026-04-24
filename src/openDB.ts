import { Low } from "lowdb";
import { JSONFile } from "lowdb/node";
import { Data } from "./types/types.js";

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
