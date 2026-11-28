import { JqCompileError } from '../core/errors.js';
import {
  BINARY_OPERATORS, BINDING_POWER, POSTFIX_POWER, STATEMENT_POWER, tokenKey,
} from '../core/syntax.js';
import { syntaxOf } from '../core/registry.js';

function error(message) { throw new JqCompileError(message); }

function parseInitial(p, first, minBp) {
  const key = tokenKey(first);
  const statement = syntaxOf('statement', key);
  if (statement !== undefined && minBp <= STATEMENT_POWER) return statement(p, first);
  const prefix = syntaxOf('prefix', key);
  if (prefix === undefined) p.fail(`unexpected token ${key}`);
  return prefix(p, first);
}

function parseSuffix(p, left) {
  const next = p.peek();
  const key = tokenKey(next);
  if (key === '.' && tokenKey(p.peek(1)) === '[') { p.next(); return left; }
  let suffix = key;
  if (key === '.' && p.peek(1).type === 'string') suffix = 'dotstring';
  else if (next.type === 'field') suffix = 'field';
  if (!['field', '[', '?', 'dotstring'].includes(suffix)) return null;
  const parse = syntaxOf('postfix', suffix);
  if (parse === undefined) p.fail(`unexpected postfix ${suffix}`);
  const tok = p.next();
  if (suffix === 'dotstring') p.expect('string');
  return parse(p, left, tok);
}

function parseInfix(p, left, minBp) {
  const key = tokenKey(p.peek());
  const info = BINDING_POWER[key];
  if (info === undefined || info.bp <= minBp) return null;
  const op = p.next();
  const parse = syntaxOf('infix', key);
  if (!BINARY_OPERATORS.has(key) && parse === undefined) p.fail(`unexpected operator ${key}`);
  const out = BINARY_OPERATORS.has(key)
    ? { kind: 'Binary', op: key, left, right: p.parseRight(op) }
    : parse(p, left, op);
  if (info.assoc === 'none' && BINDING_POWER[tokenKey(p.peek())]?.bp === info.bp) p.fail('chained operator');
  return out;
}

function makeParser(tokens, scope) {
  const p = { tokens, index: 0, scope };
  p.peek = (n = 0) => p.tokens[p.index + n] ?? p.tokens[p.tokens.length - 1];
  p.next = () => p.tokens[p.index++];
  p.at = (key) => tokenKey(p.peek()) === key;
  p.accept = (key) => (p.at(key) ? p.next() : null);
  p.expect = (key) => { if (!p.at(key)) p.fail(`expected ${key}`); return p.next(); };
  p.fail = (message) => error(message);
  p.parseQuery = () => p.parseExpr(0);
  p.parsePostfix = () => p.parseExpr(POSTFIX_POWER);
  p.parseRight = (token) => {
    const info = BINDING_POWER[token.value];
    return p.parseExpr(info.assoc === 'right' ? info.bp - 1 : info.bp);
  };
  p.withScope = (nextScope, fn) => {
    const previous = p.scope;
    p.scope = nextScope;
    try { return fn(); } finally { p.scope = previous; }
  };
  p.parseTokens = (subTokens) => makeParser(subTokens, p.scope).parseQueryChecked();
  p.parseExpr = (minBp = 0) => {
    const first = p.next();
    if (!first || first.type === 'eof') p.fail('expected expression');
    let left = parseInitial(p, first, minBp);
    for (;;) {
      const suffix = parseSuffix(p, left);
      if (suffix !== null) { left = suffix; continue; }
      const infix = parseInfix(p, left, minBp);
      if (infix === null) break;
      left = infix;
    }
    return left;
  };
  p.parseQueryChecked = () => {
    const node = p.parseQuery();
    if (!p.at('eof')) p.fail('trailing tokens');
    return node;
  };
  return p;
}

export function parseProgram(tokens, scope) {
  if (!Array.isArray(tokens) || tokens.length === 0 || tokens[0].type === 'eof') error('empty program');
  return makeParser(tokens, scope).parseQueryChecked();
}

export { makeParser as parser };
