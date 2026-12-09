import { format } from "fecha";
import * as winston from "winston";
import { Settings } from "./Settings";

export function createLogger(settings: Settings) {
  //log message format
  const logFormat = winston.format.printf(
    ({ level, message, label, timestamp }) => `[${level}] ${timestamp} - ${label} - ${message}`
  );
  //create console transport if set in the settings file
  const consoleTransport = settings.Settings.logToConsole == "true"
    ? [
        new winston.transports.Console({
          level: settings?.Settings?.loggingLevel,
          format: winston.format.combine(
            winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss.SSS" }),
            logFormat
          )
        })
      ]
    : [];
  //create winston logger to send log messages to. This is imported into other modules.
  //uncaught errors are handled by the exit layer in index.ts, so winston must never end the process itself
  return winston.createLogger({
    exitOnError: false,
    transports: [
      new winston.transports.File({
        level: settings?.Settings?.loggingLevel,
        format: winston.format.combine(
          winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss.SSS" }),
          logFormat
        ),
        filename: `${settings.Log.filepath + "/" + format(new Date(), "isoDate")}.log`
      }),
      ...consoleTransport
    ]
  });
}
