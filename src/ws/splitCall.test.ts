import { jest } from "@jest/globals";
import { AppError } from "./../AppError.js";
import { splitCall, splitFilter, splitFn, splitIn } from "./splitCall.js";
describe("splitFilter tests", () => {
  test("no IN filter", () => {
    expect(splitFilter("A = 'B'")).toEqual("A = 'B'");
  });

  test("don't split because IN is shorter than default of 1000", () => {
    expect(splitFilter("A IN (1,2)")).toEqual("(A IN (1,2))");
  });

  test("split IN filter into two groups", () => {
    expect(splitFilter("A IN (1,2)", 1)).toEqual("(A IN (1) OR A IN (2))");
  });

  test("split two IN filter into two groups", () => {
    expect(splitFilter("A IN (1,2) AND B IN (1,2)", 1)).toEqual(
      "(A IN (1) OR A IN (2)) AND (B IN (1) OR B IN (2))"
    );
  });
  test("no filter", () => {
    expect(splitFilter("")).toEqual("");
  });
});

describe("splitIn tests", () => {
  test("default count with no filter", () => {
    expect(splitIn("")).toEqual("");
  });
});

describe("splitCall tests", () => {
  test("input split into 2 function calls", async () => {
    const mock = jest.fn((client, objects) => objects);
    const output = await splitCall(mock, null, [1, 2], 1);
    expect(mock.mock.calls.length).toBe(2);
    expect(output).toEqual([[1], [2]]);
  });
});

describe("splitFn tests", () => {
  test("input split into 2 function calls", async () => {
    const mock = jest.fn((client, objects) => objects);
    const output = await splitFn(mock, null, [1, 2], 1);
    expect(mock.mock.calls.length).toBe(1);
    expect(output).toEqual([1, 2]);
  });
  test("don't split because input equal to count ", async () => {
    const mock = jest.fn((client, objects) => objects);
    const output = await splitFn(mock, null, [1, 2], 2);
    expect(mock.mock.calls.length).toBe(1);
    expect(output).toEqual([1, 2]);
  });
  test("don't split because input less than default count ", async () => {
    const mock = jest.fn((client, objects) => objects);
    const output = await splitFn(mock, null, [1, 2]);
    expect(mock.mock.calls.length).toBe(1);
    expect(output).toEqual([1, 2]);
  });
  test("fn throws error", async () => {
    const mock = jest.fn((client, objects) => {
      throw new AppError("mock", "error");
    });
    await expect(splitFn(mock, null, [1, 2], 1)).rejects.toThrow();
  });
});
