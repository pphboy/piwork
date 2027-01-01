// 语言资源检查的负例/正例测试。全部使用 scripts/testdata/ui-language 下的合成夹具。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { extractUsedKeys, isProductText, scanMarkupPatterns, scanPresentationSources, scanRetiredUiPatterns, scanSourceTokens, scanSourceText, scanStylePatterns, validateCatalogPair, validateSourceKeys } from './check-ui-language.mjs';
import { sourceStyleIssues } from './check-source-style.mjs';
import { sharedTerms } from './testdata/ui-language/catalogs/shared.js';
import { catalog as desktopValid } from './testdata/ui-language/catalogs/desktop-valid.js';
import { catalog as settingsValid } from './testdata/ui-language/catalogs/settings-valid.js';
import { catalog as desktopMissingZh } from './testdata/ui-language/catalogs/desktop-missing-zh.js';
import { catalog as desktopExtraZh } from './testdata/ui-language/catalogs/desktop-extra-zh.js';
import { catalog as desktopEmptyValue } from './testdata/ui-language/catalogs/desktop-empty-value.js';
import { catalog as desktopPlaceholderMismatch } from './testdata/ui-language/catalogs/desktop-placeholder-mismatch.js';
import { catalog as desktopSharedTermMismatch } from './testdata/ui-language/catalogs/desktop-shared-term-mismatch.js';
import { catalog as desktopMissingShared } from './testdata/ui-language/catalogs/desktop-missing-shared.js';

const fixtureBase = join(dirname(fileURLToPath(import.meta.url)), 'testdata/ui-language');

function validate(desktop, settingsCatalog = settingsValid, terms = sharedTerms) {
  return validateCatalogPair({ desktop, coreSettings: settingsCatalog, sharedTerms: terms, base: fixtureBase });
}

function source(name) {
  return readFileSync(join(fixtureBase, 'sources', name), 'utf8');
}

test('完整的词条对没有错误', () => {
  assert.deepEqual(validate(desktopValid), []);
});

test('英文有而中文缺失的 key 会被报告', () => {
  const errors = validate(desktopMissingZh);
  assert(errors.some((error) => error.key === 'view.hello' && error.message.includes('缺少 zh-CN')));
});

test('中文多出的 key 会被报告', () => {
  const errors = validate(desktopExtraZh);
  assert(errors.some((error) => error.key === 'view.extra' && error.message.includes('多出')));
});

test('空值会被报告', () => {
  const errors = validate(desktopEmptyValue);
  assert(errors.some((error) => error.key === 'view.empty' && error.message.includes('为空')));
});

test('占位符参数名不同或重复都会被报告', () => {
  const errors = validate(desktopPlaceholderMismatch);
  const parameter = errors.find((error) => error.key === 'view.parameterName');
  const duplicate = errors.find((error) => error.key === 'view.duplicate');
  assert(parameter && parameter.message.includes('占位符不一致'));
  assert(duplicate && duplicate.message.includes('占位符不一致'));
  assert(parameter.message.includes('name'));
  assert(parameter.message.includes('nom'));
});

test('共享术语值不一致会被报告', () => {
  const errors = validate(desktopSharedTermMismatch);
  assert(errors.some((error) => error.key === 'term.core' && error.message.includes('共享术语')));
});

test('缺少共享术语会被报告', () => {
  const errors = validate(desktopMissingShared);
  assert(errors.some((error) => error.key === 'term.work' && error.message.includes('缺少共享术语')));
});

test('新增的普通英文句子会被硬编码检查发现', () => {
  const findings = scanSourceText(source('hardcoded.ts'), { file: 'hardcoded.ts' });
  const texts = findings.map((finding) => finding.text);
  assert(texts.includes('Work not found'));
  assert(texts.includes('Created ${…}'));
  assert(texts.includes('Save file'));
  assert(findings.every((finding) => finding.line > 0 && finding.file === 'hardcoded.ts'));
});

