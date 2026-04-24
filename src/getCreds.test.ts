import { jest } from "@jest/globals";
import inquirer from "inquirer";
import { getCreds } from "./getCreds.js";
import { getSettings } from "./Settings.js";
jest.mock("inquirer");

test("user input", async () => {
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
  inquirer.prompt = jest.fn().mockImplementation(() => {
    throw new Error();
  });
  const settings = getSettings(`${process.cwd()}/tests/settings-invalid.yaml`);
  await expect(getCreds(settings)).rejects.toThrow();
});
