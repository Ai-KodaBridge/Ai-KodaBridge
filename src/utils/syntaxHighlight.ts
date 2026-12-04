import Prism from './prismCore';
import 'prismjs/components/prism-clike.js';
import 'prismjs/components/prism-javascript.js';
import 'prismjs/components/prism-css.js';
import 'prismjs/components/prism-markup.js';
import 'prismjs/components/prism-typescript.js';
import 'prismjs/components/prism-jsx.js';
import 'prismjs/components/prism-tsx.js';
import 'prismjs/components/prism-json.js';
import 'prismjs/components/prism-scss.js';
import 'prismjs/components/prism-markdown.js';
import 'prismjs/components/prism-python.js';
import 'prismjs/components/prism-go.js';
import 'prismjs/components/prism-rust.js';
import 'prismjs/components/prism-sql.js';
import 'prismjs/components/prism-yaml.js';
import 'prismjs/components/prism-bash.js';
import 'prismjs/components/prism-toml.js';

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

export function resolvePrismGrammarKey(language: string, filePath?: string | null): string | null {
  const ext = filePath?.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'tsx') return 'tsx';
  if (ext === 'jsx') return 'jsx';
  if (ext === 'scss') return 'scss';

  switch (language) {
    case 'TypeScript':
      return 'typescript';
    case 'JavaScript':
      return 'javascript';
    case 'JSON':
      return 'json';
    case 'CSS':
      return 'css';
    case 'HTML':
      return 'markup';
    case 'Markdown':
      return 'markdown';
    case 'Python':
      return 'python';
    case 'Go':
      return 'go';
    case 'Rust':
      return 'rust';
    case 'SQL':
      return 'sql';
    case 'YAML':
      return 'yaml';
    case 'Bash':
      return 'bash';
    case 'TOML':
      return 'toml';
    default:
      return null;
  }
}

function mapPrismTokenType(
  prismType: string,
  aliases: string | string[] | undefined,
  inheritedType: SyntaxTokenType
): SyntaxTokenType {
  const candidates = [prismType];
  if (typeof aliases === 'string') {
    candidates.push(aliases);
  } else if (Array.isArray(aliases)) {
    candidates.push(...aliases);
  }

  for (const name of candidates) {
    switch (name) {
      case 'comment':
      case 'prolog':
      case 'doctype':
      case 'cdata':
        return 'comment';
      case 'string':
      case 'char':
      case 'regex':
      case 'attr-value':
      case 'template-string':
      case 'code':
      case 'code-snippet':
      case 'triple-quoted-string':
        return 'string';
      case 'keyword':
      case 'atrule':
      case 'important':
      case 'deleted':
      case 'title':
      case 'list':
        return 'keyword';
      case 'class-name':
      case 'builtin':
      case 'namespace':
      case 'constant':
      case 'symbol':
      case 'bold':
      case 'type-definition':
        return 'type';
      case 'number':
      case 'boolean':
      case 'hexcode':
      case 'unit':
      case 'inserted':
        return 'number';
      case 'function':
      case 'function-variable':
      case 'method':
      case 'decorator':
      case 'annotation':
      case 'generic-function':
      case 'url':
        return 'function';
      case 'property':
      case 'property-access':
      case 'attr-name':
      case 'variable':
      case 'key':
      case 'table':
        return 'property';
      case 'tag':
      case 'selector':
      case 'entity':
        return 'tag';
      case 'operator':
      case 'arrow':
      case 'interpolation-punctuation':
        return 'operator';
      case 'punctuation':
        return inheritedType === 'string' || inheritedType === 'keyword' || inheritedType === 'comment'
          ? inheritedType
          : 'operator';
      case 'interpolation':
      case 'template-punctuation':
        return name === 'template-punctuation' ? 'string' : 'plain';
      default:
        break;
    }
  }

  return inheritedType;
}

function pushToken(out: SyntaxToken[], type: SyntaxTokenType, value: string): void {
  if (!value) return;
  const last = out[out.length - 1];
  if (last && last.type === type) {
    last.value += value;
  } else {
    out.push({ type, value });
  }
}

function flattenPrismStream(
  stream: string | Prism.Token | Array<string | Prism.Token>,
  inheritedType: SyntaxTokenType,
  out: SyntaxToken[]
): void {
  if (typeof stream === 'string') {
    pushToken(out, inheritedType, stream);
    return;
  }

  if (Array.isArray(stream)) {
    for (const item of stream) {
      flattenPrismStream(item, inheritedType, out);
    }
    return;
  }

  const mappedType = mapPrismTokenType(stream.type, stream.alias, inheritedType);
  flattenPrismStream(stream.content as string | Prism.Token | Array<string | Prism.Token>, mappedType, out);
}

export function tokenizeCode(
  code: string,
  language: string,
  filePath?: string | null
): SyntaxToken[] {
  if (!code) return [];
  const grammarKey = resolvePrismGrammarKey(language, filePath);
  const grammar = grammarKey ? Prism.languages[grammarKey] : undefined;

  if (!grammar) {
    return [{ type: 'plain', value: code }];
  }

  const prismTokens = Prism.tokenize(code, grammar);
  const result: SyntaxToken[] = [];
  flattenPrismStream(prismTokens, 'plain', result);
  return result;
}
