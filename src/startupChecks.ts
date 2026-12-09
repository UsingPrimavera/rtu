import { createP6Client } from "./createP6Client.js";
import { isPrivateKeyBlank } from "./encryption.js";
import { getP6Settings } from "./getP6Settings.js";
import { isExitPromptError, isInteractive } from "./isInteractive.js";
import { Settings } from "./Settings.js";
import { DataProject, ResourceMapEntry } from "./types/types.js";
import { readProjectCodeAssignments } from "./ws/Project/ProjectCodeAssignment/readProjectCodeAssignments.js";
import { ProjectCodeAssignment } from "./ws/Project/ProjectCodeAssignment/types.js";
import { readResources } from "./ws/Resource/readResources.js";
import { Resource } from "./ws/Resource/types.js";
import { readUDFTypeByTitle } from "./ws/UDFType/readUDFTypes.js";
import { readUDFValues } from "./ws/UDFValue/readUDFValues.js";

/** What the startup checks found. Both real runs and dry-runs use it. */
export type StartupReport = {
  /** every problem that stops a real run, reported together */
  problems: string[];
  /** worth knowing, but not a reason to stop (e.g. no projects marked for transformation) */
  warnings: string[];
  /** P6 answered the first read with the given login, so the plan can be read */
  loggedIn: boolean;
  p6Client?: ReturnType<typeof createP6Client>;
  /** old-to-new resource ObjectIds for every mapping that passed its checks */
  resourceMap: ResourceMapEntry[];
  tempActualUDFTypeObjectId?: number;
  /** projects marked for transformation */
  projects: ProjectCodeAssignment[];
};

type Logger = {
  info: (entry: { label: string; message: string }) => unknown;
  debug: (entry: { label: string; message: string }) => unknown;
};

/** Values containing a quote can't be put in a P6 filter safely, so they never reach one. */
const hasQuote = (value: string) => value.includes("'");
const normalise = (value: string) => value.trim().toUpperCase();
const quoteList = (values: string[]) => values.map((v) => `'${v}'`).join(",");

const NETWORK_ERROR =
  /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|ECONNRESET|EAI_AGAIN|socket hang up|getaddrinfo|status code 404|404 Not Found/i;
const LOGIN_ERROR = /authenticat|unauthori[sz]ed|status code 401|\b401\b|invalid user|user ?name or password|login|credential/i;

/** Says whether a failed first P6 read was unreachable P6, a rejected login, or something else. */
export function classifyLoginFailure(error: unknown, url: string): string {
  const text = `${error}`;
  if (NETWORK_ERROR.test(text)) {
    return `P6 can't be reached at ${url}. Check P6.url and that the P6 web services are running. (${text})`;
  }
  if (LOGIN_ERROR.test(text)) {
    return (
      "P6 was reached but rejected the login. Check P6.username and P6.password, and that the password " +
      `was encrypted with the same RES_PRIVATE_KEY this run uses. (${text})`
    );
  }
  return `P6 was reached at ${url} but its first read failed, so nothing else could be checked. (${text})`;
}

/**
 * Runs every startup check in order and returns what it found. It only reads: it makes no
 * create, update or delete call to P6 and never writes curves.json.
 *
 * @param unfinished projects already read from curves.json by the caller (a real run's db, or the
 * dry-run's read-only read)
 */
