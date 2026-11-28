// Structural equality for jq's sub-array search, independent of L11's comparison operators.
function equal(left, right) {
  if (left === right) return true;
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length
    && keys.every((key) => Object.hasOwn(right, key) && equal(left[key], right[key]));
}

export function subarrayIndices(value, key) {
  const out = [];
  if (key.length === 0) return out;
  for (let i = 0; i <= value.length - key.length; i += 1) {
    if (key.every((item, offset) => equal(value[i + offset], item))) out.push(i);
  }
  return out;
}
