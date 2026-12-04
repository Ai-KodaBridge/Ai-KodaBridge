export type SyntaxTokenType =
  | 'comment'
  | 'string'
  | 'keyword'
  | 'type'
  | 'number'
  | 'function'
  | 'property'
  | 'tag'
  | 'operator'
  | 'plain';

export interface SyntaxToken {
  type: SyntaxTokenType;
  value: string;
}

export const TOKEN_COLOR_CLASSES: Record<SyntaxTokenType, string> = {
  comment: 'text-[var(--syn-comment)]',
  string: 'text-[var(--syn-string)]',
  keyword: 'text-[var(--syn-keyword)]',
  type: 'text-[var(--syn-type)]',
  number: 'text-[var(--syn-number)]',
  function: 'text-[var(--syn-function)]',
  property: 'text-[var(--syn-property)]',
  tag: 'text-[var(--syn-tag)]',
  operator: 'text-[var(--syn-operator)]',
  plain: 'text-[var(--syn-plain)]',
};

const JS_TS_KEYWORDS = new Set([
  'as', 'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
  'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends',
  'finally', 'for', 'from', 'function', 'if', 'implements', 'import', 'in',
  'instanceof', 'interface', 'let', 'new', 'of', 'private', 'protected', 'public',
  'readonly', 'return', 'static', 'super', 'switch', 'this', 'throw', 'try',
  'type', 'typeof', 'var', 'void', 'while', 'with', 'yield',
]);

const PY_KEYWORDS = new Set([
  'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def',
  'del', 'elif', 'else', 'except', 'finally', 'for', 'from', 'global', 'if',
  'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise',
  'return', 'try', 'while', 'with', 'yield', 'self',
]);

const GO_RUST_KEYWORDS = new Set([
  'break', 'case', 'chan', 'const', 'continue', 'crate', 'default', 'defer',
  'else', 'enum', 'extern', 'fn', 'for', 'func', 'go', 'if', 'impl', 'import',
  'in', 'interface', 'let', 'loop', 'map', 'match', 'mod', 'mut', 'package',
  'pub', 'range', 'ref', 'return', 'select', 'self', 'struct', 'switch',
  'trait', 'type', 'unsafe', 'use', 'var', 'where', 'while',
]);

const SQL_KEYWORDS = new Set([
  'select', 'from', 'where', 'insert', 'into', 'values', 'update', 'set',
  'delete', 'create', 'table', 'alter', 'drop', 'join', 'left', 'right',
  'inner', 'outer', 'on', 'group', 'by', 'order', 'asc', 'desc', 'limit',
  'as', 'and', 'or', 'not', 'null', 'primary', 'key', 'distinct', 'having',
]);

const BUILTIN_TYPES = new Set([
  'string', 'number', 'boolean', 'any', 'unknown', 'never', 'void', 'object',
  'symbol', 'bigint', 'Array', 'Record', 'Partial', 'Required', 'Promise',
  'Map', 'Set', 'Date', 'Error', 'RegExp', 'int', 'float', 'str', 'list',
  'dict', 'tuple', 'bool', 'usize', 'i32', 'i64', 'u32', 'u64', 'f64', 'String',
  'Vec', 'Option', 'Result',
]);

const LITERALS = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity', 'True', 'False', 'None']);

function getKeywordSet(language: string): Set<string> {
  switch (language) {
    case 'Python':
      return PY_KEYWORDS;
    case 'Go':
    case 'Rust':
      return GO_RUST_KEYWORDS;
    case 'SQL':
      return SQL_KEYWORDS;
    default:
      return JS_TS_KEYWORDS;
  }
}

function tokenizeJson(code: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  const regex = /("(?:\\.|[^"\\])*")(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}[\],:]/g;
  let lastIndex = 0;

  for (const match of code.matchAll(regex)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      tokens.push({ type: 'plain', value: code.slice(lastIndex, idx) });
    }
    const full = match[0];
    if (match[1]) {
      if (match[2]) {
        tokens.push({ type: 'property', value: match[1] });
        tokens.push({ type: 'operator', value: match[2] });
      } else {
        tokens.push({ type: 'string', value: full });
      }
    } else if (/^(?:true|false|null)$/.test(full) || /^-?\d/.test(full)) {
      tokens.push({ type: 'number', value: full });
    } else {
      tokens.push({ type: 'operator', value: full });
    }
    lastIndex = idx + full.length;
  }

  if (lastIndex < code.length) {
    tokens.push({ type: 'plain', value: code.slice(lastIndex) });
  }
  return tokens;
}

