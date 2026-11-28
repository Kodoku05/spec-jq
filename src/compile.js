import { Env } from './core/env.js';
import { tokenize } from './lexer/lexer.js';
import { parseProgram } from './parser/parser.js';

export function compile(filter) { return parseProgram(tokenize(filter), Env.empty()); }