export async function runStartupChecks(args: {
  settings: Settings;
  logger: Logger;
  unfinished: DataProject[];
}): Promise<StartupReport> {
  const { settings, logger, unfinished } = args;
  const report: StartupReport = {
    problems: [],
    warnings: [],
    loggedIn: false,
    resourceMap: [],
    projects: []
  };
  const { problems, warnings } = report;

  // blank credentials can only be asked for when a person is present
  const cannotLogIn = settings.credentialsPromptNeeded && !isInteractive();
  if (cannotLogIn) {
    problems.push(
      "username or password is blank in the settings file and nobody is present to type them. " +
        "Fill them in (encrypt the password with encrypt mode) or run RTU from a console."
    );
  }

  // unfinished curves.json entries are checked first; whether they stop the run is up to the caller
  if (unfinished.length > 0) {
    logger.info({ label: "startupChecks", message: `${unfinished.length} unfinished project(s) found in curves.json` });
  }

  if (cannotLogIn) return report;

  // a password from the settings file is decrypted with RES_PRIVATE_KEY; without it decrypting can't work
  if (!settings.credentialsPromptNeeded && isPrivateKeyBlank()) {
    problems.push(
      "RES_PRIVATE_KEY is not set, so the P6 password in the settings file can't be decrypted. " +
        "Set it in the environment or in the .env file next to settings.yaml."
    );
    return report;
  }

  // login: decrypt (or ask for) the password
  let p6Settings: Settings["P6"];
  try {
    p6Settings = await getP6Settings(settings);
  } catch (error) {
    if (isExitPromptError(error)) throw error;
    problems.push(
      "the P6 password could not be decrypted. RES_PRIVATE_KEY is probably missing or not the key the " +
        `password was encrypted with. Encrypt the password again with encrypt mode. (${error})`
    );
    return report;
  }
  if (!settings.credentialsPromptNeeded && p6Settings.password === "") {
    problems.push(
      "the P6 password decrypted to nothing. RES_PRIVATE_KEY is probably missing or not the key the " +
        "password was encrypted with. Encrypt the password again with encrypt mode."
    );
    return report;
  }
  const p6Client = createP6Client(p6Settings);
  report.p6Client = p6Client;

  // the first P6 read doubles as the reachability and login check
  let udfValues: { ForeignObjectId: number; Text?: string }[];
  try {
    logger.info({ label: "startupChecks", message: "reading New Resource UDF values" });
    udfValues = await readUDFValues(
      p6Client,
      ["ForeignObjectId", "Text"],
      `UDFTypeSubjectArea = 'Resource'
             AND UDFTypeTitle = '${p6Settings.newResourceUDFTitle}'`
    );
  } catch (error) {
    problems.push(classifyLoginFailure(error, p6Settings.url));
    return report;
  }
  report.loggedIn = true;
  logger.info({ label: "startupChecks", message: `returned ${udfValues.length} New Resource UDF values` });

  // there must be at least one mapping to transform
  if (udfValues.length === 0) {
    problems.push(
      `no resources have a value in the '${p6Settings.newResourceUDFTitle}' UDF, so there is nothing to transform. ` +
        "Check P6.newResourceUDFTitle and the UDF values in P6."
    );
  }

  // the Temp Actuals UDF type must exist
  try {
    report.tempActualUDFTypeObjectId = await readUDFTypeByTitle(p6Client, p6Settings.tempActualsUDFTitle);
  } catch (error) {
    problems.push(
      `the Temp Actuals UDF type '${p6Settings.tempActualsUDFTitle}' was not found in P6. ` +
        `Create it, or check P6.tempActualsUDFTitle. (${error})`
    );
  }

  if (udfValues.length > 0) {
    try {
      const { resourceMap, mappingProblems } = await resolveMappings(p6Client, udfValues);
      report.resourceMap = resourceMap;
      problems.push(...mappingProblems);
    } catch (error) {
      problems.push(`the resources named in the New Resource UDF could not be read from P6. (${error})`);
    }
  }

  // projects marked for transformation; none is only a warning
  try {
    report.projects = await readProjectCodeAssignments(
      p6Client,
      ["ProjectObjectId", "ProjectId", "ProjectName"],
      `ProjectCodeTypeName = '${p6Settings.transformProjectCodeTitle}'
        AND ProjectCodeValue = '${p6Settings.transformProjectCodeValue}'
        AND IsBaseline = 'N'`
    );
    if (report.projects.length === 0) {
      warnings.push(
        `no projects are marked for transformation (${p6Settings.transformProjectCodeTitle} = ` +
          `${p6Settings.transformProjectCodeValue}), so nothing will be transformed`
      );
    }
  } catch (error) {
    problems.push(`the projects marked for transformation could not be read from P6. (${error})`);
  }

  return report;
}

/**
 * Resolves each UDF value to a P6 resource. Matching is exact; anything left unmatched gets a bounded
 * second lookup for a near-match so the problem can say "did you mean". Several old resources may map
 * to one new one; chains and self-maps are problems.
 */
