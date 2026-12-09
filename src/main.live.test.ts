import { jest } from "@jest/globals";
import { createLogger } from "./createLogger.js";
import { main } from "./main.js";
import { getSettings } from "./Settings.js";
import { validateSettings } from "./validateSettings.js";

jest.setTimeout(60000);

// Needs a live P6 server and a real settings.yaml; the mocked main tests are in main.test.ts.
test("index test", async () => {
  const settings = validateSettings(getSettings(`${process.cwd()}/settings.yaml`)).settings!;
  const logger = createLogger(settings);
  const outcome = await main(logger, settings);
  expect(outcome.startupProblems).toEqual([]);
});
