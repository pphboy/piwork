#!/usr/bin/env node
// 中英文界面资源检查：词条完整性、占位符一致性、共享术语以及未迁移的硬编码文案。
// 同时检查已退出的组件呈现模式（浮动反馈、分对话框的遮罩外观覆盖）。
// 词条文件是纯 JS 模块，直接 import；源码扫描使用轻量词法分析，避免依赖编译器。

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = dirname(dirname(fileURLToPath(import.meta.url)));
export const LOCALES = ['en', 'zh-CN'];

export const APP_SOURCES = {
  desktop: 'apps/desktop-webui/src',
  coreSettings: 'apps/desktop-webui/src/core-settings',
};

/**
 * 已确认的技术值例外。仅收录无法通过通用规则区分、且确实不是产品文案的文本。
 * 条目按“文件 + 精确文本片段 + 原因”维护，避免整文件豁免。
 */
export const EXEMPT = [
  {
    file: 'apps/desktop-webui/src/core-settings/adapter.ts',
    text: 'Local directory',
    reason: 'sourceKind 协议值，显示标签在渲染时映射',
  },
  {
    file: 'apps/desktop-webui/src/core-settings/app.ts',
    text: 'Local directory',
    reason: 'sourceKind 协议值，仅用于比较和映射',
  },
  {
    file: 'apps/desktop-webui/src/core-settings/models.ts',
    text: 'Local directory',
    reason: 'sourceKind 类型联合中的协议值',
  },
  {
    file: 'apps/desktop-webui/src/app.ts',
    text: 'Core copy',
    reason: 'Pi Package source 协议值，不是显示文案',
  },
  {
    file: 'apps/desktop-webui/src/app.ts',
    text: 'Current Core copy',
    reason: 'Pi Package source 协议值，不是显示文案',
  },
  {
    file: 'apps/desktop-webui/src/core-settings/app.ts',
    text: 'Package pending Core identity',
    reason: '未识别上传包时的内部占位名称，不作为界面文案',
  },
  {
    file: 'apps/desktop-webui/src/core-settings/model-form.ts',
    text: 'Reply with OK.',
    reason: '旧模型测试结果中的固定请求内容，不是界面文案',
  },
  {
    file: 'apps/desktop-webui/src/core-settings/model-form.ts',
    text: 'Reply OK',
    reason: '模型连通性测试的固定请求内容，不是界面文案',
  },
  {
    file: 'apps/desktop-webui/src/core-settings/model-management.ts',
    text: 'OpenAI Responses',
    reason: 'API 协议名称，按原文显示',
  },
  {
    file: 'apps/desktop-webui/src/core-settings/model-management.ts',
    text: 'Anthropic Messages',
    reason: 'API 协议名称，按原文显示',
  },
];

/** 加载两端的合并词条以及共享术语定义。 */
export async function loadCatalogs(base = root) {
  const loadCatalog = async (app) => {
    const path = join(base, APP_SOURCES[app], 'i18n/catalog.js');
    const module = await import(pathToFileURL(path).href);
    return module.catalog;
  };
  const shared = await import(pathToFileURL(join(base, 'apps/ui-shared/i18n.js')).href);
  return {
    desktop: await loadCatalog('desktop'),
    ...(existsSync(join(base, APP_SOURCES.coreSettings)) ? { coreSettings: await loadCatalog('coreSettings') } : {}),
    sharedTerms: shared.SHARED_TERMS,
    locales: shared.LOCALES,
  };
}

function placeholders(value) {
  return [...String(value).matchAll(/\{([A-Za-z0-9_.-]+)\}/g)].map((match) => match[1]);
}

function describeList(values) {
  return values.length ? values.join(', ') : '(无)';
}

function samePlaceholders(left, right) {
  if (left.length !== right.length) return false;
  const a = [...left].sort();
  const b = [...right].sort();
  return a.every((value, index) => value === b[index]);
}

/** i18n 目录中词条 key 的真实位置，便于报告可执行的定位信息。 */
function locateKey(base, app, key) {
  const directory = join(base, APP_SOURCES[app], 'i18n');
  const catalogPath = relative(base, join(directory, 'catalog.js'));
  if (!existsSync(directory)) return { file: catalogPath, line: 1 };
  const needle = new RegExp(`['"]${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]\\s*:`);
  const files = readdirSync(directory)
    .filter((name) => name.endsWith('.js'))
    .sort();
  for (const name of files) {
    const lines = readFileSync(join(directory, name), 'utf8').split('\n');
    for (let index = 0; index < lines.length; index += 1) {
      if (needle.test(lines[index])) return { file: relative(base, join(directory, name)), line: index + 1 };
    }
  }
  return { file: catalogPath, line: 1 };
}

function fail(base, app, key, message) {
  const location = locateKey(base, app, key);
  return { file: location.file, line: location.line, key, message };
}

