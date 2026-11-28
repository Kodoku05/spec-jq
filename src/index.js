import './modules.js';
import { compile } from './compile.js';
import { evaluate } from './core/eval.js';
import { Env } from './core/env.js';
import { fromJS } from './core/value.js';

export { JqCompileError, JqError } from './core/errors.js';
export { compile };

export function* jq(filter, input) {
  const ast = compile(filter);
  yield* evaluate(ast, fromJS(input), Env.empty());
}
