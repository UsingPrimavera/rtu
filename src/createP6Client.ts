import soap from "soap";
import { AppError } from "./AppError.js";
import { Settings } from "./Settings.js";
const { WSSecurity, createClientAsync } = soap;

type Client = soap.Client;

/**
 *
 * @param settings Settings imported from settings.yaml
 * @returns a function that takes a p6 web service endpoint that itself returns a SOAP Client
 * ready to be consumed.
 */
export function createP6Client(settings: Settings["P6"]) {
  return async function (endpoint: string): Promise<Client> {
    const wsSecurity = new WSSecurity(settings.username, settings.password, {
      hasNonce: settings.nonce,
      hasTimeStamp: settings.timestamp,
      hasTokenCreated: settings.created
    });
    try {
      const client = createClientAsync(settings.url + endpoint, { ignoredNamespaces: ["xsi"] });

      let p6Client = await client;

      p6Client.setSecurity(wsSecurity);
      p6Client.addSoapHeader(
        `<DatabaseInstanceId xmlns="http://xmlns.oracle.com/Primavera/P6/WS/Authentication/V1">${settings.databaseInstanceId}</DatabaseInstanceId>`
      ); //add header to request to select P6 database

      return p6Client;
    } catch (error) {
      /*istanbul ignore next*/
      throw new AppError("createP6Client", `${error}`);
    }
  };
}
