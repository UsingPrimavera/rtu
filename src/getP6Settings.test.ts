import { jest } from "@jest/globals";
import inquirer from "inquirer";
import { getP6Settings } from "./getP6Settings.js";
import { getSettings } from "./Settings.js";
jest.mock("inquirer");

test("user input", async () => {
  //@ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ username: "user", password: "pass" });
  const settings = getSettings(`${process.cwd()}/tests/settings-blank-creds.yaml`);
  const p6Settings = await getP6Settings(settings);

  expect(p6Settings).toEqual(
    expect.objectContaining({
      username: "user",
      password: "pass",
      databaseInstanceId: expect.any(String)
    })
  );
});