function validateSingleCatalog(base, app, catalog, sharedTerms) {
  const errors = [];
  if (!catalog || typeof catalog !== 'object') {
    errors.push({ file: `${APP_SOURCES[app]}/i18n/catalog.js`, line: 1, key: '', message: `${app} 词条不是对象` });
    return errors;
  }
  for (const locale of LOCALES) {
    if (!catalog[locale] || typeof catalog[locale] !== 'object') {
      errors.push({ file: `${APP_SOURCES[app]}/i18n/catalog.js`, line: 1, key: '', message: `${app} 缺少 ${locale} 词条表` });
    }
  }
  if (errors.length) return errors;

  const en = catalog.en;
  const zh = catalog['zh-CN'];
  const enKeys = new Set(Object.keys(en));
  const zhKeys = new Set(Object.keys(zh));

  for (const key of [...enKeys].sort()) {
    if (!zhKeys.has(key)) errors.push(fail(base, app, key, `缺少 zh-CN 词条`));
  }
  for (const key of [...zhKeys].sort()) {
    if (!enKeys.has(key)) errors.push(fail(base, app, key, `zh-CN 多出词条（en 缺失）`));
  }
  for (const key of [...new Set([...enKeys, ...zhKeys])].sort()) {
    for (const locale of LOCALES) {
      const value = catalog[locale][key];
      if (typeof value !== 'string') {
        errors.push(fail(base, app, key, `${locale} 值不是字符串`));
      } else if (!value.trim()) {
        errors.push(fail(base, app, key, `${locale} 值为空`));
      }
    }
    if (typeof en[key] !== 'string' || typeof zh[key] !== 'string' || !en[key].trim() || !zh[key].trim()) continue;
    const enParams = placeholders(en[key]);
    const zhParams = placeholders(zh[key]);
    if (!samePlaceholders(enParams, zhParams)) {
      errors.push(fail(base, app, key, `占位符不一致：en=[${describeList(enParams)}]，zh-CN=[${describeList(zhParams)}]`));
    }
  }

  for (const [key, term] of Object.entries(sharedTerms || {})) {
    for (const locale of LOCALES) {
      const expected = term[locale];
      const actual = catalog[locale][key];
      if (typeof actual !== 'string') {
        errors.push(fail(base, app, key, `缺少共享术语（${locale}）`));
      } else if (actual !== expected) {
        errors.push(fail(base, app, key, `共享术语 ${locale} 值应为 ${JSON.stringify(expected)}，实际为 ${JSON.stringify(actual)}`));
      }
    }
  }
  return errors;
}

/**
 * 校验两端词条：key 集合、非空值、占位符以及共享术语。
 * 返回 [{file, line, key, message}]。
 */
export function validateCatalogPair({ desktop, coreSettings, sharedTerms, base = root }) {
  return [
    ...validateSingleCatalog(base, 'desktop', desktop, sharedTerms),
    ...(coreSettings ? validateSingleCatalog(base, 'coreSettings', coreSettings, sharedTerms) : []),
  ];
}

const REGEX_ALLOWED_BEFORE = new Set([
  '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '~', '^', '<', '>', '\n', '',
]);
const REGEX_KEYWORDS = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else',
  'yield', 'await', 'default',
]);

function skipQuoted(source, start) {
  const quote = source[start];
  let index = start + 1;
  while (index < source.length) {
    const char = source[index];
    if (char === '\\') {
      index += 2;
      continue;
    }
    if (char === quote) return { value: source.slice(start + 1, index), end: index + 1 };
    if (char === '\n') return { value: source.slice(start + 1, index), end: index + 1 };
    index += 1;
  }
  return { value: source.slice(start + 1), end: source.length };
}

function skipRegex(source, start) {
  let index = start + 1;
  let inClass = false;
  while (index < source.length) {
    const char = source[index];
    if (char === '\\') {
      index += 2;
      continue;
    }
    if (char === '\n') return start + 1;
    if (char === '[') inClass = true;
    else if (char === ']') inClass = false;
    else if (char === '/' && !inClass) {
      index += 1;
      while (/[a-z]/i.test(source[index] || '')) index += 1;
      return index;
    }
    index += 1;
  }
  return source.length;
}