test('界面标签、单词和 HTML 中的硬编码会被发现', () => {
  for (const source of [
    'const label = "Save";', 'const label = "Retry";', 'const saveButton = "Save";',
    'const label = "save changes";', 'const html = "<button>Save</button>";', 'const html = "<span>Save</span>";',
    'const html = `<input placeholder="Search">`;', 'const html = `<button aria-label="Close"></button>`;',
  ]) assert.equal(scanSourceText(source, { file: 'new-ui.ts' }).length, 1, source);
});

test('URL、路径、选择器、协议值、命令和正则不会被误报', () => {
  assert.deepEqual(scanSourceText(source('allowed-technical.ts'), { file: 'allowed-technical.ts' }), []);
});

test('行注释 i18n-exempt 可以豁免同一行的文案', () => {
  assert.deepEqual(scanSourceText(source('exempt-line.ts'), { file: 'exempt-line.ts' }), []);
});

test('文件顶部 i18n-file-exempt 可以豁免整个文件', () => {
  assert.deepEqual(scanSourceText(source('exempt-file.ts'), { file: 'exempt-file.ts' }), []);
});

test('EXEMPT 列表按文件与精确文本匹配，不影响其他文件', () => {
  const text = "const a = 'Generated protocol label';\nconst b = 'Work failed';\n";
  const exempt = [{ file: 'fixture.ts', text: 'Generated protocol label', reason: '合成例外' }];
  const matched = scanSourceText(text, { file: 'fixture.ts', exempt });
  assert.equal(matched.length, 1);
  assert.equal(matched[0].text, 'Work failed');
  const otherFile = scanSourceText(text, { file: 'other.ts', exempt });
  assert.equal(otherFile.length, 2);
});

test('用户内容示例会命中启发式，但可以通过明确例外排除', () => {
  const file = 'user-content.ts';
  const text = source(file);
  const withoutExemption = scanSourceText(text, { file });
  assert(withoutExemption.length >= 2);
  const withExemption = scanSourceText(text, {
    file,
    exempt: [
      { file, text: 'Quarterly planning', reason: '用户内容示例' },
      { file, text: 'Release notes draft.md', reason: '文件名示例' },
    ],
  });
  assert.deepEqual(withExemption, []);
});

test('源码引用的词条 key 必须存在', () => {
  const keys = new Set(['view.title', 'setup.component.docker', 'setup.component.agent']);
  assert.deepEqual(validateSourceKeys("const a = t('view.title');", keys, 'fixture.ts'), []);
  const missing = validateSourceKeys("const a = t('view.missing');", keys, 'fixture.ts');
  assert.equal(missing.length, 1);
  assert.equal(missing[0].key, 'view.missing');
  assert.equal(missing[0].line, 1);
  assert.equal(missing[0].message, '使用的词条 key 不存在');
});

test('动态词条前缀必须有匹配词条', () => {
  const keys = new Set(['setup.component.docker', 'setup.component.agent']);
  const source = "const label = t('setup.component.' + name);";
  assert.deepEqual(validateSourceKeys(source, keys, 'fixture.ts'), []);
  const errors = validateSourceKeys("const label = t('setup.unknown.' + name);", keys, 'fixture.ts');
  assert.equal(errors.length, 1);
  assert.equal(errors[0].message, '动态词条前缀没有匹配的词条');
});

test('LocalizedMessage 的显式组件 key 也被审计', () => {
  const keys = new Set(['d.error.known']);
  const source = "const message = new LocalizedMessage('d.error.nope', { name });";
  const { used } = extractUsedKeys(source);
  assert.deepEqual(used.map((item) => item.key), ['d.error.nope']);
  assert.equal(validateSourceKeys(source, keys, 'fixture.ts').length, 1);
});

test('产品文案判定保留技术值', () => {
  assert.equal(isProductText('Work not found'), true);
  assert.equal(isProductText('This folder is empty.'), true);
  assert.equal(isProductText('in_progress'), false);
  assert.equal(isProductText('application/json'), false);
  assert.equal(isProductText('Work'), false);
});