function tokenizeCss(code: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  const regex = /(\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(#[0-9a-fA-F]{3,8}\b|-?\d+(?:\.\d+)?(?:px|rem|em|vh|vw|%|s|ms)?)|(@[a-zA-Z-]+)|([a-zA-Z-]+)(\s*:)|([.#][a-zA-Z_-][a-zA-Z0-9_-]*)|([{}();:,])/g;
  let lastIndex = 0;

  for (const match of code.matchAll(regex)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      tokens.push({ type: 'plain', value: code.slice(lastIndex, idx) });
    }
    if (match[1]) {
      tokens.push({ type: 'comment', value: match[1] });
    } else if (match[2]) {
      tokens.push({ type: 'string', value: match[2] });
    } else if (match[3]) {
      tokens.push({ type: 'number', value: match[3] });
    } else if (match[4]) {
      tokens.push({ type: 'keyword', value: match[4] });
    } else if (match[5]) {
      tokens.push({ type: 'property', value: match[5] });
      tokens.push({ type: 'operator', value: match[6] });
    } else if (match[7]) {
      tokens.push({ type: 'tag', value: match[7] });
    } else if (match[8]) {
      tokens.push({ type: 'operator', value: match[8] });
    }
    lastIndex = idx + match[0].length;
  }

  if (lastIndex < code.length) {
    tokens.push({ type: 'plain', value: code.slice(lastIndex) });
  }
  return tokens;
}

function tokenizeHtml(code: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  const regex = /(<!--[\s\S]*?-->)|(<\/?)([a-zA-Z][a-zA-Z0-9:-]*)|(\s+[a-zA-Z_:.-]+)(=)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\/?>)/g;
  let lastIndex = 0;

  for (const match of code.matchAll(regex)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      tokens.push({ type: 'plain', value: code.slice(lastIndex, idx) });
    }
    if (match[1]) {
      tokens.push({ type: 'comment', value: match[1] });
    } else if (match[2]) {
      tokens.push({ type: 'operator', value: match[2] });
      tokens.push({ type: 'tag', value: match[3] });
    } else if (match[4]) {
      tokens.push({ type: 'property', value: match[4] });
      tokens.push({ type: 'operator', value: match[5] });
    } else if (match[6]) {
      tokens.push({ type: 'string', value: match[6] });
    } else if (match[7]) {
      tokens.push({ type: 'operator', value: match[7] });
    }
    lastIndex = idx + match[0].length;
  }

  if (lastIndex < code.length) {
    tokens.push({ type: 'plain', value: code.slice(lastIndex) });
  }
  return tokens;
}

function tokenizeMarkdown(code: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  const regex = /^(#{1,6}\s+.*)$|(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\[[^\]]+\]\([^)]+\))/gm;
  let lastIndex = 0;

  for (const match of code.matchAll(regex)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      tokens.push({ type: 'plain', value: code.slice(lastIndex, idx) });
    }
    if (match[1]) {
      tokens.push({ type: 'keyword', value: match[1] });
    } else if (match[2]) {
      tokens.push({ type: 'string', value: match[2] });
    } else if (match[3]) {
      tokens.push({ type: 'type', value: match[3] });
    } else if (match[4]) {
      tokens.push({ type: 'function', value: match[4] });
    }
    lastIndex = idx + match[0].length;
  }

  if (lastIndex < code.length) {
    tokens.push({ type: 'plain', value: code.slice(lastIndex) });
  }
  return tokens;
}

export function tokenizeCode(code: string, language: string): SyntaxToken[] {
  if (!code) return [];
  if (language === 'JSON') return tokenizeJson(code);
  if (language === 'CSS') return tokenizeCss(code);
  if (language === 'HTML') return tokenizeHtml(code);
  if (language === 'Markdown') return tokenizeMarkdown(code);
  if (language === 'Text') return [{ type: 'plain', value: code }];

  const keywords = getKeywordSet(language);
  const hashComments = language === 'Python' || language === 'YAML';
  const sqlComments = language === 'SQL';

  const commentPattern = hashComments
    ? '(#[^\\n]*)'
    : sqlComments
    ? '(--[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)'
    : '(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)';

  const regex = new RegExp(
    `${commentPattern}|(\`(?:\\\\.|[^\`\\\\])*\`|"(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*')|\\b(0[xXbBoO][0-9a-fA-F_]+|\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?n?)\\b|(@[a-zA-Z_][a-zA-Z0-9_]*)|\\b([a-zA-Z_$][a-zA-Z0-9_$]*)(\\s*\\()?|(=>|===|!==|==|!=|<=|>=|&&|\\|\\||\\?\\?|\\.\\.\\.|[+\\-*/%=<>!&|^~?:]+)`,
    'g'
  );

  const tokens: SyntaxToken[] = [];
  let lastIndex = 0;

  for (const match of code.matchAll(regex)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      tokens.push({ type: 'plain', value: code.slice(lastIndex, idx) });
    }

    const commentMatch = match[1];
    const stringMatch = match[2];
    const numberMatch = match[3];
    const decoratorMatch = match[4];
    const identMatch = match[5];
    const callParen = match[6];
    const opMatch = match[7];

    if (commentMatch) {
      tokens.push({ type: 'comment', value: commentMatch });
    } else if (stringMatch) {
      tokens.push({ type: 'string', value: stringMatch });
    } else if (numberMatch) {
      tokens.push({ type: 'number', value: numberMatch });
    } else if (decoratorMatch) {
      tokens.push({ type: 'function', value: decoratorMatch });
    } else if (identMatch) {
      const lookup = language === 'SQL' ? identMatch.toLowerCase() : identMatch;
      if (keywords.has(lookup)) {
        tokens.push({ type: 'keyword', value: identMatch });
      } else if (LITERALS.has(identMatch)) {
        tokens.push({ type: 'number', value: identMatch });
      } else if (BUILTIN_TYPES.has(identMatch) || (/^[A-Z][a-zA-Z0-9]*$/.test(identMatch) && !callParen)) {
        tokens.push({ type: 'type', value: identMatch });
      } else if (callParen) {
        tokens.push({ type: 'function', value: identMatch });
        tokens.push({ type: 'plain', value: callParen });
      } else {
        tokens.push({ type: 'plain', value: identMatch });
      }
    } else if (opMatch) {
      tokens.push({ type: 'operator', value: opMatch });
    }

    lastIndex = idx + match[0].length;
  }

  if (lastIndex < code.length) {
    tokens.push({ type: 'plain', value: code.slice(lastIndex) });
  }

  return tokens;
}
