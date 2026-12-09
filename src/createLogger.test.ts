import { createLogger } from "./createLogger";

const settingsNoConsole = {
  P6: {
    url: "", //P6 web services url. Runs separately to the P6 deployment
    username: "", //P6 username
    password: "", //P6 password
    databaseInstanceId: 1, //P6 databaseInstanceId from adminpv
    tempActualsUDFTitle: "",
    transformProjectCodeTitle: "",
    transformProjectCodeValue: "",
    newResourceUDFTitle: "",
    nonce: true,
    timestamp: true,
    created: true
  },
  Log: {
    filepath: ""
  },
  Settings: {
    loggingLevel: "info" as const,
    logToConsole: false,
    updatePeriods: false
  },
  credentialsPromptNeeded: false
};

test("logger test ", () => {
  expect(createLogger(settingsNoConsole).transports.length).toEqual(1);
});

const settingsConsole = {
  ...settingsNoConsole,
  Settings: {
    ...settingsNoConsole.Settings,
    logToConsole: true
  }
};

test("logger test ", () => {
  expect(createLogger(settingsConsole).transports.length).toEqual(2);
});