test('maintenance tokens retain original offsets and lines inside nested template expressions', () => {
  const source = ['const view = `first', '${({ value: `nested ${import("./edge.js")}`, pattern: /[{}]/ }).value}', 'last`;', 'const after = true;'].join('\n');
  const tokens = scanSourceTokens(source);
  for (const token of tokens) {
    assert.equal(token.line, source.slice(0, token.start).split('\n').length);
    assert(token.end > token.start);
  }
  assert.equal(tokens.find(token => token.value === './edge.js')?.line, 2);
  assert.equal(tokens.find(token => token.value === 'after')?.line, 4);
});


test('shared maintenance tokens check interpolation statements without treating template data as code', () => {
  assert.deepEqual(sourceStyleIssues('const text = `read(); write();`;\n', 'feature.ts'), []);
  assert(sourceStyleIssues('const text = `${(() => { read(); write(); })()}`;\n', 'feature.ts').some(issue => issue.rule === 'one-statement-per-line'));
});

test('退出的 .toast 样式规则会报出文件、行号与选择器', () => {
  const css = [
    '/* .toast { background: #000; } 注释里的旧规则不算 */',
    '.notice { color: var(--ink); }',
    '.toast {',
    '  position: fixed;',
    '}',
    '@media (prefers-color-scheme: dark) {',
    '  .toast.visible { opacity: 1; }',
    '}',
  ].join('\n');
  const findings = scanStylePatterns(css, { file: 'fixture.css' });
  assert.deepEqual(findings.map((finding) => [finding.file, finding.line, finding.text]), [
    ['fixture.css', 3, '.toast'],
    ['fixture.css', 7, '.toast.visible'],
  ]);
  assert(findings.every((finding) => finding.message.includes('.toast')));
});

test('toast 标记会报出位置，notice 与 toast 前缀类名不误报', () => {
  const markup = [
    '<div class="toast visible"></div>',
    '<div id="toast" role="status"></div>',
    '<div class="notice toast-like"></div>',
    '<div class="notice" id="notice"></div>',
    'toast(new LocalizedMessage("save.saved"));',
    'el.classList.add("toast");',
  ].join('\n');
  const findings = scanMarkupPatterns(markup, { file: 'fixture.ts' });
  assert.deepEqual(findings.map((finding) => finding.line), [1, 2, 6]);
  assert(findings.every((finding) => finding.file === 'fixture.ts' && finding.message.includes('.toast')));
});

test('旧浮动宿主即使隐藏也会被拦，Work Alert 与原位反馈保持通行', () => {
  const html = [
    '<style>',
    '.notice-host[hidden] { display: none; }',
    '#app.notice-host { visibility: hidden; }',
    '.work-notice, .service-log-notice, .notice-host-layout { color: var(--ink); }',
    '</style>',
    '<div class="notice-host" hidden></div>',
    '<div class="work-notice work-read-alert" role="alert"></div>',
    '<div class="service-log-notice notice-host-layout" role="status"></div>',
  ].join('\n');
  const findings = scanRetiredUiPatterns(html, { file: 'fixture.html' });
  assert.deepEqual(findings.map(({ line, text }) => [line, text]), [
    [2, '.notice-host[hidden]'],
    [3, '#app.notice-host'],
    [6, 'class="notice-host"'],
  ]);
  assert(findings.every(({ message }) => message.includes('原位反馈')));
});

test('旧浮动宿主的 DOM className 和 classList 钩子会被拦', () => {
  const source = [
    "element.className = 'notice-host';",
    'element.classList.toggle("notice-host", open);',
    'element.classList.add("work-notice", "service-log-notice");',
  ].join('\n');
  const findings = scanRetiredUiPatterns(source, { file: 'fixture.ts' });
  assert.deepEqual(findings.map(({ line }) => line), [1, 2]);
});

test('分对话框的遮罩外观覆盖会报出位置', () => {
  const css = [
    '.work-read-alert::backdrop { background: #182b4555; }',
    '#core-settings-dialog::backdrop {',
    '  background: #233e5955;',
    '}',
    '.setup-dialog::backdrop { background: #1b263455; }',
    'body[data-core-setup] dialog::backdrop { background: #000; }',
    ':is(.settings-child-dialog, .setup-dialog)::backdrop { background: red; }',
  ].join('\n');
  const findings = scanStylePatterns(css, { file: 'style.css' });
  assert.deepEqual(findings.map((finding) => [finding.line, finding.text]), [
    [1, '.work-read-alert::backdrop'],
    [2, '#core-settings-dialog::backdrop'],
    [5, '.setup-dialog::backdrop'],
    [6, 'body[data-core-setup] dialog::backdrop'],
    [7, ':is(.settings-child-dialog, .setup-dialog)::backdrop'],
  ]);
  assert(findings.every((finding) => finding.message.includes('dialog.desktop-dialog-surface::backdrop')));
});