function skipTemplateExpression(source, start) {
  let index = start;
  let depth = 1;
  while (index < source.length) {
    const char = source[index];
    if (char === "'" || char === '"') {
      index = skipQuoted(source, index).end;
      continue;
    }
    if (char === '`') {
      index = skipTemplate(source, index).end;
      continue;
    }
    if (char === '/' && source[index + 1] === '/') {
      index = source.indexOf('\n', index);
      if (index < 0) return source.length;
      continue;
    }
    if (char === '/' && source[index + 1] === '*') {
      const end = source.indexOf('*/', index + 2);
      index = end < 0 ? source.length : end + 2;
      continue;
    }
    if (char === '{') depth += 1;
    if (char === '}') {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
    index += 1;
  }
  return source.length;
}

function skipTemplate(source, start) {
  let index = start + 1;
  const parts = [];
  let segment = index;
  while (index < source.length) {
    const char = source[index];
    if (char === '\\') {
      index += 2;
      continue;
    }
    if (char === '`') {
      parts.push(source.slice(segment, index));
      return { value: parts.join('${…}'), end: index + 1 };
    }
    if (char === '$' && source[index + 1] === '{') {
      parts.push(source.slice(segment, index));
      index = skipTemplateExpression(source, index + 2);
      segment = index;
      continue;
    }
    index += 1;
  }
  parts.push(source.slice(segment));
  return { value: parts.join('${…}'), end: source.length };
}

/** 收集源码中的字符串字面量与模板字面量（跳过注释与正则）。 */
export function scanLiterals(source) {
  const literals = [];
  let index = 0;
  const lineStarts = [0];
  for (let cursor = 0; cursor < source.length; cursor += 1) {
    if (source[cursor] === '\n') lineStarts.push(cursor + 1);
  }
  const lineOf = (offset) => {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (lineStarts[mid] <= offset) low = mid;
      else high = mid - 1;
    }
    return low + 1;
  };
  let lastSignificant = '';
  while (index < source.length) {
    const char = source[index];
    if (char === "'" || char === '"') {
      const result = skipQuoted(source, index);
      literals.push({ value: result.value, start: index, line: lineOf(index) });
      index = result.end;
      lastSignificant = char;
      continue;
    }
    if (char === '`') {
      const result = skipTemplate(source, index);
      literals.push({ value: result.value, start: index, line: lineOf(index) });
      index = result.end;
      lastSignificant = '`';
      continue;
    }
    if (char === '/' && source[index + 1] === '/') {
      const end = source.indexOf('\n', index);
      index = end < 0 ? source.length : end;
      continue;
    }
    if (char === '/' && source[index + 1] === '*') {
      const end = source.indexOf('*/', index + 2);
      index = end < 0 ? source.length : end + 2;
      continue;
    }
    if (char === '/' && (REGEX_ALLOWED_BEFORE.has(lastSignificant) || REGEX_KEYWORDS.has(lastSignificant))) {
      index = skipRegex(source, index);
      lastSignificant = '/';
      continue;
    }
    if (!/\s/.test(char)) {
      if (/[A-Za-z_$]/.test(char)) {
        let end = index + 1;
        while (end < source.length && /[A-Za-z0-9_$]/.test(source[end])) end += 1;
        lastSignificant = source.slice(index, end);
        index = end;
        continue;
      }
      lastSignificant = char;
    }
    index += 1;
  }
  return literals;
}

/** Shared lexical tokens for maintenance checks; this is not a TypeScript AST.
 * Reuses the language audit's quote/template/comment/regexp handling. */
export function scanSourceTokens(source) {
  const tokens = [];
  let index = 0;
  let line = 1;
  const advance = end => {
    line += (source.slice(index, end).match(/\n/g) ?? []).length;
    index = end;
  };
  function template() {
    const token = { kind: 'template', value: '', start: index, end: index, line };
    tokens.push(token);
    advance(index + 1);
    let segment = index;
    const parts = [];
    while (index < source.length) {
      if (source[index] === '\\') {
        advance(Math.min(index + 2, source.length));
      } else if (source[index] === '`') {
        parts.push(source.slice(segment, index));
        advance(index + 1);
        break;
      } else if (source[index] === '$' && source[index + 1] === '{') {
        parts.push(source.slice(segment, index));
        advance(index + 1);
        tokens.push({ kind: 'symbol', value: '{', start: index, end: index + 1, line });
        advance(index + 1);
        code(true);
        segment = index;
      } else advance(index + 1);
    }
    if (index === source.length && source[index - 1] !== '`') parts.push(source.slice(segment, index));
    token.kind = parts.length > 1 ? 'template' : 'string';
    token.value = parts.join('${…}');
    token.end = index;
  }
  function code(interpolation = false) {
    let last = '';
    let depth = 0;
    let regexAfterControl = false;
    const parentheses = [];
    const controlWords = new Set(['if', 'while', 'for', 'with', 'switch', 'catch']);
    while (index < source.length) {
      const start = index, tokenLine = line, char = source[index];
      let token;
      if (/\s/.test(char)) {
        advance(index + 1);
        continue;
      }
      if (char === '/' && source[index + 1] === '/') {
        const end = source.indexOf('\n', index);
        advance(end < 0 ? source.length : end);
        continue;
      }
      if (char === '/' && source[index + 1] === '*') {
        const end = source.indexOf('*/', index + 2);
        advance(end < 0 ? source.length : end + 2);
      } else if (char === "'" || char === '\"') {
        const value = skipQuoted(source, index);
        advance(value.end);
        token = { kind: 'string', value: value.value };
      } else if (char === '`') {
        template();
        last = '`';
        regexAfterControl = false;
        continue;
      } else if (char === '/' && (REGEX_ALLOWED_BEFORE.has(last) || REGEX_KEYWORDS.has(last) || last === '/' || regexAfterControl)) {
        advance(skipRegex(source, index));
        token = { kind: 'regexp', value: '/' };
      } else if (/[A-Za-z_$]/.test(char)) {
        let end = index + 1;
        while (end < source.length && /[A-Za-z0-9_$]/.test(source[end])) end++;
        advance(end);
        token = { kind: 'word', value: source.slice(start, index) };
      } else {
        advance(index + 1);
        token = { kind: 'symbol', value: char };
      }
      if (token) {
        const previous = tokens.at(-1), beforePrevious = tokens.at(-2);
        // A control condition is followed by a statement (possibly a regexp),
        // unlike a function call or grouped value followed by division.
        if (token.kind === 'symbol' && char === '(') parentheses.push(previous?.kind === 'word'
          && (controlWords.has(previous.value) && beforePrevious?.value !== '.'
            || previous.value === 'await' && beforePrevious?.value === 'for'));
        regexAfterControl = token.kind === 'symbol' && char === ')' && parentheses.pop() === true;
        tokens.push({ ...token, start, end: index, line: tokenLine });
        // A completed regexp is a value; only an actual division token permits a regexp divisor.
        last = token.kind === 'regexp' ? '<regexp-value>' : token.value;
        if (interpolation && token.kind === 'symbol') {
          if (char === '{') depth++;
          if (char === '}' && depth-- === 0) return;
        }
      }
    }
  }
  code();
  return tokens;
}

