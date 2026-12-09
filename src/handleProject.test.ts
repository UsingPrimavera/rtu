import { createLogger } from "./createLogger.js";
import { createP6Client } from "./createP6Client.js";
import { getP6Settings } from "./getP6Settings.js";
import { handleProject } from "./handleProject.js";
import { openDB } from "./openDB.js";
import { getSettings } from "./Settings.js";

test("error test", async () => {
  const settings = getSettings(`${process.cwd()}/tests/settings-invalid.yaml`);
  const p6Settings = await getP6Settings(settings);
  const db = await openDB(`${process.cwd()}/curves.json`);
  const logger = createLogger(settings);
  const p6Client = createP6Client(p6Settings);
  await expect(handleProject(settings.Settings, db, logger, p6Client, 1, [], {}, false)).rejects.toThrow();
});

test("dry-run error test", async () => {
  const settings = getSettings(`${process.cwd()}/tests/settings-invalid.yaml`);
  const p6Settings = await getP6Settings(settings);
  const db = await openDB(`${process.cwd()}/curves.json`);
  const logger = createLogger(settings);
  const p6Client = createP6Client(p6Settings);
  await expect(handleProject(settings.Settings, db, logger, p6Client, 1, [], {}, false, true)).rejects.toThrow();
});
