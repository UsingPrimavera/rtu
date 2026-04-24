import CryptoJS from "crypto-js";
import { AppError } from "./AppError.js";
import { decrypt } from "./encryption.js";
import { getCreds } from "./getCreds.js";
import { Settings } from "./Settings.js";

export async function getP6Settings(settings: Settings) {
  try {
    if (settings.P6.password === null || settings.P6.username === null) {
      const newP6Settings = (await getCreds(settings)).P6;
      return newP6Settings;
    } else {
      let iv = settings.P6.password.slice(0, 32);
      let pw = settings.P6.password.slice(32, -1);
      /*istanbul ignore next*/
      let decrypted = decrypt(process.env.RES_PRIVATE_KEY || "", iv, pw);

      settings.P6.password = decrypted.toString(CryptoJS.enc.Utf8);

      return settings.P6;
    }
  } catch (error) {
    /*istanbul ignore next*/
    throw new AppError("getSettings", `${error}`);
  }
}
