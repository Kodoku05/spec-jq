import assert from 'node:assert/strict';
import test from 'node:test';
import { jq, JqError } from '../src/index.js';
import { compile } from '../src/compile.js';
import { indexValue, sliceValue } from '../src/eval/access.js';

const outputs = (filter, input) => Array.from(jq(filter, input));
const errorValue = (message) => (error) => error instanceof JqError && error.value === message;

test('fields, missing keys, quoted interpolation and original-input keys', () => {
  assert.deepEqual(outputs('.foo[.baz]', { foo: { bar: 4 }, baz: 'bar' }), [4]);
  assert.deepEqual(outputs('.missing.a', {}), [null]);
  assert.deepEqual(outputs('."a\\(1,2)"', { a1: 3, a2: 4 }), [3, 4]);
  assert.deepEqual(outputs('.a.[0]', { a: [9] }), [9]);
});

test('numeric indexing truncates before negative wrapping', () => {
  const value = [0, 1, 2, 3, 4];
  for (const [key, expected] of [[-.9, 0], [-1.9, 4], [-5.9, 0], [1.9, 1], [5, null], [1e100, null]]) {
    assert.equal(indexValue(value, key), expected);
  }
  assert.equal(indexValue(value, NaN), null);
  assert.equal(indexValue(null, 'a'), null);
  assert.equal(indexValue(null, 0), null);
});

test('array keys find overlapping structurally equal subarrays', () => {
  assert.deepEqual(indexValue([1, 1, 1], [1, 1]), [0, 1]);
  assert.deepEqual(indexValue([1, 2], []), []);
  assert.deepEqual(indexValue([{ a: 1, b: [2] }], [{ b: [2], a: 1 }]), [0]);
  assert.deepEqual(indexValue([[1], [2]], [[1]]), [0]);
});

test('slices round bounds differently and count unicode code points', () => {
  assert.deepEqual(sliceValue([0, 1, 2, 3], 1.1, 2.1), [1, 2]);
  assert.deepEqual(sliceValue([0, 1, 2, 3], -1.1, null), [2, 3]);
  assert.equal(sliceValue('a😀𝄞z', 1, 3), '😀𝄞');
  assert.equal(sliceValue('abc', NaN, NaN), 'abc');
  assert.equal(sliceValue('abc', 1e100, null), '');
  assert.equal(sliceValue('abc', null, -1e100), '');
  assert.equal(sliceValue('abc', 2, 1), '');
  assert.equal(sliceValue(null, false, {}), null);
  assert.equal(indexValue('a😀bc', { start: 1, end: 3 }), '😀b');
  assert.throws(() => indexValue([], {}), errorValue('Array/string slice indices must be integers'));
});

test('access errors use jq types and slice-key descriptions', () => {
  assert.throws(() => indexValue(1, 'a'), errorValue('Cannot index number with string ("a")'));
  assert.throws(() => indexValue('a', 0), errorValue('Cannot index string with number (0)'));
  assert.throws(() => sliceValue(false, 0, null),
    errorValue('Cannot index boolean with object ({"start":0,"end":null})'));
});

test('keys are outermost and slice starts precede ends and targets', () => {
  const input = { a: [0, 1, 2], b: [3, 4, 5], i: 0, j: 1, k: 2, l: 3 };
  assert.deepEqual(outputs('(.a,.b)[.i,.j]', input), [0, 3, 1, 4]);
  assert.deepEqual(outputs('(.a,.b)[(.i,.j):(.k,.l)]', input),
    [[0, 1], [3, 4], [0, 1, 2], [3, 4, 5], [1], [4], [1, 2], [4, 5]]);
  assert.deepEqual(outputs('.[0,1:2,3]', [0, 1, 2, 3]), [[0, 1], [0, 1, 2], [1], [1, 2]]);
});

test('optional catches its own error, preserving key, bound and target errors', () => {
  assert.deepEqual(outputs('.a?', 1), []);
  assert.deepEqual(outputs('.[0:1]?', 1), []);
  assert.throws(() => outputs('.a.b?', 1), errorValue('Cannot index number with string ("a")'));
  assert.throws(() => outputs('.[.a]?', 1), errorValue('Cannot index number with string ("a")'));
  assert.throws(() => outputs('.[.a:1]?', 1), errorValue('Cannot index number with string ("a")'));
  assert.deepEqual(outputs('(1,.)[0]?', [4]), [4]);
  const ast = compile('.a.b?');
  assert.equal(ast.optional, true);
  assert.equal(ast.target.optional, undefined);
  assert.equal(compile('."a"?').optional, true);
});

test('brackets reject malformed slices but accept query bounds', () => {
  for (const filter of ['.[', '.[1:2:3]', '.[::]', '.[1:2:]', '.[0;1]']) {
    assert.throws(() => compile(filter), { name: 'JqCompileError' });
  }
  assert.deepEqual(outputs('.[0|1:2]', [0, 1, 2]), [[1]]);
  assert.deepEqual(outputs('.[:]', [0, 1]), [[0, 1]]);
});
