import { jest } from "@jest/globals";
import { readFileSync } from "fs";
import inquirer from "inquirer";
import { AppError } from "./AppError.js";
import { doEncrypt, encryptPassword, runEncryptMode } from "./encryption.js";
import { createRunOutcome, exitCodeFor } from "./runOutcome.js";
import { getSettings } from "./Settings.js";

// Jest runs without a console, so tests that expect the prompt arrange a person being present.
const savedTTY = { stdin: process.stdin.isTTY, stdout: process.stdout.isTTY };
function setPersonPresent(present: boolean) {
  process.stdin.isTTY = present as true;
  process.stdout.isTTY = present as true;
}
const savedKey = process.env.RES_PRIVATE_KEY;
afterEach(() => {
  process.stdin.isTTY = savedTTY.stdin;
  process.stdout.isTTY = savedTTY.stdout;
  if (savedKey === undefined) delete process.env.RES_PRIVATE_KEY;
  else process.env.RES_PRIVATE_KEY = savedKey;
});

const settingsPath = `${process.cwd()}/tests/settings-test.yaml`;

process.argv[2] = "encrypt";
test("encryptPassword test", async () => {
  setPersonPresent(true);
  //@ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ username: "user", password: "pass" });
  const settings = getSettings(settingsPath);
  await expect(encryptPassword(settingsPath, settings)).resolves.not.toThrow();
});

test("doEncrypt error test", async () => {
  setPersonPresent(true);
  //@ts-ignore
  inquirer.prompt = jest.fn().mockImplementation(() => {
    throw new Error();
  });
  await expect(doEncrypt(getSettings(settingsPath))).rejects.toThrowError();
});

test("doEncrypt private key undefined", async () => {
  setPersonPresent(true);
  //@ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ username: "user", password: "pass" });
  process.env.RES_PRIVATE_KEY = undefined;
  await expect(doEncrypt(getSettings(settingsPath))).resolves.not.toThrowError();
});

test("doEncrypt with nobody present refuses without prompting", async () => {
  setPersonPresent(false);
  //@ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ pass: "pass" });
  await expect(doEncrypt(getSettings(settingsPath))).rejects.toThrow(AppError);
  expect(inquirer.prompt).not.toHaveBeenCalled();
});

test("encrypt mode with nobody present ends with outcome 1, a message, no prompt and no file change (R19)", async () => {
  setPersonPresent(false);
  //@ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ pass: "pass" });
  const logger = { error: jest.fn() };
  const outcome = createRunOutcome(false);
  const before = readFileSync(settingsPath, "utf8");

  await runEncryptMode(settingsPath, getSettings(settingsPath), outcome, logger);

  expect(inquirer.prompt).not.toHaveBeenCalled();
  expect(outcome.startupProblems).toHaveLength(1);
  expect(JSON.stringify(logger.error.mock.calls)).toContain("nobody");
  expect(exitCodeFor(outcome, 0)).toBe(1);
  expect(readFileSync(settingsPath, "utf8")).toBe(before);
});

test("encrypt mode with a person present prompts and records no problem", async () => {
  setPersonPresent(true);
  process.env.RES_PRIVATE_KEY = "test-key";
  //@ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ pass: "pass" });
  const logger = { error: jest.fn() };
  const outcome = createRunOutcome(false);

  await runEncryptMode(settingsPath, getSettings(settingsPath), outcome, logger);

  expect(inquirer.prompt).toHaveBeenCalledTimes(1);
  expect(outcome.startupProblems).toHaveLength(0);
});

test.each([undefined, "", "   "])(
  "encrypt mode with RES_PRIVATE_KEY %p is a startup problem: exit 1, no prompt, no file change",
  async (key) => {
    setPersonPresent(true);
    if (key === undefined) delete process.env.RES_PRIVATE_KEY;
    else process.env.RES_PRIVATE_KEY = key;
    //@ts-ignore
    inquirer.prompt = jest.fn().mockResolvedValue({ pass: "pass" });
    const logger = { error: jest.fn() };
    const outcome = createRunOutcome(false);
    const before = readFileSync(settingsPath, "utf8");

    await runEncryptMode(settingsPath, getSettings(settingsPath), outcome, logger);

    const message = "RES_PRIVATE_KEY is not set, so the password can't be encrypted. settings.yaml was not changed.";
    expect(inquirer.prompt).not.toHaveBeenCalled();
    expect(outcome.startupProblems).toEqual([message]);
    expect(logger.error).toHaveBeenCalledWith({ label: "encrypt", message });
    expect(exitCodeFor(outcome, 0)).toBe(1);
    expect(readFileSync(settingsPath, "utf8")).toBe(before);
  }
);
