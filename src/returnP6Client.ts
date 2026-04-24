import { createP6Client } from "./createP6Client.js";
import { getP6Settings } from "./getP6Settings.js";
import { getSettings } from "./Settings.js";

export async function returnP6Client(path) {
  const settings = getSettings(path);
  const p6Settings = await getP6Settings(settings);
  return createP6Client(p6Settings);
}
