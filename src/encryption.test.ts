import { jest } from "@jest/globals";
import inquirer from "inquirer";
import { doEncrypt, encryptPassword } from "./encryption.js";
import { getSettings } from "./Settings.js";

process.argv[2] = "encrypt";
test("encryptPassword test", async () => {
  //@ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ username: "user", password: "pass" });
  const settings = getSettings(`${process.cwd()}/tests/settings-test.yaml`);
  await expect(
    encryptPassword(`${process.cwd()}/tests/settings-test.yaml`, settings)
  ).resolves.not.toThrow();
});

test("doEncrypt error test", async () => {
  inquirer.prompt = jest.fn().mockImplementation(() => {
    throw new Error();
  });
  await expect(
    doEncrypt(getSettings(`${process.cwd()}/tests/settings-test.yaml`))
  ).rejects.toThrowError();
});

test("doEncrypt private key undefined", async () => {
  //@ts-ignore
  inquirer.prompt = jest.fn().mockResolvedValue({ username: "user", password: "pass" });
  process.env.RES_PRIVATE_KEY = undefined;
  await expect(
    doEncrypt(getSettings(`${process.cwd()}/tests/settings-test.yaml`))
  ).resolves.not.toThrowError();
});
