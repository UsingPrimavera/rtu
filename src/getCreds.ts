import inquirer from "inquirer";
import { Settings } from "./Settings.js";

export async function getCreds(settings: Settings): Promise<Settings> {
  try {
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
  } catch (error) {
    throw error;
  }
}
