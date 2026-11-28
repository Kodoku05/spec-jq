import { JqCompileError } from '../core/errors.js';
import { KEYWORDS, PUNCTUATION } from '../core/syntax.js';

const IDENT_START = /[A-Za-z_]/;
const IDENT_PART = /[A-Za-z_0-9]/;
const HEX = /^[0-9A-Fa-f]$/;
const ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };

function fail(message) { throw new JqCompileError(message); }
function isDigit(c) { return c !== undefined && c >= '0' && c <= '9'; }
function isHex(c) { return c !== undefined && HEX.test(c); }

class Lexer {
  constructor(text) { this.text = text; this.pos = 0; this.line = 1; this.tokens = []; }
  token(type, value, start, line) { const out = { type, value, start, line }; this.tokens.push(out); return out; }

  skipSpace() {
    for (;;) {
      while (this.text[this.pos] !== undefined && ' \t\r\n'.includes(this.text[this.pos])) {
        if (this.text[this.pos] === '\n') this.line += 1;
        this.pos += 1;
      }
      if (this.text[this.pos] !== '#') return;
      this.pos += 1;
      for (;;) {
        const c = this.text[this.pos];
        if (c === undefined) return;
        if (c === '\n') { this.pos += 1; this.line += 1; break; }
        if (c === '\\' && this.text[this.pos + 1] === '\\') { this.pos += 2; continue; }
        if (c === '\\' && this.text[this.pos + 1] === '\n') { this.pos += 2; this.line += 1; continue; }
        this.pos += 1;
      }
    }
  }

  readIdentifier(start, line, prefix = '') {
    let name = prefix;
    while (IDENT_PART.test(this.text[this.pos] ?? '')) name += this.text[this.pos++];
    while (this.text.slice(this.pos, this.pos + 2) === '::' && IDENT_START.test(this.text[this.pos + 2] ?? '')) {
      name += '::'; this.pos += 2;
      while (IDENT_PART.test(this.text[this.pos] ?? '')) name += this.text[this.pos++];
    }
    this.token(KEYWORDS.has(name) ? 'keyword' : 'ident', name, start, line);
  }

  readNumber(start, line) {
    const begin = this.pos;
    if (this.text[this.pos] === '.') this.pos += 1;
    while (isDigit(this.text[this.pos])) this.pos += 1;
    if (this.text[this.pos] === '.') {
      this.pos += 1;
      while (isDigit(this.text[this.pos])) this.pos += 1;
    }
    if (this.text[this.pos] === 'e' || this.text[this.pos] === 'E') {
      const save = this.pos;
      this.pos += 1;
      if (this.text[this.pos] === '+' || this.text[this.pos] === '-') this.pos += 1;
      const digit = this.pos;
      while (isDigit(this.text[this.pos])) this.pos += 1;
      if (digit === this.pos) this.pos = save;
    }
    const text = this.text.slice(begin, this.pos);
    this.token('number', Number(text), start, line).text = text;
  }

  readEscape() {
    const c = this.text[this.pos++];
    if (ESCAPES[c] !== undefined) return ESCAPES[c];
    if (c !== 'u') fail('invalid escape');
    const digits = this.text.slice(this.pos, this.pos + 4);
    if (digits.length !== 4 || ![...digits].every(isHex)) fail('invalid unicode escape');
    this.pos += 4;
    const code = Number.parseInt(digits, 16);
    if (code >= 0xD800 && code <= 0xDBFF) {
      if (this.text.slice(this.pos, this.pos + 2) !== '\\u') fail('unpaired high surrogate');
      const low = this.text.slice(this.pos + 2, this.pos + 6);
      if (low.length !== 4 || ![...low].every(isHex)) fail('unpaired high surrogate');
      const lowCode = Number.parseInt(low, 16);
      if (lowCode < 0xDC00 || lowCode > 0xDFFF) fail('unpaired high surrogate');
      this.pos += 6;
      return String.fromCodePoint(0x10000 + (code - 0xD800) * 0x400 + lowCode - 0xDC00);
    }
    if (code >= 0xDC00 && code <= 0xDFFF) return '\uFFFD';
    return String.fromCharCode(code);
  }

  readString(start, line) {
    this.pos += 1;
    let text = '';
    const parts = [];
    const flush = () => { if (text !== '') { parts.push(text); text = ''; } };
    for (;;) {
      const c = this.text[this.pos++];
      if (c === undefined) fail('unterminated string');
      if (c === '"') { flush(); if (parts.length === 0) parts.push(''); return this.token('string', parts, start, line); }
      if (c === '\n') { this.line += 1; text += c; continue; }
      if (c !== '\\') { text += c; continue; }
      if (this.text[this.pos] === '(') {
        this.pos += 1; flush();
        const outer = this.tokens;
        this.tokens = [];
        const sub = this.scan(true);
        sub.push({ type: 'eof', value: null, start: this.pos, line: this.line });
        this.tokens = outer;
        parts.push(sub);
        continue;
      }
      text += this.readEscape();
    }
  }

  readMarker(start, line, marker) {
    this.pos += 1;
    const special = marker === '$' && this.text.slice(this.pos, this.pos + 7) === '__loc__';
    if (special) { this.pos += 7; this.token('keyword', '$__loc__', start, line); return; }
    if (!IDENT_START.test(this.text[this.pos] ?? '')) fail(marker === '$' ? 'invalid binding' : 'invalid format');
    this.readIdentifier(start, line);
    this.tokens[this.tokens.length - 1].type = marker === '$' ? 'binding' : 'format';
  }

  readPunct(start, line, stopParen, depth) {
    const punct = PUNCTUATION.find((value) => this.text.startsWith(value, this.pos));
    if (punct === undefined) fail(`unexpected character at ${start}`);
    this.pos += punct.length; this.token('punct', punct, start, line);
    if (stopParen && punct === '(') depth += 1;
    if (stopParen && punct === ')' && depth > 0) depth -= 1;
    return depth;
  }

  readToken(stopParen, depth) {
    const start = this.pos;
    const line = this.line;
    const c = this.text[this.pos];
    if (stopParen && c === ')' && depth === 0) { this.pos += 1; return { stop: true, depth }; }
    if (c === '"') { this.readString(start, line); return { stop: false, depth }; }
    if (c === '$' || c === '@') {
      this.readMarker(start, line, c);
      return { stop: false, depth };
    }
    if (c === '.' && isDigit(this.text[this.pos + 1])) this.readNumber(start, line);
    else if (c === '.' && IDENT_START.test(this.text[this.pos + 1] ?? '')) {
      this.pos += 1; this.readIdentifier(start, line); this.tokens[this.tokens.length - 1].type = 'field';
    } else if (IDENT_START.test(c)) { this.pos += 1; this.readIdentifier(start, line, c); }
    else if (isDigit(c)) this.readNumber(start, line);
    else depth = this.readPunct(start, line, stopParen, depth);
    return { stop: false, depth };
  }

  scan(stopParen = false) {
    const startCount = this.tokens.length;
    let depth = 0;
    while (this.pos < this.text.length) {
      this.skipSpace();
      if (this.pos >= this.text.length) break;
      const result = this.readToken(stopParen, depth);
      if (result.stop) return this.tokens.slice(startCount);
      depth = result.depth;
    }
    if (stopParen) fail('unterminated interpolation');
    return this.tokens.slice(startCount);
  }

  run() { this.scan(); this.tokens.push({ type: 'eof', value: null, start: this.pos, line: this.line }); return this.tokens; }
}

export function tokenize(text) {
  if (typeof text !== 'string') throw new JqCompileError('filter must be a string');
  return new Lexer(text).run();
}
