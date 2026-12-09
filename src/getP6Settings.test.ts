import { jest } from "@jest/globals";
import inquirer from "inquirer";
import { getP6Settings } from "./getP6Settings.js";
import { getSettings } from "./Settings.js";
import { validateSettings } from "./validateSettings.js";
jest.mock("inquirer");

function loadValid(path: string) {
  const { settings, problems } = validateSettings(getSettings(path));
  expect(problems).toEqual([]);
  return settings!;
}

test("blank credentials are asked for", async () => {
  const prompt = jest.fn<() => Promise<any>>().mockResolvedValue({ username: "user", password: "pass" });
  //@ts-ignore
  inquirer.prompt = prompt;
  const settings = loadValid(`${process.cwd()}/tests/settings-blank-creds.yaml`);
  expect(settings.credentialsPromptNeeded).toBe(true);
  const p6Settings = await getP6Settings(settings);

  expect(prompt).toHaveBeenCalled();
  expect(p6Settings).toEqual(
    expect.objectContaining({
      username: "user",
      password: "pass",
      databaseInstanceId: 1,
      nonce: true
    })
  );
});

test("credentials in the file are not asked for", async () => {
  const prompt = jest.fn();
  //@ts-ignore
  inquirer.prompt = prompt;
  const settings = loadValid(`${process.cwd()}/tests/settings-test-res.yaml`);
  expect(settings.credentialsPromptNeeded).toBe(false);
  const p6Settings = await getP6Settings(settings);

  expect(prompt).not.toHaveBeenCalled();
  expect(p6Settings.username).toBe("user");
});
