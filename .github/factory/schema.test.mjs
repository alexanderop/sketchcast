// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import path from "node:path";
import { KEYWORDS, loadSchemas, validate } from "./schema.mjs";
/** @import { Schema, Schemas } from "./schema.mjs" */

// One schema file per keyword group, checked against a value that fits and one that does not.
/** @param {Schema} schema @param {unknown} value @param {Schemas} [more] */
const check = (schema, value, more = {}) =>
  validate({ "s.json": schema, ...more }, "s.json", value, "s");

/** @param {Schema} schema @param {unknown} value @param {Schemas} [more] */
const fits = (schema, value, more) => assert.deepEqual(check(schema, value, more), []);
/** @param {Schema} schema @param {unknown} value @param {RegExp} pattern @param {Schemas} [more] */
const breaks = (schema, value, pattern, more) => {
  const errors = check(schema, value, more);
  assert.ok(errors.length > 0, `expected an error for ${JSON.stringify(value)}`);
  assert.match(errors.join("\n"), pattern);
};

test("type, also as a list, and integer against number", () => {
  fits({ type: ["string", "null"] }, null);
  fits({ type: "integer" }, 3);
  breaks({ type: "integer" }, 3.5, /is number, not integer/);
  breaks({ type: "object" }, [], /is array, not object/);
});

test("const and enum", () => {
  fits({ const: "0.1" }, "0.1");
  breaks({ const: "0.1" }, 0.1, /not "0\.1"/);
  fits({ enum: ["a", null] }, null);
  breaks({ enum: ["a", "b"] }, "c", /not one of "a", "b"/);
});

test("minLength and pattern on strings", () => {
  fits({ minLength: 1, pattern: "\\S" }, " x");
  breaks({ minLength: 1 }, "", /shorter than 1/);
  breaks({ pattern: "\\S" }, "   ", /does not match/);
});

test("minimum and maximum on numbers", () => {
  fits({ minimum: 0, maximum: 1 }, 0.5);
  breaks({ minimum: 0 }, -1, /below 0/);
  breaks({ maximum: 1 }, 2, /above 1/);
});

test("items, minItems and uniqueItems on arrays", () => {
  const list = { type: "array", minItems: 1, uniqueItems: true, items: { type: "string" } };
  fits(list, ["a", "b"]);
  breaks(list, [], /at least 1 item/);
  breaks(list, ["a", "a"], /same item twice/);
  breaks(list, ["a", 2], /\$\[1\]: is number, not string/);
  breaks(
    { uniqueItems: true },
    [
      { a: 1, b: 2 },
      { b: 2, a: 1 },
    ],
    /same item twice/,
  );
});

test("required, properties, minProperties and propertyNames on objects", () => {
  const object = {
    required: ["name"],
    minProperties: 1,
    properties: { name: { type: "string" } },
    propertyNames: { pattern: "^[a-z]+$" },
  };
  fits(object, { name: "a" });
  breaks(object, {}, /needs "name"/);
  breaks(object, { name: 1 }, /\$\.name: is number, not string/);
  breaks(object, { name: "a", Bad: 1 }, /\$\.Bad: the name "Bad" does not match/);
});

test("additionalProperties with patternProperties lets only `x-` keys through", () => {
  const strict = {
    additionalProperties: false,
    patternProperties: { "^x-": {} },
    properties: { name: {} },
  };
  fits(strict, { name: "a", "x-mine": { anything: true } });
  breaks(strict, { name: "a", mine: 1 }, /\$\.mine: is no key of the spec/);
  fits({ additionalProperties: { type: "number" } }, { a: 1 });
  breaks({ additionalProperties: { type: "number" } }, { a: "1" }, /\$\.a: is string/);
});

test("$ref inside one file and across files", () => {
  const local = { $defs: { name: { type: "string" } }, $ref: "#/$defs/name" };
  fits(local, "a");
  breaks(local, 1, /not string/);
  const common = { "common.json": { $defs: { id: { minLength: 2 } } } };
  fits({ $ref: "common.json#/$defs/id" }, "ab", common);
  breaks({ $ref: "common.json#/$defs/id" }, "a", /shorter than 2/, common);
  assert.throws(() => check({ $ref: "gone.json#/x" }, 1), /names no schema file/);
});

test("allOf, anyOf and oneOf", () => {
  fits({ allOf: [{ type: "number" }, { minimum: 1 }] }, 2);
  breaks({ allOf: [{ type: "number" }, { minimum: 1 }] }, 0, /below 1/);
  fits({ anyOf: [{ type: "string" }, { type: "number" }] }, 1);
  breaks({ anyOf: [{ type: "string" }, { type: "number" }] }, true, /not (string|number)/);
  const one = { oneOf: [{ required: ["model"] }, { required: ["harness"] }] };
  fits(one, { model: "opus" });
  breaks(one, { model: "opus", harness: {} }, /fits 2 of the choices/);
  breaks(one, {}, /needs "model"/);
});

test("not", () => {
  const notBoth = { not: { required: ["model", "harness"] } };
  fits(notBoth, { model: "opus" });
  breaks(notBoth, { model: "opus", harness: {} }, /forbids here \(has "model" and "harness"\)/);
});

test("if, then and else", () => {
  // Parsed from JSON, as a schema file is: an object literal with `then` reads like a promise.
  const rule = JSON.parse(`{
    "if": { "properties": { "mode": { "const": "signature" } }, "required": ["mode"] },
    "then": { "required": ["scheme"] },
    "else": { "not": { "required": ["scheme"] } }
  }`);
  fits(rule, { mode: "signature", scheme: "hmac" });
  fits(rule, { mode: "token" });
  breaks(rule, { mode: "signature" }, /needs "scheme"/);
  breaks(rule, { mode: "token", scheme: "hmac" }, /is not allowed/);
});

test("default, description and the other notes check nothing, an unknown keyword throws", () => {
  fits({ default: 1, description: "d", title: "t", examples: [2], $schema: "x" }, "anything");
  // A keyword the validator does not know, so no type of a schema has it either.
  const unsupported = /** @type {Schema} */ (/** @type {unknown} */ ({ maxLength: 2 }));
  assert.throws(() => check(unsupported, "abc"), /keyword "maxLength" is not supported/);
});

test("every schema of the spec uses only keywords the validator knows", () => {
  const schemas = loadSchemas(path.join(import.meta.dirname, "open-factory-spec"));
  assert.equal(Object.keys(schemas).length, 9);
  /** @type {string[]} */
  const unknown = [];
  /** @param {unknown} schema @param {string} where */
  const walk = (schema, where) => {
    if (typeof schema !== "object" || schema === null) return;
    for (const [key, value] of Object.entries(schema)) {
      if (!KEYWORDS.has(key)) unknown.push(`${where}.${key}`);
      if (["properties", "patternProperties", "$defs"].includes(key)) {
        for (const [name, child] of Object.entries(/** @type {object} */ (value))) {
          walk(child, `${where}.${key}.${name}`);
        }
      } else if (["allOf", "anyOf", "oneOf"].includes(key)) {
        /** @type {unknown[]} */ (value).forEach((child, index) =>
          walk(child, `${where}.${key}[${index}]`),
        );
      } else if (
        ["items", "additionalProperties", "propertyNames", "not", "if", "then", "else"].includes(
          key,
        )
      ) {
        walk(value, `${where}.${key}`);
      }
    }
  };
  for (const [file, schema] of Object.entries(schemas)) walk(schema, file);
  assert.deepEqual(unknown, []);
});
