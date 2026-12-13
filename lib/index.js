import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, normalize, sep } from "node:path";
import puppeteer from "puppeteer-core";
import { createHash } from "node:crypto";
import { createRequire } from "module";
import { defineTool } from "@deepseek-ai/dsh-tools";
import { URL } from "node:url";
import { WebSocket, WebSocketServer } from "ws";
//#region node_modules/.pnpm/@deepseek-ai+cosmokit@1.10.0/node_modules/@deepseek-ai/cosmokit/lib/index.js
/** Return true when a value is `null` or `undefined`. */
function isNullable(value) {
	return value === null || value === void 0;
}
/** Return true for non-array object values. */
function isPlainObject(data) {
	return data && typeof data === "object" && !Array.isArray(data);
}
/** Filter object entries and return a new object. */
function filterKeys(object, filter) {
	return Object.fromEntries(Object.entries(object).filter(([key, value]) => filter(key, value)));
}
/** Map object values while preserving the original key set. */
function mapValues(object, transform) {
	return Object.fromEntries(Object.entries(object).map(([key, value]) => [key, transform(value, key)]));
}
/** Pick selected keys from an object, optionally including `undefined` values. */
function pick(source, keys, forced) {
	if (!keys) return { ...source };
	const result = {};
	for (const key of keys) if (forced || source[key] !== void 0) result[key] = source[key];
	return result;
}
/** Shared config references used by schema validators and plugin runtimes. */
const write = Symbol.for("cosmokit.volatile.write");
function snapshot(value, ancestors = /* @__PURE__ */ new Set()) {
	if (typeof value === "function") throw new TypeError("volatile config cannot contain functions");
	if (value === null || typeof value !== "object") return value;
	if (ancestors.has(value)) throw new TypeError("volatile config cannot contain cycles");
	ancestors.add(value);
	try {
		if (Array.isArray(value)) return Object.freeze(value.map((item) => snapshot(item, ancestors)));
		if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw new TypeError("volatile config objects must be plain objects or arrays");
		return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, snapshot(item, ancestors)])));
	} finally {
		ancestors.delete(value);
	}
}
/**
* Create a detached reference containing an immutable copy of the supplied data.
* @param value - validated config data; class instances and functions are unsupported.
* @returns a reference whose value is updated only by its owning runtime.
*/
function createVolatile(value) {
	let current = snapshot(value);
	return Object.freeze({
		get: () => current,
		[write]: (value) => {
			current = value;
		}
	});
}
/**
* Identify references across ESM/CJS copies of the shared library.
* @param value - a parsed config value.
* @returns whether the value implements the shared reference protocol.
*/
function isVolatile(value) {
	return typeof value === "object" && value !== null && write in value;
}
/** Test values using `instanceof` with a `toStringTag` fallback. */
function is(type, value) {
	if (arguments.length === 1) return (value) => is(type, value);
	return type in globalThis && value instanceof globalThis[type] || Object.prototype.toString.call(value).slice(8, -1) === type;
}
function isArrayBufferLike(value) {
	return is("ArrayBuffer", value) || is("SharedArrayBuffer", value);
}
function isArrayBufferSource(value) {
	return isArrayBufferLike(value) || ArrayBuffer.isView(value);
}
/** Binary source detection and base64/hex conversion helpers. */
var Binary;
(function(Binary) {
	Binary.is = isArrayBufferLike;
	Binary.isSource = isArrayBufferSource;
	function fromSource(source) {
		if (ArrayBuffer.isView(source)) return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
		else return source;
	}
	Binary.fromSource = fromSource;
	function toBase64(source) {
		source = fromSource(source);
		if (typeof Buffer !== "undefined") return Buffer.from(source).toString("base64");
		let binary = "";
		const bytes = new Uint8Array(source);
		for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
		return btoa(binary);
	}
	Binary.toBase64 = toBase64;
	function fromBase64(source) {
		if (typeof Buffer !== "undefined") return fromSource(Buffer.from(source, "base64"));
		return Uint8Array.from(atob(source), (c) => c.charCodeAt(0));
	}
	Binary.fromBase64 = fromBase64;
	function toHex(source) {
		source = fromSource(source);
		if (typeof Buffer !== "undefined") return Buffer.from(source).toString("hex");
		return Array.from(new Uint8Array(source), (byte) => byte.toString(16).padStart(2, "0")).join("");
	}
	Binary.toHex = toHex;
	function fromHex(source) {
		if (typeof Buffer !== "undefined") return fromSource(Buffer.from(source, "hex"));
		const hex = source.length % 2 === 0 ? source : source.slice(0, source.length - 1);
		const buffer = [];
		for (let i = 0; i < hex.length; i += 2) buffer.push(parseInt(`${hex[i]}${hex[i + 1]}`, 16));
		return Uint8Array.from(buffer).buffer;
	}
	Binary.fromHex = fromHex;
})(Binary || (Binary = {}));
Binary.fromBase64;
Binary.toBase64;
Binary.fromHex;
Binary.toHex;
/** Deep-clone common JavaScript values while preserving prototypes and cycles. */
function clone(source, refs = /* @__PURE__ */ new Map()) {
	if (!source || typeof source !== "object") return source;
	if (is("Date", source)) return new Date(source.valueOf());
	if (is("RegExp", source)) return new RegExp(source.source, source.flags);
	if (isArrayBufferLike(source)) return source.slice(0);
	if (ArrayBuffer.isView(source)) return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
	const cached = refs.get(source);
	if (cached) return cached;
	if (Array.isArray(source)) {
		const result = [];
		refs.set(source, result);
		source.forEach((value, index) => {
			result[index] = Reflect.apply(clone, null, [value, refs]);
		});
		return result;
	}
	const result = Object.create(Object.getPrototypeOf(source));
	refs.set(source, result);
	for (const key of Reflect.ownKeys(source)) {
		const descriptor = { ...Reflect.getOwnPropertyDescriptor(source, key) };
		if ("value" in descriptor) descriptor.value = Reflect.apply(clone, null, [descriptor.value, refs]);
		Reflect.defineProperty(result, key, descriptor);
	}
	return result;
}
/**
* Compare values recursively, treating two volatile references as equal regardless of value.
* Strict comparison distinguishes null/undefined, treats opaque objects by identity,
* compares URLs by normalized href, treats array holes as undefined, and considers distinct cyclic structures unequal.
* @param a - first value.
* @param b - second value.
* @param strict - whether to require strict data equality outside volatile references.
* @returns whether the values compare equal.
*/
function deepEqual(a, b, strict) {
	const ancestors = /* @__PURE__ */ new Set();
	function compare(a, b) {
		if (a === b) return true;
		if (isVolatile(a) || isVolatile(b)) return isVolatile(a) && isVolatile(b);
		if (!strict && isNullable(a) && isNullable(b)) return true;
		if (typeof a !== typeof b || typeof a !== "object" || !a || !b) return false;
		if (ancestors.has(a)) return false;
		function check(test, then) {
			return test(a) ? test(b) ? then(a, b) : false : test(b) ? false : void 0;
		}
		ancestors.add(a);
		try {
			return check(Array.isArray, (a, b) => {
				if (a.length !== b.length) return false;
				for (let index = 0; index < a.length; index++) if (!compare(a[index], b[index])) return false;
				return true;
			}) ?? check(is("Date"), (a, b) => a.valueOf() === b.valueOf()) ?? check(is("URL"), (a, b) => a.href === b.href) ?? check(is("RegExp"), (a, b) => a.source === b.source && a.flags === b.flags) ?? check(isArrayBufferLike, (a, b) => {
				if (a.byteLength !== b.byteLength) return false;
				const viewA = new Uint8Array(a);
				const viewB = new Uint8Array(b);
				for (let i = 0; i < viewA.length; i++) if (viewA[i] !== viewB[i]) return false;
				return true;
			}) ?? ((!strict || [a, b].every((value) => Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)) && Object.keys({
				...a,
				...b
			}).every((key) => compare(a[key], b[key])));
		} finally {
			ancestors.delete(a);
		}
	}
	return compare(a, b);
}
/** Time constants plus parsing and formatting helpers. */
var Time;
(function(Time) {
	Time.millisecond = 1;
	Time.second = 1e3;
	Time.minute = Time.second * 60;
	Time.hour = Time.minute * 60;
	Time.day = Time.hour * 24;
	Time.week = Time.day * 7;
	let timezoneOffset = (/* @__PURE__ */ new Date()).getTimezoneOffset();
	function setTimezoneOffset(offset) {
		timezoneOffset = offset;
	}
	Time.setTimezoneOffset = setTimezoneOffset;
	function getTimezoneOffset() {
		return timezoneOffset;
	}
	Time.getTimezoneOffset = getTimezoneOffset;
	function getDateNumber(date = /* @__PURE__ */ new Date(), offset) {
		if (typeof date === "number") date = new Date(date);
		if (offset === void 0) offset = timezoneOffset;
		return Math.floor((date.valueOf() / Time.minute - offset) / 1440);
	}
	Time.getDateNumber = getDateNumber;
	function fromDateNumber(value, offset) {
		const date = new Date(value * Time.day);
		if (offset === void 0) offset = timezoneOffset;
		return new Date(+date + offset * Time.minute);
	}
	Time.fromDateNumber = fromDateNumber;
	const numeric = /\d+(?:\.\d+)?/.source;
	const timeRegExp = new RegExp(`^${[
		"w(?:eek(?:s)?)?",
		"d(?:ay(?:s)?)?",
		"h(?:our(?:s)?)?",
		"m(?:in(?:ute)?(?:s)?)?",
		"s(?:ec(?:ond)?(?:s)?)?"
	].map((unit) => `(${numeric}${unit})?`).join("")}$`);
	function parseTime(source) {
		const capture = timeRegExp.exec(source);
		if (!capture) return 0;
		return (parseFloat(capture[1]) * Time.week || 0) + (parseFloat(capture[2]) * Time.day || 0) + (parseFloat(capture[3]) * Time.hour || 0) + (parseFloat(capture[4]) * Time.minute || 0) + (parseFloat(capture[5]) * Time.second || 0);
	}
	Time.parseTime = parseTime;
	function parseDate(date) {
		const parsed = parseTime(date);
		if (parsed) date = Date.now() + parsed;
		else if (/^\d{1,2}(:\d{1,2}){1,2}$/.test(date)) date = `${(/* @__PURE__ */ new Date()).toLocaleDateString()}-${date}`;
		else if (/^\d{1,2}-\d{1,2}-\d{1,2}(:\d{1,2}){1,2}$/.test(date)) date = `${(/* @__PURE__ */ new Date()).getFullYear()}-${date}`;
		return date ? new Date(date) : /* @__PURE__ */ new Date();
	}
	Time.parseDate = parseDate;
	function format(ms) {
		const abs = Math.abs(ms);
		if (abs >= Time.day - Time.hour / 2) return Math.round(ms / Time.day) + "d";
		else if (abs >= Time.hour - Time.minute / 2) return Math.round(ms / Time.hour) + "h";
		else if (abs >= Time.minute - Time.second / 2) return Math.round(ms / Time.minute) + "m";
		else if (abs >= Time.second) return Math.round(ms / Time.second) + "s";
		return ms + "ms";
	}
	Time.format = format;
	function toDigits(source, length = 2) {
		return source.toString().padStart(length, "0");
	}
	Time.toDigits = toDigits;
	function template(template, time = /* @__PURE__ */ new Date()) {
		return template.replace("yyyy", time.getFullYear().toString()).replace("yy", time.getFullYear().toString().slice(2)).replace("MM", toDigits(time.getMonth() + 1)).replace("dd", toDigits(time.getDate())).replace("hh", toDigits(time.getHours())).replace("mm", toDigits(time.getMinutes())).replace("ss", toDigits(time.getSeconds())).replace("SSS", toDigits(time.getMilliseconds(), 3));
	}
	Time.template = template;
})(Time || (Time = {}));
//#endregion
//#region node_modules/.pnpm/@deepseek-ai+schemastery@3.20.0/node_modules/@deepseek-ai/schemastery/lib/index.mjs
const kSchema = Symbol.for("schemastery");
const kValidationError = Symbol.for("ValidationError");
globalThis.__schemastery_index__ ??= 0;
globalThis.__schemastery_refs__ = void 0;
var ValidationError = class extends TypeError {
	options;
	name = "ValidationError";
	constructor(message, options) {
		let prefix = "$";
		for (const segment of options.path || []) if (typeof segment === "string") prefix += "." + segment;
		else if (typeof segment === "number") prefix += "[" + segment + "]";
		else if (typeof segment === "symbol") prefix += `[Symbol(${segment.toString()})]`;
		if (prefix.startsWith(".")) prefix = prefix.slice(1);
		super((prefix === "$" ? "" : `${prefix} `) + message);
		this.options = options;
	}
	static is(error) {
		return !!error?.[kValidationError];
	}
};
Object.defineProperty(ValidationError.prototype, kValidationError, { value: true });
const Schema = function(options) {
	const schema = function(data, options = {}) {
		return Schema.resolve(data, schema, options)[0];
	};
	if (options.refs) {
		const refs = mapValues(options.refs, (options) => new Schema(options));
		const getRef = (uid) => refs[uid];
		for (const key in refs) {
			const options = refs[key];
			options.sKey = getRef(options.sKey);
			options.inner = getRef(options.inner);
			options.list = options.list && options.list.map(getRef);
			options.dict = options.dict && mapValues(options.dict, getRef);
		}
		return refs[options.uid];
	}
	Object.assign(schema, options);
	if (typeof schema.callback === "string") try {
		schema.callback = new Function("return " + schema.callback)();
	} catch {}
	Object.defineProperty(schema, "uid", { value: globalThis.__schemastery_index__++ });
	Object.setPrototypeOf(schema, Schema.prototype);
	schema.meta ||= {};
	schema.toString = schema.toString.bind(schema);
	return schema;
};
Schema.prototype = Object.create(Function.prototype);
Schema.prototype[kSchema] = true;
Object.defineProperty(Schema.prototype, "~standard", { get() {
	return {
		version: 1,
		vendor: "schemastery",
		validate: (value) => {
			try {
				return { value: Schema.resolve(value, this, {})[0] };
			} catch (error) {
				if (ValidationError.is(error)) return { issues: [{
					message: error.message,
					path: error.options.path
				}] };
				throw error;
			}
		}
	};
} });
Schema.ValidationError = ValidationError;
Schema.prototype.toJSON = function toJSON() {
	if (globalThis.__schemastery_refs__) {
		globalThis.__schemastery_refs__[this.uid] ??= JSON.parse(JSON.stringify({ ...this }));
		return this.uid;
	}
	globalThis.__schemastery_refs__ = { [this.uid]: { ...this } };
	globalThis.__schemastery_refs__[this.uid] = JSON.parse(JSON.stringify({ ...this }));
	const result = {
		uid: this.uid,
		refs: globalThis.__schemastery_refs__
	};
	globalThis.__schemastery_refs__ = void 0;
	return result;
};
Schema.prototype.set = function set(key, value) {
	this.dict[key] = value;
	return this;
};
Schema.prototype.push = function push(value) {
	this.list.push(value);
	return this;
};
function mergeDesc(original, messages) {
	const result = typeof original === "string" ? { "": original } : { ...original };
	for (const locale in messages) {
		const value = messages[locale];
		if (value?.$description || value?.$desc) result[locale] = value.$description || value.$desc;
		else if (typeof value === "string") result[locale] = value;
	}
	return result;
}
function getInner(value) {
	return value?.$value ?? value?.$inner;
}
function extractKeys(data) {
	return filterKeys(data ?? {}, (key) => !key.startsWith("$"));
}
Schema.prototype.i18n = function i18n(messages) {
	const schema = Schema(this);
	const desc = mergeDesc(schema.meta.description, messages);
	if (Object.keys(desc).length) schema.meta.description = desc;
	if (schema.dict) schema.dict = mapValues(schema.dict, (inner, key) => {
		return inner.i18n(mapValues(messages, (data) => getInner(data)?.[key] ?? data?.[key]));
	});
	if (schema.list) schema.list = schema.list.map((inner, index) => {
		return inner.i18n(mapValues(messages, (data = {}) => {
			if (Array.isArray(getInner(data))) return getInner(data)[index];
			if (Array.isArray(data)) return data[index];
			return extractKeys(data);
		}));
	});
	if (schema.inner) schema.inner = schema.inner.i18n(mapValues(messages, (data) => {
		if (getInner(data)) return getInner(data);
		return extractKeys(data);
	}));
	if (schema.sKey) schema.sKey = schema.sKey.i18n(mapValues(messages, (data) => data?.$key));
	return schema;
};
Schema.prototype.extra = function extra(key, value) {
	const schema = Schema(this);
	schema.meta = {
		...schema.meta,
		[key]: value
	};
	return schema;
};
for (const key of [
	"required",
	"disabled",
	"collapse",
	"hidden",
	"loose"
]) Object.assign(Schema.prototype, { [key](value = true) {
	const schema = Schema(this);
	schema.meta = {
		...schema.meta,
		[key]: value
	};
	return schema;
} });
Schema.prototype.deprecated = function deprecated() {
	const schema = Schema(this);
	schema.meta.badges ||= [];
	schema.meta.badges.push({
		text: "deprecated",
		type: "danger"
	});
	return schema;
};
Schema.prototype.experimental = function experimental() {
	const schema = Schema(this);
	schema.meta.badges ||= [];
	schema.meta.badges.push({
		text: "experimental",
		type: "warning"
	});
	return schema;
};
Schema.prototype.pattern = function pattern(regexp) {
	const schema = Schema(this);
	const pattern = pick(regexp, ["source", "flags"]);
	schema.meta = {
		...schema.meta,
		pattern
	};
	return schema;
};
Schema.prototype.simplify = function simplify(value) {
	if (isVolatile(value)) value = value.get();
	if (deepEqual(value, this.meta.default, this.type === "dict")) return null;
	if (isNullable(value)) return value;
	if (this.type === "object" || this.type === "dict") {
		const result = {};
		for (const key in value) {
			const item = (this.type === "object" ? this.dict[key] : this.inner)?.simplify(value[key]);
			if (this.type === "dict" || !isNullable(item)) result[key] = item;
		}
		if (deepEqual(result, this.meta.default, this.type === "dict")) return null;
		return result;
	} else if (this.type === "array" || this.type === "tuple") {
		const result = [];
		value.forEach((value, index) => {
			const schema = this.type === "array" ? this.inner : this.list[index];
			const item = schema ? schema.simplify(value) : value;
			result.push(item);
		});
		return result;
	} else if (this.type === "intersect") {
		const result = {};
		for (const item of this.list) Object.assign(result, item.simplify(value));
		return result;
	} else if (this.type === "union") for (const schema of this.list) try {
		Schema.resolve(value, schema, {});
		return schema.simplify(value);
	} catch {}
	return value;
};
Schema.prototype.toString = function toString(inline) {
	return formatters[this.type]?.(this, inline) ?? `Schema<${this.type}>`;
};
Schema.prototype.role = function role(role, extra) {
	const schema = Schema(this);
	schema.meta = {
		...schema.meta,
		role,
		extra
	};
	return schema;
};
for (const key of [
	"default",
	"link",
	"comment",
	"description",
	"max",
	"min",
	"step"
]) Object.assign(Schema.prototype, { [key](value) {
	const schema = Schema(this);
	schema.meta = {
		...schema.meta,
		[key]: value
	};
	return schema;
} });
Schema.prototype.volatile = function volatile() {
	if (this.meta.volatile) throw new TypeError("volatile schema is already wrapped");
	return this.extra("volatile", true);
};
const resolvers = {};
const checkedVolatile = Symbol("checked-volatile-schema");
function validateVolatileSchema(schema, path = [], blocked = false, seen = /* @__PURE__ */ new Map()) {
	const states = seen.get(schema) ?? /* @__PURE__ */ new Set();
	if (states.has(blocked)) return;
	states.add(blocked);
	seen.set(schema, states);
	if (schema.meta?.volatile && blocked) throw new ValidationError("volatile fields require a fixed object path without an enclosing volatile field", { path });
	const nested = blocked || !!schema.meta?.volatile;
	if (schema.dict) for (const [key, child] of Object.entries(schema.dict)) validateVolatileSchema(child, [...path, key], nested, seen);
	if (schema.sKey) validateVolatileSchema(schema.sKey, [...path, "<key>"], true, seen);
	if (schema.inner && (schema.type !== "lazy" || schema.inner[kSchema])) validateVolatileSchema(schema.inner, [...path, "*"], true, seen);
	if (schema.list) for (let index = 0; index < schema.list.length; index++) validateVolatileSchema(schema.list[index], [...path, String(index)], true, seen);
}
Schema.extend = function extend(type, resolve) {
	resolvers[type] = resolve;
};
Schema.resolve = function resolve(data, schema, options = {}, strict = false) {
	if (!schema) return [data];
	if (!options[checkedVolatile]) {
		validateVolatileSchema(schema, options.path);
		options = {
			...options,
			[checkedVolatile]: true
		};
	}
	if (schema.meta?.volatile) {
		const inner = Schema(schema);
		inner.meta = {
			...schema.meta,
			volatile: false
		};
		const [value, adapted] = Schema.resolve(data, inner, options, strict);
		try {
			return [createVolatile(value), adapted];
		} catch (error) {
			throw new ValidationError(error instanceof Error ? error.message : String(error), options);
		}
	}
	if (options.ignore?.(data, schema)) return [data];
	if (isNullable(data) && schema.type !== "lazy") {
		if (schema.meta.required) throw new ValidationError(`missing required value`, options);
		let current = schema;
		let fallback = schema.meta.default;
		while (current?.type === "intersect" && isNullable(fallback)) {
			current = current.list[0];
			fallback = current?.meta.default;
		}
		if (isNullable(fallback)) return [data];
		data = clone(fallback);
	}
	const callback = resolvers[schema.type];
	if (!callback) throw new ValidationError(`unsupported type "${schema.type}"`, options);
	try {
		return callback(data, schema, options, strict);
	} catch (error) {
		if (!schema.meta.loose) throw error;
		return [schema.meta.default];
	}
};
Schema.from = function from(source) {
	if (isNullable(source)) return Schema.any();
	else if ([
		"string",
		"number",
		"boolean"
	].includes(typeof source)) return Schema.const(source).required();
	else if (source[kSchema]) return source;
	else if (typeof source === "function") switch (source) {
		case String: return Schema.string().required();
		case Number: return Schema.number().required();
		case Boolean: return Schema.boolean().required();
		case Function: return Schema.function().required();
		default: return Schema.is(source).required();
	}
	else throw new TypeError(`cannot infer schema from ${source}`);
};
Schema.lazy = function lazy(builder) {
	const toJSON = () => {
		if (!schema.inner[kSchema]) {
			schema.inner = schema.builder();
			schema.inner.meta = {
				...schema.meta,
				...schema.inner.meta
			};
		}
		return schema.inner.toJSON();
	};
	const schema = new Schema({
		type: "lazy",
		builder,
		inner: { toJSON }
	});
	return schema;
};
Schema.natural = function natural() {
	return Schema.number().step(1).min(0);
};
Schema.percent = function percent() {
	return Schema.number().step(.01).min(0).max(1).role("slider");
};
Schema.date = function date() {
	return Schema.union([Schema.is(Date), Schema.transform(Schema.string().role("datetime"), (value, options) => {
		const date = new Date(value);
		if (isNaN(+date)) throw new ValidationError(`invalid date "${value}"`, options);
		return date;
	}, true)]);
};
Schema.regExp = function regExp(flag = "") {
	return Schema.union([Schema.is(RegExp), Schema.transform(Schema.string().role("regexp", { flag }), (value, options) => {
		try {
			return new RegExp(value, flag);
		} catch (e) {
			throw new ValidationError(e.message, options);
		}
	}, true)]);
};
Schema.arrayBuffer = function arrayBuffer(encoding) {
	return Schema.union([
		Schema.is(ArrayBuffer),
		Schema.is(SharedArrayBuffer),
		Schema.transform(Schema.any(), (value, options) => {
			if (Binary.isSource(value)) return Binary.fromSource(value);
			throw new ValidationError(`expected ArrayBufferSource but got ${value}`, options);
		}, true),
		...encoding ? [Schema.transform(Schema.string(), (value, options) => {
			try {
				return encoding === "base64" ? Binary.fromBase64(value) : Binary.fromHex(value);
			} catch (e) {
				throw new ValidationError(e.message, options);
			}
		}, true)] : []
	]);
};
Schema.extend("lazy", (data, schema, options, strict) => {
	if (!schema.inner[kSchema]) {
		schema.inner = schema.builder();
		schema.inner.meta = {
			...schema.meta,
			...schema.inner.meta
		};
		validateVolatileSchema(schema.inner, options.path, true);
	}
	return Schema.resolve(data, schema.inner, options, strict);
});
Schema.extend("any", (data) => {
	return [data];
});
Schema.extend("never", (data, _, options) => {
	throw new ValidationError(`expected nullable but got ${data}`, options);
});
Schema.extend("const", (data, { value }, options) => {
	if (deepEqual(data, value)) return [value];
	throw new ValidationError(`expected ${value} but got ${data}`, options);
});
function checkWithinRange(data, meta, description, options, skipMin = false) {
	const { max = Infinity, min = -Infinity } = meta;
	if (data > max) throw new ValidationError(`expected ${description} <= ${max} but got ${data}`, options);
	if (data < min && !skipMin) throw new ValidationError(`expected ${description} >= ${min} but got ${data}`, options);
}
Schema.extend("string", (data, { meta }, options) => {
	if (typeof data !== "string") throw new ValidationError(`expected string but got ${data}`, options);
	if (meta.pattern) {
		const regexp = new RegExp(meta.pattern.source, meta.pattern.flags);
		if (!regexp.test(data)) throw new ValidationError(`expect string to match regexp ${regexp}`, options);
	}
	checkWithinRange(data.length, meta, "string length", options);
	return [data];
});
function decimalShift(data, digits) {
	const str = data.toString();
	if (str.includes("e")) return data * Math.pow(10, digits);
	const index = str.indexOf(".");
	if (index === -1) return data * Math.pow(10, digits);
	const frac = str.slice(index + 1);
	const integer = str.slice(0, index);
	if (frac.length <= digits) return +(integer + frac.padEnd(digits, "0"));
	return +(integer + frac.slice(0, digits) + "." + frac.slice(digits));
}
function isMultipleOf(data, min, step) {
	step = Math.abs(step);
	if (!/^\d+\.\d+$/.test(step.toString())) return (data - min) % step === 0;
	const index = step.toString().indexOf(".");
	const digits = step.toString().slice(index + 1).length;
	return Math.abs(decimalShift(data, digits) - decimalShift(min, digits)) % decimalShift(step, digits) === 0;
}
Schema.extend("number", (data, { meta }, options) => {
	if (typeof data !== "number") throw new ValidationError(`expected number but got ${data}`, options);
	checkWithinRange(data, meta, "number", options);
	const { step } = meta;
	if (step && !isMultipleOf(data, meta.min ?? 0, step)) throw new ValidationError(`expected number multiple of ${step} but got ${data}`, options);
	return [data];
});
Schema.extend("boolean", (data, _, options) => {
	if (typeof data === "boolean") return [data];
	throw new ValidationError(`expected boolean but got ${data}`, options);
});
Schema.extend("bitset", (data, { bits, meta }, options) => {
	let value = 0, keys = [];
	if (typeof data === "number") {
		value = data;
		for (const key in bits) if (data & bits[key]) keys.push(key);
	} else if (Array.isArray(data)) {
		keys = data;
		for (const key of keys) {
			if (typeof key !== "string") throw new ValidationError(`expected string but got ${key}`, options);
			if (key in bits) value |= bits[key];
		}
	} else throw new ValidationError(`expected number or array but got ${data}`, options);
	if (value === meta.default) return [value];
	return [value, keys];
});
Schema.extend("function", (data, _, options) => {
	if (typeof data === "function") return [data];
	throw new ValidationError(`expected function but got ${data}`, options);
});
Schema.extend("is", (data, { constructor }, options) => {
	if (typeof constructor === "function") {
		if (data instanceof constructor) return [data];
		throw new ValidationError(`expected ${constructor.name} but got ${data}`, options);
	} else {
		if (isNullable(data)) throw new ValidationError(`expected ${constructor} but got ${data}`, options);
		let prototype = Object.getPrototypeOf(data);
		while (prototype) {
			if (prototype.constructor?.name === constructor) return [data];
			prototype = Object.getPrototypeOf(prototype);
		}
		throw new ValidationError(`expected ${constructor} but got ${data}`, options);
	}
});
function property(data, key, schema, options) {
	try {
		const [value, adapted] = Schema.resolve(data[key], schema, {
			...options,
			path: [...options.path || [], key]
		});
		if (adapted !== void 0) data[key] = adapted;
		return value;
	} catch (e) {
		if (!options?.autofix) throw e;
		delete data[key];
		return schema.meta.volatile ? createVolatile(schema.meta.default) : schema.meta.default;
	}
}
Schema.extend("array", (data, { inner, meta }, options) => {
	if (!Array.isArray(data)) throw new ValidationError(`expected array but got ${data}`, options);
	checkWithinRange(data.length, meta, "array length", options, !isNullable(inner.meta.default));
	return [data.map((_, index) => property(data, index, inner, options))];
});
Schema.extend("dict", (data, { inner, sKey }, options, strict) => {
	if (!isPlainObject(data)) throw new ValidationError(`expected object but got ${data}`, options);
	const result = {};
	for (const key in data) {
		let rKey;
		try {
			rKey = Schema.resolve(key, sKey, options)[0];
		} catch (error) {
			if (strict) continue;
			throw error;
		}
		result[rKey] = property(data, key, inner, options);
		data[rKey] = data[key];
		if (key !== rKey) delete data[key];
	}
	return [result];
});
Schema.extend("tuple", (data, { list }, options, strict) => {
	if (!Array.isArray(data)) throw new ValidationError(`expected array but got ${data}`, options);
	const result = list.map((inner, index) => property(data, index, inner, options));
	if (strict) return [result];
	result.push(...data.slice(list.length));
	return [result];
});
function merge(result, data) {
	for (const key in data) {
		if (key in result) continue;
		result[key] = data[key];
	}
}
Schema.extend("object", (data, { dict }, options, strict) => {
	if (!isPlainObject(data)) throw new ValidationError(`expected object but got ${data}`, options);
	const result = {};
	for (const key in dict) {
		const value = property(data, key, dict[key], options);
		if (!isNullable(value) || key in data) result[key] = value;
	}
	if (!strict) merge(result, data);
	return [result];
});
Schema.extend("union", (data, { list, toString }, options, strict) => {
	const messages = [];
	for (const inner of list) try {
		return Schema.resolve(data, inner, options, strict);
	} catch (error) {
		messages.push(error);
	}
	throw new ValidationError(`expected ${toString()} but got ${JSON.stringify(data)}`, options);
});
Schema.extend("intersect", (data, { list, toString }, options, strict) => {
	if (!list.length) return [data];
	let result;
	for (const inner of list) {
		const value = Schema.resolve(data, inner, options, true)[0];
		if (isNullable(value)) continue;
		if (isNullable(result)) result = value;
		else if (typeof result !== typeof value) throw new ValidationError(`expected ${toString()} but got ${JSON.stringify(data)}`, options);
		else if (typeof value === "object") merge(result ??= {}, value);
		else if (result !== value) throw new ValidationError(`expected ${toString()} but got ${JSON.stringify(data)}`, options);
	}
	if (!strict && isPlainObject(data)) merge(result, data);
	return [result];
});
Schema.extend("transform", (data, { inner, callback, preserve }, options) => {
	const [result, adapted = data] = Schema.resolve(data, inner, options, true);
	if (preserve) return [callback(result)];
	else return [callback(result), callback(adapted)];
});
const formatters = {};
function defineMethod(name, keys, format) {
	formatters[name] = format;
	Object.assign(Schema, { [name](...args) {
		const schema = new Schema({ type: name });
		keys.forEach((key, index) => {
			switch (key) {
				case "sKey":
					schema.sKey = args[index] ?? Schema.string();
					break;
				case "inner":
					schema.inner = Schema.from(args[index]);
					break;
				case "list":
					schema.list = args[index].map(Schema.from);
					break;
				case "dict":
					schema.dict = mapValues(args[index], Schema.from);
					break;
				case "bits":
					schema.bits = {};
					for (const key in args[index]) {
						if (typeof args[index][key] !== "number") continue;
						schema.bits[key] = args[index][key];
					}
					break;
				case "callback": {
					const callback = schema.callback = args[index];
					callback["toJSON"] ||= () => callback.toString();
					break;
				}
				case "constructor": {
					const constructor = schema.constructor = args[index];
					if (typeof constructor === "function") constructor["toJSON"] ||= () => constructor["name"];
					break;
				}
				default: schema[key] = args[index];
			}
		});
		if (name === "object" || name === "dict") schema.meta.default = {};
		else if (name === "array" || name === "tuple") schema.meta.default = [];
		else if (name === "bitset") schema.meta.default = 0;
		return schema;
	} });
}
defineMethod("is", ["constructor"], ({ constructor }) => {
	if (typeof constructor === "function") return constructor.name;
	else return constructor;
});
defineMethod("any", [], () => "any");
defineMethod("never", [], () => "never");
defineMethod("const", ["value"], ({ value }) => typeof value === "string" ? JSON.stringify(value) : value);
defineMethod("string", [], () => "string");
defineMethod("number", [], () => "number");
defineMethod("boolean", [], () => "boolean");
defineMethod("bitset", ["bits"], () => "bitset");
defineMethod("function", [], () => "function");
defineMethod("array", ["inner"], ({ inner }) => `${inner.toString(true)}[]`);
defineMethod("dict", ["inner", "sKey"], ({ inner, sKey }) => `{ [key: ${sKey.toString()}]: ${inner.toString()} }`);
defineMethod("tuple", ["list"], ({ list }) => `[${list.map((inner) => inner.toString()).join(", ")}]`);
defineMethod("object", ["dict"], ({ dict }) => {
	if (Object.keys(dict).length === 0) return "{}";
	return `{ ${Object.entries(dict).map(([key, inner]) => {
		return `${key}${inner.meta.required ? "" : "?"}: ${inner.toString()}`;
	}).join(", ")} }`;
});
defineMethod("union", ["list"], ({ list }, inline) => {
	const result = list.map(({ toString: format }) => format()).join(" | ");
	return inline ? `(${result})` : result;
});
defineMethod("intersect", ["list"], ({ list }) => {
	return `${list.map((inner) => inner.toString(true)).join(" & ")}`;
});
defineMethod("transform", [
	"inner",
	"callback",
	"preserve"
], ({ inner }, isInner) => inner.toString(isInner));
//#endregion
//#region src/host/config.ts
/**
* Plugin configuration (schemastery schema — validated by the cordis Loader).
*
* Every deployment-varying choice is a config field, so a profile patch can
* tune it without editing source.
*
* Two fields are `volatile`: the extension sources and the extra Chrome
* flags. Volatile fields do not remount the plugin when they change, so the
* Web GUI can edit them live — handing them to the plugin's own config card —
* while a remount would dispose the manager and close every open window.
* They are read at each launch, so an edit applies to the next window.
*/
/** Single source of truth for defaults (schema + resolver). */
const DEFAULTS = {
	executablePath: "",
	headless: false,
	dataRoot: "",
	idleTimeoutMs: 6e5,
	windowWidth: 1280,
	windowHeight: 900,
	extraArgs: [],
	extensions: [],
	screencastFrameSkip: 4,
	screencastQuality: 70,
	maxSnapshotText: 6e4,
	maxTabs: 16,
	confirmFirstLaunch: true
};
/**
* Loader-validated config schema; defaults come from {@link DEFAULTS}.
*
* Deliberately not annotated as `z<Config>`: the schema describes plain
* values while the fields the Loader hands the plugin are volatile refs, and
* schemastery's facade type has no room for that difference on arrays (the
* per-field volatility is checked at the use sites instead).
*/
const Config = Schema.object({
	executablePath: Schema.string().default(DEFAULTS.executablePath),
	headless: Schema.boolean().default(DEFAULTS.headless),
	dataRoot: Schema.string().default(DEFAULTS.dataRoot),
	idleTimeoutMs: Schema.number().min(0).default(DEFAULTS.idleTimeoutMs),
	windowWidth: Schema.number().min(0).default(DEFAULTS.windowWidth),
	windowHeight: Schema.number().min(0).default(DEFAULTS.windowHeight),
	extraArgs: Schema.array(Schema.string()).default(DEFAULTS.extraArgs).volatile(),
	extensions: Schema.array(Schema.string()).default(DEFAULTS.extensions).volatile(),
	screencastFrameSkip: Schema.number().min(1).default(DEFAULTS.screencastFrameSkip),
	screencastQuality: Schema.number().min(1).max(100).default(DEFAULTS.screencastQuality),
	maxSnapshotText: Schema.number().min(1e3).default(DEFAULTS.maxSnapshotText),
	maxTabs: Schema.number().min(1).default(DEFAULTS.maxTabs),
	confirmFirstLaunch: Schema.boolean().default(DEFAULTS.confirmFirstLaunch)
});
/** Shared empty value for both list fields (never mutated in place). */
const NO_STRINGS = Object.freeze([]);
/**
* Normalize one list field into a live value.
*
* A Loader-mounted plugin receives volatile fields as refs, while tests and
* programmatic construction hand in plain arrays; both are accepted so
* {@link resolveConfig} stays usable without a Loader.
* @param value - volatile ref, plain array, or nothing.
* @returns a live reader of the list.
*/
function liveStrings(value) {
	if (value === void 0) return { get: () => [...NO_STRINGS] };
	if (Array.isArray(value)) {
		const fixed = [...value];
		return { get: () => [...fixed] };
	}
	return { get: () => [...value.get()] };
}
/** Resolve a (possibly partial) raw config into a complete value. */
function resolveConfig(raw = {}) {
	return {
		executablePath: raw.executablePath ?? DEFAULTS.executablePath,
		headless: raw.headless ?? DEFAULTS.headless,
		dataRoot: raw.dataRoot ?? DEFAULTS.dataRoot,
		idleTimeoutMs: raw.idleTimeoutMs ?? DEFAULTS.idleTimeoutMs,
		windowWidth: raw.windowWidth ?? DEFAULTS.windowWidth,
		windowHeight: raw.windowHeight ?? DEFAULTS.windowHeight,
		extraArgs: liveStrings(raw.extraArgs),
		extensions: liveStrings(raw.extensions),
		screencastFrameSkip: raw.screencastFrameSkip ?? DEFAULTS.screencastFrameSkip,
		screencastQuality: raw.screencastQuality ?? DEFAULTS.screencastQuality,
		maxSnapshotText: raw.maxSnapshotText ?? DEFAULTS.maxSnapshotText,
		maxTabs: raw.maxTabs ?? DEFAULTS.maxTabs,
		confirmFirstLaunch: raw.confirmFirstLaunch ?? DEFAULTS.confirmFirstLaunch
	};
}
//#endregion
//#region src/host/browser.ts
/**
* Chrome executable discovery and puppeteer launch.
*
* We drive the user's ALREADY-INSTALLED Chrome/Edge through puppeteer-core
* (no browser download, ~zero install weight). The window is headed by
* default and gets an isolated per-session user-data-dir, so the harness's
* browser never mixes with the user's daily profile and the user can watch
* every action in a real window.
*/
/** Platform-specific candidates, ordered by preference. */
const CANDIDATES = [
	{
		name: "Google Chrome",
		paths: (() => {
			if (process.platform === "win32") return [
				join(process.env["PROGRAMFILES"] ?? "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"),
				join(process.env["PROGRAMFILES(X86)"] ?? "C:\\Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe"),
				join(process.env["LOCALAPPDATA"] ?? "", "Google", "Chrome", "Application", "chrome.exe")
			];
			if (process.platform === "darwin") return ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];
			return [
				"/usr/bin/google-chrome",
				"/usr/bin/google-chrome-stable",
				"/usr/bin/chromium",
				"/usr/bin/chromium-browser",
				"/snap/bin/chromium"
			];
		})()
	},
	{
		name: "Microsoft Edge",
		paths: (() => {
			if (process.platform === "win32") return [join(process.env["PROGRAMFILES"] ?? "C:\\Program Files", "Microsoft", "Edge", "Application", "msedge.exe"), join(process.env["PROGRAMFILES(X86)"] ?? "C:\\Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe")];
			if (process.platform === "darwin") return ["/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"];
			return ["/usr/bin/microsoft-edge", "/usr/bin/microsoft-edge-stable"];
		})()
	},
	{
		name: "Chromium",
		paths: (() => {
			if (process.platform === "win32") return [join(process.env["LOCALAPPDATA"] ?? "", "Chromium", "Application", "chrome.exe")];
			if (process.platform === "darwin") return ["/Applications/Chromium.app/Contents/MacOS/Chromium"];
			return ["/usr/bin/chromium-browser"];
		})()
	}
];
/** Probe a directory that may exist but be a broken legacy path (like /snap). */
function usable(path) {
	if (path === "" || path.endsWith("\\")) return false;
	try {
		return existsSync(path);
	} catch {
		return false;
	}
}
/**
* Locate an installed Chrome-family browser.
* @param explicit - user-configured absolute path, validated first.
* @returns the first usable executable.
* @throws when nothing is installed and no explicit path works.
*/
function findBrowser(explicit) {
	if (explicit !== "") {
		if (usable(explicit)) return {
			path: explicit,
			name: "configured browser"
		};
		throw new Error(`配置的浏览器路径不存在: ${explicit}`);
	}
	for (const candidate of CANDIDATES) for (const path of candidate.paths) if (usable(path)) return {
		path,
		name: candidate.name
	};
	throw new Error("未找到可用的 Chrome / Edge / Chromium。请安装其中之一，或在插件配置里设置 executablePath。");
}
/** Flags that would break an invariant the plugin itself owns. */
const GUARDED_ARGS = [
	{
		flag: "--user-data-dir",
		reason: "每个会话的浏览器 profile 由插件隔离管理"
	},
	{
		flag: "--headless",
		reason: "请改用插件配置里的 headless 项"
	},
	{
		flag: "--remote-debugging-port",
		reason: "CDP 端点由插件自己拥有"
	},
	{
		flag: "--remote-debugging-pipe",
		reason: "CDP 端点由插件自己拥有"
	},
	{
		flag: "--disable-extensions",
		reason: "会与配置里的 extensions 项冲突"
	}
];
/**
* Normalize the configured extra Chrome flags.
*
* Each row is one whole flag, so a value containing spaces (`--user-agent=Foo
* Bar`) survives; blank rows are dropped. Rows that are not flags, and flags
* that would fight an invariant the plugin owns, fail loudly with the reason
* instead of producing a browser that behaves nothing like the config says.
* @param extraArgs - raw config rows.
* @returns one argv entry per remaining flag.
* @throws when a row is unusable.
*/
function extraLaunchArgs(extraArgs) {
	const args = [];
	for (const row of extraArgs) {
		const flag = row.trim();
		if (flag === "") continue;
		if (!flag.startsWith("-")) throw new Error(`启动参数必须是一条命令行 flag (以 - 开头), 收到: ${flag}`);
		const guarded = GUARDED_ARGS.find((entry) => flag === entry.flag || flag.startsWith(`${entry.flag}=`));
		if (guarded !== void 0) throw new Error(`启动参数 ${flag} 不被允许: ${guarded.reason}。请在插件配置里改用对应字段。`);
		args.push(flag);
	}
	return args;
}
/**
* Build the puppeteer launch options for one session window.
* @param userDataDir - isolated profile dir for this session.
* @param opts - window shape, the extra flags, and whether extensions load.
* @param opts.headless - false keeps the window visible (the plugin's point).
* @param opts.windowWidth/windowHeight - initial window size; 0 = Chrome default.
* @param opts.extraArgs - additional command-line flags, one per entry.
* @param opts.enableExtensions - skips puppeteer's `--disable-extensions`;
*   the extensions themselves are installed over CDP right after launch.
*/
function launchOptions(userDataDir, opts) {
	const args = [
		"--no-first-run",
		"--no-default-browser-check",
		"--disable-features=Translate,MediaRouter",
		"--hide-crash-restore-bubble"
	];
	if (opts.windowWidth > 0 && opts.windowHeight > 0) args.push(`--window-size=${opts.windowWidth},${opts.windowHeight}`);
	args.push(...extraLaunchArgs(opts.extraArgs));
	return {
		headless: opts.headless,
		defaultViewport: null,
		userDataDir,
		args,
		enableExtensions: opts.enableExtensions,
		handleSIGINT: false,
		handleSIGTERM: false,
		handleSIGHUP: false
	};
}
/**
* Launch one session browser; falls back to adopting a still-running Chrome
* that owns the same user-data-dir (the previous DSH process left it behind
* when it was killed — the profile lock makes a fresh launch fail).
*
* Adoption reads the `DevToolsActivePort` file Chrome writes into the
* profile dir (the same auto-connect mechanism chrome-devtools-mcp uses)
* and connects over the localhost debugging endpoint.
* @returns the browser plus whether it was adopted (adopted instances need
*   CDP Browser.close instead of a plain close()).
* @throws with a readable message when Chrome refuses to start.
*/
async function launchBrowser(executablePath, options) {
	try {
		return {
			browser: await puppeteer.launch({
				...options,
				executablePath
			}),
			adopted: false
		};
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		if (!/already running|profile is in use|DevToolsActivePort/iu.test(detail)) throw new Error(`Chrome 启动失败: ${detail}`);
		const endpoint = await readDevToolsEndpoint(options.userDataDir ?? "");
		if (endpoint === null) throw new Error(`Chrome 启动失败: ${detail}（且无法接管遗留实例——请手动关闭残留的 Chrome 窗口后重试）`);
		return {
			browser: await puppeteer.connect({
				browserURL: endpoint,
				defaultViewport: null
			}),
			adopted: true
		};
	}
}
/** Read the localhost debugging endpoint from DevToolsActivePort. */
async function readDevToolsEndpoint(userDataDir) {
	try {
		const file = join(userDataDir, "DevToolsActivePort");
		const port = (await readFile(file, "utf8")).trim().split(/\r?\n/u)[0];
		if (port === void 0 || !/^\d+$/u.test(port)) return null;
		return `http://127.0.0.1:${port}`;
	} catch {
		return null;
	}
}
/**
* Close a browser instance: CDP Browser.close kills the Chrome process even
* for adopted (connected) instances, then plain close() releases the client.
*/
async function closeBrowserHard(browser) {
	try {
		const session = await browser.target().createCDPSession();
		await session.send("Browser.close");
		await session.detach().catch(() => {});
	} catch {}
	await browser.close().catch(() => {});
}
/**
* Force the window visible. Chrome spawned by a hidden parent (a DSH host
* started with SW_HIDE — a shortcut, task scheduler, or service) inherits
* the hidden window state: the window exists, reports windowState 'normal'
* over CDP, yet the user never sees it. A minimized → normal bounds cycle
* through CDP re-shows the window on the desktop.
*/
async function forceWindowVisible(browser) {
	try {
		const session = await browser.target().createCDPSession();
		const pageTarget = (await session.send("Target.getTargets")).targetInfos.find((target) => target.type === "page" && !target.url.startsWith("chrome://") && !target.url.startsWith("devtools://"));
		if (pageTarget === void 0) return;
		const info = await session.send("Browser.getWindowForTarget", { targetId: pageTarget.targetId });
		if (info.windowId === void 0) return;
		await session.send("Browser.setWindowBounds", {
			windowId: info.windowId,
			bounds: { windowState: "minimized" }
		});
		await new Promise((resolve) => setTimeout(resolve, 500));
		await session.send("Browser.setWindowBounds", {
			windowId: info.windowId,
			bounds: { windowState: "normal" }
		});
		await session.detach().catch(() => {});
	} catch {}
}
/** Resolve the plugin data root (explicit config or <DSH_HOME>/data/dsh-plugin-chrome). */
function resolveDataRoot(explicit) {
	if (explicit !== "") return explicit;
	const dshHome = process.env["DSH_HOME"] ?? join(homedir(), ".dsh");
	return join(dshHome, "data", "dsh-plugin-chrome");
}
//#endregion
//#region src/host/consent.ts
/**
* Session-scoped launch consent.
*
* Starting a visible Chrome window is the one thing this plugin does that the
* user should agree to explicitly: it spawns a real browser process on their
* desktop. The FIRST launch of a session is therefore put to the user through
* the DSH approval channel (the Web GUI renders it as an approval prompt);
* once granted, every later chrome_* call of that session runs without asking
* again.
*
* Consent is deliberately memory-only and keyed by session id: it never
* outlives the host process and never leaks from one session to another.
*
* The prompt's reason is never plugin boilerplate: it is the model's own
* `justification` argument (declared by `chrome_open`), and a pending launch
* that carries none is denied rather than asked, so the user never faces an
* unexplained browser launch.
*/
/** Tools that never launch a window, so they never need launch consent. */
const NON_LAUNCHING_TOOLS = /* @__PURE__ */ new Set(["chrome_status", "chrome_close"]);
/** In-memory record of the sessions whose user already allowed a launch. */
var LaunchConsent = class {
	granted = /* @__PURE__ */ new Set();
	/** Whether this session's user already allowed launching a window. */
	isGranted(sessionId) {
		return this.granted.has(sessionId);
	}
	/** Remember the user's grant for one session. */
	grant(sessionId) {
		this.granted.add(sessionId);
	}
	revoke(sessionId) {
		this.granted.delete(sessionId);
	}
};
/**
* Read the model's one-sentence reason out of a pending call's arguments.
*
* Only `chrome_open` advertises the field, but the implicit parameter object
* stays open (validation checks advertised keys only), so this reader judges
* the value instead of trusting the tool name.
* @param args - the pending call's parsed arguments, however malformed.
* @returns the trimmed reason, or undefined when the call carries none.
*/
function justificationOf(args) {
	if (typeof args !== "object" || args === null) return void 0;
	const value = args.justification;
	if (typeof value !== "string") return void 0;
	const trimmed = value.trim();
	return trimmed === "" ? void 0 : trimmed;
}
/**
* Whether a pending call must ask the user before it may launch a window.
*
* Only calls that would actually start a browser ask: an already open window is
* reused silently, and the two lifecycle tools that never launch anything
* (`chrome_status` / `chrome_close`) stay quiet too. Any other chrome_* tool
* can launch implicitly, so it goes through the same question as chrome_open.
*/
function needsLaunchConsent(input) {
	if (!input.enabled || input.granted || input.hasWindow) return false;
	if (!input.toolName.startsWith("chrome_")) return false;
	return !NON_LAUNCHING_TOOLS.has(input.toolName);
}
//#endregion
//#region src/shared/contract.ts
/**
* Shared wire contract between the host and client halves.
*
* This module is imported by BOTH build faces, so it must stay free of any
* Node or browser runtime: pure types and JSON-safe constants only. The
* tsdown faces each inline their own copy — there is no shared runtime
* identity, only a shared vocabulary.
*/
/** API prefix served by the host half. */
const API_PREFIX = "/dsh-chrome/api";
/** WebSocket upgrade path served by the host half (screencast + status). */
const WS_PATH = "/dsh-chrome/ws";
/** Screenshot storage layout under the plugin data dir. */
const SCREENSHOTS_DIR = "screenshots";
/** Data-root layout: <dataRoot>/sessions/<sessionId>/profile + screenshots. */
const SESSIONS_DIR = "sessions";
/**
* Data-root layout: <dataRoot>/extensions/<source hash>/ holds one .crx
* unpacked once per configuration (shared by every session window).
*/
const EXTENSIONS_DIR = "extensions";
/** Structural prefix of a store-minted session id (`session-<n>`). */
const SESSION_ID_PREFIX = "session-";
/**
* Compact session label for display text and file names.
*
* A bare `slice(0, 8)` of a store-minted id (`session-<n>`) returns the
* constant `session-`, which identifies nothing. The structural prefix is
* therefore stripped first; ids that carry no such prefix (caller-supplied
* ones) are truncated as-is, and the truncation still bounds long ids.
* @param sessionId - full session id.
* @returns up to 8 identifying characters.
*/
function shortSessionId(sessionId) {
	const body = sessionId.startsWith(SESSION_ID_PREFIX) ? sessionId.slice(8) : sessionId;
	return (body === "" ? sessionId : body).slice(0, 8);
}
//#endregion
//#region src/host/actions.ts
/** Default navigation timeout for chrome_navigate. */
const NAV_TIMEOUT_MS = 3e4;
/** Schemes never passed to navigation (classic script-injection vectors). */
const BLOCKED_URL_SCHEMES = /^(javascript|vbscript):/iu;
/**
* Normalize a user/model-supplied URL: bare hostnames get https://, already
* schemed URLs pass through (http/https/data/about/file/…), and classic
* script-vector schemes are rejected outright.
*/
function normalizeUrl(url) {
	const trimmed = url.trim();
	if (BLOCKED_URL_SCHEMES.test(trimmed)) throw new Error(`已阻止不安全的 URL 协议：${trimmed.slice(0, 40)}`);
	return /^[a-z][a-z0-9+.-]*:/iu.test(trimmed) ? trimmed : `https://${trimmed}`;
}
/** A fresh CDP session for one page (input + DOM domains). */
async function cdpSession(page) {
	const session = await page.target().createCDPSession();
	await session.send("DOM.enable");
	return session;
}
/** Center point of an element's border box (CSS px, viewport-relative). */
async function elementCenter(session, backendNodeId) {
	await session.send("DOM.scrollIntoViewIfNeeded", { backendNodeId });
	const model = await session.send("DOM.getBoxModel", { backendNodeId });
	const quad = model.model?.border ?? model.model?.content;
	if (quad === void 0 || quad.length < 8) throw new Error("无法获取元素的屏幕位置（元素可能已从页面移除）。");
	let x = 0;
	let y = 0;
	for (let i = 0; i < 8; i += 2) {
		x += quad[i];
		y += quad[i + 1];
	}
	return {
		x: x / 4,
		y: y / 4
	};
}
/** Dispatch one mouse event through the CDP session. */
async function mouseEvent(session, type, x, y, opts = {}) {
	await session.send("Input.dispatchMouseEvent", {
		type,
		x,
		y,
		button: opts.button ?? "left",
		clickCount: opts.clickCount ?? 1,
		pointerType: "mouse"
	});
}
/** Click the element behind a uid (single or double). */
async function clickUid(page, session, backendNodeId, dblClick) {
	const { x, y } = await elementCenter(session, backendNodeId);
	const clicks = dblClick ? 2 : 1;
	await mouseEvent(session, "mouseMoved", x, y);
	for (let i = 0; i < clicks; i += 1) {
		await mouseEvent(session, "mousePressed", x, y, { clickCount: i + 1 });
		await mouseEvent(session, "mouseReleased", x, y, { clickCount: i + 1 });
	}
	await waitForQuiescence(page);
}
/** Click at raw viewport coordinates. */
async function clickAt(page, session, x, y, dblClick) {
	const clicks = dblClick ? 2 : 1;
	await mouseEvent(session, "mouseMoved", x, y);
	for (let i = 0; i < clicks; i += 1) {
		await mouseEvent(session, "mousePressed", x, y, { clickCount: i + 1 });
		await mouseEvent(session, "mouseReleased", x, y, { clickCount: i + 1 });
	}
	await waitForQuiescence(page);
}
/** Hover the element behind a uid. */
async function hoverUid(session, backendNodeId) {
	const { x, y } = await elementCenter(session, backendNodeId);
	await mouseEvent(session, "mouseMoved", x, y);
}
/**
* Fill an input-like element: click to focus, select everything, then
* insert the text (replacing the selection fires input events like a real
* user paste-into-selected flow).
*/
async function fillUid(page, session, backendNodeId, value) {
	await clickUid(page, session, backendNodeId, false);
	const modifier = process.platform === "darwin" ? "Meta" : "Control";
	await page.keyboard.down(modifier);
	await page.keyboard.press("KeyA");
	await page.keyboard.up(modifier);
	await session.send("Input.insertText", { text: value });
	await waitForQuiescence(page);
}
/** Type text at the current focus. */
async function typeText(page, text) {
	await page.keyboard.type(text, { delay: 20 });
	await waitForQuiescence(page);
}
/** Press one key (e.g. 'Enter', 'Tab', 'Escape', 'a', 'F5'). */
async function pressKey(page, key) {
	await page.keyboard.press(key);
	await waitForQuiescence(page);
}
/** Scroll the viewport by an amount, or jump to top/bottom. */
async function scrollView(page, direction, amountPx, to) {
	await page.evaluate(({ direction, amountPx, to }) => {
		if (to === "top") window.scrollTo({ top: 0 });
		else if (to === "bottom") window.scrollTo({ top: document.documentElement.scrollHeight });
		else window.scrollBy({ top: direction === "down" ? amountPx : -amountPx });
	}, {
		direction,
		amountPx,
		to
	});
	await waitForQuiescence(page);
}
/**
* Wait for the page to stop churning after an action: navigation settles
* (puppeteer's own waiters cover goto), then a page-side MutationObserver
* watches for a quiet window. Bounded — never stalls a tool call forever.
* @param page - target page.
* @param stableMs - required quiet period (default 100ms).
* @param timeoutMs - overall cap (default 1500ms).
*/
async function waitForQuiescence(page, stableMs = 100, timeoutMs = 1500) {
	try {
		await page.waitForFunction((stable) => new Promise((resolve) => {
			let timer = null;
			const observer = new MutationObserver(() => {
				if (timer !== null) clearTimeout(timer);
				timer = setTimeout(() => {
					observer.disconnect();
					resolve();
				}, stable);
			});
			observer.observe(document.documentElement, {
				childList: true,
				subtree: true,
				attributes: true,
				characterData: true
			});
			timer = setTimeout(() => {
				observer.disconnect();
				resolve();
			}, stable);
		}), { timeout: timeoutMs }, stableMs);
	} catch {}
}
/** Wait until the page body contains the given text. */
async function waitForText(page, text, timeoutMs) {
	try {
		await page.waitForFunction((needle) => document.body !== null && document.body.innerText.includes(needle), { timeout: timeoutMs }, text);
		return true;
	} catch {
		return false;
	}
}
/** Evaluate an expression in the page (async expressions supported). */
async function evaluateExpression(page, expression) {
	const wrapped = `return (async () => {\n${expression}\n})()`;
	const fn = new Function(wrapped);
	return page.evaluate(fn);
}
/** Capture a viewport/full-page/element screenshot as a JPEG/PNG buffer. */
async function captureScreenshot(page, opts) {
	if (opts.backendNodeId !== void 0) {
		const session = await cdpSession(page);
		try {
			const model = await session.send("DOM.getBoxModel", { backendNodeId: opts.backendNodeId });
			const quad = model.model?.border ?? model.model?.content;
			if (quad === void 0 || quad.length < 8) throw new Error("无法截取该元素：它可能已从页面移除。");
			let minX = Infinity;
			let minY = Infinity;
			let maxX = -Infinity;
			let maxY = -Infinity;
			for (let i = 0; i < 8; i += 2) {
				minX = Math.min(minX, quad[i]);
				maxX = Math.max(maxX, quad[i]);
				minY = Math.min(minY, quad[i + 1]);
				maxY = Math.max(maxY, quad[i + 1]);
			}
			const width = Math.max(1, Math.round(maxX - minX));
			const height = Math.max(1, Math.round(maxY - minY));
			const buf = await page.screenshot({
				type: opts.format,
				quality: opts.format === "jpeg" ? opts.quality : void 0,
				clip: {
					x: minX,
					y: minY,
					width,
					height
				}
			});
			return {
				buffer: Buffer.from(buf),
				width,
				height
			};
		} finally {
			await session.detach().catch(() => {});
		}
	}
	const size = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth || document.body?.scrollWidth || window.innerWidth,
		scrollHeight: document.documentElement.scrollHeight || document.body?.scrollHeight || window.innerHeight,
		innerWidth: window.innerWidth,
		innerHeight: window.innerHeight
	}));
	const width = opts.fullPage ? Math.max(1, size.scrollWidth) : Math.max(1, size.innerWidth);
	const height = opts.fullPage ? Math.max(1, size.scrollHeight) : Math.max(1, size.innerHeight);
	const buf = await page.screenshot({
		type: opts.format,
		quality: opts.format === "jpeg" ? opts.quality : void 0,
		fullPage: opts.fullPage
	});
	return {
		buffer: Buffer.from(buf),
		width,
		height
	};
}
/** Navigate the page (goto with permissive load gate). */
async function navigate(page, url, timeoutMs) {
	await page.goto(normalizeUrl(url), {
		waitUntil: "domcontentloaded",
		timeout: timeoutMs
	});
	await waitForQuiescence(page);
}
//#endregion
//#region node_modules/.pnpm/fflate@0.8.3/node_modules/fflate/esm/index.mjs
var require = createRequire("/");
var _a;
try {
	_a = require("worker_threads"), _a.Worker, _a.isMarkedAsUntransferable;
} catch (e) {}
var u8 = Uint8Array;
var u16 = Uint16Array;
var i32 = Int32Array;
var fleb = new u8([
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	1,
	1,
	1,
	1,
	2,
	2,
	2,
	2,
	3,
	3,
	3,
	3,
	4,
	4,
	4,
	4,
	5,
	5,
	5,
	5,
	0,
	0,
	0,
	0
]);
var fdeb = new u8([
	0,
	0,
	0,
	0,
	1,
	1,
	2,
	2,
	3,
	3,
	4,
	4,
	5,
	5,
	6,
	6,
	7,
	7,
	8,
	8,
	9,
	9,
	10,
	10,
	11,
	11,
	12,
	12,
	13,
	13,
	0,
	0
]);
var clim = new u8([
	16,
	17,
	18,
	0,
	8,
	7,
	9,
	6,
	10,
	5,
	11,
	4,
	12,
	3,
	13,
	2,
	14,
	1,
	15
]);
var freb = function(eb, start) {
	var b = new u16(31);
	for (var i = 0; i < 31; ++i) b[i] = start += 1 << eb[i - 1];
	var r = new i32(b[30]);
	for (var i = 1; i < 30; ++i) for (var j = b[i]; j < b[i + 1]; ++j) r[j] = j - b[i] << 5 | i;
	return {
		b,
		r
	};
};
var _a = freb(fleb, 2);
var fl = _a.b;
var revfl = _a.r;
fl[28] = 258, revfl[258] = 28;
var _b = freb(fdeb, 0);
var fd = _b.b;
_b.r;
var rev = new u16(32768);
for (var i = 0; i < 32768; ++i) {
	var x = (i & 43690) >> 1 | (i & 21845) << 1;
	x = (x & 52428) >> 2 | (x & 13107) << 2;
	x = (x & 61680) >> 4 | (x & 3855) << 4;
	rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
}
var hMap = (function(cd, mb, r) {
	var s = cd.length;
	var i = 0;
	var l = new u16(mb);
	for (; i < s; ++i) if (cd[i]) ++l[cd[i] - 1];
	var le = new u16(mb);
	for (i = 1; i < mb; ++i) le[i] = le[i - 1] + l[i - 1] << 1;
	var co;
	if (r) {
		co = new u16(1 << mb);
		var rvb = 15 - mb;
		for (i = 0; i < s; ++i) if (cd[i]) {
			var sv = i << 4 | cd[i];
			var r_1 = mb - cd[i];
			var v = le[cd[i] - 1]++ << r_1;
			for (var m = v | (1 << r_1) - 1; v <= m; ++v) co[rev[v] >> rvb] = sv;
		}
	} else {
		co = new u16(s);
		for (i = 0; i < s; ++i) if (cd[i]) co[i] = rev[le[cd[i] - 1]++] >> 15 - cd[i];
	}
	return co;
});
var flt = new u8(288);
for (var i = 0; i < 144; ++i) flt[i] = 8;
for (var i = 144; i < 256; ++i) flt[i] = 9;
for (var i = 256; i < 280; ++i) flt[i] = 7;
for (var i = 280; i < 288; ++i) flt[i] = 8;
var fdt = new u8(32);
for (var i = 0; i < 32; ++i) fdt[i] = 5;
var flrm = /*#__PURE__*/ hMap(flt, 9, 1);
var fdrm = /*#__PURE__*/ hMap(fdt, 5, 1);
var max = function(a) {
	var m = a[0];
	for (var i = 1; i < a.length; ++i) if (a[i] > m) m = a[i];
	return m;
};
var bits = function(d, p, m) {
	var o = p / 8 | 0;
	return (d[o] | d[o + 1] << 8) >> (p & 7) & m;
};
var bits16 = function(d, p) {
	var o = p / 8 | 0;
	return (d[o] | d[o + 1] << 8 | d[o + 2] << 16) >> (p & 7);
};
var shft = function(p) {
	return (p + 7) / 8 | 0;
};
var slc = function(v, s, e) {
	if (s == null || s < 0) s = 0;
	if (e == null || e > v.length) e = v.length;
	return new u8(v.subarray(s, e));
};
var ec = [
	"unexpected EOF",
	"invalid block type",
	"invalid length/literal",
	"invalid distance",
	"stream finished",
	"no stream handler",
	,
	"no callback",
	"invalid UTF-8 data",
	"extra field too long",
	"date not in range 1980-2099",
	"filename too long",
	"stream finishing",
	"invalid zip data"
];
var err = function(ind, msg, nt) {
	var e = new Error(msg || ec[ind]);
	e.code = ind;
	if (Error.captureStackTrace) Error.captureStackTrace(e, err);
	if (!nt) throw e;
	return e;
};
var inflt = function(dat, st, buf, dict) {
	var sl = dat.length, dl = dict ? dict.length : 0;
	if (!sl || st.f && !st.l) return buf || new u8(0);
	var noBuf = !buf;
	var resize = noBuf || st.i != 2;
	var noSt = st.i;
	if (noBuf) buf = new u8(sl * 3);
	var cbuf = function(l) {
		var bl = buf.length;
		if (l > bl) {
			var nbuf = new u8(Math.max(bl * 2, l));
			nbuf.set(buf);
			buf = nbuf;
		}
	};
	var final = st.f || 0, pos = st.p || 0, bt = st.b || 0, lm = st.l, dm = st.d, lbt = st.m, dbt = st.n;
	var tbts = sl * 8;
	do {
		if (!lm) {
			final = bits(dat, pos, 1);
			var type = bits(dat, pos + 1, 3);
			pos += 3;
			if (!type) {
				var s = shft(pos) + 4, l = dat[s - 4] | dat[s - 3] << 8, t = s + l;
				if (t > sl) {
					if (noSt) err(0);
					break;
				}
				if (resize) cbuf(bt + l);
				buf.set(dat.subarray(s, t), bt);
				st.b = bt += l, st.p = pos = t * 8, st.f = final;
				continue;
			} else if (type == 1) lm = flrm, dm = fdrm, lbt = 9, dbt = 5;
			else if (type == 2) {
				var hLit = bits(dat, pos, 31) + 257, hcLen = bits(dat, pos + 10, 15) + 4;
				var tl = hLit + bits(dat, pos + 5, 31) + 1;
				pos += 14;
				var ldt = new u8(tl);
				var clt = new u8(19);
				for (var i = 0; i < hcLen; ++i) clt[clim[i]] = bits(dat, pos + i * 3, 7);
				pos += hcLen * 3;
				var clb = max(clt), clbmsk = (1 << clb) - 1;
				var clm = hMap(clt, clb, 1);
				for (var i = 0; i < tl;) {
					var r = clm[bits(dat, pos, clbmsk)];
					pos += r & 15;
					var s = r >> 4;
					if (s < 16) ldt[i++] = s;
					else {
						var c = 0, n = 0;
						if (s == 16) n = 3 + bits(dat, pos, 3), pos += 2, c = ldt[i - 1];
						else if (s == 17) n = 3 + bits(dat, pos, 7), pos += 3;
						else if (s == 18) n = 11 + bits(dat, pos, 127), pos += 7;
						while (n--) ldt[i++] = c;
					}
				}
				var lt = ldt.subarray(0, hLit), dt = ldt.subarray(hLit);
				lbt = max(lt);
				dbt = max(dt);
				lm = hMap(lt, lbt, 1);
				dm = hMap(dt, dbt, 1);
			} else err(1);
			if (pos > tbts) {
				if (noSt) err(0);
				break;
			}
		}
		if (resize) cbuf(bt + 131072);
		var lms = (1 << lbt) - 1, dms = (1 << dbt) - 1;
		var lpos = pos;
		for (;; lpos = pos) {
			var c = lm[bits16(dat, pos) & lms], sym = c >> 4;
			pos += c & 15;
			if (pos > tbts) {
				if (noSt) err(0);
				break;
			}
			if (!c) err(2);
			if (sym < 256) buf[bt++] = sym;
			else if (sym == 256) {
				lpos = pos, lm = null;
				break;
			} else {
				var add = sym - 254;
				if (sym > 264) {
					var i = sym - 257, b = fleb[i];
					add = bits(dat, pos, (1 << b) - 1) + fl[i];
					pos += b;
				}
				var d = dm[bits16(dat, pos) & dms], dsym = d >> 4;
				if (!d) err(3);
				pos += d & 15;
				var dt = fd[dsym];
				if (dsym > 3) {
					var b = fdeb[dsym];
					dt += bits16(dat, pos) & (1 << b) - 1, pos += b;
				}
				if (pos > tbts) {
					if (noSt) err(0);
					break;
				}
				if (resize) cbuf(bt + 131072);
				var end = bt + add;
				if (bt < dt) {
					var shift = dl - dt, dend = Math.min(dt, end);
					if (shift + bt < 0) err(3);
					for (; bt < dend; ++bt) buf[bt] = dict[shift + bt];
				}
				for (; bt < end; ++bt) buf[bt] = buf[bt - dt];
			}
		}
		st.l = lm, st.p = lpos, st.b = bt, st.f = final;
		if (lm) final = 1, st.m = lbt, st.d = dm, st.n = dbt;
	} while (!final);
	return bt != buf.length && noBuf ? slc(buf, 0, bt) : buf.subarray(0, bt);
};
var et = /*#__PURE__*/ new u8(0);
var b2 = function(d, b) {
	return d[b] | d[b + 1] << 8;
};
var b4 = function(d, b) {
	return (d[b] | d[b + 1] << 8 | d[b + 2] << 16 | d[b + 3] << 24) >>> 0;
};
var b8 = function(d, b) {
	return b4(d, b) + b4(d, b + 4) * 4294967296;
};
function inflateSync(data, opts) {
	return inflt(data, { i: 2 }, opts && opts.out, opts && opts.dictionary);
}
var td = typeof TextDecoder != "undefined" && /*#__PURE__*/ new TextDecoder();
try {
	td.decode(et, { stream: true });
} catch (e) {}
var dutf8 = function(d) {
	for (var r = "", i = 0;;) {
		var c = d[i++];
		var eb = (c > 127) + (c > 223) + (c > 239);
		if (i + eb > d.length) return {
			s: r,
			r: slc(d, i - 1)
		};
		if (!eb) r += String.fromCharCode(c);
		else if (eb == 3) c = ((c & 15) << 18 | (d[i++] & 63) << 12 | (d[i++] & 63) << 6 | d[i++] & 63) - 65536, r += String.fromCharCode(55296 | c >> 10, 56320 | c & 1023);
		else if (eb & 1) r += String.fromCharCode((c & 31) << 6 | d[i++] & 63);
		else r += String.fromCharCode((c & 15) << 12 | (d[i++] & 63) << 6 | d[i++] & 63);
	}
};
/**
* Converts a Uint8Array to a string
* @param dat The data to decode to string
* @param latin1 Whether or not to interpret the data as Latin-1. This should
*               not need to be true unless encoding to binary string.
* @returns The original UTF-8/Latin-1 string
*/
function strFromU8(dat, latin1) {
	if (latin1) {
		var r = "";
		for (var i = 0; i < dat.length; i += 16384) r += String.fromCharCode.apply(null, dat.subarray(i, i + 16384));
		return r;
	} else if (td) return td.decode(dat);
	else {
		var _a = dutf8(dat), s = _a.s, r = _a.r;
		if (r.length) err(8);
		return s;
	}
}
var slzh = function(d, b) {
	return b + 30 + b2(d, b + 26) + b2(d, b + 28);
};
var zh = function(d, b, z) {
	var fnl = b2(d, b + 28), efl = b2(d, b + 30), fn = strFromU8(d.subarray(b + 46, b + 46 + fnl), !(b2(d, b + 8) & 2048)), es = b + 46 + fnl;
	var _a = z64hs(d, es, efl, z, b4(d, b + 20), b4(d, b + 24), b4(d, b + 42)), sc = _a[0], su = _a[1], off = _a[2];
	return [
		b2(d, b + 10),
		sc,
		su,
		fn,
		es + efl + b2(d, b + 32),
		off
	];
};
var z64hs = function(d, b, l, z, sc, su, off) {
	var nsc = sc == 4294967295, nsu = su == 4294967295, noff = off == 4294967295, e = b + l;
	var nf = nsc + nsu + noff;
	if (z && nf) {
		for (; b + 4 < e; b += 4 + b2(d, b + 2)) if (b2(d, b) == 1) return [
			nsc ? b8(d, b + 4 + 8 * nsu) : sc,
			nsu ? b8(d, b + 4) : su,
			noff ? b8(d, b + 4 + 8 * (nsu + nsc)) : off,
			1
		];
		if (z < 2) err(13);
	}
	return [
		sc,
		su,
		off,
		0
	];
};
/**
* Synchronously decompresses a ZIP archive. Prefer using `unzip` for better
* performance with more than one file.
* @param data The raw compressed ZIP file
* @param opts The ZIP extraction options
* @returns The decompressed files
*/
function unzipSync(data, opts) {
	var files = {};
	var e = data.length - 22;
	for (; b4(data, e) != 101010256; --e) if (!e || data.length - e > 65558) err(13);
	var c = b2(data, e + 8);
	if (!c) return {};
	var o = b4(data, e + 16);
	var z = b4(data, e - 20) == 117853008;
	if (z) {
		var ze = b4(data, e - 12);
		z = b4(data, ze) == 101075792;
		if (z) {
			c = b4(data, ze + 32);
			o = b4(data, ze + 48);
		}
	}
	var fltr = opts && opts.filter;
	for (var i = 0; i < c; ++i) {
		var _a = zh(data, o, z), c_2 = _a[0], sc = _a[1], su = _a[2], fn = _a[3], no = _a[4], off = _a[5], b = slzh(data, off);
		o = no;
		if (!fltr || fltr({
			name: fn,
			size: sc,
			originalSize: su,
			compression: c_2
		})) {
			if (!c_2) files[fn] = slc(data, b, b + sc);
			else if (c_2 == 8) files[fn] = inflateSync(data.subarray(b, b + sc), { out: new u8(su) });
			else err(14, "unknown compression type " + c_2);
		}
	}
	return files;
}
//#endregion
//#region src/host/crx.ts
/**
* CRX container parsing (read-only, no signature verification).
*
* Chrome can neither launch a `.crx` from its command line nor install one
* through the DevTools protocol: `Extensions.loadUnpacked` only takes an
* unpacked directory. The plugin therefore unpacks the CRX payload itself.
* Parsing the container gives two things the ZIP alone cannot:
*
*   - the publisher public key, written into `manifest.json` as `key` so the
*     unpacked extension keeps the ID the CRX was signed for, and
*   - the CRX id, used for diagnostics.
*
* Formats follow components/crx_file/crx3.proto and the legacy CRX2 layout.
*/
/** Magic number every CRX starts with. */
const CRX_MAGIC = "Cr24";
/**
* Read one CRX container.
* @param bytes - whole file contents.
* @returns the payload plus the identity facts the header carries.
* @throws when the file is not a CRX or its header is truncated.
*/
function parseCrx(bytes) {
	if (bytes.length < 12 || bytes.subarray(0, 4).toString("latin1") !== CRX_MAGIC) throw new Error("不是 CRX 文件 (缺少 Cr24 文件头)");
	const version = bytes.readUInt32LE(4);
	if (version === 3) return parseCrx3(bytes);
	if (version === 2) return parseCrx2(bytes);
	throw new Error(`不支持的 CRX 版本: ${version}`);
}
/** CRX3: magic, version, header length, protobuf header, ZIP. */
function parseCrx3(bytes) {
	const headerSize = bytes.readUInt32LE(8);
	const headerStart = 12;
	const payloadStart = headerStart + headerSize;
	if (headerSize <= 0 || payloadStart > bytes.length) throw new Error("CRX 文件头已损坏 (头部长度越界)");
	const { publicKeyBase64, crxId } = readCrx3Header(bytes.subarray(headerStart, payloadStart));
	const payload = bytes.subarray(payloadStart);
	if (!isZip(payload)) throw new Error("CRX 载荷不是 ZIP 归档");
	return {
		version: 3,
		payload,
		publicKeyBase64,
		crxId
	};
}
/** CRX2: magic, version, key length, signature length, key, signature, ZIP. */
function parseCrx2(bytes) {
	const keySize = bytes.readUInt32LE(8);
	const signatureSize = bytes.readUInt32LE(12);
	const keyStart = 16;
	const payloadStart = keyStart + keySize + signatureSize;
	if (keySize <= 0 || payloadStart > bytes.length) throw new Error("CRX 文件头已损坏 (公钥长度越界)");
	const publicKey = bytes.subarray(keyStart, keyStart + keySize);
	const payload = bytes.subarray(payloadStart);
	if (!isZip(payload)) throw new Error("CRX 载荷不是 ZIP 归档");
	return {
		version: 2,
		payload,
		publicKeyBase64: publicKey.toString("base64"),
		crxId: extensionIdFromPublicKey(publicKey)
	};
}
/** Whether the buffer starts with the ZIP local-file signature. */
function isZip(payload) {
	return payload.length > 4 && payload.readUInt32LE(0) === 67324752;
}
/** Protobuf wire types this reader understands. */
const WIRE_VARINT = 0;
const WIRE_BYTES = 2;
/**
* Walk one protobuf message, yielding its bytes-typed fields.
*
* Hand-rolled because the CRX header is the only protobuf this plugin reads:
* a code generator or a runtime library would be far more machinery than two
* small loops.
* @param buffer - encoded message (fields the reader cannot size throw).
* @returns the length-delimited fields, in wire order.
* @throws when the encoding is malformed.
*/
function readBytesFields(buffer) {
	const fields = [];
	let offset = 0;
	while (offset < buffer.length) {
		const key = readVarint(buffer, offset);
		offset = key.offset;
		const number = key.value >>> 3;
		const wireType = key.value & 7;
		if (wireType === WIRE_VARINT) {
			offset = readVarint(buffer, offset).offset;
			continue;
		}
		if (wireType !== WIRE_BYTES) throw new Error(`CRX 文件头包含不支持的 protobuf 字段类型 ${wireType}`);
		const length = readVarint(buffer, offset);
		offset = length.offset;
		const end = offset + length.value;
		if (end > buffer.length) throw new Error("CRX 文件头已损坏 (字段长度越界)");
		fields.push({
			number,
			bytes: buffer.subarray(offset, end)
		});
		offset = end;
	}
	return fields;
}
/** Read one varint at an offset. */
function readVarint(buffer, start) {
	let value = 0;
	let shift = 0;
	let offset = start;
	while (offset < buffer.length) {
		const byte = buffer[offset];
		offset += 1;
		value += (byte & 127) * 2 ** shift;
		if ((byte & 128) === 0) return {
			value,
			offset
		};
		shift += 7;
		if (shift > 63) break;
	}
	throw new Error("CRX 文件头已损坏 (varint 溢出)");
}
/** CrxFileHeader field numbers (components/crx_file/crx3.proto). */
const CRX3_RSA_PROOFS = 2;
const CRX3_ECDSA_PROOFS = 3;
const CRX3_SIGNED_HEADER_DATA = 1e4;
/** AsymmetricKeyProof.public_key. */
const PROOF_PUBLIC_KEY = 1;
/** SignedData.crx_id. */
const SIGNED_DATA_CRX_ID = 1;
/**
* Extract the identity facts from a CRX3 protobuf header.
* @param header - header bytes (without magic and length fields).
* @returns the publisher key and CRX id when the header carries them.
*/
function readCrx3Header(header) {
	let publicKey = null;
	let crxIdBytes = null;
	try {
		for (const field of readBytesFields(header)) if (field.number === CRX3_RSA_PROOFS || field.number === CRX3_ECDSA_PROOFS) publicKey ??= readProofPublicKey(field.bytes);
		else if (field.number === CRX3_SIGNED_HEADER_DATA) crxIdBytes ??= readSignedDataCrxId(field.bytes);
	} catch {
		return {
			publicKeyBase64: null,
			crxId: null
		};
	}
	return {
		publicKeyBase64: publicKey === null ? null : publicKey.toString("base64"),
		crxId: crxIdBytes === null ? null : extensionIdFromCrxId(crxIdBytes)
	};
}
/** Read `AsymmetricKeyProof.public_key` out of one proof message. */
function readProofPublicKey(proof) {
	for (const field of readBytesFields(proof)) if (field.number === PROOF_PUBLIC_KEY && field.bytes.length > 0) return Buffer.from(field.bytes);
	return null;
}
/** Read `SignedData.crx_id` out of the signed-header-data message. */
function readSignedDataCrxId(signedData) {
	for (const field of readBytesFields(signedData)) if (field.number === SIGNED_DATA_CRX_ID && field.bytes.length === 16) return Buffer.from(field.bytes);
	return null;
}
/** Chrome's extension-id alphabet: hex digits shifted into a-p. */
function extensionIdFromCrxId(crxId) {
	return crxId.toString("hex").replace(/[0-9a-f]/gu, (digit) => String.fromCharCode(97 + Number.parseInt(digit, 16)));
}
/**
* Derive the extension id from a CRX2/RSA public key: the first 16 bytes of
* its SHA-256, mapped into the a-p alphabet.
* @param publicKey - X.509 SubjectPublicKeyInfo bytes.
* @returns the 32 character extension id.
*/
function extensionIdFromPublicKey(publicKey) {
	return extensionIdFromCrxId(createHash("sha256").update(publicKey).digest().subarray(0, 16));
}
//#endregion
//#region src/host/extensions.ts
/**
* Extension sources: config validation plus the shared unpack cache.
*
* Two source kinds are accepted, in one list:
*
*   - an unpacked extension directory, used in place (so a developer's edit is
*     picked up by the next window without a copy step), and
*   - a `.crx` file, unpacked once into the plugin's CONFIG-level cache
*     (<dataRoot>/extensions/), shared by every session window, with the CRX
*     public key written into the manifest so the extension keeps its ID.
*
* The cache is keyed by the source's absolute path and invalidated by the
* CRX's size + mtime, and entries the current configuration no longer uses are
* pruned so the persistent session profiles do not accumulate broken
* registrations pointing at deleted directories.
*/
/** Logger used when the caller provides none. */
const SILENT_LOG = {
	info: () => {},
	warn: () => {}
};
/** Cache subdirectory prefix: one directory per crx source. */
const CRX_CACHE_PREFIX = "crx-";
/** Cache marker file inside one unpacked crx directory. */
const MARKER_FILE = ".dsh-source.json";
/** Expand a leading `~` into the user's home directory. */
function expandHome(value) {
	if (value === "~") return homedir();
	if (value.startsWith("~/") || value.startsWith("~\\")) return join(homedir(), value.slice(2));
	return value;
}
/**
* Canonical path of one directory Chrome will report back.
*
* Symlinks (`/var` → `/private/var` on macOS, a symlinked home directory)
* make Chrome answer with the resolved path, so every comparison against
* installed extensions has to happen on canonical paths. A path that cannot
* be resolved (say a deleted cache directory) stays as configured.
* @param path - configured or reported path.
* @returns the canonical path when resolvable.
*/
function canonicalPath(path) {
	try {
		return realpathSync(path);
	} catch {
		return path;
	}
}
/**
* Validate the configured extension list.
*
* Every problem is reported at once: a list with one typo should not have to
* be fixed one launch at a time.
* @param entries - raw config values, in configured order.
* @returns the deduplicated usable sources.
* @throws when any entry is unusable, listing them all.
*/
function resolveExtensionSources(entries) {
	const sources = [];
	const seen = /* @__PURE__ */ new Set();
	const problems = [];
	for (const entry of entries) {
		const raw = entry.trim();
		if (raw === "") continue;
		const expanded = expandHome(raw);
		if (!isAbsolute(expanded)) {
			problems.push(`${raw}: 请写绝对路径或以 ~ 开头`);
			continue;
		}
		const path = canonicalPath(normalize(expanded));
		if (seen.has(path)) continue;
		let stats;
		try {
			stats = statSync(path);
		} catch {
			problems.push(`${raw}: 路径不存在`);
			continue;
		}
		if (stats.isDirectory()) {
			if (!existsSync(join(path, "manifest.json"))) {
				problems.push(`${raw}: 目录里没有 manifest.json, 不是未打包扩展`);
				continue;
			}
			seen.add(path);
			sources.push({
				raw,
				kind: "dir",
				path
			});
			continue;
		}
		if (!stats.isFile() || !/\.crx$/iu.test(path)) {
			problems.push(`${raw}: 只支持 .crx 文件或未打包扩展目录`);
			continue;
		}
		seen.add(path);
		sources.push({
			raw,
			kind: "crx",
			path
		});
	}
	if (problems.length > 0) throw new Error(`扩展配置有问题 (${problems.length} 项):\n${problems.map((problem) => `- ${problem}`).join("\n")}`);
	return sources;
}
/**
* Turn the configured sources into directories Chrome can load.
* @param sources - validated sources.
* @param cacheRoot - config-level cache directory (<dataRoot>/extensions).
* @param log - progress sink.
* @returns directories to install, in configured order.
*/
async function materializeExtensions(sources, cacheRoot, log = SILENT_LOG) {
	const dirs = [];
	const keep = /* @__PURE__ */ new Set();
	for (const source of sources) {
		if (source.kind === "dir") {
			dirs.push(source.path);
			continue;
		}
		const target = join(cacheRoot, `${CRX_CACHE_PREFIX}${hashPath(source.path)}`);
		keep.add(target);
		const stats = statSync(source.path);
		if (!isFresh(target, source.path, stats.size, stats.mtimeMs)) {
			log.info(`解包扩展 ${source.raw}`);
			unpackCrx(source.path, target, log);
		}
		dirs.push(target);
	}
	pruneCache(cacheRoot, keep, log);
	return dirs;
}
/** Cache directory name for one crx path. */
function hashPath(path) {
	return createHash("sha1").update(path).digest("hex").slice(0, 12);
}
/** Whether a cache directory already holds exactly this crx revision. */
function isFresh(target, path, size, mtimeMs) {
	const marker = readMarker(target);
	return marker !== null && marker.path === path && marker.size === size && marker.mtimeMs === mtimeMs;
}
/** Read one cache marker, treating anything unreadable as a cache miss. */
function readMarker(target) {
	try {
		const parsed = JSON.parse(readFileSync(join(target, MARKER_FILE), "utf8"));
		if (parsed === null || typeof parsed !== "object") return null;
		const marker = parsed;
		if (typeof marker.path !== "string" || typeof marker.size !== "number" || typeof marker.mtimeMs !== "number") return null;
		return {
			path: marker.path,
			size: marker.size,
			mtimeMs: marker.mtimeMs,
			version: typeof marker.version === "string" ? marker.version : ""
		};
	} catch {
		return null;
	}
}
/**
* Unpack one crx into its cache directory, replacing whatever was there.
* @param source - absolute path of the crx file.
* @param target - cache directory to (re)build.
* @param log - progress sink.
* @throws when the container, the payload, or the manifest is unusable.
*/
function unpackCrx(source, target, log) {
	const archive = parseCrx(readFileSync(source));
	const files = unzipSync(new Uint8Array(archive.payload));
	rmSync(target, {
		recursive: true,
		force: true
	});
	mkdirSync(target, { recursive: true });
	for (const [name, bytes] of Object.entries(files)) {
		const relative = safeRelativePath(name);
		if (relative === null) throw new Error(`CRX 里的路径不安全: ${name}`);
		const file = join(target, relative);
		if (name.endsWith("/")) {
			mkdirSync(file, { recursive: true });
			continue;
		}
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, bytes);
	}
	const version = injectManifestKey(target, archive.publicKeyBase64, log);
	const stats = statSync(source);
	const marker = {
		path: source,
		size: stats.size,
		mtimeMs: stats.mtimeMs,
		version
	};
	writeFileSync(join(target, MARKER_FILE), `${JSON.stringify(marker, null, 2)}\n`);
}
/**
* Reject archive entry names that would escape the cache directory.
* @param name - ZIP entry name.
* @returns the normalized relative path, or null when unsafe.
*/
function safeRelativePath(name) {
	const normalized = normalize(name).replace(/^[/\\]+/u, "");
	if (normalized === "" || normalized === "." || normalized.startsWith("..")) return null;
	if (isAbsolute(normalized) || /^[A-Za-z]:/u.test(normalized)) return null;
	return normalized;
}
/**
* Write the CRX publisher key into the unpacked manifest.
*
* Chrome derives an unpacked extension's ID from `manifest.key` when present,
* so this is what keeps `chrome-extension://<id>` (and anything the extension
* bound to its own ID) identical to the signed build.
* @param target - unpacked extension directory.
* @param publicKeyBase64 - publisher key from the CRX header, if any.
* @param log - progress sink.
* @returns the manifest version, for the cache marker.
* @throws when the payload has no readable manifest.
*/
function injectManifestKey(target, publicKeyBase64, log) {
	const manifestPath = join(target, "manifest.json");
	if (!existsSync(manifestPath)) throw new Error("CRX 里没有 manifest.json");
	let manifest;
	try {
		const parsed = JSON.parse(readFileSync(manifestPath, "utf8"));
		if (parsed === null || typeof parsed !== "object") throw new Error("not an object");
		manifest = parsed;
	} catch (error) {
		throw new Error(`CRX 里的 manifest.json 无法解析: ${error instanceof Error ? error.message : String(error)}`);
	}
	if (publicKeyBase64 === null) log.warn("CRX 头里没有公钥, 该扩展的 ID 会与签名版本不同");
	else if (typeof manifest.key !== "string" || manifest.key === "") {
		manifest.key = publicKeyBase64;
		writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
	}
	return typeof manifest.version === "string" ? manifest.version : "";
}
/** Drop cache directories the current configuration no longer uses. */
function pruneCache(cacheRoot, keep, log) {
	let entries;
	try {
		entries = readdirSync(cacheRoot);
	} catch {
		return;
	}
	for (const entry of entries) {
		if (!entry.startsWith(CRX_CACHE_PREFIX)) continue;
		const path = join(cacheRoot, entry);
		if (keep.has(path)) continue;
		log.info(`清理不再使用的扩展缓存 ${entry}`);
		rmSync(path, {
			recursive: true,
			force: true
		});
	}
}
//#endregion
//#region src/host/shots.ts
/**
* Screenshot metadata index (sidecar for the Web GUI history).
*
* Every chrome_screenshot records its full metadata (title/url/size) into a
* per-session shots.json index so the history survives restarts. Listing
* falls back to a plain directory scan for shots written by older plugin
* versions — those simply show empty metadata.
*/
/** Index file name inside a session's screenshots dir. */
const SHOT_INDEX_NAME = "shots.json";
/** Screenshot file-name whitelist (mirrors the API's). */
const SHOT_NAME_RE = /^shot-[0-9]+-[A-Za-z0-9_-]{0,64}\.(png|jpeg|jpg)$/u;
/** Max entries kept in the index (the listing caps at 50 anyway). */
const MAX_INDEX_ENTRIES = 200;
/** Read the metadata index ([] when missing or corrupt). */
function readShotIndex(dir) {
	try {
		const parsed = JSON.parse(readFileSync(join(dir, SHOT_INDEX_NAME), "utf8"));
		if (parsed !== null && typeof parsed === "object" && Array.isArray(parsed.entries)) return parsed.entries;
	} catch {}
	return [];
}
/** Prepend one entry to the index (bounded, newest first). */
function appendShot(dir, entry) {
	const next = [entry, ...readShotIndex(dir).filter((existing) => existing.name !== entry.name)].slice(0, MAX_INDEX_ENTRIES);
	try {
		writeFileSync(join(dir, SHOT_INDEX_NAME), JSON.stringify({ entries: next }));
	} catch {}
}
/** All screenshot entries, newest first (metadata-enriched when indexed). */
function screenshotHistory(dir) {
	const indexed = new Map(readShotIndex(dir).map((entry) => [entry.name, entry]));
	const entries = [];
	try {
		for (const name of readdirSync(dir)) {
			if (!SHOT_NAME_RE.test(name)) continue;
			const info = statSync(join(dir, name));
			entries.push(indexed.get(name) ?? {
				name,
				createdAt: info.mtimeMs,
				bytes: info.size,
				width: 0,
				height: 0,
				fullPage: false,
				pageTitle: "",
				url: ""
			});
		}
	} catch {}
	return entries.sort((a, b) => b.createdAt - a.createdAt).slice(0, 50);
}
/** Name of the most recent screenshot (index-first, scan fallback). */
function latestScreenshot(dir) {
	const indexed = readShotIndex(dir);
	if (indexed.length > 0) return indexed[0]?.name ?? null;
	return screenshotHistory(dir)[0]?.name ?? null;
}
//#endregion
//#region src/host/manager.ts
/** Internal Chrome-internal pages never shown or controlled. */
const INTERNAL_URL_RE = /^(chrome|chrome-extension|devtools|edge|view-source):/iu;
/** Whether one extension directory sits inside the plugin's own crx cache. */
function isInsideCache(path, cacheRoot) {
	return path === cacheRoot || path.startsWith(`${cacheRoot}${sep}`);
}
/** Welcome page shown in a freshly launched window (data: URL). */
function welcomePage(sessionId) {
	return `data:text/html,${[
		"<title>DSH Chrome</title>",
		"<body style=\"font-family:system-ui;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#1e1e2e;color:#cdd6f4\">",
		"<div style=\"text-align:center\">",
		"<h1>🌐 DSH Chrome</h1>",
		`<p>会话 ${shortSessionId(sessionId)} 的专属浏览器窗口</p>`,
		"<p style=\"opacity:.6\">Agent 的操作会实时显示在这里</p>",
		"</div></body>"
	].join("")}`;
}
/** Heartbeat tick: how often the stall watchdog checks for a silent stream. */
const FRAME_HEARTBEAT_MS = 2e3;
/** A stream is "stalled" after this long without a native frame. */
const FRAME_STALL_MS = 3e3;
/** One live, session-owned Chrome window. */
var SessionChrome = class {
	config;
	adopted;
	sessionId;
	dataDir;
	screenshotsDir;
	browser;
	startedAt;
	lastUsedAt;
	/** Tab index of the control target (pages array order). */
	selectedIndex = 0;
	/** Serial queue: every operation awaits the previous one. */
	queue = Promise.resolve();
	/** Counts of open operations; nonzero = busy. */
	busyCount = 0;
	closed = false;
	/** Set when the browser process exits on its own. */
	exited = false;
	/** Screencast watchers (bump lastUsedAt so the idle timer never reaps a watched window). */
	screencastWatchers = /* @__PURE__ */ new Set();
	screencastSeq = 0;
	/** Frame push callback, wired by the API layer. */
	onFrame = null;
	/** Status/event push callback, wired by the API layer. */
	onEvent = null;
	/** Page currently producing screencast frames (CDP session). */
	screencastCdp = null;
	streamingPage;
	/** uid → element registry of the most recent snapshot (per this session). */
	uidRegistry = /* @__PURE__ */ new Map();
	/** Drained once close() finishes (guards double-close races). */
	closedPromise = null;
	constructor(sessionId, browser, dataRoot, config, adopted) {
		this.config = config;
		this.adopted = adopted;
		this.sessionId = sessionId;
		this.dataDir = join(dataRoot, SESSIONS_DIR, sessionId);
		this.screenshotsDir = join(this.dataDir, SCREENSHOTS_DIR);
		this.browser = browser;
		this.startedAt = Date.now();
		this.lastUsedAt = Date.now();
		mkdirSync(this.screenshotsDir, { recursive: true });
		browser.on("disconnected", () => {
			if (this.closed) return;
			this.exited = true;
			this.closed = true;
			this.stopFrameHeartbeat();
			this.screencastWatchers.clear();
			this.notify({ kind: "closed" });
		});
		const tabsChanged = () => {
			if (!this.hasScreencastWatchers() || this.closed) return;
			this.run(() => this.updateStream()).catch(() => {});
		};
		browser.on("targetcreated", tabsChanged);
		browser.on("targetdestroyed", tabsChanged);
	}
	/** Human-readable short id for logs. */
	get shortId() {
		return shortSessionId(this.sessionId);
	}
	/** Control pages (visible tabs; internal pages filtered). */
	async pages() {
		if (this.exited || !this.browser.connected) return [];
		return (await this.browser.pages()).filter((page) => {
			try {
				const url = page.url();
				return url === "" || !INTERNAL_URL_RE.test(url);
			} catch {
				return false;
			}
		});
	}
	/** The current control target, or undefined when no usable tab exists. */
	async selected() {
		const pages = await this.pages();
		if (pages.length === 0) return void 0;
		return pages[Math.min(this.selectedIndex, pages.length - 1)];
	}
	/**
	* The control target, opening a fresh tab when the window has none
	* usable (e.g. the user closed every web page, leaving chrome:// tabs).
	* Every chrome_* operation funnels through this so a bare window never
	* dead-ends.
	*/
	async ensurePage() {
		const existing = await this.selected();
		if (existing !== void 0) return existing;
		const fresh = await this.browser.newPage();
		const filtered = await this.pages();
		const idx = filtered.indexOf(fresh);
		this.selectedIndex = idx >= 0 ? idx : filtered.length - 1;
		await fresh.bringToFront().catch(() => {});
		return fresh;
	}
	/** Open a new tab (optionally navigating it) and select it. */
	async newTab(url) {
		const page = await this.browser.newPage();
		if (url !== void 0 && url.trim() !== "") try {
			await navigate(page, url, NAV_TIMEOUT_MS);
		} catch (error) {
			await page.close().catch(() => {});
			throw error;
		}
		const filtered = await this.pages();
		const idx = filtered.indexOf(page);
		this.selectedIndex = idx >= 0 ? idx : filtered.length - 1;
		await page.bringToFront().catch(() => {});
		await this.updateStream();
		this.notify({
			kind: "page-selected",
			index: this.selectedIndex
		});
		return page;
	}
	/** Close a tab by (filtered) index; re-selects a neighbor when needed. */
	async closeTab(index) {
		const pages = await this.pages();
		if (index < 0 || index >= pages.length) throw new Error(`标签页序号 ${index} 不存在（当前共 ${pages.length} 个）。`);
		const wasSelected = index === this.selectedIndex;
		await pages[index].close().catch(() => {});
		this.notify({
			kind: "page-removed",
			index
		});
		if (wasSelected) {
			this.selectedIndex = Math.max(0, Math.min(index, (await this.pages()).length - 1));
			await this.selectPage(this.selectedIndex);
		} else if (index < this.selectedIndex) this.selectedIndex -= 1;
	}
	/**
	* Select a tab by zero-based pages-array index (clamped).
	*
	* NOT queued itself: every call site already runs inside {@link run} —
	* wrapping it again would deadlock the serial queue (a queued op waiting
	* on an op queued behind it).
	*/
	async selectPage(index) {
		const pages = await this.pages();
		if (pages.length === 0) return void 0;
		const clamped = Math.max(0, Math.min(index, pages.length - 1));
		this.selectedIndex = clamped;
		await pages[clamped].bringToFront().catch(() => {});
		await this.updateStream();
		this.notify({
			kind: "page-selected",
			index: clamped
		});
		return pages[clamped];
	}
	/** Run one operation on the serial queue. */
	run(fn) {
		if (this.closed || this.closedPromise !== null) return Promise.reject(/* @__PURE__ */ new Error(`Chrome 窗口已关闭 (会话 ${this.shortId}). 请先调用 chrome_open 重新打开.`));
		const next = this.queue.then(async () => {
			this.busyCount += 1;
			try {
				const result = await fn();
				this.touch();
				return result;
			} finally {
				this.busyCount -= 1;
			}
		});
		this.queue = next.catch(() => {});
		return next;
	}
	/** Record activity (defeats the idle timer). */
	touch() {
		this.lastUsedAt = Date.now();
	}
	isBusy() {
		return this.busyCount > 0;
	}
	/**
	* Whether this window can still serve operations: we have not closed it,
	* it has not exited, and puppeteer still holds a live connection.
	*
	* A user closing the window by hand (or the process dying) flips this to
	* false while the manager may still be holding the instance, so the
	* manager consults this before reusing a mapped session.
	*/
	isAlive() {
		return !this.closed && !this.exited && this.browser.connected;
	}
	/** Live status snapshot for the Web UI and tools. */
	async status() {
		const pages = [];
		if (this.closed || this.exited) return {
			sessionId: this.sessionId,
			running: false,
			pages,
			startedAt: this.startedAt,
			lastUsedAt: this.lastUsedAt,
			idleDeadline: null,
			lastScreenshot: null,
			screencastActive: false,
			error: this.exited ? "浏览器进程已退出" : null
		};
		const live = await this.pages();
		for (let index = 0; index < live.length; index += 1) {
			const page = live[index];
			let url = "";
			let title = "";
			try {
				url = page.url();
				title = await page.title();
			} catch {}
			pages.push({
				index,
				url,
				title,
				active: index === this.selectedIndex,
				selected: index === this.selectedIndex
			});
		}
		return {
			sessionId: this.sessionId,
			running: true,
			pages,
			startedAt: this.startedAt,
			lastUsedAt: this.lastUsedAt,
			idleDeadline: this.idleDeadlineMs(this.config.idleTimeoutMs),
			lastScreenshot: latestScreenshot(this.screenshotsDir),
			screencastActive: this.screencastCdp !== null,
			error: null
		};
	}
	/** Subscribe a Web UI viewer to the live frame stream. */
	async addScreencastWatcher(token) {
		this.screencastWatchers.add(token);
		this.touch();
		await this.run(() => this.updateStream());
	}
	/** 在已有会话队列内更新投屏, 切换目标时不重复排队. */
	async updateStream() {
		if (this.exited) return;
		const page = this.hasScreencastWatchers() ? await this.selected() : void 0;
		if (page === this.streamingPage) return;
		const previous = this.screencastCdp;
		this.screencastCdp = null;
		this.streamingPage = void 0;
		this.stopFrameHeartbeat();
		if (previous !== null) {
			await previous.send("Page.stopScreencast").catch(() => {});
			await previous.detach().catch(() => {});
			this.notify({
				kind: "screencast-changed",
				active: false
			});
		}
		if (page === void 0 || !this.hasScreencastWatchers()) return;
		await this.startStream(page);
	}
	async startStream(page) {
		let cdp = null;
		try {
			cdp = await page.target().createCDPSession();
			cdp.on("Page.screencastFrame", (frame) => {
				if (this.exited || this.screencastCdp !== cdp) return;
				const width = frame.metadata.deviceWidth ?? 0;
				const height = frame.metadata.deviceHeight ?? 0;
				this.screencastSeq += 1;
				this.lastFrameAt = Date.now();
				this.onFrame?.({
					data: frame.data,
					seq: this.screencastSeq,
					width,
					height
				});
				cdp?.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => {});
			});
			await cdp.send("Page.enable");
			this.screencastCdp = cdp;
			this.streamingPage = page;
			await cdp.send("Page.startScreencast", {
				format: "jpeg",
				quality: this.config.screencastQuality,
				everyNthFrame: this.config.screencastFrameSkip
			});
			if (this.exited) return;
			this.notify({
				kind: "screencast-changed",
				active: true
			});
			this.startFrameHeartbeat();
		} catch {
			await cdp?.detach().catch(() => {});
			this.screencastCdp = null;
			this.streamingPage = void 0;
			this.notify({
				kind: "screencast-changed",
				active: false
			});
		}
	}
	/** Unsubscribe one viewer; the stream stops when the last leaves. */
	async removeScreencastWatcher(token) {
		if (!this.screencastWatchers.delete(token) || this.screencastWatchers.size > 0) return;
		await this.run(() => this.updateStream());
	}
	hasScreencastWatchers() {
		return this.screencastWatchers.size > 0;
	}
	/** Timestamp of the last real screencast frame (heartbeat decision input). */
	lastFrameAt = 0;
	heartbeatTimer = null;
	/**
	* Force one capture when the stream stalls for {@link FRAME_STALL_MS}.
	* The capture itself repaints the page, which usually restarts the native
	* frame flow too.
	*/
	startFrameHeartbeat() {
		this.lastFrameAt = Date.now();
		if (this.heartbeatTimer !== null) return;
		this.heartbeatTimer = setInterval(() => {
			this.heartbeatCapture();
		}, FRAME_HEARTBEAT_MS);
		this.heartbeatTimer.unref?.();
	}
	stopFrameHeartbeat() {
		if (this.heartbeatTimer !== null) clearInterval(this.heartbeatTimer);
		this.heartbeatTimer = null;
	}
	async heartbeatCapture() {
		if (this.hasScreencastWatchers() === false || this.exited) return;
		if (Date.now() - this.lastFrameAt < FRAME_STALL_MS) return;
		const page = this.streamingPage;
		if (page === void 0) return;
		try {
			const { buffer, width, height } = await captureScreenshot(page, {
				fullPage: false,
				format: "jpeg",
				quality: 55
			});
			if (this.exited || this.streamingPage !== page) return;
			this.screencastSeq += 1;
			this.lastFrameAt = Date.now();
			this.onFrame?.({
				data: buffer.toString("base64"),
				seq: this.screencastSeq,
				width,
				height
			});
		} catch {}
	}
	/** Push one state/event notice through the API layer. */
	notify(detail) {
		if (detail !== void 0) this.onEvent?.(detail);
	}
	/** Close the window (idempotent; joins the in-flight queue first). */
	async close() {
		if (this.closedPromise !== null) return this.closedPromise;
		this.closedPromise = this.run(async () => {
			this.closed = true;
			this.exited = true;
			this.stopFrameHeartbeat();
			this.screencastWatchers.clear();
			if (this.browser.connected) {
				if (this.adopted) await closeBrowserHard(this.browser);
				else await this.browser.close().catch(() => {});
			}
			this.notify({ kind: "closed" });
		}).catch(() => {});
		return this.closedPromise;
	}
	/** Recheck whether the idle deadline passed (manager-side policy). */
	idleDeadlineMs(idleTimeoutMs) {
		if (idleTimeoutMs <= 0 || this.hasScreencastWatchers()) return null;
		return this.lastUsedAt + idleTimeoutMs;
	}
};
/** Manager owning every session window and the shared launch policy. */
var ChromeManager = class {
	config;
	dataRoot;
	log;
	sessions = /* @__PURE__ */ new Map();
	/** In-flight launches (single-flight per session: concurrent chrome_open dedupes). */
	launching = /* @__PURE__ */ new Map();
	closing = /* @__PURE__ */ new Map();
	opened = /* @__PURE__ */ new Set();
	disposal;
	executable = null;
	idleTimer;
	/** The launch path in force (production launch, or an injected test seam). */
	launchChrome;
	constructor(config, dataRoot, launchChrome, log = SILENT_LOG) {
		this.config = config;
		this.dataRoot = dataRoot;
		this.log = log;
		this.launchChrome = launchChrome ?? ((sessionId, dirs) => this.launchChromeReal(sessionId, dirs));
		this.idleTimer = setInterval(() => this.reapIdle(), 3e4);
		this.idleTimer.unref?.();
	}
	/** Shared executable discovery (cached). */
	resolveExecutable() {
		this.executable ??= findBrowser(this.config.executablePath);
		return this.executable;
	}
	/** Config-level cache holding one unpacked directory per `.crx` source. */
	get extensionsCacheRoot() {
		return join(this.dataRoot, EXTENSIONS_DIR);
	}
	/** Default launcher: discover the user's browser and start one instance. */
	async launchChromeReal(sessionId, dirs) {
		const exec = this.resolveExecutable();
		const profileDir = join(this.dataRoot, SESSIONS_DIR, sessionId, "profile");
		return launchBrowser(exec.path, launchOptions(profileDir, {
			headless: this.config.headless,
			windowWidth: this.config.windowWidth,
			windowHeight: this.config.windowHeight,
			extraArgs: this.config.extraArgs.get(),
			enableExtensions: dirs.length > 0
		}));
	}
	/**
	* Resolve the configured extension sources into loadable directories.
	*
	* Runs on every launch so a configuration edit applies to the next window
	* and a crx dropped from the config is pruned from the cache; a deployment
	* that never used the feature (nothing configured, no cache) skips the work
	* entirely.
	* @returns directories to install, empty when no extension is configured.
	* @throws when a configured source is unusable (the launch then fails with
	*   the whole problem list instead of silently dropping extensions).
	*/
	async extensionDirs() {
		const configured = this.config.extensions.get();
		if (configured.length === 0 && !existsSync(this.extensionsCacheRoot)) return [];
		const sources = resolveExtensionSources(configured);
		mkdirSync(this.extensionsCacheRoot, { recursive: true });
		return materializeExtensions(sources, this.extensionsCacheRoot, this.log);
	}
	/**
	* Make the running window carry exactly the configured extensions.
	*
	* Chrome does NOT keep an extension installed through `Extensions.loadUnpacked`
	* across a browser restart (verified against a real Chrome: the next launch
	* reports no extensions at all), so every fresh launch installs the
	* configured directories again. The already-installed diff still matters for
	* the adopt path: a window inherited from a previous host is the same
	* process, and installing there again would be pointless churn.
	*
	* The extension's OWN data (`chrome.storage`, cookies, IndexedDB) does live
	* on in the session profile keyed by extension ID, so re-installing finds
	* the user's settings exactly as they were left — as long as the ID stays
	* stable, which the crx path guarantees by writing the publisher key into
	* the manifest.
	*
	* Extensions that point into our own cache but are no longer configured are
	* removed, so a re-parameterized crx (new cache directory) does not leave a
	* broken registration behind.
	* @param browser - the launched or adopted browser.
	* @param dirs - directories the current configuration wants.
	*/
	async syncExtensions(browser, dirs) {
		let installed;
		try {
			installed = await browser.extensions();
		} catch (error) {
			if (dirs.length === 0) return;
			throw new Error(`无法读取已装扩展, 该 Chrome 可能不支持扩展接口: ${error instanceof Error ? error.message : String(error)}`);
		}
		const cacheRoot = canonicalPath(this.extensionsCacheRoot);
		const wanted = dirs.map((dir) => canonicalPath(dir));
		const present = /* @__PURE__ */ new Set();
		const stale = [];
		for (const [id, extension] of installed) {
			const path = canonicalPath(extension.path);
			present.add(path);
			if (isInsideCache(path, cacheRoot) && !wanted.includes(path)) stale.push(id);
		}
		let added = 0;
		for (const dir of wanted) {
			if (present.has(dir)) continue;
			try {
				await browser.installExtension(dir);
				added += 1;
			} catch (error) {
				throw new Error(`扩展装入失败: ${dir}: ${error instanceof Error ? error.message : String(error)}`);
			}
		}
		for (const id of stale) await browser.uninstallExtension(id).catch(() => {});
		if (added > 0 || stale.length > 0) this.log.info(`扩展同步完成: 装入 ${added} 个, 清理 ${stale.length} 个, 当前启用 ${dirs.length} 个`);
	}
	/** Get a live session window, or undefined. */
	get(sessionId) {
		return this.sessions.get(sessionId);
	}
	/** 工具和管理面板共用同一条就绪通知, 观察者无需靠轮询发现窗口. */
	onOpened(listener) {
		this.opened.add(listener);
		return () => {
			this.opened.delete(listener);
		};
	}
	screenshotsDir(sessionId) {
		return join(this.dataRoot, SESSIONS_DIR, sessionId, SCREENSHOTS_DIR);
	}
	assertOpening(sessionId) {
		if (this.disposal !== void 0 || this.closing.has(sessionId)) throw new Error("Chrome 窗口正在关闭");
	}
	/**
	* Get or launch the session window (single-flight per session).
	*
	* A mapped window that is no longer alive is dropped rather than returned:
	* the user may close the window by hand at any time, which leaves a dead
	* instance in the map, and handing that back would fail every later
	* operation with a raw "browser disconnected" error. The next call after a
	* manual close therefore transparently reopens the window.
	*/
	async getOrLaunch(sessionId, url) {
		const closing = this.closing.get(sessionId);
		if (closing !== void 0) await closing;
		this.assertOpening(sessionId);
		const existing = this.sessions.get(sessionId);
		if (existing !== void 0) {
			if (existing.isAlive()) {
				existing.touch();
				return existing;
			}
			this.sessions.delete(sessionId);
		}
		const inFlight = this.launching.get(sessionId);
		if (inFlight !== void 0) return inFlight;
		const launch = this.doLaunch(sessionId, url).finally(() => {
			this.launching.delete(sessionId);
		});
		this.launching.set(sessionId, launch);
		return launch;
	}
	/** Launch body (owns failure cleanup). */
	async doLaunch(sessionId, url) {
		const dirs = await this.extensionDirs();
		this.assertOpening(sessionId);
		const { browser, adopted } = await this.launchChrome(sessionId, dirs);
		let session;
		try {
			session = new SessionChrome(sessionId, browser, this.dataRoot, this.config, adopted);
			this.assertOpening(sessionId);
			await this.syncExtensions(browser, dirs);
			this.assertOpening(sessionId);
			await forceWindowVisible(browser);
			if (!adopted) {
				const page = (await browser.pages())[0];
				if (page !== void 0) {
					const target = url !== void 0 ? normalizeUrl(url) : welcomePage(sessionId);
					await page.goto(target, {
						waitUntil: "domcontentloaded",
						timeout: 15e3
					}).catch(() => {});
				}
			} else if (url !== void 0) await session.ensurePage().then((page) => page.goto(normalizeUrl(url), {
				waitUntil: "domcontentloaded",
				timeout: 15e3
			})).catch(() => {});
			this.assertOpening(sessionId);
			if (!session.isAlive()) throw new Error("Chrome 在启动期间已退出");
			this.sessions.set(sessionId, session);
			for (const listen of this.opened) listen(session);
			session.notify({ kind: "opened" });
			return session;
		} catch (error) {
			if (session !== void 0) await session.close();
			else if (adopted) await closeBrowserHard(browser);
			else await browser.close().catch(() => {});
			this.sessions.delete(sessionId);
			throw error;
		}
	}
	/** Close one session window (no-op when absent). */
	close(sessionId) {
		const pending = this.closing.get(sessionId);
		if (pending !== void 0) return pending;
		const session = this.sessions.get(sessionId);
		const launch = this.launching.get(sessionId);
		this.sessions.delete(sessionId);
		const closing = Promise.resolve().then(async () => {
			await (session ?? await launch?.catch(() => void 0))?.close();
		}).finally(() => {
			this.closing.delete(sessionId);
		});
		this.closing.set(sessionId, closing);
		return closing;
	}
	/** Close every window (host shutdown / plugin unload). */
	async closeAll() {
		const ids = /* @__PURE__ */ new Set([
			...this.sessions.keys(),
			...this.launching.keys(),
			...this.closing.keys()
		]);
		await Promise.all([...ids].map((id) => this.close(id)));
	}
	/** Iterate all live sessions (API/status use). */
	all() {
		return [...this.sessions.values()];
	}
	/** Idle-timeout reaper (interval-driven). */
	reapIdle() {
		if (this.config.idleTimeoutMs <= 0) return;
		const now = Date.now();
		for (const [sessionId, session] of this.sessions) {
			const deadline = session.idleDeadlineMs(this.config.idleTimeoutMs);
			if (deadline !== null && deadline <= now && !session.isBusy()) this.close(sessionId);
		}
	}
	/** 卸载时拒绝新启动, 等待所有已经启动或正在关闭的窗口回收. */
	dispose() {
		clearInterval(this.idleTimer);
		this.opened.clear();
		return this.disposal ??= this.closeAll();
	}
};
//#endregion
//#region src/host/snapshot.ts
/** Textual value of an AX value field (form fields, links, headings). */
function axValueText(value) {
	if (typeof value === "string") return value;
	if (typeof value === "number" || typeof value === "boolean") return String(value);
	if (value !== void 0 && value !== null && typeof value === "object" && "value" in value) {
		const inner = value.value;
		return typeof inner === "string" || typeof inner === "number" ? String(inner) : "";
	}
	return "";
}
/** Compact name for the tree line; quoted when it contains spaces. */
function displayName(name) {
	if (name === "") return "";
	return /[\s"]/u.test(name) ? `"${name}"` : name;
}
/**
* Build the tree from the flat AX node list and walk it into text lines,
* minting uids along the way.
*/
function buildTree(nodes) {
	const byId = /* @__PURE__ */ new Map();
	for (const node of nodes) byId.set(node.nodeId, {
		...node,
		children: []
	});
	for (const node of byId.values()) for (const childId of node.childIds ?? []) {
		const child = byId.get(childId);
		if (child !== void 0) node.children.push(child);
	}
	return byId;
}
/** True when the node carries nothing a user or model would care about. */
function isUninteresting(node) {
	const name = axValueText(node.name).trim();
	const value = axValueText(node.value);
	const role = node.role?.value ?? "";
	return name === "" && value === "" && (role === "generic" || role === "unknown");
}
/** Walk one subtree (depth-first), emitting lines and uids. */
function walkTree(roots, pageIndex, depth, interestingOnly, uids, lines, counter) {
	for (const node of roots) {
		if (node.ignored) {
			walkTree(node.children, pageIndex, depth, interestingOnly, uids, lines, counter);
			continue;
		}
		const uninteresting = isUninteresting(node);
		if (interestingOnly && uninteresting) {
			walkTree(node.children, pageIndex, depth, interestingOnly, uids, lines, counter);
			continue;
		}
		counter.value += 1;
		const uid = `${pageIndex}_${counter.value}`;
		if (node.backendDOMNodeId !== void 0) uids.set(uid, {
			backendNodeId: node.backendDOMNodeId,
			pageIndex
		});
		const indent = "  ".repeat(depth);
		const role = node.role?.value ?? "unknown";
		const name = axValueText(node.name).trim();
		const value = axValueText(node.value);
		const label = [displayName(name), value !== "" ? displayName(value) : ""].filter((part) => part !== "").join(" ");
		const roleSuffix = name === "" && value === "" ? ` <${role}>` : "";
		lines.push(`${indent}[${uid}] ${role}${roleSuffix}${label !== "" ? ` ${label}` : ""}`);
		walkTree(node.children, pageIndex, depth + 1, interestingOnly, uids, lines, counter);
	}
}
/**
* Capture the current page's a11y snapshot.
* @param page - the control target.
* @param pageIndex - tab index (uid prefix, keeps multi-tab uids distinct).
* @param options - verbose keeps uninteresting nodes; maxText truncates the
*   model-facing result (the uid registry always stays complete).
*/
async function snapshotPage(page, pageIndex, options) {
	const session = await page.target().createCDPSession();
	let nodes;
	try {
		await session.send("Accessibility.enable");
		nodes = (await session.send("Accessibility.getFullAXTree")).nodes;
	} finally {
		await session.detach().catch(() => {});
	}
	const byId = buildTree(nodes);
	const roots = nodes.filter((node) => node.parentId === void 0 || !byId.has(node.parentId)).map((node) => byId.get(node.nodeId)).filter((node) => node !== void 0);
	const uids = /* @__PURE__ */ new Map();
	const lines = [];
	walkTree(roots, pageIndex, 0, !options.verbose, uids, lines, { value: 0 });
	let text = lines.join("\n");
	let truncated = false;
	if (text.length > options.maxText) {
		text = `${text.slice(0, options.maxText)}\n… (快照已截断：共 ${lines.length} 行。可先用 chrome_evaluate 精确定位，或改用非 verbose 快照)`;
		truncated = true;
	}
	if (text === "") text = "(页面无可访问性内容 — 可能是空白页或尚未加载完成)";
	return {
		text,
		uids,
		truncated
	};
}
/**
* Resolve a uid into a backend node id using the most recent snapshot
* registry of the session.
* @throws when the uid is unknown (stale snapshot) or points to another tab.
*/
function resolveUid(registry, uid, pageIndex) {
	const entry = registry.get(uid);
	if (entry === void 0) throw new Error(`未知元素 uid "${uid}"：页面可能已变化，请先重新执行 chrome_snapshot 获取最新 uid。`);
	if (entry.pageIndex !== pageIndex) throw new Error(`元素 uid "${uid}" 属于标签页 ${entry.pageIndex}，当前控制的是标签页 ${pageIndex}。请先 chrome_tabs select 切换，或重新快照。`);
	return entry.backendNodeId;
}
//#endregion
//#region src/host/tools.ts
/**
* The chrome_* agent tool suite.
*
* Every tool is session-scoped: the execution's agent session owns one
* Chrome window, and all operations funnel through that session's serial
* queue. Tools fail with readable Chinese messages instead of raw CDP
* errors, so the model can self-correct (re-snapshot, re-open, re-select).
*
* Whatever the user reads comes from the model, not from this file: the launch
* approval reason is `chrome_open`'s required `justification`, and the tools
* whose arguments mean nothing to a reader carry a required `description`.
* Every tool additionally declares a `presentCall` card intent.
*/
/** Extract the calling agent's session id (tools only run for an agent). */
function sessionIdOf(exec) {
	const sessionId = exec.agent?.session?.id;
	if (typeof sessionId !== "string" || sessionId === "") throw new Error("chrome_* 工具只能在 Agent 会话中调用（缺少发起会话）。");
	return sessionId;
}
/** Resolve the session window and its control page (launching when needed). */
async function resolveTarget(deps, sessionId) {
	const session = await deps.manager.getOrLaunch(sessionId);
	deps.consent.grant(sessionId);
	await session.ensurePage();
	return {
		session,
		pageIndex: session.selectedIndex
	};
}
/**
* Ask the user once per session before this session's first browser launch.
*
* The gate answers with the tool runtime's own `ask` decision instead of
* prompting directly, so the question reaches whatever answerer is composed
* (Web GUI approval panel), is audited on the session log, and honors the
* session's approval policy. A granted `ask` runs the tool body, which records
* the consent; a rejection leaves the session unconsented, so the next call
* asks again.
*
* The approval reason is the model's own `justification` argument. A call that
* would launch a browser without one is DENIED instead of asked: the user must
* never face an unexplained browser launch, and the denial text tells the model
* to retry through `chrome_open`, the one tool that advertises the field.
*
* Deployments that compose no approval service (plain CLI / headless) have
* nobody to ask, and the gate stands down there rather than failing the call.
*/
function consentGate(ctx, deps) {
	return ctx.on("tools/pre-execute", async (exec, next) => {
		const decision = await next();
		if (decision.kind !== "allow") return decision;
		const sessionId = exec.agent?.session?.id;
		if (typeof sessionId !== "string" || sessionId === "") return decision;
		const window = deps.manager.get(sessionId);
		if (!needsLaunchConsent({
			toolName: exec.name,
			hasWindow: window !== void 0 && window.isAlive(),
			granted: deps.consent.isGranted(sessionId),
			enabled: deps.config.confirmFirstLaunch
		}) || ctx.get("approval") === void 0) return decision;
		const short = shortSessionId(sessionId);
		const justification = justificationOf(exec.arguments);
		if (justification === void 0) return {
			kind: "deny",
			reason: `首次在会话 ${short} 中启动可见 Chrome 窗口前需要用户审批, 而审批理由必须由你给出. 请改用 chrome_open 工具重试, 并在 justification 参数里用一句话说明为什么这个会话需要可见的 Chrome 窗口.`
		};
		return {
			kind: "ask",
			reason: `首次在会话 ${short} 中启动可见 Chrome 窗口, 理由: ${justification}. 同意后本会话内的浏览器操作不再询问.`
		};
	});
}
/** Serialize the caller's signal into a readable abort error. */
function throwIfAborted(signal) {
	if (signal.aborted) throw new Error("操作已取消。");
}
/** Format one page row for list output. */
function pageLine(page) {
	const marker = page.selected ? "▶" : " ";
	const title = (page.title || page.url).slice(0, 60);
	return `${marker} [${page.index}] ${title} ${page.url}`;
}
/** Render a status object as compact model text. */
function formatStatus(status) {
	if (!status.running) return `Chrome 窗口未运行（会话 ${shortSessionId(status.sessionId)}）。用 chrome_open 打开。${status.error ? `\n错误：${status.error}` : ""}`;
	const lines = [`Chrome 窗口运行中（会话 ${shortSessionId(status.sessionId)}），${status.pages.length} 个标签页：`];
	for (const page of status.pages) lines.push(pageLine(page));
	if (status.lastScreenshot !== null) lines.push(`最近截图：${status.lastScreenshot}`);
	return lines.join("\n");
}
/** chrome_open — open (or reuse) the session's visible Chrome window. */
function openTool(deps) {
	return defineTool({
		name: "chrome_open",
		description: "打开（或复用）本会话专属的可见 Chrome 窗口，并返回当前状态。窗口是真实的、用户可以看到并手动操作的浏览器；首次调用会自动启动 Chrome（惰性启动）。本会话首次启动窗口前会先向用户发起一次审批请求, 此时弹窗展示的正是 justification 参数里的那句话, 所以必须认真写; 用户同意后本会话内不再询问, 被拒绝时不要反复重试, 应告知用户。其他 chrome_* 工具在窗口未打开时也能触发这次审批, 但它们不带 justification, 会被拒绝并提示改用本工具, 因此需要开窗时优先直接调用本工具。可选参数 url 指定窗口打开后立即导航到的地址（缺省显示欢迎页）。窗口保持打开直到 chrome_close 或空闲超时。",
		parameters: {
			justification: {
				type: "string",
				required: true,
				description: "给用户看的一句话理由: 为什么这个会话需要可见的 Chrome 窗口。首次启动前的审批弹窗会原样展示这句话, 所以要写成用户据此就能决定同不同意的话, 例如 \"打开内部管理后台核对订单状态\"; 不要写 \"用户要求打开浏览器\" 这类没有信息量的空话。"
			},
			url: {
				type: "string",
				description: "打开后立即导航到的 URL（可省略协议，如 example.com）。缺省显示欢迎页。"
			}
		},
		presentCall: (args) => ({
			card: "generic",
			title: "打开可见 Chrome 窗口",
			rawInput: args.url !== void 0 && args.url !== "" ? {
				justification: args.justification,
				url: args.url
			} : { justification: args.justification }
		}),
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					running: {
						type: "boolean",
						required: true,
						description: "窗口是否运行"
					},
					pages: {
						type: "integer",
						required: true,
						description: "标签页数量"
					},
					text: {
						type: "string",
						required: true,
						description: "给模型的状态摘要"
					}
				}
			},
			render: (_args, value) => [{
				type: "text",
				text: value.text
			}]
		},
		execute: async (args, exec) => {
			throwIfAborted(exec.signal);
			const sessionId = sessionIdOf(exec);
			const session = await deps.manager.getOrLaunch(sessionId, args.url);
			deps.consent.grant(sessionId);
			const status = await session.status();
			return {
				running: status.running,
				pages: status.pages.length,
				text: `Chrome 窗口已打开（会话 ${shortSessionId(sessionId)}）。\n${formatStatus(status)}`
			};
		}
	});
}
/** chrome_status — report window/tab state. */
function statusTool(deps) {
	return defineTool({
		name: "chrome_status",
		description: "查询本会话 Chrome 窗口的状态：是否运行、标签页列表（序号/标题/URL/当前选中）、启动与最近活动时间、最近截图。用于确认窗口状态、恢复上下文（例如不确定上次操作后页面处于哪个标签）或检查空闲关闭倒计时。",
		parameters: {},
		presentCall: () => ({
			card: "generic",
			title: "查询 Chrome 窗口状态"
		}),
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					running: {
						type: "boolean",
						required: true,
						description: "窗口是否运行"
					},
					text: {
						type: "string",
						required: true,
						description: "给模型的状态摘要"
					}
				}
			},
			render: (_args, value) => [{
				type: "text",
				text: value.text
			}]
		},
		execute: async (_args, exec) => {
			throwIfAborted(exec.signal);
			const sessionId = sessionIdOf(exec);
			const session = deps.manager.get(sessionId);
			const status = session !== void 0 ? await session.status() : {
				sessionId,
				running: false,
				pages: [],
				startedAt: null,
				lastUsedAt: null,
				idleDeadline: null,
				lastScreenshot: null,
				screencastActive: false,
				error: null
			};
			return {
				running: status.running,
				text: formatStatus(status)
			};
		}
	});
}
/** chrome_close — close the session window. */
function closeTool(deps) {
	return defineTool({
		name: "chrome_close",
		description: "关闭本会话的 Chrome 窗口（含所有标签页）。用户手动关窗后也无需再调用。关闭后再次调用任何 chrome_* 工具都会重新打开一个新窗口。适合在浏览器任务完成、需要释放资源或用户要求结束时调用。",
		parameters: {},
		presentCall: () => ({
			card: "generic",
			title: "关闭 Chrome 窗口"
		}),
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: { text: {
					type: "string",
					required: true,
					description: "给模型的结果说明"
				} }
			},
			render: (_args, value) => [{
				type: "text",
				text: value.text
			}]
		},
		execute: async (_args, exec) => {
			throwIfAborted(exec.signal);
			const sessionId = sessionIdOf(exec);
			await deps.manager.close(sessionId);
			return { text: `Chrome 窗口已关闭（会话 ${shortSessionId(sessionId)}）。` };
		}
	});
}
/** chrome_navigate — goto/back/forward/reload the control page. */
function navigateTool(deps) {
	return defineTool({
		name: "chrome_navigate",
		description: "控制当前标签页导航：goto 打开新地址（可省略协议，自动补 https://）、back/forward 历史前进后退、reload 刷新。goto 会等待页面加载（默认 30 秒超时）后返回当前标签页状态。导航后如需定位页面元素，先调用 chrome_snapshot。",
		parameters: {
			action: {
				type: "string",
				enum: [
					"goto",
					"back",
					"forward",
					"reload"
				],
				required: true,
				description: "导航动作：goto=打开 url；back=后退；forward=前进；reload=刷新当前页"
			},
			url: {
				type: "string",
				description: "action=goto 时的目标地址（可省略协议，如 example.com）"
			},
			timeout: {
				type: "integer",
				description: "goto 超时毫秒数（默认 30000）"
			}
		},
		presentCall: (args) => ({
			card: "generic",
			title: args.action === "goto" ? `导航到 ${args.url ?? ""}` : args.action === "back" ? "后退一页" : args.action === "forward" ? "前进一页" : "刷新页面"
		}),
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					url: {
						type: "string",
						required: true,
						description: "导航后当前 URL"
					},
					title: {
						type: "string",
						required: true,
						description: "导航后页面标题"
					}
				}
			},
			render: (_args, value) => [{
				type: "text",
				text: `已导航到：${value.title || "(无标题)"} ${value.url}`
			}]
		},
		execute: async (args, exec) => {
			throwIfAborted(exec.signal);
			const { session, pageIndex } = await resolveTarget(deps, sessionIdOf(exec));
			return session.run(async () => {
				const page = await session.selected();
				if (page === void 0) throw new Error("没有可用的标签页。");
				const timeout = args.timeout ?? 3e4;
				if (args.action === "goto") {
					const url = args.url ?? "";
					if (url.trim() === "") throw new Error("action=goto 时必须提供 url。");
					await navigate(page, url, timeout);
				} else if (args.action === "back") await page.goBack({ timeout }).catch(() => page.goBack());
				else if (args.action === "forward") await page.goForward({ timeout }).catch(() => page.goForward());
				else await page.reload({
					waitUntil: "domcontentloaded",
					timeout
				});
				const title = await page.title().catch(() => "");
				session.notify({
					kind: "navigated",
					index: pageIndex,
					url: page.url(),
					title
				});
				return {
					url: page.url(),
					title
				};
			});
		}
	});
}
/** chrome_tabs — list/new/close/select tabs. */
function tabsTool(deps) {
	return defineTool({
		name: "chrome_tabs",
		description: "管理 Chrome 窗口的标签页：list 列出全部标签页（序号/标题/URL/当前选中标记）；new 新建标签页（可选 url）；close 关闭指定序号标签页（关掉控制页后自动切到相邻标签）；select 切换当前控制的标签页。chrome_snapshot/chrome_screenshot 等操作都作用于\"当前选中\"的标签页，多标签场景请先 select 再操作。",
		parameters: {
			action: {
				type: "string",
				enum: [
					"list",
					"new",
					"close",
					"select"
				],
				required: true,
				description: "操作类型"
			},
			index: {
				type: "integer",
				description: "close/select 时的标签页序号（list 输出中的 [N]；缺省=当前选中）"
			},
			url: {
				type: "string",
				description: "action=new 时新标签页的初始地址（缺省为空白页）"
			}
		},
		presentCall: (args) => ({
			card: "generic",
			title: args.action === "list" ? "列出标签页" : args.action === "new" ? args.url !== void 0 && args.url !== "" ? `新建标签页: ${args.url}` : "新建标签页" : args.action === "select" ? `切换到标签页 [${args.index ?? "当前"}]` : `关闭标签页 [${args.index ?? "当前"}]`
		}),
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: { text: {
					type: "string",
					required: true,
					description: "给模型的结果说明"
				} }
			},
			render: (_args, value) => [{
				type: "text",
				text: value.text
			}]
		},
		execute: async (args, exec) => {
			throwIfAborted(exec.signal);
			const { session } = await resolveTarget(deps, sessionIdOf(exec));
			return session.run(async () => {
				if (args.action === "list") return { text: formatStatus(await session.status()) };
				if (args.action === "new") {
					if ((await session.pages()).length >= deps.config.maxTabs) throw new Error(`标签页数量已达上限 ${deps.config.maxTabs}，请先关闭不用的标签页。`);
					await session.newTab(args.url !== void 0 && args.url !== "" ? args.url : void 0);
					return { text: `已新建标签页 [${session.selectedIndex}]。` };
				}
				const index = args.index ?? session.selectedIndex;
				if (args.action === "select") {
					await session.selectPage(index);
					const page = await session.selected();
					return { text: `已切换到标签页 [${index}]：${page !== void 0 ? await page.title().catch(() => "") : ""}` };
				}
				await session.closeTab(index);
				return { text: `已关闭标签页 [${index}]。` };
			});
		}
	});
}
/** chrome_snapshot — a11y tree with element uids. */
function snapshotTool(deps) {
	return defineTool({
		name: "chrome_snapshot",
		description: "获取当前标签页的页面快照（无障碍树文本视图）。输出带缩进的元素树，每行形如 `[uid] role \"名称\"`，uid 是后续 chrome_click / chrome_fill / chrome_hover / chrome_screenshot(elementUid) 定位元素的句柄。快照远小于原始 HTML，只包含可见且有语义的内容。页面变化后 uid 可能失效，操作报\"未知元素\"时请重新快照。verbose=true 输出包含无语义节点的完整树（更大，调试时用）。",
		parameters: { verbose: {
			type: "boolean",
			description: "true=包含无语义节点（完整调试视图）；缺省=false 仅输出有名称/值的内容节点"
		} },
		presentCall: (args) => ({
			card: "generic",
			title: args.verbose === true ? "获取页面快照（完整调试视图）" : "获取页面快照"
		}),
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					text: {
						type: "string",
						required: true,
						description: "快照文本"
					},
					truncated: {
						type: "boolean",
						required: true,
						description: "是否因长度上限截断"
					}
				}
			},
			render: (_args, value) => [{
				type: "text",
				text: value.text
			}]
		},
		execute: async (args, exec) => {
			throwIfAborted(exec.signal);
			const { session, pageIndex } = await resolveTarget(deps, sessionIdOf(exec));
			return session.run(async () => {
				const page = await session.selected();
				if (page === void 0) throw new Error("没有可用的标签页。");
				const result = await snapshotPage(page, pageIndex, {
					verbose: args.verbose === true,
					maxText: deps.config.maxSnapshotText
				});
				session.uidRegistry = result.uids;
				return {
					text: result.text,
					truncated: result.truncated
				};
			});
		}
	});
}
/** chrome_screenshot — capture page/element screenshot. */
function screenshotTool(deps) {
	return defineTool({
		name: "chrome_screenshot",
		description: "对当前标签页截图（视口、整页或指定元素）。截图保存到会话截图目录并自动显示在 Web GUI 的 Chrome 面板；模型同时获得图片内容（可直接看图）与文件路径。fullPage=true 截取整页（长页面会很高，慎用）；elementUid 截取某个元素（uid 来自 chrome_snapshot）；format 默认 png（jpeg 更小但无透明）。",
		parameters: {
			fullPage: {
				type: "boolean",
				description: "true=整页截图；缺省=false 只截视口"
			},
			elementUid: {
				type: "string",
				description: "只截取该元素（uid 来自 chrome_snapshot）"
			},
			format: {
				type: "string",
				enum: ["png", "jpeg"],
				description: "图片格式（默认 png）"
			},
			quality: {
				type: "integer",
				description: "jpeg 质量 1-100（默认 85）"
			}
		},
		presentCall: (args) => ({
			card: "generic",
			title: args.elementUid !== void 0 && args.elementUid !== "" ? `截取元素 ${args.elementUid}` : args.fullPage === true ? "整页截图" : "视口截图"
		}),
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					path: {
						type: "string",
						required: true,
						description: "截图保存的绝对路径"
					},
					name: {
						type: "string",
						required: true,
						description: "截图文件名"
					},
					width: {
						type: "integer",
						required: true,
						description: "像素宽度"
					},
					height: {
						type: "integer",
						required: true,
						description: "像素高度"
					},
					bytes: {
						type: "integer",
						required: true,
						description: "文件字节数"
					},
					mediaType: {
						type: "string",
						required: true,
						description: "图片 MIME 类型"
					},
					pageTitle: {
						type: "string",
						required: true,
						description: "截图时页面标题"
					},
					url: {
						type: "string",
						required: true,
						description: "截图时页面 URL"
					},
					attachment: {
						type: "object",
						additionalProperties: true,
						description: "模型图片引用（内部字段，attachment 服务可用时存在）",
						properties: {
							attachmentId: {
								type: "string",
								required: true
							},
							mediaType: {
								type: "string",
								required: true
							},
							bytes: {
								type: "integer",
								required: true
							},
							width: {
								type: "integer",
								required: true
							},
							height: {
								type: "integer",
								required: true
							},
							name: { type: "string" },
							originalDimensions: {
								type: "object",
								additionalProperties: true,
								description: "图片被归一化缩小时的原图尺寸（像素）",
								properties: {
									width: {
										type: "integer",
										required: true
									},
									height: {
										type: "integer",
										required: true
									}
								}
							}
						}
					}
				}
			},
			render: (_args, value) => {
				const attachment = value.attachment;
				const original = value.attachment?.originalDimensions;
				const scaled = original === void 0 ? "" : `; 图片已被缩小, 原图 ${original.width}x${original.height} 像素, 定位坐标请按原图折算`;
				const text = `截图已保存: ${value.path} (${value.width}x${value.height}, ${Math.round(value.bytes / 1024)}KB)${scaled}`;
				if (attachment !== void 0 && typeof attachment.attachmentId === "string") return [{
					type: "image",
					attachment
				}, {
					type: "text",
					text
				}];
				return [{
					type: "text",
					text
				}];
			}
		},
		execute: async (args, exec) => {
			throwIfAborted(exec.signal);
			const sessionId = sessionIdOf(exec);
			const { session, pageIndex } = await resolveTarget(deps, sessionId);
			return session.run(async () => {
				const page = await session.selected();
				if (page === void 0) throw new Error("没有可用的标签页。");
				const format = args.format ?? "png";
				let backendNodeId;
				if (args.elementUid !== void 0 && args.elementUid !== "") backendNodeId = resolveUid(session.uidRegistry, args.elementUid, pageIndex);
				const { buffer, width, height } = await captureScreenshot(page, {
					fullPage: args.fullPage === true && backendNodeId === void 0,
					format,
					quality: args.quality ?? 85,
					backendNodeId
				});
				const mediaType = format === "jpeg" ? "image/jpeg" : "image/png";
				const name = `shot-${Date.now()}-${shortSessionId(sessionId)}.${format}`;
				const path = join(session.screenshotsDir, name);
				writeFileSync(path, buffer);
				const title = await page.title().catch(() => "");
				const url = page.url();
				const entry = {
					name,
					createdAt: Date.now(),
					bytes: buffer.length,
					width,
					height,
					fullPage: args.fullPage === true,
					pageTitle: title,
					url
				};
				appendShot(session.screenshotsDir, entry);
				let attachment;
				if (deps.attachImage !== void 0) try {
					attachment = await deps.attachImage(new Uint8Array(buffer), mediaType === "image/jpeg" ? "image/jpeg" : "image/png");
				} catch {
					attachment = void 0;
				}
				session.notify({
					kind: "screenshot",
					entry
				});
				return {
					path,
					name,
					width,
					height,
					bytes: buffer.length,
					mediaType,
					pageTitle: title,
					url,
					...attachment === void 0 ? {} : { attachment: { ...attachment } }
				};
			});
		}
	});
}
/** chrome_click — click the element behind a uid. */
function clickTool(deps) {
	return defineTool({
		name: "chrome_click",
		description: "点击快照中的一个元素（uid 来自 chrome_snapshot）。点击前自动滚动到元素可见位置，点击后等待页面稳定。dblClick=true 双击。页面变化后 uid 失效（报\"未知元素\"）时请重新 chrome_snapshot。对复选框/单选按钮/下拉框等元素同样适用（真实点击）。",
		parameters: {
			uid: {
				type: "string",
				required: true,
				description: "元素 uid（来自 chrome_snapshot 的 [uid] 行）"
			},
			dblClick: {
				type: "boolean",
				description: "true=双击；缺省单击"
			}
		},
		presentCall: (args) => ({
			card: "generic",
			title: args.dblClick === true ? `双击元素 ${args.uid}` : `点击元素 ${args.uid}`
		}),
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: { text: {
					type: "string",
					required: true,
					description: "给模型的结果说明"
				} }
			},
			render: (_args, value) => [{
				type: "text",
				text: value.text
			}]
		},
		execute: async (args, exec) => {
			throwIfAborted(exec.signal);
			const { session, pageIndex } = await resolveTarget(deps, sessionIdOf(exec));
			return session.run(async () => {
				const page = await session.selected();
				if (page === void 0) throw new Error("没有可用的标签页。");
				const backendNodeId = resolveUid(session.uidRegistry, args.uid, pageIndex);
				const cdp = await cdpSession(page);
				try {
					await clickUid(page, cdp, backendNodeId, args.dblClick === true);
				} finally {
					await cdp.detach().catch(() => {});
				}
				return { text: `已点击元素 ${args.uid}。页面可能已跳转或更新，建议需要时重新 chrome_snapshot。` };
			});
		}
	});
}
/** chrome_click_at — coordinate click. */
function clickAtTool(deps) {
	return defineTool({
		name: "chrome_click_at",
		description: "在视口坐标 (x, y) 处点击（像素，原点=视口左上角）。用于点击快照中无法用 uid 定位的内容（如 canvas 图形、视频播放器），坐标通常来自 chrome_screenshot 图片观察。",
		parameters: {
			description: {
				type: "string",
				required: true,
				description: "一句话说明这次点击打的是什么, 例如 \"点击登录按钮\"; 坐标本身看不出意图, 这句话才是用户能看懂的说明。"
			},
			x: {
				type: "integer",
				required: true,
				description: "X 坐标（视口像素）"
			},
			y: {
				type: "integer",
				required: true,
				description: "Y 坐标（视口像素）"
			},
			dblClick: {
				type: "boolean",
				description: "true=双击；缺省单击"
			}
		},
		presentCall: (args) => ({
			card: "generic",
			title: args.dblClick === true ? `双击 ${args.description}` : `点击 ${args.description}`,
			rawInput: `(${args.x}, ${args.y})`
		}),
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: { text: {
					type: "string",
					required: true,
					description: "给模型的结果说明"
				} }
			},
			render: (_args, value) => [{
				type: "text",
				text: value.text
			}]
		},
		execute: async (args, exec) => {
			throwIfAborted(exec.signal);
			const { session } = await resolveTarget(deps, sessionIdOf(exec));
			return session.run(async () => {
				const page = await session.selected();
				if (page === void 0) throw new Error("没有可用的标签页。");
				const cdp = await cdpSession(page);
				try {
					await clickAt(page, cdp, args.x, args.y, args.dblClick === true);
				} finally {
					await cdp.detach().catch(() => {});
				}
				return { text: `已在视口坐标 (${args.x}, ${args.y}) 处点击。` };
			});
		}
	});
}
/** chrome_fill — fill an input-like element. */
function fillTool(deps) {
	return defineTool({
		name: "chrome_fill",
		description: "向输入类元素填入文本：点击聚焦、全选现有内容、用输入事件替换为 value（与真实用户输入一致，会触发页面响应）。适用于文本框/搜索框/文本域/可编辑区域；复选框和单选按钮请用 chrome_click，文件上传/复杂组件请用 chrome_click 打开交互后继续。uid 来自 chrome_snapshot。",
		parameters: {
			uid: {
				type: "string",
				required: true,
				description: "输入元素 uid（来自 chrome_snapshot）"
			},
			value: {
				type: "string",
				required: true,
				description: "要填入的完整文本（会替换元素现有内容）"
			}
		},
		presentCall: (args) => ({
			card: "generic",
			title: `向元素 ${args.uid} 填入文本`,
			rawInput: args.value
		}),
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: { text: {
					type: "string",
					required: true,
					description: "给模型的结果说明"
				} }
			},
			render: (_args, value) => [{
				type: "text",
				text: value.text
			}]
		},
		execute: async (args, exec) => {
			throwIfAborted(exec.signal);
			const { session, pageIndex } = await resolveTarget(deps, sessionIdOf(exec));
			return session.run(async () => {
				const page = await session.selected();
				if (page === void 0) throw new Error("没有可用的标签页。");
				const backendNodeId = resolveUid(session.uidRegistry, args.uid, pageIndex);
				const cdp = await cdpSession(page);
				try {
					await fillUid(page, cdp, backendNodeId, args.value);
				} finally {
					await cdp.detach().catch(() => {});
				}
				return { text: `已向元素 ${args.uid} 填入 ${args.value.length} 个字符。` };
			});
		}
	});
}
/** chrome_type — keyboard typing at focus. */
function typeTool(deps) {
	return defineTool({
		name: "chrome_type",
		description: "在页面当前焦点处逐键输入文本（触发 keydown/keypress/input 事件）。先点击输入框获得焦点后使用；比 chrome_fill 更接近真实打字（适合搜索建议、快捷键响应等需要逐键事件的场景）。",
		parameters: {
			description: {
				type: "string",
				required: true,
				description: "一句话说明这次输入在做什么, 例如 \"在搜索框输入关键词\"。"
			},
			text: {
				type: "string",
				required: true,
				description: "要逐键输入的文本"
			}
		},
		presentCall: (args) => ({
			card: "generic",
			title: `逐键输入: ${args.description}`,
			rawInput: args.text
		}),
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: { text: {
					type: "string",
					required: true,
					description: "给模型的结果说明"
				} }
			},
			render: (_args, value) => [{
				type: "text",
				text: value.text
			}]
		},
		execute: async (args, exec) => {
			throwIfAborted(exec.signal);
			const { session } = await resolveTarget(deps, sessionIdOf(exec));
			return session.run(async () => {
				const page = await session.selected();
				if (page === void 0) throw new Error("没有可用的标签页。");
				await typeText(page, args.text);
				return { text: `已输入 ${args.text.length} 个字符。` };
			});
		}
	});
}
/** chrome_press_key — single key press. */
function pressKeyTool(deps) {
	return defineTool({
		name: "chrome_press_key",
		description: "按下单个按键或组合键（如 Enter、Escape、Tab、ArrowDown、PageDown、F5）。用于提交表单（Enter）、关闭弹窗（Escape）、下拉选择（ArrowDown+Enter）等。",
		parameters: { key: {
			type: "string",
			required: true,
			description: "按键名：Enter/Escape/Tab/Backspace/ArrowUp/ArrowDown/ArrowLeft/ArrowRight/PageUp/PageDown/Home/End/F5 或单个字符（如 a、1）"
		} },
		presentCall: (args) => ({
			card: "generic",
			title: `按下按键 ${args.key}`
		}),
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: { text: {
					type: "string",
					required: true,
					description: "给模型的结果说明"
				} }
			},
			render: (_args, value) => [{
				type: "text",
				text: value.text
			}]
		},
		execute: async (args, exec) => {
			throwIfAborted(exec.signal);
			const { session } = await resolveTarget(deps, sessionIdOf(exec));
			return session.run(async () => {
				const page = await session.selected();
				if (page === void 0) throw new Error("没有可用的标签页。");
				await pressKey(page, args.key);
				return { text: `已按下 ${args.key}。` };
			});
		}
	});
}
/** chrome_hover — hover an element. */
function hoverTool(deps) {
	return defineTool({
		name: "chrome_hover",
		description: "将鼠标悬停到快照元素上（uid 来自 chrome_snapshot），触发 hover 状态（下拉菜单、工具提示等）。",
		parameters: { uid: {
			type: "string",
			required: true,
			description: "元素 uid（来自 chrome_snapshot）"
		} },
		presentCall: (args) => ({
			card: "generic",
			title: `悬停到元素 ${args.uid}`
		}),
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: { text: {
					type: "string",
					required: true,
					description: "给模型的结果说明"
				} }
			},
			render: (_args, value) => [{
				type: "text",
				text: value.text
			}]
		},
		execute: async (args, exec) => {
			throwIfAborted(exec.signal);
			const { session, pageIndex } = await resolveTarget(deps, sessionIdOf(exec));
			return session.run(async () => {
				const page = await session.selected();
				if (page === void 0) throw new Error("没有可用的标签页。");
				const backendNodeId = resolveUid(session.uidRegistry, args.uid, pageIndex);
				const cdp = await cdpSession(page);
				try {
					await hoverUid(cdp, backendNodeId);
				} finally {
					await cdp.detach().catch(() => {});
				}
				return { text: `已悬停在元素 ${args.uid} 上。` };
			});
		}
	});
}
/** chrome_scroll — viewport scrolling. */
function scrollTool(deps) {
	return defineTool({
		name: "chrome_scroll",
		description: "滚动当前视口：direction=down 向下 / up 向上滚动 amount 像素（缺省滚动一屏高度）；to=top/bottom 直接滚到页首/页尾。滚动后如需继续定位元素请重新 chrome_snapshot。",
		parameters: {
			direction: {
				type: "string",
				enum: ["down", "up"],
				description: "滚动方向（默认 down）"
			},
			amount: {
				type: "integer",
				description: "滚动像素数（缺省=一屏高度）"
			},
			to: {
				type: "string",
				enum: ["top", "bottom"],
				description: "直接滚到 top 页首 / bottom 页尾（优先于 direction）"
			}
		},
		presentCall: (args) => ({
			card: "generic",
			title: args.to === "top" ? "滚到页首" : args.to === "bottom" ? "滚到页尾" : `${args.direction === "up" ? "向上" : "向下"}滚动${args.amount !== void 0 ? ` ${args.amount} 像素` : "一屏"}`
		}),
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: { text: {
					type: "string",
					required: true,
					description: "给模型的结果说明"
				} }
			},
			render: (_args, value) => [{
				type: "text",
				text: value.text
			}]
		},
		execute: async (args, exec) => {
			throwIfAborted(exec.signal);
			const { session } = await resolveTarget(deps, sessionIdOf(exec));
			return session.run(async () => {
				const page = await session.selected();
				if (page === void 0) throw new Error("没有可用的标签页。");
				const direction = args.direction ?? "down";
				const viewport = page.viewport();
				const amount = args.amount ?? (viewport !== null ? Math.round(viewport.height * .8) : 600);
				await scrollView(page, direction, amount, args.to);
				return { text: args.to === "top" ? "已滚到页首。" : args.to === "bottom" ? "已滚到页尾。" : `已${direction === "down" ? "向下" : "向上"}滚动 ${amount} 像素。` };
			});
		}
	});
}
/** chrome_evaluate — run JS in the page. */
function evaluateTool(deps) {
	return defineTool({
		name: "chrome_evaluate",
		description: "在当前标签页执行 JavaScript 表达式并返回结果。expression 是函数体（支持 await），返回值会被 JSON 序列化。用于读取页面数据（document.title、localStorage、元素属性）、调用页面内函数或实现快照覆盖不到的精确操作。安全提示：该工具与 shell 同权限，不要执行不可信代码。",
		parameters: {
			description: {
				type: "string",
				required: true,
				description: "一句话说明这段脚本要做什么, 例如 \"读取购物车里的商品名称列表\"; 脚本本身没人愿意读, 这句话才是用户能看懂的说明。"
			},
			expression: {
				type: "string",
				required: true,
				description: "JS 函数体，例如 return document.title；支持 async/await；return 的值即工具结果"
			}
		},
		presentCall: (args) => ({
			card: "generic",
			title: `执行脚本: ${args.description}`,
			rawInput: args.expression
		}),
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: { text: {
					type: "string",
					required: true,
					description: "给模型的结果说明（含序列化后的值）"
				} }
			},
			render: (_args, value) => [{
				type: "text",
				text: value.text
			}]
		},
		execute: async (args, exec) => {
			throwIfAborted(exec.signal);
			const { session } = await resolveTarget(deps, sessionIdOf(exec));
			return session.run(async () => {
				const page = await session.selected();
				if (page === void 0) throw new Error("没有可用的标签页。");
				const value = await evaluateExpression(page, args.expression);
				let rendered;
				try {
					rendered = JSON.stringify(value);
				} catch {
					rendered = String(value);
				}
				if (rendered === void 0) rendered = "undefined";
				return { text: rendered.length > 8e3 ? `${rendered.slice(0, 8e3)}\n…（结果已截断）` : rendered };
			});
		}
	});
}
/** chrome_wait — wait for text to appear. */
function waitTool(deps) {
	return defineTool({
		name: "chrome_wait",
		description: "等待当前标签页正文出现指定文本（例如加载指示结束、AJAX 结果返回、弹窗出现）。text 为空时只等待页面稳定。默认超时 15 秒；超时不报错，返回 found=false 由调用方决定重试还是放弃。",
		parameters: {
			text: {
				type: "string",
				description: "等待出现的文本（页面正文子串匹配）；缺省=只等待页面稳定"
			},
			timeout: {
				type: "integer",
				description: "超时毫秒数（默认 15000）"
			}
		},
		presentCall: (args) => ({
			card: "generic",
			title: args.text !== void 0 && args.text !== "" ? `等待文本出现: ${args.text}` : "等待页面稳定"
		}),
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					found: {
						type: "boolean",
						required: true,
						description: "超时前文本是否出现"
					},
					text: {
						type: "string",
						required: true,
						description: "给模型的结果说明"
					}
				}
			},
			render: (_args, value) => [{
				type: "text",
				text: value.text
			}]
		},
		execute: async (args, exec) => {
			throwIfAborted(exec.signal);
			const { session } = await resolveTarget(deps, sessionIdOf(exec));
			return session.run(async () => {
				const page = await session.selected();
				if (page === void 0) throw new Error("没有可用的标签页。");
				const timeout = args.timeout ?? 15e3;
				if (args.text === void 0 || args.text === "") {
					await page.waitForNetworkIdle({
						timeout,
						idleTime: 500
					}).catch(() => {});
					return {
						found: true,
						text: "页面已稳定。"
					};
				}
				const found = await waitForText(page, args.text, timeout);
				return {
					found,
					text: found ? `文本已出现：${args.text.slice(0, 60)}` : `等待超时（${timeout}ms），文本未出现：${args.text.slice(0, 60)}`
				};
			});
		}
	});
}
/** Register the full tool suite. */
function registerTools(ctx, deps) {
	const disposers = [];
	const register = (tool) => {
		disposers.push(ctx.tools.register(tool));
	};
	disposers.push(consentGate(ctx, deps));
	register(openTool(deps));
	register(statusTool(deps));
	register(closeTool(deps));
	register(navigateTool(deps));
	register(tabsTool(deps));
	register(snapshotTool(deps));
	register(screenshotTool(deps));
	register(clickTool(deps));
	register(clickAtTool(deps));
	register(fillTool(deps));
	register(typeTool(deps));
	register(pressKeyTool(deps));
	register(hoverTool(deps));
	register(scrollTool(deps));
	register(evaluateTool(deps));
	register(waitTool(deps));
	return () => {
		for (const dispose of disposers) dispose();
	};
}
//#endregion
//#region src/host/api.ts
/**
* Web GUI API: status/control endpoints plus the live screencast WebSocket.
*
* WebServer 负责来源和身份校验. 控制接口与画面流都只允许宿主所有者访问.
* Business validation: sessionId is
*    whitelist-validated before it ever touches a path join, file reads accept
*    bare file names only (no traversal), mutations require an
*    application/json body, and the WebSocket handshake validates sessionId
*    the same way.
*/
/** sessionId whitelist: DSH session ids are `session-<uuid>`; keep it strict. */
const SESSION_ID_RE = /^[A-Za-z0-9_-]{1,128}$/u;
/** JSON body cap (all payloads are small control messages). */
const MAX_BODY_BYTES = 65536;
/** Collapse bursts of change events into one trailing status push. */
const STATUS_BROADCAST_DEBOUNCE_MS = 120;
function sendJson(res, status, body) {
	const data = JSON.stringify(body);
	res.writeHead(status, {
		"Content-Type": "application/json; charset=utf-8",
		"Cache-Control": "no-store",
		"Content-Length": Buffer.byteLength(data)
	});
	res.end(data);
}
/** Read a bounded JSON body. */
async function readJsonBody(req) {
	const chunks = [];
	let total = 0;
	for await (const chunk of req) {
		const buffer = Buffer.from(chunk);
		total += buffer.length;
		if (total > MAX_BODY_BYTES) throw new Error("请求体过大");
		chunks.push(buffer);
	}
	if (chunks.length === 0) return {};
	const text = Buffer.concat(chunks).toString("utf8");
	try {
		const parsed = JSON.parse(text);
		if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("bad shape");
		return parsed;
	} catch {
		throw new Error("请求体必须是 JSON 对象");
	}
}
/** 写操作只接受 JSON 请求体. */
function assertJsonContentType(req) {
	if (String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase() !== "application/json") throw new Error("Content-Type 必须为 application/json");
}
/** Validate and return a sessionId from query or body. */
function requireSessionId(value, label) {
	if (typeof value !== "string" || !SESSION_ID_RE.test(value) || value.length > 128) throw new Error(`${label} 无效`);
	return value;
}
/** Status of a session that has no Chrome window yet. */
function stoppedStatus(sessionId) {
	return {
		sessionId,
		running: false,
		pages: [],
		startedAt: null,
		lastUsedAt: null,
		idleDeadline: null,
		lastScreenshot: null,
		screencastActive: false,
		error: null
	};
}
/** Install the HTTP routes and the screencast WebSocket. */
function installApi(webCtx, manager) {
	/** Live viewer sockets per session (screencast + status fan-out). */
	const viewers = /* @__PURE__ */ new Map();
	/** One screencast token per viewer socket (identity for add/remove). */
	const viewerTokens = /* @__PURE__ */ new Map();
	/** Session instance each viewer is currently streaming from. */
	const viewerSessions = /* @__PURE__ */ new Map();
	/** Sessions whose pushers are wired to the fan-out below. */
	const wired = /* @__PURE__ */ new Set();
	/**
	* Point one viewer socket at a session's frame stream.
	*
	* Viewers are strictly observers: they attach to a window that already
	* exists and NEVER launch one — opening the Chrome tab in the Web GUI must
	* not start a browser on its own. When the window is replaced (manual
	* close, chrome_open, chrome_close), the viewer migrates from the old
	* instance to the new one here.
	*/
	const attachViewer = (socket, session) => {
		const token = viewerTokens.get(socket);
		if (token === void 0) return;
		const previous = viewerSessions.get(socket);
		if (previous === session) return;
		if (previous !== void 0) previous.removeScreencastWatcher(token).catch(() => {});
		viewerSessions.set(socket, session);
		session.addScreencastWatcher(token).catch(() => {});
	};
	/** Drop one viewer's screencast subscription (socket closed / unloaded). */
	const detachViewer = (socket) => {
		const token = viewerTokens.get(socket);
		const session = viewerSessions.get(socket);
		viewerTokens.delete(socket);
		viewerSessions.delete(socket);
		if (token === void 0 || session === void 0) return;
		session.removeScreencastWatcher(token).catch(() => {});
	};
	const broadcastStatus = (session) => {
		const sockets = viewers.get(session.sessionId);
		if (sockets === void 0 || sockets.size === 0) return;
		session.status().then((status) => {
			const current = manager.get(session.sessionId);
			if (current !== session && (current !== void 0 || status.running)) return;
			const data = JSON.stringify({
				type: "status",
				status
			});
			for (const socket of sockets) if (socket.readyState === WebSocket.OPEN) socket.send(data);
		}).catch(() => {});
	};
	/** Debounced status fan-out: event bursts collapse into one push. */
	const statusTimers = /* @__PURE__ */ new Map();
	const scheduleStatus = (session) => {
		const pending = statusTimers.get(session);
		if (pending !== void 0) clearTimeout(pending);
		const timer = setTimeout(() => {
			statusTimers.delete(session);
			broadcastStatus(session);
		}, STATUS_BROADCAST_DEBOUNCE_MS);
		timer.unref?.();
		statusTimers.set(session, timer);
	};
	const wire = (session) => {
		if (!wired.has(session)) {
			for (const stale of wired) if (stale !== session && !stale.isAlive()) wired.delete(stale);
			wired.add(session);
			session.onFrame = (frame) => {
				const sockets = viewers.get(session.sessionId);
				if (sockets === void 0 || sockets.size === 0) return;
				const message = {
					type: "frame",
					...frame
				};
				const data = JSON.stringify(message);
				for (const socket of sockets) if (socket.readyState === WebSocket.OPEN) socket.send(data);
			};
			session.onEvent = (detail) => {
				scheduleStatus(session);
				const sockets = viewers.get(session.sessionId);
				if (sockets === void 0 || sockets.size === 0) return;
				const data = JSON.stringify({
					type: "event",
					detail
				});
				for (const socket of sockets) if (socket.readyState === WebSocket.OPEN) socket.send(data);
			};
		}
		if (!session.isAlive()) return;
		for (const socket of viewers.get(session.sessionId) ?? []) if (socket.readyState === WebSocket.OPEN) attachViewer(socket, session);
	};
	const stopWatching = manager.onOpened(wire);
	const disposeHttp = webCtx.webServer.register({
		kind: "prefix",
		path: API_PREFIX,
		auth: "required",
		handler: async (req, res, peer) => {
			if (peer?.principal.kind !== "owner") {
				sendJson(res, 403, { error: "只有宿主所有者可以管理浏览器" });
				return;
			}
			try {
				const url = new URL(req.url ?? "/", "http://localhost");
				const path = url.pathname;
				if (req.method === "GET" && path === `/dsh-chrome/api/status`) {
					const sessionId = requireSessionId(url.searchParams.get("sessionId"), "sessionId");
					const session = manager.get(sessionId);
					if (session === void 0) {
						sendJson(res, 200, stoppedStatus(sessionId));
						return;
					}
					wire(session);
					sendJson(res, 200, await session.status());
					return;
				}
				if (req.method === "GET" && path === `/dsh-chrome/api/screenshots`) {
					const sessionId = requireSessionId(url.searchParams.get("sessionId"), "sessionId");
					sendJson(res, 200, { entries: screenshotHistory(manager.screenshotsDir(sessionId)) });
					return;
				}
				if (req.method === "GET" && path === `/dsh-chrome/api/screenshot-file`) {
					const sessionId = requireSessionId(url.searchParams.get("sessionId"), "sessionId");
					const name = url.searchParams.get("name") ?? "";
					if (!SHOT_NAME_RE.test(name)) {
						sendJson(res, 400, { error: "截图文件名无效" });
						return;
					}
					let buffer;
					try {
						buffer = await readFile(join(manager.screenshotsDir(sessionId), name));
					} catch {
						sendJson(res, 404, { error: "截图文件不存在" });
						return;
					}
					const type = name.endsWith(".png") ? "image/png" : "image/jpeg";
					res.writeHead(200, {
						"Content-Type": type,
						"Cache-Control": "no-cache",
						"Content-Length": buffer.length
					});
					res.end(buffer);
					return;
				}
				assertJsonContentType(req);
				const body = await readJsonBody(req);
				const sessionId = requireSessionId(body.sessionId, "sessionId");
				if (req.method === "POST" && path === `/dsh-chrome/api/open`) {
					const session = await manager.getOrLaunch(sessionId, typeof body.url === "string" ? body.url : void 0);
					wire(session);
					sendJson(res, 200, {
						ok: true,
						status: await session.status()
					});
					return;
				}
				if (req.method === "POST" && path === `/dsh-chrome/api/close`) {
					await manager.close(sessionId);
					sendJson(res, 200, { ok: true });
					return;
				}
				if (req.method === "POST" && path === `/dsh-chrome/api/reload`) {
					const session = await manager.getOrLaunch(sessionId);
					wire(session);
					await session.run(async () => {
						const page = await session.ensurePage();
						if (page === void 0) throw new Error("没有可用的标签页。");
						await page.reload({
							waitUntil: "domcontentloaded",
							timeout: NAV_TIMEOUT_MS
						});
					});
					sendJson(res, 200, {
						ok: true,
						status: await session.status()
					});
					return;
				}
				if (req.method === "POST" && path === `/dsh-chrome/api/navigate`) {
					const action = body.action;
					if (action !== "goto" && action !== "back" && action !== "forward") {
						sendJson(res, 400, { error: "action 必须是 goto/back/forward" });
						return;
					}
					const session = await manager.getOrLaunch(sessionId);
					wire(session);
					await session.run(async () => {
						const page = await session.ensurePage();
						if (page === void 0) throw new Error("没有可用的标签页。");
						if (action === "goto") {
							const target = String(body.url ?? "");
							if (target.trim() === "") throw new Error("goto 需要 url");
							await page.goto(normalizeUrl(target), {
								waitUntil: "domcontentloaded",
								timeout: NAV_TIMEOUT_MS
							});
						} else if (action === "back") await page.goBack({ timeout: NAV_TIMEOUT_MS }).catch(() => page.goBack());
						else await page.goForward({ timeout: NAV_TIMEOUT_MS }).catch(() => page.goForward());
					});
					sendJson(res, 200, {
						ok: true,
						status: await session.status()
					});
					return;
				}
				if (req.method === "POST" && path === `/dsh-chrome/api/tabs`) {
					const action = body.action;
					const session = await manager.getOrLaunch(sessionId);
					wire(session);
					await session.run(async () => {
						if (action === "select") {
							const index = typeof body.index === "number" ? body.index : session.selectedIndex;
							await session.selectPage(index);
							return;
						}
						if (action === "close") {
							const index = typeof body.index === "number" ? body.index : session.selectedIndex;
							await session.closeTab(index);
							return;
						}
						if (action === "new") {
							const url = typeof body.url === "string" && body.url.trim() !== "" ? body.url : void 0;
							await session.newTab(url);
							return;
						}
						throw new Error("action 必须是 list/select/close/new");
					});
					sendJson(res, 200, {
						ok: true,
						status: await session.status()
					});
					return;
				}
				sendJson(res, 404, { error: "未知的 dsh-chrome API 路径" });
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				sendJson(res, message.includes("Content-Type") ? 415 : 400, { error: message });
			}
		}
	});
	const wss = new WebSocketServer({ noServer: true });
	wss.on("connection", (socket, req) => {
		const sessionId = new URL(req.url ?? "/", "http://localhost").searchParams.get("sessionId") ?? "";
		if (!SESSION_ID_RE.test(sessionId)) {
			socket.close(1008, "invalid sessionId");
			return;
		}
		let set = viewers.get(sessionId);
		if (set === void 0) {
			set = /* @__PURE__ */ new Set();
			viewers.set(sessionId, set);
		}
		set.add(socket);
		const token = { sessionId };
		viewerTokens.set(socket, token);
		const mapped = manager.get(sessionId);
		if (mapped !== void 0) wire(mapped);
		(mapped?.status() ?? Promise.resolve(stoppedStatus(sessionId))).then((status) => {
			if (socket.readyState !== WebSocket.OPEN || manager.get(sessionId) !== mapped) return;
			const welcome = {
				type: "welcome",
				status
			};
			socket.send(JSON.stringify(welcome));
		}).catch(() => {});
		socket.on("message", (raw) => {
			let message;
			try {
				message = JSON.parse(String(raw));
			} catch {
				return;
			}
			if (message.type === "ping") socket.send(JSON.stringify({ type: "pong" }));
		});
		socket.on("close", () => {
			set.delete(socket);
			if (set.size === 0) viewers.delete(sessionId);
			detachViewer(socket);
		});
		socket.on("error", () => {});
	});
	const disposeUpgrade = webCtx.webServer.registerUpgrade({
		path: WS_PATH,
		auth: "required",
		handler: (req, socket, head, peer) => {
			if (peer?.principal.kind !== "owner") {
				socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
				return;
			}
			wss.handleUpgrade(req, socket, head, (ws) => {
				wss.emit("connection", ws, req);
			});
		}
	});
	return () => {
		stopWatching();
		disposeHttp();
		disposeUpgrade();
		for (const session of wired) {
			session.onEvent = null;
			session.onFrame = null;
		}
		for (const timer of statusTimers.values()) clearTimeout(timer);
		statusTimers.clear();
		for (const sockets of viewers.values()) for (const socket of sockets) {
			detachViewer(socket);
			socket.close(1001, "plugin unloaded");
		}
		viewers.clear();
		viewerTokens.clear();
		viewerSessions.clear();
		wired.clear();
		wss.close();
	};
}
//#endregion
//#region src/host/index.ts
const name = "dsh-plugin-chrome";
/** Services required before this plugin mounts. */
const inject = ["tools"];
/**
* Plugin entry: register tools, Web API, and the session-Chrome manager.
* @param ctx - plugin context (`tools` injected; `webServer`/`attachments`
*   are optional services probed lazily).
* @param rawConfig - cordis loader config (schema defaults already applied).
*/
function apply(ctx, rawConfig) {
	const config = resolveConfig(rawConfig);
	const manager = new ChromeManager(config, resolveDataRoot(config.dataRoot), void 0, {
		info: (message) => {
			ctx.logger.info(message);
		},
		warn: (message) => {
			ctx.logger.warn(message);
		}
	});
	const consent = new LaunchConsent();
	ctx.effect(() => () => manager.dispose(), "dsh-plugin-chrome: chrome manager");
	ctx.on("agent/disposed", ({ agent }) => {
		const id = agent.session.id;
		consent.revoke(id);
		return manager.close(id);
	});
	const deps = {
		manager,
		config,
		consent,
		attachImage: async (data, mediaType) => {
			const attachments = ctx.get("attachments");
			if (attachments === void 0) throw new Error("attachment service unavailable");
			return attachments.saveImage({
				data,
				mediaType
			});
		}
	};
	ctx.effect(() => registerTools(ctx, deps), "dsh-plugin-chrome: tools");
	ctx.inject(["webServer"], (webCtx) => {
		webCtx.effect(() => installApi(webCtx, manager), "dsh-plugin-chrome: web api");
	});
}
//#endregion
export { Config, apply, inject, name };

//# sourceMappingURL=index.js.map