import { jest } from "@jest/globals";
import inquirer from "inquirer";
import { AppError } from "./AppError.js";
import { getCreds } from "./getCreds.js";
import { getSettings } from "./Settings.js";
jest.mock("inquirer");

// Jest runs without a console, so tests that expect the prompt arrange a person being present.
const savedTTY = { stdin: process.stdin.isTTY, stdout: process.stdout.isTTY };
function setPersonPresent(present: boolean) {
  process.stdin.isTTY = present as true;
  process.stdout.isTTY = present as true;
}
afterEach(() => {
  process.stdin.isTTY = savedTTY.stdin;
  process.stdout.isTTY = savedTTY.stdout;
});

test("user input", async () => {
  setPersonPresent(true);
  //@ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ username: "user", password: "pass" });
  const settings = getSettings(`${process.cwd()}/tests/settings-invalid.yaml`);
  const creds = await getCreds(settings);
  expect(creds).toContainKeys(["P6", "Settings", "Log"]);

  expect(creds.P6).toEqual(
    expect.objectContaining({
      username: "user",
      password: "pass",
      databaseInstanceId: expect.any(String)
    })
  );
});

//mocking prompt error to ensure that any error in the input is caught
test("error", async () => {
  setPersonPresent(true);
  //@ts-ignore
  inquirer.prompt = jest.fn().mockImplementation(() => {
    throw new Error();
  });
  const settings = getSettings(`${process.cwd()}/tests/settings-invalid.yaml`);
  await expect(getCreds(settings)).rejects.toThrow();
});

test("with nobody present it refuses without prompting (R19)", async () => {
  setPersonPresent(false);
  //@ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ username: "user", password: "pass" });
  const settings = getSettings(`${process.cwd()}/tests/settings-invalid.yaml`);
  await expect(getCreds(settings)).rejects.toThrow(AppError);
  expect(inquirer.prompt).not.toHaveBeenCalled();
});