async function resolveMappings(
  p6Client,
  udfValues: { ForeignObjectId: number; Text?: string }[]
): Promise<{ resourceMap: ResourceMapEntry[]; mappingProblems: string[] }> {
  // each problem names its old resource; those names are read only once there are problems
  const pending: { objectId: number; describe: (oldName: string) => string }[] = [];

  const usable = udfValues.filter((u) => {
    const text = u.Text ?? "";
    if (text.trim() === "") {
      pending.push({
        objectId: u.ForeignObjectId,
        describe: (old) => `old resource ${old}: its New Resource UDF value is blank`
      });
      return false;
    }
    if (hasQuote(text)) {
      pending.push({
        objectId: u.ForeignObjectId,
        describe: (old) =>
          `old resource ${old}: New Resource UDF value "${text}" contains a quote, ` +
          "which a P6 resource ID can't be matched on. Correct the UDF value."
      });
      return false;
    }
    return true;
  });

  const texts = [...new Set(usable.map((u) => u.Text as string))];
  const exact: Resource[] =
    texts.length > 0 ? await readResources(p6Client, ["Id", "ObjectId"], `Id IN (${quoteList(texts)})`) : [];
  const exactById = firstBy(exact, (r) => r.Id);

  const unmatched = usable.filter((u) => !exactById.has(u.Text));
  const nearMatches = await findNearMatches(p6Client, unmatched.map((u) => u.Text as string), exact);

  const candidates: { ObjectId: number; newObjectId: number; newId: string }[] = [];
  for (const u of usable) {
    const text = u.Text as string;
    const found = exactById.get(text);
    if (found) {
      candidates.push({ ObjectId: u.ForeignObjectId, newObjectId: found.ObjectId as number, newId: text });
      continue;
    }
    const near = nearMatches.get(normalise(text));
    pending.push({
      objectId: u.ForeignObjectId,
      describe: (old) =>
        `old resource ${old}: New Resource UDF value "${text}" ` +
        (near
          ? `does not exactly match any P6 resource ID. Did you mean "${near}"? Correct the UDF value.`
          : "does not match any P6 resource ID. Correct the UDF value or create the resource.")
    });
  }

  const oldObjectIds = new Set(udfValues.map((u) => u.ForeignObjectId));
  const resourceMap: ResourceMapEntry[] = [];
  for (const c of candidates) {
    if (c.newObjectId === c.ObjectId) {
      pending.push({
        objectId: c.ObjectId,
        describe: (old) => `old resource ${old} is mapped to itself. Clear or correct its New Resource UDF value.`
      });
    } else if (oldObjectIds.has(c.newObjectId)) {
      pending.push({
        objectId: c.ObjectId,
        describe: (old) =>
          `old resource ${old} maps to ${c.newId}, which is itself mapped to another resource. ` +
          "Chains aren't allowed: map it straight to the final resource, or clear the UDF value on " +
          `${c.newId}.`
      });
    } else {
      resourceMap.push({ ObjectId: c.ObjectId, newObjectId: c.newObjectId });
    }
  }

  if (pending.length === 0) return { resourceMap, mappingProblems: [] };

  // the old resources' Ids, so each problem can name its old resource
  const oldIds = [...new Set(pending.map((p) => p.objectId))];
  const oldResources: Resource[] = await readResources(p6Client, ["Id", "ObjectId"], `ObjectId IN (${oldIds.join(",")})`);
  const oldById = firstBy(oldResources, (r) => r.ObjectId);
  const mappingProblems = pending.map((p) =>
    p.describe(oldById.get(p.objectId)?.Id ?? `resource with ObjectId ${p.objectId}`)
  );
  return { resourceMap, mappingProblems };
}

/** Indexes items by key, keeping the first item for each key (as Array.find would). */
function firstBy<T, K>(items: T[], key: (item: T) => K): Map<K, T> {
  const map = new Map<K, T>();
  for (const item of items) if (!map.has(key(item))) map.set(key(item), item);
  return map;
}

/**
 * Finds P6 resources whose ID equals a value when case and surrounding spaces are ignored. Results of
 * the exact read are used first (P6 may compare case-insensitively); the rest get one lookup per
 * 1000 values. If P6 rejects that lookup the mapping problems are still reported, just without a hint.
 */
async function findNearMatches(p6Client, values: string[], exact: Resource[]): Promise<Map<string, string>> {
  const hints = new Map<string, string>();
  for (const r of exact) if (r.Id) hints.set(normalise(r.Id), r.Id);

  const remaining = [...new Set(values.map(normalise))].filter((v) => v !== "" && !hints.has(v));
  for (let i = 0; i < remaining.length; i += 1000) {
    const batch = remaining.slice(i, i + 1000);
    try {
      const found: Resource[] = await readResources(p6Client, ["Id", "ObjectId"], `UPPER(Id) IN (${quoteList(batch)})`);
      for (const r of found) if (r.Id) hints.set(normalise(r.Id), r.Id);
    } catch {
      // the hint is a convenience; the unmatched value is reported as a problem either way
    }
  }
  return hints;
}
