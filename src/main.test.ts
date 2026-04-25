import { jest } from "@jest/globals";
import inquirer from "inquirer";
import { AppError } from "./AppError.js";
import { createLogger } from "./createLogger.js";
import { compareResourceCount, main } from "./main.js";
import { getSettings } from "./Settings.js";

jest.setTimeout(60000);

jest.mock("inquirer");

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

test("abort: process.exit(0) is called before any P6 calls when checkForResume returns abort", async () => {
  // @ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ choice: "abort" });

  const savedArgv = process.argv[2];
  process.argv[2] = `${process.cwd()}/tests/fixtures/abort-test`;

  const exitSpy = jest.spyOn(process, "exit").mockImplementation((() => {}) as any);

  const settings = getSettings(`${process.cwd()}/settings.yaml`);
  const logger = createLogger(settings);
  // process.exit is a no-op mock so main continues and eventually fails on P6; suppress that error
  await main(logger, settings).catch(() => {});

  expect(exitSpy).toHaveBeenCalledWith(0);
  exitSpy.mockRestore();
  process.argv[2] = savedArgv;
});

test("dry-run: checkForResume is skipped even when curves.json has in-progress entries", async () => {
  // @ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ choice: "abort" });

  const savedArgv = process.argv[2];
  process.argv[2] = `${process.cwd()}/tests/fixtures/abort-test`;

  const settings = getSettings(`${process.cwd()}/settings.yaml`);
  const logger = createLogger(settings);
  // P6 reads will fail (no connection); suppress that error
  await main(logger, settings, true).catch(() => {});

  expect(inquirer.prompt).not.toHaveBeenCalled();
  process.argv[2] = savedArgv;
});

test("dry-run: rejects with AppError when P6 is unreachable", async () => {
  const settings = getSettings(`${process.cwd()}/tests/settings-invalid.yaml`);
  const logger = createLogger(settings);
  await expect(main(logger, settings, true)).rejects.toThrow(AppError);
});