test('共享遮罩、即时开关回退和具名边缘角色保持通行', () => {
  const css = [
    'dialog.desktop-dialog-surface::backdrop { background: var(--dialog-backdrop); backdrop-filter: none; }',
    'dialog, dialog::backdrop, [data-piwork-modal-overlay] { animation: none; transition: none; }',
    'dialog::backdrop { animation: none; }',
    '.modal::backdrop { background: #182b4555; backdrop-filter: none; }',
    '.language-picker::backdrop { background: transparent; }',
    '.desktop-dialog-backdrop { background: var(--dialog-backdrop); }',
  ].join('\n');
  assert.deepEqual(scanStylePatterns(css, { file: 'theme.css' }), []);
});

test('页面内联样式中的退出规则按页面行号报告', () => {
  const html = [
    '<!doctype html>',
    '<html><head><style>',
    'body { margin: 0; }',
    '.toast { position: fixed; }',
    '</style></head>',
    '<body><div class="toast"></div></body></html>',
  ].join('\n');
  const findings = scanRetiredUiPatterns(html, { file: 'index.html' });
  assert.deepEqual(findings.map((finding) => [finding.line, finding.text]), [
    [4, '.toast'],
    [6, 'class="toast"'],
  ]);
});

test('Desktop 生产源、共享层与启动回退没有已退出的呈现模式', () => {
  assert.deepEqual(scanPresentationSources(), []);
});

test('业务页不能覆盖基础按钮状态，保留布局和专属热区', () => {
  const file = 'apps/desktop-webui/public/core-settings.css';
  const css = [
    '.actions .button { min-width: 44px; padding-inline: 12px; }',
    ':is(.btn, .button):disabled { background: var(--surface-subtle); }',
    '.tasks .button.primary:hover { border-color: red; }',
    '.settings { --control-disabled: grey; }',
    '.tasks .button[aria-pressed="true"] { color: red; }',
    '.settings .action-button { display: grid; }',
    '.settings .btn:disabled { border: 1px solid red; }',
    '.settings .field input:disabled { color: red; }',
    '.tasks .button:hover:not(:disabled) { background-color: red; }',
    '.settings .btn[aria-disabled="true"] { font-size: 18px; }',
    '.settings .field input { width: 100%; }',
    '.menu-list .button { border: 0; }',
  ].join('\n');
  assert.deepEqual(scanStylePatterns(css, { file }).map(f => f.line), [2, 3, 4, 5, 7, 8, 9, 10]);
  assert.deepEqual(scanStylePatterns(css, { file: 'apps/ui-shared/form-controls.css' }), []);
  const links = '<a href="/admin/skills"></a><a href="/#/core/skills"></a><a href="/_desktop/api/core/admin/skills"></a>';
  assert.deepEqual(scanMarkupPatterns(links).map(f => f.text), ['href="/admin/skills"']);
});

test('Desktop 页面继承共享字阶、颜色、反馈与边距，布局和 Markdown 比例仍由页面决定', () => {
  const css = [
    '.header { --workspace-inset: 23px; }',
    '.warning { --feedback-padding: 1px; }',
    '.label { font-size: 9px; }',
    '.title { font: 600 17px/1.5 sans-serif; }',
    '.hint { color: #778899; }',
    '.menu { box-shadow: 0 2px 4px rgb(0 0 0 / 10%); }',
    '.code { font: var(--text-body)/23px var(--mono); }',
    '.chat-markdown h3 { font-size: 1.1em; }',
    '.dialog { padding: var(--dialog-inset); color: var(--ink); }',
    '.icon { background: url("/icons.svg#abc"); width: 16px; }',
    '/* .unused { color: #fff; } */',
  ].join('\n');
  for (const file of ['apps/desktop-webui/public/style.css', 'apps/desktop-webui/src/command-palette.css']) {
    assert.deepEqual(scanStylePatterns(css, { file }).map(f => f.line), [1, 2, 3, 4, 5, 6]);
  }
  assert.deepEqual(scanStylePatterns(css, { file: 'apps/ui-shared/tokens.css' }), []);
});

