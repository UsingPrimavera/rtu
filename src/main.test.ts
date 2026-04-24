import { jest } from "@jest/globals";
import { AppError } from "./AppError.js";
import { createLogger } from "./createLogger.js";
import { compareResourceCount, main } from "./main.js";
import { getSettings } from "./Settings.js";

jest.setTimeout(60000);

test("index test", async () => {
  // process.argv[2] = "P:/P/resource-transformation-utility-sourcecode/sourcecode"
  const settings = getSettings(`${process.cwd()}/settings.yaml`);
  const logger = createLogger(settings);
  await expect(main(logger, settings)).resolves.not.toThrow();
});

test("no resources assigned with UDF", async () => {
  const settings = getSettings(`${process.cwd()}/tests/settings-test-res.yaml`);
  const logger = createLogger(settings);
  await expect(main(logger, settings)).rejects.toThrow(AppError);
});

test("different number of original and new resources", async () => {
  expect(() => compareResourceCount([{}], [])).toThrow(
    new AppError("main", "0 original resources returned, but 1 new resources returned")
  );
  expect(() => compareResourceCount([], [{ ForeignObjectId: 1, UDFTypeObjectId: 1 }])).toThrow(
    new AppError("main", "1 original resources returned, but 0 new resources returned")
  );
});
