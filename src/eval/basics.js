import { dump } from '../core/dump.js';
import { evaluate } from '../core/eval.js';
import { defineNode, defineSyntax } from '../core/registry.js';

function* identity(_node, input) { yield input; }
function* literal(node) { yield node.value; }
function* pipe(node, input, env) {
  for (const value of evaluate(node.left, input, env)) yield* evaluate(node.right, value, env);
}
function* comma(node, input, env) {
  yield* evaluate(node.left, input, env);
  yield* evaluate(node.right, input, env);
}
function* template(node, input, env) {
  function* partsAt(index, pieces) {
    if (index < 0) { yield pieces.join(''); return; }
    const part = node.parts[index];
    if (typeof part === 'string') { yield* partsAt(index - 1, [part, ...pieces]); return; }
    for (const value of evaluate(part, input, env)) yield* partsAt(index - 1, [renderText(value), ...pieces]);
  }
  yield* partsAt(node.parts.length - 1, []);
}

function parseIdentity() { return { kind: 'Identity' }; }
function parseNumber(_p, token) { return { kind: 'Literal', value: token.value }; }
function parseString(p, token) { return parseTemplate(p, token); }
function parseParen(p) { const node = p.parseQuery(); p.expect(')'); return node; }
function parsePipe(p, left, token) { return { kind: 'Pipe', left, right: p.parseRight(token) }; }
function parseComma(p, left, token) { return { kind: 'Comma', left, right: p.parseRight(token) }; }

defineSyntax('prefix', '.', parseIdentity);
defineSyntax('prefix', 'number', parseNumber);
defineSyntax('prefix', 'string', parseString);
defineSyntax('prefix', '(', parseParen);
defineSyntax('infix', '|', parsePipe);
defineSyntax('infix', ',', parseComma);
defineNode('Identity', identity);
defineNode('Literal', literal);
defineNode('Pipe', pipe);
defineNode('Comma', comma);
defineNode('Template', template);

export function parseTemplate(p, token, wrap = (node) => node) {
  const parts = token.value.map((part) => (typeof part === 'string' ? part : wrap(p.parseTokens(part))));
  return { kind: 'Template', parts };
}

export function renderText(value) { return typeof value === 'string' ? value : dump(value); }
