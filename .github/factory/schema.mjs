// @ts-check
// A small JSON Schema (2020-12) validator for the schemas in open-factory-spec/.
// It knows only the keywords those schemas use. A schema with another keyword throws,
// so a newer copy of the spec cannot pass by a keyword this file skips.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * @typedef {boolean | SchemaObject} Schema
 * @typedef {{ $ref?: string, type?: string | string[], const?: unknown, enum?: unknown[], required?: string[],
 *   items?: Schema, minItems?: number, uniqueItems?: boolean, minProperties?: number } & SchemaKeys & SchemaNotes} SchemaObject
 */
/**
 * @typedef {{ $schema?: string, $defs?: Record<string, Schema>, title?: string, description?: string,
 *   examples?: unknown[], default?: unknown }} SchemaNotes
 */
/**
 * @typedef {{ properties?: Record<string, Schema>, additionalProperties?: Schema, propertyNames?: Schema,
 *   patternProperties?: Record<string, Schema>, pattern?: string, minLength?: number, minimum?: number,
 *   maximum?: number } & SchemaChoices} SchemaKeys
 */
/**
 * @typedef {{ oneOf?: Schema[], anyOf?: Schema[], allOf?: Schema[], not?: Schema, if?: Schema, then?: Schema,
 *   else?: Schema }} SchemaChoices
 * @typedef {Record<string, Schema>} Schemas the schemas by file name, which a `$ref` names
 */
/** @typedef {{ where: string, message: string }} SchemaError */

// Words that describe a schema and check nothing.
const NOTES = new Set(["$schema", "$defs", "title", "description", "examples", "default"]);
const CHECKS = new Set([
  "$ref",
  "type",
  "const",
  "enum",
  "required",
  "properties",
  "additionalProperties",
  "patternProperties",
  "propertyNames",
  "items",
  "minItems",
  "minProperties",
  "uniqueItems",
  "pattern",
  "minLength",
  "minimum",
  "maximum",
  "oneOf",
  "anyOf",
  "allOf",
  "not",
  "if",
  "then",
  "else",
]);

export const KEYWORDS = new Set([...NOTES, ...CHECKS]);

