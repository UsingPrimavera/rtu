import Bluebird from "bluebird";
import lodash from "lodash";
import { curry, splitEvery } from "ramda";

const { flatten } = lodash;
/**
 *
 * @param fn P6 Create/Update/Delete function
 * @param client P6 client object
 * @param objects P6 WS business objects
 * @param count value to split the IN filter into groups of
 * @returns P6 WS response
 */
export async function splitCall(fn, client, objects: any[], count: number = 1000): Promise<any[]> {
  const splitArray = splitEvery(count, objects);
  const fnc = curry(fn);
  return Bluebird.map(splitArray, fnc(client));
}

/**
 *
 * @param fn P6 Create/Update/Delete function
 * @param client P6 client object
 * @param objects P6 WS business objects
 * @param count value to split the IN filter into groups of
 * @returns P6 WS response
 */
export async function splitFn(fn, client, objects: any[], count: number = 1000) {
  try {
    const splitObjects = await splitCall(fn, client, objects);
    return flatten(splitObjects);
  } catch (error) {
    throw error;
  }
}

/**
 * @param filter IN clause filter
 * @param count value to split the IN filter into groups of
 * @returns if the IN clause contains more than 1000 values,
 * splits it into multiple clauses.
 * e.g Name IN (a,b) will become (Name IN (a) OR Name IN (b))
 */
export function splitIn(filter: string, count: number = 1000) {
  const inFilterRegex = /(\w+) in \(([^\)]*)\)/i;
  const matches = filter.match(inFilterRegex);

  const variable = matches == null ? "" : matches[1];
  const values = matches == null ? [] : matches[2].split(",");
  const splitValues = splitEvery(count, values);
  const newFilter = splitValues.reduce(
    (previous, current, index) =>
      index == 0 ? `${variable} IN (${current})` : `${previous} OR ${variable} IN (${current})`,
    ""
  );

  return newFilter;
}

/**
 *
 * @param filter P6 Web Service filter string
 * @param count value to split the IN filter into groups of
 * @returns new string with filter modified to circumvent in filter 1000 value restriction
 */
export function splitFilter(filter: string, count: number = 1000) {
  const filterRegex = /(\w+ in \([^\)]*\))/gi;
  return filter.replace(filterRegex, (match) => `(${splitIn(match, count)})`);
}