const EXCLUDE_PATTERNS = [
  /^(?:https?|wss?|ftp|file|mailto|data|blob):/i,
  /:\/\//,
  /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\//,
  /^Bearer\s/,
  /^(?:\.|#|\[)/,
  /^(?:npm|npx|node|go|git|docker|make|bash|sh|curl|wget|python3?|pip|tsc)\b/,
  /^[A-Z][A-Za-z-]+:\s+\S/,
  /^[A-Za-z0-9.+-]+\/[A-Za-z0-9.+-]+(?:[;\s].*)?$/,
  /^[A-Za-z0-9_.-]+=[^=]*&/,
  /[?&][A-Za-z0-9_.-]+=/,
  /=>|\bconsole\.|\bdocument\.|\bwindow\.|addEventListener/,
  /^v?\d+\.\d+/,
];

function looksLikePath(value) {
  if (/^(?:\.{0,2}\/|\/)/.test(value)) return true;
  // 形如 apps/x/y.ts、dist/browser/app.js 的仓库内路径。
  if (/^[\w.-]+(?:\/[\w.-]+)+\.[A-Za-z0-9]+$/.test(value)) return true;
  return false;
}

/** 判定一个字符串字面量是否像未迁移的产品界面文案。 */
export function isProductText(value) {
  if (typeof value !== 'string') return false;
  if (!/\s/.test(value)) return false;
  if ((value.match(/[A-Za-z]/g) || []).length < 2) return false;
  if (!/^[A-Z一-鿿]/.test(value.trimStart())) return false;
  if (looksLikePath(value)) return false;
  if (EXCLUDE_PATTERNS.some((pattern) => pattern.test(value))) return false;
  // 全大写的状态/协议集合，如 "HTTP 500"。
  if (/^[A-Z0-9\s_.:/-]+$/.test(value) && !/[a-z]/.test(value)) return false;
  return true;
}

function lineHasExemption(source, line) {
  const lines = source.split('\n');
  const text = lines[line - 1] || '';
  return /\/\/\s*i18n-exempt\b/.test(text);
}

function fileHasExemption(source) {
  const head = source.split('\n', 10).slice(0, 10).join('\n');
  return /\/\/\s*i18n-file-exempt\b/.test(head);
}

/**
 * 扫描一段源码文本，返回疑似未迁移的产品文案。
 * options.file 用于报告与 EXEMPT 匹配；options.exempt 可覆盖例外列表。
 */
export function scanSourceText(source, options = {}) {
  const file = options.file || '<source>';
  const exempt = options.exempt || EXEMPT;
  if (fileHasExemption(source)) return [];
  const findings = [];
  for (const literal of scanLiterals(source)) {
    const prefix = source.slice(Math.max(0, literal.start - 160), literal.start);
    const uiContext = /\b(?:const|let|var)\s+(?:label|title|placeholder|[A-Za-z_$][\w$]*(?:Label|Text|Caption|Title|Placeholder|Button))\s*=\s*$/i.test(prefix)
      || /\b(?:aria-label|placeholder|title)\s*[:=]\s*$/i.test(prefix)
      || /\b(?:btn|Button|Feedback)\s*\(\s*$/.test(prefix);
    const htmlLabels = [...literal.value.matchAll(/<(?:button|label|h[1-6]|p|span|option|summary)\b[^>]*>\s*([A-Za-z][^<]*)<\//gi)]
      .map(match => match[1].trim());
    const htmlAttributes = [...literal.value.matchAll(/\b(?:aria-label|placeholder|title)\s*=\s*["']([^"'$]+)["']/gi)]
      .map(match => match[1].trim());
    const htmlText = htmlLabels.some(label => !/^(?:Desktop|Piwork|CoreSetup|Agent|piwork-core)$/i.test(label))
      || htmlAttributes.some(value => /^[A-Za-z]+(?:[ ,.!?]+[A-Za-z]+)*[.!?]?$/.test(value));
    const uiLiteral = uiContext && /^[A-Za-z][A-Za-z\s!?.,'-]*$/.test(literal.value)
      && !EXCLUDE_PATTERNS.some(pattern => pattern.test(literal.value));
    if (!isProductText(literal.value) && !uiLiteral && !htmlText) continue;
    if (lineHasExemption(source, literal.line)) continue;
    const exempted = exempt.some((entry) => {
      if (entry.file && entry.file !== file) return false;
      return literal.value === entry.text;
    });
    if (exempted) continue;
    findings.push({
      file,
      line: literal.line,
      text: literal.value,
      message: `疑似未迁移的英文界面文案（如属技术值请加 // i18n-exempt 或维护 EXEMPT）`,
    });
  }
  return findings;
}

function listSourceFiles(base, app) {
  const directory = join(base, APP_SOURCES[app]);
  const files = [];
  const visit = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      const path = join(current, entry.name);
      if (entry.isDirectory() && (app !== 'desktop' || path !== join(base, APP_SOURCES.coreSettings))) visit(path);
      else if (entry.isFile() && path.endsWith('.ts') && !path.endsWith('.d.ts')) files.push(path);
    }
  };
  if (existsSync(directory)) visit(directory);
  return files;
}

/**
 * 收集源码中显式引用的词条 key。动态拼接（如 'setup.component.' + name）
 * 单独返回，调用方只校验前缀确有对应词条。
 */
export function extractUsedKeys(source) {
  const used = [];
  const dynamic = [];
  const pattern = /\b(?:t|LocalizedMessage)\s*\(\s*(['"])([^'"]*)\1/g;
  for (const match of source.matchAll(pattern)) {
    const value = match[2];
    const line = source.slice(0, match.index).split('\n').length;
    const rest = source.slice(match.index + match[0].length);
    if (/^\s*\+/.test(rest)) dynamic.push({ key: value, line });
    else used.push({ key: value, line });
  }
  return { used, dynamic };
}

/** 校验源码使用的 key 都存在于该应用的词条表中。 */
export function validateUsedKeys(base = root) {
  const results = [];
  for (const app of Object.keys(APP_SOURCES)) {
    const directory = join(base, APP_SOURCES[app]);
    if (!existsSync(directory)) continue;
    const files = listSourceFiles(base, app);
    for (const path of files) {
      const file = relative(base, path).split(sep).join('/');
      const source = readFileSync(path, 'utf8');
      const { used, dynamic } = extractUsedKeys(source);
      results.push({ app, file, used, dynamic, path });
    }
  }
  return results;
}

/** 校验一段源码使用的 key 都在给定 key 集合中；动态前缀要求至少匹配一条。 */
export function validateSourceKeys(source, keys, file = '<source>') {
  const errors = [];
  const { used, dynamic } = extractUsedKeys(source);
  for (const item of used) {
    if (!keys.has(item.key)) errors.push({ file, line: item.line, key: item.key, message: '使用的词条 key 不存在' });
  }
  for (const part of dynamic) {
    if (![...keys].some((key) => key.startsWith(part.key))) {
      errors.push({ file, line: part.line, key: part.key, message: '动态词条前缀没有匹配的词条' });
    }
  }
  return errors;
}

function validateUsedKeysAgainst(catalogs, base) {
  const errors = [];
  const keysByApp = {
    desktop: new Set(Object.keys(catalogs.desktop?.en || {})),
    coreSettings: new Set(Object.keys(catalogs.coreSettings?.en || {})),
  };
  for (const entry of validateUsedKeys(base)) {
    const source = readFileSync(entry.path, 'utf8');
    errors.push(...validateSourceKeys(source, keysByApp[entry.app], entry.file));
  }
  return errors;
}

/** 扫描两端源码中的硬编码文案。 */
export function scanAppSources(base = root, options = {}) {
  const findings = [];
  for (const app of Object.keys(APP_SOURCES)) {
    for (const path of listSourceFiles(base, app)) {
      const file = relative(base, path).split(sep).join('/');
      const source = readFileSync(path, 'utf8');
      const exempt = options.exempt ?? EXEMPT;
      findings.push(...scanSourceText(source, { ...options, exempt, file }));
    }
  }
  return findings;
}

/**
 * 已退出的组件呈现模式。只覆盖本批确认删除、且已有共享替代的路径：
 * - Desktop 生产样式/模板里的 `.toast` 和 `.notice-host` 浮动钩子；反馈留在原控件或所属对象。
 * - 分对话框的 `::backdrop` 外观覆盖；遮罩颜色统一由 theme.css 的共享框体提供。
 * 合法页面布局、原生控件、即时开关回退与具名边缘角色保持通行，不是通用 CSS 规则引擎。
 */
export const PRESENTATION_SOURCES = [
  'apps/desktop-webui/src',
  'apps/desktop-webui/public',
  'apps/ui-shared',
];

const PRESENTATION_EXTENSIONS = new Set(['.css', '.html', '.ts', '.tsx']);
const PRESENTATION_SKIP_DIRECTORIES = new Set(['dist', 'node_modules', 'test', 'tests', 'testdata']);

/** 共享遮罩契约；具名边缘角色（锚定菜单/抽屉、透明取值选择器）保留自己的遮罩。 */
export const BACKDROP_SHARED_SELECTOR = 'dialog.desktop-dialog-surface::backdrop';
export const BACKDROP_EDGE_SELECTORS = ['.modal::backdrop', '.language-picker::backdrop'];

// 即时开关回退只声明动画/过渡，不含外观，因此不构成遮罩分叉。
const INSTANT_OPEN_PROPERTY = /^(?:animation|transition)(?:-|$)/;

const TOAST_MESSAGE = '已退出的 .toast 呈现；请在原控件或所属对象中提供原位反馈';
const NOTICE_HOST_MESSAGE = '已退出的 .notice-host 浮动宿主；请提供原位反馈，不保留隐藏的宿主样式或标记';
const BACKDROP_MESSAGE = `分对话框的遮罩外观覆盖已退出；改用 ${BACKDROP_SHARED_SELECTOR}（边缘角色与即时开关回退除外）`;

function lineAt(source, offset) {
  let line = 1;
  for (let index = 0; index < offset && index < source.length; index += 1) {
    if (source[index] === '\n') line += 1;
  }
  return line;
}

/** 按顶层逗号切分选择器列表，保留 :is()/:where() 等函数内的分组。 */
function splitSelectorList(text) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const char of text) {
    if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth = Math.max(0, depth - 1);
    if (char === ',' && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts.map((part) => part.trim().replace(/\s+/g, ' ')).filter(Boolean);
}

function declarationNames(body) {
  return body
    .split(';')
    .map((declaration) => declaration.trim())
    .filter(Boolean)
    .map((declaration) => declaration.split(':')[0].trim().toLowerCase())
    .filter(Boolean);
}

function stripCssComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
}

// Only flag unambiguous overrides of a shared role in a feature sheet.
// Compound role names, custom hit areas and layout rules remain reviewable.
const sharedState = /(?:^|[\s>+~])(?:(?:button|a)?\.(?:button|btn|ui-button)|(?:input|select|textarea)?\.ui-field|\.field\s+(?:input|select|textarea)|:is\(\s*\.(?:btn|button)\s*,\s*\.(?:button|btn)\s*\))(?:\.(?:primary|secondary|danger|ghost|quiet))?(?::(?:disabled|active|hover|focus-visible)|:not\(:disabled\)|\[aria-(?:disabled|selected|pressed|busy)=["']?true["']?\])*$/;
const appearance = /^(?:background(?:-color)?|color|border-(?:color|radius)|outline(?:-color)?|opacity|box-shadow)$/;
// Derive the protected names from the palette so new roles are covered automatically.
let sharedTokens;
function isSharedToken(name) {
  if (!name.startsWith('--')) return false;
  if (!sharedTokens) {
    const sheet = readFileSync(join(root, 'apps/ui-shared/tokens.css'), 'utf8');
    sharedTokens = new Set(['--button-primary', '--button-primary-hover']);
    for (const match of stripCssComments(sheet).matchAll(/(?:^|[;{])\s*(--[\w-]+)\s*:/g)) {
      sharedTokens.add(match[1]);
    }
  }
  return sharedTokens.has(name);
}

// Keep relative Markdown sizes, layout dimensions, masks and icon geometry independent.
function literalAppearance(body) {
  return body.split(';').some(declaration => {
    const match = /^\s*([\w-]+)\s*:\s*([\s\S]*)$/.exec(declaration);
    if (!match) return false;
    const [, property, value] = match;
    if (/^font(?:-size)?$/i.test(property)) return /(?:^|[\s,(])\d*\.?\d+px\b/i.test(value.split('/')[0]);
    if (!/^(?:color|background(?:-color)?|border(?:-[\w-]+)?|outline(?:-color)?|box-shadow|fill|stroke|--[\w-]+)$/i.test(property)) return false;
    const paint = value.replace(/url\([^)]*\)/gi, '');
    return /#[\da-f]{3,4}\b|#[\da-f]{6}(?:[\da-f]{2})?\b|\b(?:rgb|hsl)a?\(|^(?:white|black)\b/i.test(paint);
  });
}

/** 扫描一段 CSS：已退出的浮动反馈选择器与分对话框遮罩外观覆盖。 */
export function scanStylePatterns(source, options = {}) {
  const file = options.file || '<style>';
  const cleaned = stripCssComments(source);
  const findings = [];
  if (file.startsWith('apps/desktop-webui/')) {
    for (const match of cleaned.matchAll(/@media\b[^{]*?\(\s*max-width\s*:\s*(\d+)px\s*\)/gi)) {
      if (Number(match[1]) <= 960) findings.push({
        file, line: lineAt(cleaned, match.index), text: match[0],
        message: 'Desktop 只维护桌面布局。面板内部请按实际可用空间排版。',
      });
    }
  }
  const rulePattern = /([^{}]+)\{([^{}]*)\}/g;
  for (const match of cleaned.matchAll(rulePattern)) {
    const selectorText = match[1];
    const leading = selectorText.search(/\S/);
    if (leading < 0) continue;
    const line = lineAt(cleaned, match.index + leading);
    const body = match[2];
    const selectors = splitSelectorList(selectorText);
    const names = declarationNames(body);
    const pageStyle = file.startsWith('apps/desktop-webui/public/');
    const desktopStyle = pageStyle || file.startsWith('apps/desktop-webui/src/');
    const roleOverride = desktopStyle && names.some(isSharedToken);
    const literal = desktopStyle && literalAppearance(body);
    const instantOnly = names.length > 0 && names.every((name) => INSTANT_OPEN_PROPERTY.test(name));
    for (const selector of selectors) {
      if (/(?:^|[\s>+~,(])\.toast(?![\w-])/.test(selector)) {
        findings.push({ file, line, text: selector, message: TOAST_MESSAGE });
      }
      if (/\.notice-host(?![\w-])/.test(selector)) {
        findings.push({ file, line, text: selector, message: NOTICE_HOST_MESSAGE });
      }
      // Menu rows may be borderless by design; state rules cannot redefine the frame or type.
      const stateful = /:(?:disabled|active|hover|focus-visible)|\[aria-(?:disabled|selected|pressed|busy)=/.test(selector);
      const overridesRole = sharedState.test(selector) && names.some(name =>
        appearance.test(name) || (stateful && (name === 'font-size' || name === 'border')));
      if (desktopStyle && !file.endsWith('/src/theme.css') &&
          /\.(?:desktop-dialog-(?:surface|backdrop)|pw-alert)(?![\w-])$/.test(selector) &&
          names.some(key => appearance.test(key) || key === 'border')) {
        findings.push({ file, line, text: selector, message: '共享 Alert 和 Dialog 的外观只能由共享层定义' });
      }
      if ((pageStyle && overridesRole) || roleOverride) {
        findings.push({ file, line, text: selector, message: '页面重设了共享控件外观，请使用共享角色或修改对应令牌' });
      } else if (literal) {
        findings.push({ file, line, text: selector, message: '页面字号与颜色请使用 ui-shared/tokens.css 已有角色' });
      }
      if (!selector.includes('::backdrop')) continue;
      if (selector === BACKDROP_SHARED_SELECTOR || BACKDROP_EDGE_SELECTORS.includes(selector)) continue;
      if (instantOnly) continue;
      findings.push({ file, line, text: selector, message: BACKDROP_MESSAGE });
    }
  }
  return findings;
}

function quotedValue(match) {
  return match[2] ?? match[3] ?? match[4] ?? '';
}

/** 扫描 TS/TSX/HTML：已退出的浮动反馈样式类与旧 toast id 标记。 */
export function scanMarkupPatterns(source, options = {}) {
  const file = options.file || '<markup>';
  const findings = [];
  const push = (index, text, message) => findings.push({ file, line: lineAt(source, index), text, message });
  for (const match of source.matchAll(/\bhref\s*=\s*["']\/admin(?:[/?#][^"']*)?["']/g)) {
    findings.push({ file, line: lineAt(source, match.index), text: match[0], message: '旧管理页面地址已退出，请使用当前设置链接' });
  }
  if (file.startsWith('apps/desktop-webui/')) {
    // Restrict application calls only. ActionState.confirm(record, ...) is a domain method.
    const tokens = scanSourceTokens(source);
    for (const [index, token] of tokens.entries()) {
      if (token.kind !== 'word' || tokens[index + 1]?.value !== '(') continue;
      if (token.value === 'showModal' && file !== 'apps/desktop-webui/src/native-dialog.ts') {
        push(token.start, token.value, '模态框统一从 native-dialog.ts 或共享 React Dialog 打开');
      }
      if (!['alert', 'confirm', 'prompt'].includes(token.value)) continue;
      const member = tokens[index - 1]?.value === '.';
      if (member && !['window', 'globalThis', 'self'].includes(tokens[index - 2]?.value)) continue;
      if (!member && tokens[index + 3]?.value === ':') continue;
      push(token.start, token.value, '浏览器通知与确认框已退出，请使用共享 Alert 或 AlertDialog');
    }
    for (const match of source.matchAll(/\brole\s*=\s*["']alert["']|\bsetAttribute\s*\(\s*['"]role['"]\s*,\s*['"]alert['"]/g)) {
      push(match.index, match[0], '提示统一由 alertMarkup 渲染并分配读屏角色');
    }
    for (const match of source.matchAll(/<dialog\b[^>]*>/g)) {
      if (!/\b(?:desktop-dialog-surface|anchored-overlay|language-picker)\b/.test(match[0])) {
        push(match.index, '<dialog>', '模态框使用共享 desktop-dialog-surface，锚定菜单保留自己的布局');
      }
    }
  }
  const attributePattern = /\b(class|className|id)\s*=\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`)/g;
  for (const match of source.matchAll(attributePattern)) {
    const value = quotedValue(match);
    const text = `${match[1]}="${value}"`;
    const classes = match[1] === 'id' ? [] : value.split(/\s+/);
    if (classes.includes('toast') || (match[1] === 'id' && value.trim() === 'toast')) {
      push(match.index, text, TOAST_MESSAGE);
    }
    if (classes.includes('notice-host')) push(match.index, text, NOTICE_HOST_MESSAGE);
    if (file.startsWith('apps/desktop-webui/') && classes.some(name => ['feedback', 'owned-feedback', 'pw-alert', 'field-error'].includes(name))) {
      push(match.index, text, '请使用 alertMarkup 构造提示，避免复制提示结构');
    }
  }
  const classListPattern = /\.classList\.(?:add|toggle|replace)\s*\(([^)]*)\)/g;
  for (const match of source.matchAll(classListPattern)) {
    if (/(['"`])toast\1/.test(match[1])) push(match.index, match[0], TOAST_MESSAGE);
    if (/(['"`])notice-host\1/.test(match[1])) push(match.index, match[0], NOTICE_HOST_MESSAGE);
  }
  return findings;
}

/** 按文件类型分派：样式走 CSS 规则扫描，模板/页面走浮动反馈标记扫描，页面内联样式同样按规则扫描。 */
export function scanRetiredUiPatterns(source, options = {}) {
  const file = options.file || '<source>';
  if (/\.css$/i.test(file)) return scanStylePatterns(source, { file });
  const findings = scanMarkupPatterns(source, { file });
  if (/\.html$/i.test(file)) {
    for (const match of source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
      const offset = lineAt(source, match.index + match[0].indexOf('>') + 1) - 1;
      findings.push(...scanStylePatterns(match[1], { file }).map((finding) => ({ ...finding, line: finding.line + offset })));
    }
  }
  return findings.sort((a, b) => a.line - b.line || a.text.localeCompare(b.text, 'en'));
}

function listPresentationFiles(directory) {
  const files = [];
  const visit = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) {
        if (!PRESENTATION_SKIP_DIRECTORIES.has(entry.name)) visit(path);
        continue;
      }
      if (!PRESENTATION_EXTENSIONS.has(entry.name.slice(entry.name.lastIndexOf('.')))) continue;
      if (/\.(?:test|spec)\.[^.]+$/.test(entry.name)) continue;
      files.push(path);
    }
  };
  visit(directory);
  return files;
}

/** 扫描 Desktop 生产源与共享层中的已退出呈现模式，返回 [{file, line, text, message}]。 */
export function scanPresentationSources(base = root) {
  const findings = [];
  for (const sourceRoot of PRESENTATION_SOURCES) {
    const directory = join(base, sourceRoot);
    if (!existsSync(directory)) continue;
    for (const path of listPresentationFiles(directory)) {
      const file = relative(base, path).split(sep).join('/');
      findings.push(...scanRetiredUiPatterns(readFileSync(path, 'utf8'), { file }));
    }
  }
  return findings;
}

function formatError(error) {
  return `${error.file}:${error.line}: ${error.message}${error.key ? ` [${error.key}]` : ''}${error.text ? ` ${JSON.stringify(error.text)}` : ''}`;
}

/** 完整检查：词条 + 硬编码扫描。 */
export async function validateLanguageResources(base = root) {
  const catalogs = await loadCatalogs(base);
  const errors = [
    ...validateCatalogPair({ ...catalogs, base }),
    ...validateUsedKeysAgainst(catalogs, base),
  ];
  const findings = scanAppSources(base);
  const uiIssues = scanPresentationSources(base);
  return { errors, findings, uiIssues, catalogs };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { errors, findings, uiIssues } = await validateLanguageResources(process.env.PIWORK_UI_LANGUAGE_ROOT || root);
    const problems = [...errors, ...findings, ...uiIssues];
    for (const problem of problems) process.stdout.write(formatError(problem) + '\n');
    if (problems.length) {
      process.stderr.write(`ui-language: ${problems.length} problem(s)\n`);
      process.exitCode = 1;
    } else {
      process.stdout.write('ui-language: ok\n');
    }
  } catch (error) {
    process.stderr.write(`ui-language: ${error.stack || error.message}\n`);
    process.exitCode = 1;
  }
}