/** @param {string} dir @returns {Schemas} */
export function loadSchemas(dir) {
  return Object.fromEntries(
    readdirSync(dir)
      .filter((file) => file.endsWith(".json"))
      .map((file) => [file, JSON.parse(readFileSync(path.join(dir, file), "utf8"))]),
  );
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

/** @param {unknown} value */
function typeOf(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

/** @param {unknown} value @param {string} type */
function hasType(value, type) {
  if (type === "integer") return Number.isInteger(value);
  if (type === "number") return typeof value === "number" && Number.isFinite(value);
  return typeOf(value) === type;
}

// The same JSON whatever the order of an object's keys.
/** @param {unknown} value @returns {string} */
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (isObject(value)) {
    const keys = Object.keys(value).toSorted();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** @param {string} where @param {string | number} key */
const at = (where, key) => (typeof key === "number" ? `${where}[${key}]` : `${where}.${key}`);

/** @param {string} ref @param {string} file @param {Schemas} schemas @returns {{ schema: Schema, file: string }} */
function resolve(ref, file, schemas) {
  const [target, pointer = ""] = ref.split("#");
  const name = target || file;
  /** @type {unknown} */
  let schema = schemas[name];
  if (!schema) throw new Error(`schema ${file}: $ref "${ref}" names no schema file`);
  for (const part of pointer.split("/").filter(Boolean)) {
    const key = part.replaceAll("~1", "/").replaceAll("~0", "~");
    schema = isObject(schema) ? schema[key] : undefined;
  }
  if (schema === undefined) throw new Error(`schema ${file}: $ref "${ref}" points nowhere`);
  return { schema: /** @type {Schema} */ (schema), file: name };
}

// Each error is { where, message }. `where` is a path like `$.blueprint.stages.plan`.
/**
 * @param {Schema} schema @param {unknown} value @param {string} where @param {string} file
 * @param {Schemas} schemas @returns {SchemaError[]}
 */
function check(schema, value, where, file, schemas) {
  if (schema === true) return [];
  if (schema === false) return [{ where, message: "is not allowed here" }];
  for (const key of Object.keys(schema)) {
    if (!KEYWORDS.has(key)) {
      throw new Error(`schema ${file}: the keyword "${key}" is not supported by schema.mjs`);
    }
  }
  /** @param {Schema} child @param {unknown} data @param {string} [place] @returns {SchemaError[]} */
  const sub = (child, data, place = where) => check(child, data, place, file, schemas);
  /** @type {SchemaError[]} */
  const errors = [];
  /** @param {string} message */
  const fail = (message) => errors.push({ where, message });

  if (schema.$ref) {
    const target = resolve(schema.$ref, file, schemas);
    errors.push(...check(target.schema, value, where, target.file, schemas));
  }
  if (schema.type !== undefined) {
    const types = [schema.type].flat();
    if (!types.some((type) => hasType(value, type))) {
      return [...errors, { where, message: `is ${typeOf(value)}, not ${types.join(" or ")}` }];
    }
  }
  if ("const" in schema && canonical(value) !== canonical(schema.const)) {
    fail(`is ${JSON.stringify(value)}, not ${JSON.stringify(schema.const)}`);
  }
  if (schema.enum && !schema.enum.some((option) => canonical(option) === canonical(value))) {
    fail(
      `is ${JSON.stringify(value)}, not one of ${schema.enum.map((o) => JSON.stringify(o)).join(", ")}`,
    );
  }

  if (typeof value === "string") {
    if (schema.minLength !== undefined && [...value].length < schema.minLength) {
      fail(`is shorter than ${schema.minLength} character(s)`);
    }
    if (schema.pattern !== undefined && !new RegExp(schema.pattern, "u").test(value)) {
      fail(`${JSON.stringify(value)} does not match ${schema.pattern}`);
    }
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) fail(`is below ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) fail(`is above ${schema.maximum}`);
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      fail(`needs at least ${schema.minItems} item(s)`);
    }
    if (schema.uniqueItems && new Set(value.map(canonical)).size !== value.length) {
      fail("has the same item twice");
    }
    const items = schema.items;
    if (items !== undefined) {
      value.forEach((item, index) => errors.push(...sub(items, item, at(where, index))));
    }
  }

  if (isObject(value)) {
    const keys = Object.keys(value);
    for (const key of schema.required ?? []) {
      if (!(key in value)) fail(`needs "${key}"`);
    }
    if (schema.minProperties !== undefined && keys.length < schema.minProperties) {
      fail(`needs at least ${schema.minProperties} key(s)`);
    }
    /** @type {[RegExp, Schema][]} */
    const patterns = Object.entries(schema.patternProperties ?? {}).map(([pattern, child]) => [
      new RegExp(pattern, "u"),
      child,
    ]);
    for (const key of keys) {
      const place = at(where, key);
      if (schema.propertyNames !== undefined) {
        for (const error of sub(schema.propertyNames, key, place)) {
          errors.push({ where: place, message: `the name ${error.message}` });
        }
      }
      let known = false;
      const own = schema.properties?.[key];
      if (schema.properties && Object.hasOwn(schema.properties, key) && own !== undefined) {
        known = true;
        errors.push(...sub(own, value[key], place));
      }
      for (const [pattern, child] of patterns) {
        if (pattern.test(key)) {
          known = true;
          errors.push(...sub(child, value[key], place));
        }
      }
      if (!known && schema.additionalProperties !== undefined) {
        if (schema.additionalProperties === false) {
          errors.push({
            where: place,
            message: "is no key of the spec. A key of your own starts with `x-`",
          });
        } else {
          errors.push(...sub(schema.additionalProperties, value[key], place));
        }
      }
    }
  }

  for (const child of schema.allOf ?? []) errors.push(...sub(child, value));
  if (schema.anyOf) {
    const tries = schema.anyOf.map((child) => sub(child, value));
    if (!tries.some((found) => found.length === 0)) errors.push(...closest(tries, where, "anyOf"));
  }
  if (schema.oneOf) {
    const tries = schema.oneOf.map((child) => sub(child, value));
    const passed = tries.filter((found) => found.length === 0).length;
    if (passed === 0) errors.push(...closest(tries, where, "oneOf"));
    if (passed > 1) fail(`fits ${passed} of the choices, and must fit exactly one`);
  }
  if (schema.not !== undefined && sub(schema.not, value).length === 0) {
    fail(`is not allowed: it fits a shape the spec forbids here (${shapeOf(schema.not)})`);
  }
  if (schema.if !== undefined) {
    const branch = sub(schema.if, value).length === 0 ? schema.then : schema.else;
    if (branch !== undefined) errors.push(...sub(branch, value));
  }
  return errors;
}

// When no choice fits, the errors of the choice that came closest say the most.
/** @param {SchemaError[][]} tries @param {string} where @param {string} keyword @returns {SchemaError[]} */
function closest(tries, where, keyword) {
  const best = tries.toSorted((a, b) => a.length - b.length)[0] ?? [];
  if (best.length === 0) return [{ where, message: `fits none of the choices of ${keyword}` }];
  return best;
}

/** @param {Schema} schema @returns {string} */
function shapeOf(schema) {
  if (typeof schema === "boolean") return "a forbidden shape";
  if (schema.required) return `has ${schema.required.map((key) => `"${key}"`).join(" and ")}`;
  if (schema.enum) return `one of ${schema.enum.map((o) => JSON.stringify(o)).join(", ")}`;
  const choices = schema.anyOf ?? schema.oneOf;
  if (choices) return choices.map(shapeOf).join(", or ");
  return "a forbidden shape";
}

// Errors as text: `<label> $.a.b: <message>`. An empty list means the value is valid.
/** @param {Schemas} schemas @param {string} file @param {unknown} value @param {string} [label] */
export function validate(schemas, file, value, label = file) {
  if (!schemas[file]) throw new Error(`no schema ${file}`);
  return check(/** @type {Schema} */ (schemas[file]), value, "$", file, schemas).map(
    (error) => `${label} ${error.where}: ${error.message}`,
  );
}
