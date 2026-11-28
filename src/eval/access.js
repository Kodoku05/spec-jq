// L06-access: access suffixes and their value evaluators. Bounds/keys run before the target;
// optional access catches only the error of the individual value operation.
import { dumpTrunc } from '../core/dump.js';
import { JqError } from '../core/errors.js';
import { evaluate } from '../core/eval.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { hasKey, isObject, objectOf, typeOf } from '../core/value.js';
import { parseTemplate } from './basics.js';
import { subarrayIndices } from './access/subarray.js';

function optional(p, node) {
  if (p.accept('?')) node.optional = true;
  return node;
}

function parseField(p, target, token) {
  return optional(p, { kind: 'Index', target, key: { kind: 'Literal', value: token.value } });
}

function parseBracket(p, target) {
  const from = p.at(':') ? null : p.parseQuery();
  if (!p.accept(':')) {
    p.expect(']');
    return optional(p, { kind: 'Index', target, key: from });
  }
  const to = p.at(']') ? null : p.parseQuery();
  if (from === null && to === null) p.fail('Slice requires at least one bound');
  p.expect(']');
  return optional(p, { kind: 'Slice', target, from, to });
}

function cannotIndex(value, key) {
  return new JqError(`Cannot index ${typeOf(value)} with ${typeOf(key)} (${dumpTrunc(key)})`);
}

// indexValue(value, key): an array key on an array gives the indices of that sub-array.
export function indexValue(value, key) {
  if (typeof key === 'string' && isObject(value)) return hasKey(value, key) ? value[key] : null;
  if (Array.isArray(value) && typeof key === 'number') {
    let index = Math.trunc(key);
    if (index < 0) index += value.length;
    return value[index] ?? null;
  }
  if (value === null && (typeof key === 'string' || typeof key === 'number' || isObject(key))) return null;
  if (isObject(key) && (Array.isArray(value) || typeof value === 'string')) {
    return sliceValue(value, hasKey(key, 'start') ? key.start : undefined, hasKey(key, 'end') ? key.end : undefined);
  }
  if (Array.isArray(value) && Array.isArray(key)) return subarrayIndices(value, key);
  throw cannotIndex(value, key);
}

function validBound(bound) {
  return bound === null || typeof bound === 'number';
}

function sliceBound(bound, length, end) {
  if (bound === null || Number.isNaN(bound)) return end ? length : 0;
  let index = bound;
  if (index < 0) index += length;
  index = end ? Math.ceil(index) : Math.floor(index);
  return Math.max(0, Math.min(length, index));
}

// sliceValue(value, from, to): null is an open end; string offsets count code points.
export function sliceValue(value, from, to) {
  if (value === null) return null;
  if (!Array.isArray(value) && typeof value !== 'string') {
    throw cannotIndex(value, objectOf([['start', from], ['end', to]]));
  }
  if (!validBound(from) || !validBound(to)) throw new JqError('Array/string slice indices must be integers');
  const items = typeof value === 'string' ? Array.from(value) : value;
  const start = sliceBound(from, items.length, false);
  const end = sliceBound(to, items.length, true);
  const out = items.slice(start, Math.max(start, end));
  return typeof value === 'string' ? out.join('') : out;
}

function* accessResult(node, value, operation, args) {
  try {
    yield operation(value, ...args);
  } catch (error) {
    if (!node.optional || !(error instanceof JqError)) throw error;
  }
}

function* evaluateIndex(node, input, env) {
  for (const key of evaluate(node.key, input, env)) {
    for (const value of evaluate(node.target, input, env)) {
      yield* accessResult(node, value, indexValue, [key]);
    }
  }
}

function bounds(node, input, env) {
  return node === null ? [null] : evaluate(node, input, env);
}

function* evaluateSlice(node, input, env) {
  for (const from of bounds(node.from, input, env)) {
    for (const to of bounds(node.to, input, env)) {
      for (const value of evaluate(node.target, input, env)) {
        yield* accessResult(node, value, sliceValue, [from, to]);
      }
    }
  }
}

defineSyntax('prefix', 'field', (p, token) => parseField(p, { kind: 'Identity' }, token));
defineSyntax('postfix', 'field', parseField);
defineSyntax('postfix', '[', parseBracket);
defineSyntax('postfix', 'dotstring', (p, target, token) => optional(p, {
  kind: 'Index', target, key: parseTemplate(p, token, (node) => node),
}));
defineNode('Index', evaluateIndex);
defineNode('Slice', evaluateSlice);
