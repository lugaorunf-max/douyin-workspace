import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { Script } from 'node:vm';
import { verifyPristineSources } from './pristine-sources.mjs';

const root = new URL('../', import.meta.url);
const source = (name) => readFile(new URL(`src/${name}`, root), 'utf8');
const legacy = process.argv.includes('--legacy');
const explicitOutput = process.argv.find((arg) => arg.startsWith('--output='))?.slice('--output='.length);
const siteSources = await Promise.all(['sites.js', 'site-adapter.js', 'bilibili.js', 'zhihu.js'].map(source));
const [nativeStyles, adapter, content, main, license] = await Promise.all([
  source('native.css'),
  source('douyin.js'),
  source('workroom-content.js'),
  source('main.js'),
  readFile(new URL('LICENSE', root), 'utf8'),
]);

const vendor = new URL('vendor/', root);
let interfaceSources;
let interfaceNotices;
if (legacy) {
  const [styles, chatStyles, chatShells, view, wecom, feishu] = await Promise.all([
    source('styles.css'), source('chat-themes.css'), source('chat-shells.js'), source('view.js'),
    Promise.all(['wecom.js', 'wecom.css', 'LICENSE-wecom'].map((name) => source(`upstream/${name}`))),
    Promise.all(['feishu.js', 'feishu.css', 'LICENSE-feishu'].map((name) => source(`upstream/${name}`))),
  ]);
  interfaceSources = [
    `const WORKSPACE_CSS = ${JSON.stringify([styles, chatStyles, wecom[1], feishu[1]].join('\n'))};`,
    wecom[0].trim(), feishu[0].trim(), chatShells.trim(), view.trim(),
  ];
  interfaceNotices = [wecom[2], feishu[2]];
} else {
  const { projects } = await verifyPristineSources(vendor, ['linuxdo-wecom-ui']);
  const { repository, commit } = projects['linuxdo-wecom-ui'];
  const wecomDir = new URL('linuxdo-wecom-ui/', vendor);
  const [wecomBuilder, wecomSource, messageCard, wecomLayout, feishuLayout, wecomView, nativeMedia, frameView, wecomLicense] = await Promise.all([
    import('./pristine-wecom.mjs'),
    readFile(new URL('linuxdo-wecom.user.js', wecomDir), 'utf8'),
    source('pristine/message-card.js'),
    source('pristine/wecom-layout.css'),
    source('pristine/feishu-layout.css'),
    source('pristine/wecom.js'),
    source('pristine/native-media.js'),
    source('pristine/view.js'),
    readFile(new URL('LICENSE', wecomDir), 'utf8'),
  ]);
  interfaceSources = [
    await wecomBuilder.preparePristineWecom(wecomSource),
    messageCard,
    `const WE_COM_LAYOUT_CSS = ${JSON.stringify(wecomLayout)};`,
    `const FEISHU_LAYOUT_CSS = ${JSON.stringify(feishuLayout)};`,
    wecomView,
    nativeMedia,
    frameView,
  ];
  interfaceNotices = [
    `Upstream WeCom interface and styles from linuxdo-wecom-ui\n${repository}/blob/${commit}/linuxdo-wecom.user.js`,
    wecomLicense,
  ];
}

const themeLabels = legacy
  ? { wecom: '企微式', feishu: '飞书式', dingtalk: '钉钉式', library: '资料库', native: '抖音原版' }
  : { wecom: '企微式', feishu: '飞书式', native: '抖音原版' };

const metadata = `// ==UserScript==
// @name         抖音内容工作台
// @namespace    douyin-content-workspace
// @version      ${legacy ? '1.2.0' : '2.4.5'}
// @description  ${legacy ? '在企微式会话和抖音原版间切换，保留原生播放和评论。' : '在会话工作台浏览抖音、B 站和知乎，使用原生播放和评论。'}
// @match        https://www.douyin.com/*${legacy ? '' : '\n// @match        https://www.bilibili.com/*\n// @match        https://search.bilibili.com/*\n// @match        https://www.zhihu.com/*\n// @match        https://zhuanlan.zhihu.com/*'}
// @noframes
// @run-at       ${legacy ? 'document-idle' : 'document-start'}
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_addStyle
// @license      MIT
// ==/UserScript==`;

const bundle = [
  metadata,
  '',
  `/*\n${[license.trim(), ...new Set(interfaceNotices.map((entry) => entry.trim()))].join('\n\n')}\n*/`,
  '',
  '(() => {',
  "'use strict';",
  `const USE_PRISTINE_VIEWS = ${!legacy};`,
  `const WORKSPACE_THEME_LABELS = ${JSON.stringify(themeLabels)};`,
  `const NATIVE_CSS = ${JSON.stringify(nativeStyles)};`,
  adapter.trim(),
  content.trim(),
  ...siteSources.map((entry) => entry.trim()),
  ...interfaceSources,
  main.trim(),
  '})();',
  '',
].join('\n');

const output = explicitOutput ? pathToFileURL(resolve(explicitOutput)) : new URL(
  legacy ? 'dist/douyin-workspace-legacy.user.js' : 'dist/douyin-workspace.user.js', root,
);
new Script(bundle, { filename: fileURLToPath(output) });
await mkdir(dirname(fileURLToPath(output)), { recursive: true });
await writeFile(output, bundle);
console.log(fileURLToPath(output));
