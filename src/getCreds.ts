import inquirer from "inquirer";
import { AppError } from "./AppError.js";
import { isInteractive } from "./isInteractive.js";
import { Settings } from "./Settings.js";

export async function getCreds(settings: Settings): Promise<Settings> {
  // main reports blank credentials with nobody present as a startup problem before getting here (R19);
  // this keeps the prompt itself from ever waiting for input that cannot come.
  if (!isInteractive()) {
    throw new AppError("getCreds", "username or password is blank and nobody is present to type them");
  }
  let username = await inquirer.prompt([
    { type: "input", message: "enter username", name: "username" }
  ]);
  let password = await inquirer.prompt([
    {
      type: "password",
      message: "enter password",
      name: "password",
      mask: "*"
    }
  ]);
  return {
    ...settings,
    P6: {
      ...settings.P6,
      username: username.username,
      password: password.password
    }
  };
}
