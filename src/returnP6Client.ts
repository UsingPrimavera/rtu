import { AppError } from "./AppError.js";
import { createP6Client } from "./createP6Client.js";
import { getP6Settings } from "./getP6Settings.js";
import { getSettings } from "./Settings.js";
import { validateSettings } from "./validateSettings.js";

export async function returnP6Client(path) {
  const { settings, problems } = validateSettings(getSettings(path));
  if (!settings) throw new AppError("returnP6Client", problems.join("; "));
  const p6Settings = await getP6Settings(settings);
  return createP6Client(p6Settings);
}