test('Desktop 移除窄屏分支，保留桌面尺寸、主题与面板查询', () => {
  const css = [
    '@media(max-width:760px) { .sheet { inset: 0; } }',
    '@media (max-width: 960px) { .app { display: none; } }',
    '@media (max-width: 1160px) { .page { gap: 8px; } }',
    '@media (prefers-reduced-motion: reduce) { .page { animation: none; } }',
    '@container (max-width: 550px) { .sidebar { flex-wrap: wrap; } }',
  ].join('\n');
  assert.deepEqual(scanStylePatterns(css, { file: 'apps/desktop-webui/public/style.css' }).map(f => f.line), [1, 2]);
  assert.deepEqual(scanStylePatterns(css, { file: 'apps/ui-shared/controls.css' }), []);
});

test('Desktop 提示、模态层和危险确认必须通过共享入口', () => {
  const file = 'apps/desktop-webui/src/feature.ts';
  for (const value of [
    "window.confirm('delete')", 'alert(message)', 'globalThis.prompt(label)', 'node.showModal()',
    '<section role="alert">', "<div class='owned-feedback warning'>", '<dialog class="custom">',
    'node.setAttribute("role", "alert")', '<div className="pw-alert">',
  ]) assert.equal(scanMarkupPatterns(value, { file }).length, 1, value);
  for (const value of [
    'actions.confirm(record, message)', 'alertMarkup(tone, message)', 'presentDialog(node)',
    '<dialog class="desktop-dialog-surface" role="alertdialog">', '<dialog class="anchored-overlay">',
    'const text = "confirm(message)"; // alert(message)',
  ]) assert.deepEqual(scanMarkupPatterns(value, { file }), [], value);
  assert.deepEqual(scanMarkupPatterns('node.showModal()', { file: 'apps/desktop-webui/src/native-dialog.ts' }), []);
});

test('设计面板的变量只允许共享表定义', () => {
  const file = 'apps/desktop-webui/src/feature.css';
  for (const key of ['dialog-radius', 'dialog-inset', 'alert-padding', 'editor-size', 'page-inset', 'weight-heading']) {
    assert.equal(scanStylePatterns('.local { --' + key + ': 17px; }', { file }).length, 1, key);
    assert.deepEqual(scanStylePatterns('.local { padding: var(--' + key + '); }', { file }), []);
  }
});

test('面板标准档和共享组件的外观一致', () => {
  const css = readFileSync(new URL('../apps/ui-shared/tokens.css', import.meta.url), 'utf8');
  const normal = css.split('@media')[0];
  const preset = {
    'text-body': '14px', 'text-title': '18px', 'text-small': '13px', 'weight-heading': '600',
    'page-inset': '36px', 'space-3': '12px', 'control-height': '34px', 'control-radius': '7px',
    'dialog-width': '460px', 'dialog-radius': '14px', 'dialog-inset': '24px',
    'dialog-scrim': '34%', 'dialog-shadow-strength': '14%',
    'alert-padding': '14px', 'alert-radius': '9px', 'alert-fill': '7%', 'alert-border': '19%',
    'editor-size': '13px', 'editor-line': '24px',
  };
  for (const [key, value] of Object.entries(preset)) {
    assert.equal(normal.split('--' + key + ':')[1]?.split(';')[0].trim(), value, key);
  }
  const file = 'apps/desktop-webui/public/feature.css';
  for (const role of ['desktop-dialog-surface', 'desktop-dialog-backdrop', 'pw-alert']) {
    assert.equal(scanStylePatterns('.local .' + role + ' { border-radius: 18px; }', { file }).length, 1);
    assert.deepEqual(scanStylePatterns('.local .' + role + ' { margin: var(--space-2); }', { file }), []);
  }
});
