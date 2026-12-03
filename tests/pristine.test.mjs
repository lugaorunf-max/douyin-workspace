import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { access, mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

const require = createRequire(import.meta.url);
const bundledPlaywright = '/Applications/ChatGPT.app/Contents/Resources/cua_node/lib/node_modules/playwright';
const project = new URL('../', import.meta.url);
const douyin = 'https://www.douyin.com';
const firstVideo = '7420000000000000001';
const firstPhoto = '7420000000000000003';
const commentParent = '8300000000000000001';
const commentChild = '8300000000000000002';
const commentSibling = '8300000000000000003';
const otherComment = '8300000000000000004';
const wecomSource = 'vendor/linuxdo-wecom-ui/linuxdo-wecom.user.js';
const sourceFile = (path) => readFile(new URL(path, project));

// Independently captured with git ls-tree from the pinned upstream commit.
const pristineBlobs = {
  [wecomSource]: 'c9830673e68470355ea471cf1ff70d89c617a627',
  'vendor/linuxdo-wecom-ui/LICENSE': 'aaa5bb218cfc857c3341b5ad7fca47012e0c02bd',
};

function fileDigest(content) {
  return createHash('sha256').update(content).digest('hex');
}

function gitBlob(contents) {
  return createHash('sha1').update(`blob ${contents.length}\0`).update(contents).digest('hex');
}

function rawTemplate(source, name) {
  const declaration = source.match(new RegExp(`const ${name} = (?:String\\.raw)?\``));
  assert.ok(declaration, `Missing pristine source template ${name}`);
  const value = declaration.index + declaration[0].length;
  let end = source.indexOf('`', value);
  while (source[end - 1] === '\\') end = source.indexOf('`', end + 1);
  assert.ok(end > value);
  return source.slice(value, end);
}

function replaceTokens(value, expression, tokens) {
  return value.replace(expression, (_match, name) => {
    assert.ok(Object.hasOwn(tokens, name), `Unexpected upstream style token ${name}`);
    return tokens[name];
  });
}

async function expectedWecomStyle() {
  const source = (await sourceFile(wecomSource)).toString('utf8');
  const tokens = {
    ROOT_CLASS: 'wecom-im-theme', LOCK_CLASS: 'wecom-locked', RAIL_WIDTH: '162', NAV2_WIDTH: '240',
    STRIP_WIDTH: '0', LIST_WIDTH: '304', MEMBER_WIDTH: '192', TITLEBAR_HEIGHT: '0',
    WATERMARK_TILE_WIDTH: '300', WATERMARK_TILE_HEIGHT: '160',
  };
  return ['RAW_CSS', 'WECOM_REFINEMENTS', 'WECOM_LATEST_REFINEMENTS', 'WECOM_DARK_REFINEMENTS']
    .map((name) => replaceTokens(rawTemplate(source, name), /\$\{([A-Z0-9_]+)\}/g, tokens)).join('\n');
}

let browser;
let fixture;
let userscript;

before(async () => {
  let playwright;
  const modulePath = process.env.PLAYWRIGHT_MODULE;
  if (modulePath) playwright = require(modulePath);
  else {
    try { playwright = require('playwright'); }
    catch (error) {
      if (error.code !== 'MODULE_NOT_FOUND' || process.platform !== 'darwin') throw error;
      playwright = require(bundledPlaywright);
    }
  }

  [fixture, userscript] = await Promise.all([
    sourceFile('tests/douyin-fixture.html').then((bytes) => bytes.toString('utf8')),
    process.env.WORKSPACE_PRISTINE_BUNDLE
      ? readFile(process.env.WORKSPACE_PRISTINE_BUNDLE, 'utf8')
      : sourceFile('dist/douyin-workspace.user.js').then((bytes) => bytes.toString('utf8')),
  ]);
  const executablePath = process.env.CHROMIUM_EXECUTABLE;
  const installedChrome = !executablePath && process.platform === 'darwin' &&
    await access('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome').then(() => true, () => false);
  browser = await playwright.chromium.launch({ headless: true, executablePath, channel: installedChrome ? 'chrome' : undefined });
});

after(async () => browser?.close());

async function openFixture(t, path = '/jingxuan', viewport = { width: 1420, height: 900 }) {
  const context = await browser.newContext({ viewport, colorScheme: 'light', timezoneId: 'Asia/Shanghai' });
  t.after(() => context.close());
  const unexpectedRequests = [];
  await context.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === douyin && request.resourceType() === 'document') {
      return route.fulfill({
        contentType: 'text/html; charset=utf-8', body: fixture,
        headers: { 'Content-Security-Policy': "script-src 'self' 'unsafe-inline'" },
      });
    }
    if (url.origin === douyin && /^\/fixture-cover\/\d+\.svg$/.test(url.pathname)) {
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="175" height="100"><rect width="175" height="100" fill="#597386"/><circle cx="128" cy="27" r="14" fill="#f2d698"/><path d="M0 96 49 48l54 48 35-26 37 26v4H0z" fill="#a1bbaf"/></svg>',
      });
    }
    if (['fetch', 'xhr'].includes(request.resourceType()) || (url.origin !== douyin && request.resourceType() === 'document')) {
      unexpectedRequests.push(`${request.resourceType()} ${url.origin}${url.pathname}`);
    }
    return route.abort();
  });
  await context.addInitScript({ content: `
    if (window.top === window && location.origin === '${douyin}') {
      window.fixtureMenu = new Map();
      window.GM_getValue = (key, fallback) => {
        const value = localStorage.getItem('fixture-gm-' + key);
        return value === null ? fallback : JSON.parse(value);
      };
      window.GM_setValue = (key, value) => localStorage.setItem('fixture-gm-' + key, JSON.stringify(value));
      window.GM_registerMenuCommand = (label, action) => window.fixtureMenu.set(label, action);
      window.GM_addStyle = (css) => {
        const style = document.createElement('style');
        style.textContent = css;
        (document.head || document.documentElement).append(style);
        return style;
      };
    }
    ${userscript}` });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    const text = message.text();
    if (message.type() === 'error' && (/^\[(?:摸鱼伪装|抖音内容工作台)\]/.test(text) || /unsafe-eval/.test(text))) errors.push(text);
  });
  t.after(() => {
    assert.deepEqual(errors, [], 'The original sources render without JavaScript or CSP errors');
    assert.deepEqual(unexpectedRequests, [], 'The original UI does not invoke other sites');
  });
  page.setDefaultTimeout(6500);
  await page.goto(`${douyin}${path}`, { waitUntil: 'domcontentloaded' });
  return page;
}

const iframe = (theme) => `#douyin-workspace iframe[data-dw-source-view="${theme}"]`;
const sourceView = (page, theme) => page.frameLocator(iframe(theme));
const nativePlayer = (page) => page.locator('[data-dw-native-player] video');
const inlinePlayer = (view) => view.frameLocator('iframe[data-dw-inline-douyin]');
const snapshot = (page) => page.evaluate(() => window.fixture.snapshot());
const wecomVideoPane = '.wecom-chat-panel > .wecom-chat-body[data-douyin-detail]';
const wecomVideoDock = `${wecomVideoPane} [data-douyin-media]`;
const videoCard = (view, id) => view.locator(`[data-douyin-action="open-video"][data-item-id="${id}"]`);
const middleItem = (view, id) => view.locator(`.wecom-conv[data-douyin-mid-item="${id}"]`);
const railEntry = (view, key) => view.locator(`[data-rail-key="${key}"]`);

async function openWecomChannels(view) {
  await railEntry(view, 'channels').click();
  await view.locator('.wecom-conv-name').filter({ hasText: /^音乐$/ }).waitFor();
}

async function expectView(page, theme) {
  await page.locator(iframe(theme)).waitFor({ state: 'visible' });
  const view = sourceView(page, theme);
  await view.locator('.wecom-chat-panel').waitFor();
  return view;
}

async function changeView(page, label) {
  assert.equal(await page.evaluate((name) => {
    const action = window.fixtureMenu.get(`切换到${name}`);
    if (!action) return false;
    action();
    return true;
  }, label), true);
}

async function screenshot(page, filename) {
  const directory = process.env.WORKSPACE_PRISTINE_SCREENSHOT_DIR;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: join(directory, filename) });
}

async function expectVideoMessage(view, bubbleSelector) {
  const card = videoCard(view, firstVideo);
  const title = card.locator('[data-douyin-card-title]');
  const cover = card.locator('[data-douyin-card-cover]');
  await title.waitFor({ state: 'visible' });
  assert.equal(await title.textContent(), '社区图书馆的周末');
  await cover.locator('img').waitFor({ state: 'visible' });
  await cover.locator('svg').waitFor({ state: 'visible' });
  const appearance = await card.evaluate((button, selector) => {
    const bubble = button.closest(selector);
    const text = button.querySelector('[data-douyin-card-title]');
    const thumbnail = button.querySelector('[data-douyin-card-cover]');
    const play = thumbnail.querySelector('svg').getBoundingClientRect();
    const box = thumbnail.getBoundingClientRect();
    return {
      isButton: button instanceof HTMLButtonElement,
      hasLink: Boolean(text.closest('a')),
      hasDecoration: [button, text].some((node) => getComputedStyle(node).textDecorationLine !== 'none'),
      usesBubbleColor: getComputedStyle(text).color === getComputedStyle(bubble).color,
      bubbleColor: getComputedStyle(bubble).backgroundColor,
      thumbnailWidth: box.width,
      thumbnailHeight: box.height,
      thumbnailRadius: parseFloat(getComputedStyle(thumbnail).borderTopLeftRadius),
      thumbnailBelowTitle: box.top > text.getBoundingClientRect().bottom,
      playCenterOffset: [play.x + play.width / 2 - box.x - box.width / 2, play.y + play.height / 2 - box.y - box.height / 2],
    };
  }, bubbleSelector);
  assert.equal(appearance.isButton, true);
  assert.equal(appearance.hasLink, false);
  assert.equal(appearance.hasDecoration, false);
  assert.equal(appearance.usesBubbleColor, true);
  const shade = appearance.bubbleColor.match(/^rgb\((\d+), (\d+), (\d+)\)$/)?.slice(1).map(Number);
  assert.ok(shade && Math.min(...shade) >= 200 && Math.max(...shade) - Math.min(...shade) <= 18, appearance.bubbleColor);
  assert.ok(appearance.thumbnailWidth >= 100 && appearance.thumbnailWidth <= 180);
  assert.ok(appearance.thumbnailHeight >= 48 && appearance.thumbnailHeight <= 100);
  assert.ok(appearance.thumbnailRadius > 0);
  assert.equal(appearance.thumbnailBelowTitle, true);
  assert.ok(appearance.playCenterOffset.every((offset) => Math.abs(offset) < 2));
}

test('vendors the WeCom CSS and UI source byte-for-byte at the recorded commit', async () => {
  const lock = JSON.parse((await sourceFile('vendor/pristine-lock.json')).toString('utf8'));
  assert.equal(lock.algorithm, 'sha256');
  const upstream = lock.projects['linuxdo-wecom-ui'];
  assert.equal(upstream.commit, '0ba07ea10f142724de2411d0fefec6c4e59c46c9');
  const locked = await Promise.all(Object.entries(upstream.files).map(async ([path, digest]) => {
    const absolute = `vendor/linuxdo-wecom-ui/${path}`;
    assert.equal(fileDigest(await sourceFile(absolute)), digest, absolute);
    return absolute;
  }));
  await Promise.all(Object.entries(pristineBlobs).map(async ([path, blob]) => {
    assert.ok(locked.includes(path), `${path} is protected by the build lock`);
    assert.equal(gitBlob(await sourceFile(path)), blob, path);
  }));
  const header = userscript.split('// ==/UserScript==')[0];
  assert.deepEqual([...header.matchAll(/^\/\/\s*@match\s+(\S+)$/gm)].map((item) => item[1]), [
    `${douyin}/*`, 'https://www.bilibili.com/*', 'https://search.bilibili.com/*',
    'https://www.zhihu.com/*', 'https://zhuanlan.zhihu.com/*',
  ]);
  assert.doesNotMatch(header, /^\/\/\s*@(require|connect)\b/m);
  assert.doesNotMatch(userscript, /\bnew\s+Function\s*\(|\beval\s*\(/);
  assert.match(userscript, /Copyright \(c\) 2026 Richy/);
  assert.doesNotMatch(userscript, /createPristineFeishu|function createWorkspaceView|Copyright \(c\) 2026 czm15053/);
});

test('WeCom loads the original upstream styles and its layout refinement', async (t) => {
  const page = await openFixture(t);
  const wecom = await expectView(page, 'wecom');
  const wecomCss = await wecom.locator('style#linuxdo-wecom-theme').textContent();
  assert.equal(fileDigest(wecomCss), fileDigest(await expectedWecomStyle()));
  assert.deepEqual(await wecom.locator('style, link[rel="stylesheet"]').evaluateAll((styles) => styles.map((style) => style.id)), ['linuxdo-wecom-theme', 'douyin-wecom-layout']);
  await wecom.locator('.wecom-rail').waitFor();
  await middleItem(wecom, firstVideo).waitFor();
  await expectVideoMessage(wecom, '.wecom-msg-bubble');
  await screenshot(page, 'wecom.png');


});

test('the release offers WeCom, Feishu and Original and restores appearance preferences', async (t) => {
  const page = await openFixture(t);
  await expectView(page, 'wecom');
  const switching = await page.evaluate(() => [...window.fixtureMenu.keys()].filter((label) => label.startsWith('切换到')));
  assert.deepEqual(switching, ['切换到企微式', '切换到飞书式', '切换到抖音原版']);
  const settings = 'fixture-gm-douyin-content-workspace.v1.';
  await page.evaluate((prefix) => {
    localStorage.setItem(`${prefix}theme`, JSON.stringify('feishu'));
    localStorage.setItem(`${prefix}officeTheme`, JSON.stringify('library'));
  }, settings);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const feishu = await expectView(page, 'feishu');
  assert.equal(await page.evaluate((prefix) => JSON.parse(localStorage.getItem(`${prefix}theme`)), settings), 'feishu');
  await feishu.locator('body').press('Alt+Shift+Digit1');
  const wecom = await expectView(page, 'wecom');
  await wecom.locator('body').press('Alt+Shift+Digit2');
  await expectView(page, 'feishu');
  assert.equal(await page.locator('iframe[data-dw-source-view]').count(), 1);
  await page.evaluate((prefix) => {
    localStorage.setItem(`${prefix}theme`, JSON.stringify('native'));
    localStorage.setItem(`${prefix}officeTheme`, JSON.stringify('dingtalk'));
  }, settings);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('#douyin-workspace-resume').waitFor();
  assert.equal(await page.evaluate((prefix) => JSON.parse(localStorage.getItem(`${prefix}officeTheme`)), settings), 'wecom');
  await page.locator('#douyin-workspace-resume').click();
  await expectView(page, 'wecom');
});

test('Feishu presents a distinct three-pane layout and keeps playback and reply drafts during theme switches', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=inner-expansion&native-player=compact', { width: 1350, height: 760 });
  let view = await expectView(page, 'wecom');
  assert.equal(await view.locator('.dw-feishu-rail-assistant').isVisible(), false);
  await view.getByRole('button', { name: '切换到飞书式' }).click();
  view = await expectView(page, 'feishu');
  await view.locator('.wecom-rail .wecom-list-search input').waitFor();
  await view.getByRole('heading', { name: '消息' }).waitFor();
  const rail = await view.locator('.wecom-rail').boundingBox();
  const list = await view.locator('.wecom-list-panel').boundingBox();
  const panel = await view.locator('.wecom-chat-panel').boundingBox();
  assert.ok(rail.width > 135 && list.width > 435);
  assert.ok(rail.x + rail.width < list.x && list.x + list.width < panel.x);
  for (const selector of ['.dw-feishu-rail-assistant', '.dw-feishu-pin']) {
    const badge = view.locator(selector);
    await badge.getByText('豆包工作', { exact: true }).waitFor();
    const avatar = badge.locator('svg.dw-feishu-assistant-avatar');
    assert.equal(await avatar.getAttribute('viewBox'), '0 0 24 24');
    assert.equal(await avatar.isVisible(), true);
  }
  await page.setViewportSize({ width: 1127, height: 663 });
  const referenceRail = await view.locator('.wecom-rail').boundingBox();
  const referenceList = await view.locator('.wecom-list-panel').boundingBox();
  const referenceChat = await view.locator('.wecom-chat-panel').boundingBox();
  assert.ok(referenceRail.width >= 135 && referenceRail.width <= 150);
  assert.ok(referenceList.width >= 395 && referenceList.width <= 414);
  assert.ok(referenceChat.x >= 548 && referenceChat.x <= 566);
  const sidebar = await view.locator('.wecom-rail').evaluate((element) => {
    const bounds = (node) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { x, y, width, height };
    };
    return {
      avatar: bounds(element.querySelector('.wecom-rail-avatar')),
      search: bounds(element.querySelector('.wecom-list-search form')),
      rows: [...element.querySelector('.wecom-rail-items').children].map((row) => ({ ...bounds(row), text: row.querySelector('span')?.textContent })),
      footer: [...element.querySelector('.wecom-rail-bottom').children].map(bounds),
    };
  });
  assert.ok(Math.abs(sidebar.avatar.y - 42) <= 2 && sidebar.avatar.width === 27, JSON.stringify(sidebar.avatar));
  assert.ok(Math.abs(sidebar.search.y - 81) <= 2 && Math.abs(sidebar.search.width - 131) <= 2 && sidebar.search.height === 29, JSON.stringify(sidebar.search));
  assert.deepEqual(sidebar.rows.map(({ text }) => text), ['消息', '豆包工作', '云文档', '多维表格', '视频会议', '通讯录', '更多']);
  assert.ok(Math.abs(sidebar.rows[0].y - 121) <= 2 && sidebar.rows.every(({ y, height }, index) =>
    height === 29 && Math.abs(y - sidebar.rows[0].y - index * 32.5) <= 0.5), JSON.stringify(sidebar.rows));
  assert.equal(sidebar.footer.length, 4);
  assert.ok(sidebar.footer.every(({ width, height, y }) => width === 24 && height === 24 && Math.abs(y - 627) <= 2), JSON.stringify(sidebar.footer));
  const selection = await railEntry(view, 'chat').evaluate((button) => {
    const style = getComputedStyle(button);
    return [style.backgroundColor, style.color, style.boxShadow,
      ...[...button.querySelectorAll('svg path')].map((path) => getComputedStyle(path).fill)];
  });
  assert.deepEqual(selection, ['rgb(249, 250, 252)', 'rgb(26, 26, 26)', 'none', 'rgb(51, 109, 244)', 'rgb(51, 214, 193)']);
  for (const glyph of ['cloudDocs', 'table', 'camera', 'contacts']) {
    const icon = view.locator(`.wecom-rail-items [data-glyph="${glyph}"] svg path`).first();
    assert.deepEqual(await icon.evaluate((path) => [getComputedStyle(path).fill, getComputedStyle(path).stroke]), ['rgb(135, 141, 149)', 'none']);
  }
  await view.locator('.wecom-rail-head [data-rail-key="channels"]').click();
  await view.getByRole('heading', { name: '频道' }).waitFor();
  await railEntry(view, 'chat').click();
  await view.getByRole('heading', { name: '消息' }).waitFor();
  await view.locator('body').press('Control+k');
  assert.equal(await view.locator('.wecom-rail .wecom-list-search input').evaluate((element) => element === element.ownerDocument.activeElement), true);
  await view.locator('.wecom-rail .wecom-list-search input').evaluate((element) => element.blur());
  await screenshot(page, 'feishu-conversations.png');
  await railEntry(view, 'history').click();
  await view.locator('.wecom-chat-title').getByText('浏览记录', { exact: true }).waitFor();
  await railEntry(view, 'chat').click();
  await videoCard(view, firstVideo).waitFor();
  await page.setViewportSize({ width: 1350, height: 760 });

  await videoCard(view, firstVideo).click();
  const player = inlinePlayer(view);
  await player.locator('video').waitFor();
  const parent = view.locator(`[data-comment-id="${commentParent}"]`);
  await parent.locator('[data-douyin-action="expand-replies"]').click();
  const child = view.locator(`[data-comment-id="${commentChild}"]`);
  await child.hover();
  await child.locator('[data-action="reply"]').click();
  await view.getByRole('textbox', { name: '消息' }).fill('来自飞书式会话的回复');
  await player.locator('video').evaluate((video) => { video.dataset.fixtureKeepsPlayer = 'yes'; });
  await screenshot(page, 'feishu-video-replies.png');

  await view.getByRole('button', { name: '切换到企微式' }).click();
  const wecom = await expectView(page, 'wecom');
  assert.equal(await wecom.locator('.dw-feishu-rail-assistant').isVisible(), false);
  assert.equal(await wecom.getByRole('textbox', { name: '消息' }).inputValue(), '来自飞书式会话的回复');
  assert.equal(await inlinePlayer(wecom).locator('video').getAttribute('data-fixture-keeps-player'), 'yes');
  await wecom.getByRole('button', { name: '切换到飞书式' }).click();
  view = await expectView(page, 'feishu');
  await view.getByRole('button', { name: '发送', exact: true }).click();
  await page.waitForFunction(() => window.fixture.snapshot().submissions.length === 1);
  assert.deepEqual((await snapshot(page)).submissions, [{
    videoId: firstVideo, text: '来自飞书式会话的回复', replyTo: commentChild,
  }]);
  await railEntry(view, 'contrast').click();
  await view.locator('html.dw-feishu.wecom-dark').waitFor();
  assert.equal(await middleItem(view, firstVideo).evaluate((row) => getComputedStyle(row).backgroundColor), 'rgb(40, 83, 76)');
  await screenshot(page, 'feishu-dark.png');
  await page.setViewportSize({ width: 850, height: 650 });
  await view.locator('.wecom-list-panel .wecom-list-search input').waitFor({ state: 'attached' });
  await view.locator('.wecom-chat-panel').waitFor();
  await railEntry(view, 'native').click();
  await page.locator('#douyin-workspace-resume').click();
  await expectView(page, 'feishu');
});

test('Feishu keeps the chat visible during a full Douyin group navigation and slow feed hydration', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=full-group-navigation', { width: 1127, height: 642 });
  await page.clock.install();
  await changeView(page, '飞书式');
  const view = await expectView(page, 'feishu');
  const curated = view.locator('.wecom-conv[data-douyin-group="curated"]');
  const recommended = view.locator('.wecom-conv[data-douyin-group="recommend"]');
  const headingAvatar = view.locator('.wecom-chat-avatar.dw-feishu-group-avatar');
  await curated.locator('.dw-feishu-group-avatar svg').waitFor();
  await curated.click();
  await headingAvatar.locator('svg').waitFor();
  assert.equal((await curated.locator('svg').boundingBox()).width, 22);
  assert.equal(await headingAvatar.locator('svg').innerHTML(), await curated.locator('svg').innerHTML());
  await recommended.click();
  await page.waitForURL((url) => url.searchParams.has('recommend'));
  await view.locator('.wecom-chat-title').getByText('推荐群', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.fixture.startupOpacity), '0');
  await view.getByText('正在加载会话…', { exact: true }).waitFor();

  await page.clock.fastForward(7300);
  await view.getByText('暂无可显示的内容', { exact: true }).waitFor();
  assert.equal(await page.locator('html').getAttribute('data-dw-mode'), 'feishu');
  await page.evaluate(() => window.fixture.render());
  await videoCard(view, '7420000000000000041').waitFor();
  await curated.click();
  await page.waitForURL((url) => url.pathname === '/jingxuan');
  await view.locator('.wecom-chat-title').getByText('精选群', { exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => [window.fixture.startupOpacity, getComputedStyle(document.documentElement).opacity]), ['0', '1']);
  await headingAvatar.locator('svg').waitFor();
  await screenshot(page, 'feishu-group.png');
});

test('WeCom aligns its narrower navigation with the conversation header and full-width composer', async (t) => {
  const page = await openFixture(t, '/jingxuan', { width: 1147, height: 666 });
  const view = await expectView(page, 'wecom');
  const selectors = ['.wecom-rail', '.wecom-list-panel', '.wecom-list-search', '.wecom-chat-header', '.wecom-composer'];
  const [rail, list, search, header, composer] = await Promise.all(selectors.map((selector) => view.locator(selector).boundingBox()));
  assert.ok(rail && list && search && header && composer);
  assert.ok(Math.abs(rail.width - 60) < 2, `navigation width: ${rail.width}`);
  assert.ok(Math.abs(list.width - 251) < 2, `conversation list width: ${list.width}`);
  assert.ok(Math.abs(rail.x + rail.width - list.x) < 2 && Math.abs(list.x + list.width - header.x) < 2);
  assert.ok(Math.abs(search.height - 63) < 2 && Math.abs(header.height - 63) < 2);
  assert.ok(Math.abs(search.y + search.height - header.y - header.height) < 2, 'search and conversation headings share one baseline');
  assert.ok(composer.height >= 140 && composer.height <= 200, `composer height: ${composer.height}`);
  assert.ok(Math.abs(header.x - composer.x) < 2 && Math.abs(header.width - composer.width) < 2);
  assert.equal(await view.locator('.wecom-composer').evaluate((element) => getComputedStyle(element).backgroundColor), 'rgb(255, 255, 255)');
  assert.equal(await railEntry(view, 'chat').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await view.locator('.wecom-rail button').evaluateAll((buttons) => buttons.map((button) => button.dataset.railKey)), ['chat', 'channels', 'appearance']);
  assert.deepEqual(await view.locator('.wecom-rail-items > span').allTextContents(), ['邮件', '文档', '日程', '待办', '会议', '更多']);
  await page.evaluate(() => {
    const account = document.createElement('a');
    account.setAttribute('href', '//www.douyin.com/user/self');
    const avatar = document.createElement('img');
    avatar.src = '/fixture-cover/92.svg';
    account.append(avatar);
    const second = document.createElement('img');
    second.src = '/aweme-avatar/unrelated.svg';
    document.querySelector('#douyin-header').append(account, second);
  });
  const accountAvatar = view.locator('.wecom-rail-avatar img');
  await accountAvatar.waitFor();
  assert.match(await accountAvatar.getAttribute('src'), /\/92\.svg$/);
  await page.locator('#douyin-header').evaluate((header) => header.querySelectorAll('img').forEach((image) => image.remove()));
  await accountAvatar.waitFor({ state: 'hidden' });
  await view.getByRole('button', { name: '搜索抖音', exact: true }).click();
  assert.ok(await view.locator('.wecom-list-search input').evaluate((element) => element === element.ownerDocument.activeElement));
  await openWecomChannels(view);
  assert.equal(await railEntry(view, 'channels').getAttribute('aria-pressed'), 'true');
  const selected = view.locator('.wecom-conv.active[aria-current="true"]');
  await selected.getByText('精选', { exact: true }).waitFor();
  const preview = await selected.locator('.wecom-conv-msg').textContent();
  assert.match(preview, /社区图书馆的周末/);
  assert.doesNotMatch(preview, /^\[\d+条\]/);

  await view.locator('.wecom-conv').getByText('林舟', { exact: true }).click();
  const incoming = view.locator('.wecom-msg-other .wecom-msg-bubble').first();
  const outgoing = view.locator('.wecom-msg-me .wecom-msg-bubble');
  await outgoing.getByText('好，我看完两条就整理。', { exact: true }).waitFor();
  const [received, sent] = await Promise.all([incoming.boundingBox(), outgoing.boundingBox()]);
  assert.ok(received && sent && received.x < sent.x, 'received and sent bubbles align to opposite sides');
  await screenshot(page, 'wecom-conversation.png');

  await page.evaluate(() => window.fixtureMenu.get('外观 · 深色')());
  await view.locator('html.wecom-dark').waitFor({ state: 'attached' });
  const darkComposer = await view.locator('.wecom-composer').evaluate((element) => getComputedStyle(element).backgroundColor);
  assert.notEqual(darkComposer, 'rgb(255, 255, 255)');
  await screenshot(page, 'wecom-dark.png');
});

test('WeCom lists source authors, titles and publication times in the middle column', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=native-times');
  const view = await expectView(page, 'wecom');
  const first = middleItem(view, firstVideo);
  await first.locator('.wecom-conv-time').filter({ hasText: /^11\/18$/ }).waitFor();
  assert.equal(await first.locator('.wecom-conv-name').textContent(), '山雀观察员');
  assert.equal(await first.locator('.wecom-conv-msg').textContent(), '社区图书馆的周末');
  assert.match(await first.locator('.wecom-conv-time').getAttribute('title') || '', /2026-11-18/);
  await first.locator('.wecom-conv-avatar img').waitFor();
  const [preview, time] = await Promise.all(['.wecom-conv-msg', '.wecom-conv-time'].map((selector) => first.locator(selector).boundingBox()));
  assert.ok(preview && time);
  assert.ok(Math.abs(preview.y - time.y) < 3 && preview.x + preview.width <= time.x + 1);
  await middleItem(view, '7420000000000000002').locator('.wecom-conv-time').filter({ hasText: /^2小时前$/ }).waitFor();
  assert.equal((await middleItem(view, '7420000000000000004').locator('.wecom-conv-time').textContent()).trim(), '');
  await middleItem(view, '7420000000000000005').locator('.wecom-conv-time').filter({ hasText: /^6天前$/ }).waitFor();
  await screenshot(page, 'wecom-published-metadata.png');

  await first.click();
  await page.waitForURL((url) => url.searchParams.get('modal_id') === firstVideo);
  await view.locator(wecomVideoDock).waitFor();
  assert.equal(await first.getAttribute('aria-current'), 'true');
  const appearance = await first.evaluate((row) => ({
    fill: getComputedStyle(row).backgroundImage,
    shadow: getComputedStyle(row).boxShadow,
    titleColor: getComputedStyle(row.querySelector('.wecom-conv-name')).color,
    timeColor: getComputedStyle(row.querySelector('.wecom-conv-time')).color,
  }));
  assert.match(appearance.fill, /^linear-gradient\(90deg, rgb\(37, 126, 240\), rgb\(93, 155, 255\)\)$/);
  assert.equal(appearance.shadow, 'none');
  assert.equal(appearance.titleColor, 'rgb(255, 255, 255)');
  assert.equal(appearance.timeColor, 'rgb(189, 214, 255)');
  await screenshot(page, 'wecom-selected.png');
  await view.locator('.wecom-member-panel').waitFor({ state: 'hidden' });
  await view.locator('.wecom-chat-native').click();
  await page.locator('#douyin-workspace').waitFor({ state: 'hidden' });
  await page.locator('#douyin-workspace-resume').waitFor();
});

test('opening a standalone video keeps the previous feed rows in the same tab', async (t) => {
  const musicId = '7420000000000000011';
  const nextMusicId = '7420000000000000012';
  const page = await openFixture(t, '/jingxuan/music?fixture=related-detail');
  const view = await expectView(page, 'wecom');
  const before = await view.locator('.wecom-conv[data-douyin-mid-item]').evaluateAll((rows) =>
    rows.map((row) => row.getAttribute('data-douyin-mid-item')));
  assert.ok(before.includes(musicId) && before.includes(nextMusicId));

  const url = `${douyin}/video/${musicId}?fixture=related-detail`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await middleItem(view, musicId).waitFor();
  await middleItem(view, nextMusicId).waitFor();
  assert.deepEqual(await view.locator('.wecom-conv[data-douyin-mid-item]').evaluateAll((rows) =>
    rows.map((row) => row.getAttribute('data-douyin-mid-item'))), before);
  await middleItem(view, nextMusicId).click();
  await view.locator(`iframe[data-dw-inline-douyin="${nextMusicId}"]`).waitFor();
  assert.equal(page.url(), url);
});

test('a standalone video without a saved feed shows native related creators', async (t) => {
  const relatedId = '7420000000000000021';
  const page = await openFixture(t, `/video/${firstVideo}?fixture=related-detail`);
  const view = await expectView(page, 'wecom');
  const related = middleItem(view, relatedId);
  await related.getByText('野外笔记', { exact: true }).waitFor();
  assert.equal(await related.count(), 1);
  assert.equal(await related.locator('.wecom-conv-msg').textContent(), '为什么落叶会变色');
  const url = page.url();
  await related.click();
  await view.locator(`iframe[data-dw-inline-douyin="${relatedId}"]`).waitFor();
  assert.equal(page.url(), url);
  await view.getByText('精选群', { exact: true }).click();
  await page.waitForURL('**/jingxuan');
  await middleItem(view, firstVideo).waitFor();
});

test('WeCom retains a visited channel’s source preview and timestamp across a same-tab reload', async (t) => {
  const path = '/jingxuan?fixture=native-times';
  const page = await openFixture(t, path);
  const view = await expectView(page, 'wecom');
  const music = view.locator('.wecom-conv').filter({ has: view.locator('.wecom-conv-name').filter({ hasText: /^音乐$/ }) });

  await openWecomChannels(view);
  assert.equal((await music.locator('.wecom-conv-time').textContent()).trim(), '');
  await music.click();
  await page.waitForURL('**/jingxuan/music');
  await middleItem(view, '7420000000000000011').locator('.wecom-conv-time').filter({ hasText: /^11月19日$/ }).waitFor();
  await page.goto(`${douyin}${path}`, { waitUntil: 'domcontentloaded' });
  await openWecomChannels(view);
  await music.locator('.wecom-conv-time').filter({ hasText: /^11月19日$/ }).waitFor();
  assert.match(await music.locator('.wecom-conv-msg').textContent(), /音乐实验室.*琴房排练室的即兴合奏/);
});

test('WeCom can navigate and open a video in the main conversation at a narrower desktop width', async (t) => {
  const viewport = { width: 760, height: 650 };
  const page = await openFixture(t, '/jingxuan', viewport);
  const view = sourceView(page, 'wecom');
  await openWecomChannels(view);
  await view.locator('.wecom-conv').getByText('音乐', { exact: true }).click();
  await page.waitForURL('**/jingxuan/music');
  await videoCard(view, '7420000000000000011').click();
  await page.waitForURL((url) => url.searchParams.get('modal_id') === '7420000000000000011');
  await view.locator(wecomVideoDock).waitFor();
  await view.locator('.wecom-member-panel').waitFor({ state: 'hidden' });
  const [chat, composer] = await Promise.all(['.wecom-chat-panel', '.wecom-composer'].map((selector) => view.locator(selector).boundingBox()));
  assert.ok(chat && composer);
  assert.ok(chat.width >= 360 && chat.x + chat.width <= viewport.width + 1);
  assert.ok(composer.y + composer.height <= viewport.height + 1);
  await screenshot(page, 'wecom-narrow.png');
});

test('switching to Douyin and back restores the embedded player and its playback position', async (t) => {
  const page = await openFixture(t);
  const wecom = await expectView(page, 'wecom');
  await videoCard(wecom, firstVideo).locator('[data-douyin-card-cover]').click();
  await page.waitForURL((url) => url.searchParams.get('modal_id') === firstVideo);
  await wecom.locator(wecomVideoDock).waitFor();
  await wecom.locator('.wecom-member-panel').waitFor({ state: 'hidden' });
  await page.locator('#semiTabComments').waitFor({ state: 'attached' });
  assert.equal(await wecom.locator('.wecom-conv').getByText('评论', { exact: true }).count(), 0);
  await wecom.locator('.wecom-chat-panel > .wecom-composer').waitFor();
  const original = await nativePlayer(page).elementHandle();
  assert.ok(original && await original.evaluate((video) => video.paused));
  const embedded = inlinePlayer(wecom).locator('[data-dw-inline-player] video');
  await embedded.waitFor();
  await embedded.evaluate(async (video) => {
    video.currentTime = 14;
    await video.play();
  });
  await changeView(page, '抖音原版');
  await page.locator('#douyin-workspace').waitFor({ state: 'hidden' });
  assert.ok(await original.evaluate((video) => video.currentTime >= 14));
  await page.locator('#douyin-workspace-resume').click();
  await embedded.waitFor();
  await embedded.evaluate((video) => video.paused ? new Promise((resolve) => video.addEventListener('play', resolve, { once: true })) : undefined);
  assert.ok(await embedded.evaluate((video) => video.currentTime >= 14 && !video.paused));
  assert.ok(await nativePlayer(page).evaluate((video, previous) => video === previous && video.paused, original));
  assert.equal(new URL(page.url()).searchParams.get('modal_id'), firstVideo);
});

test('WeCom continues the curated list through a native timeout, then loads later batches', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=multi-page-feed', { width: 1147, height: 575 });
  const wecom = await expectView(page, 'wecom');
  const list = wecom.locator('.wecom-list-body');
  const box = await list.boundingBox();
  assert.ok(box);
  const scrollList = async () => {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 800);
  };
  await scrollList();
  const retry = list.getByRole('button', { name: '加载超时，点此重试' });
  await retry.waitFor();
  await retry.click();
  await list.getByText('精选追加第 1 批', { exact: true }).waitFor();
  for (const batch of [2, 3]) {
    await page.waitForTimeout(660);
    await scrollList();
    await list.getByText(`精选追加第 ${batch} 批`, { exact: true }).waitFor();
  }
  await list.getByText('已看到底', { exact: true }).waitFor();
  assert.equal((await snapshot(page)).paginationBatches, 3);
  assert.equal(await middleItem(wecom, firstVideo).count(), 1);
});

test('WeCom advances the recommendation group when scrolling down past the available cards', async (t) => {
  const page = await openFixture(t);
  const wecom = await expectView(page, 'wecom');
  await wecom.getByText('推荐群', { exact: true }).click();
  const chat = wecom.locator('.wecom-chat-body');
  await chat.getByRole('button', { name: '加载下一条推荐' }).waitFor();
  const box = await chat.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 800);
  await videoCard(chat, '7420000000000000042').waitFor();
  await page.waitForTimeout(660);
  await page.mouse.wheel(0, 800);
  await videoCard(chat, '7420000000000000043').waitFor();
  assert.equal(await videoCard(chat, '7420000000000000041').count(), 1);
  assert.equal((await snapshot(page)).recommendIndex, 2);
});

test('the recommendation feed keeps its video cards until one is opened', async (t) => {
  const page = await openFixture(t, '/?recommend=1');
  const recommended = '7420000000000000041';
  const wecom = await expectView(page, 'wecom');
  await videoCard(wecom, recommended).waitFor();
  await wecom.locator(wecomVideoPane).waitFor({ state: 'hidden' });
  await nativePlayer(page).evaluate((video) => video.play().catch(() => {}));
  await page.waitForFunction(() => document.querySelector('[data-dw-native-player] video').paused);
  await videoCard(wecom, recommended).click();
  const embedded = inlinePlayer(wecom).locator('[data-dw-inline-player] video');
  await embedded.waitFor();
  await embedded.evaluate((video) => video.paused ? new Promise((resolve) => video.addEventListener('play', resolve, { once: true })) : undefined);
  assert.ok(await nativePlayer(page).evaluate((video) => video.paused));
  assert.equal(new URL(page.url()).search, '?recommend=1');
});

test('WeCom exposes the native playback login prompt with loaded comments', async (t) => {
  const page = await openFixture(t);
  const wecom = await expectView(page, 'wecom');
  await videoCard(wecom, firstVideo).click();
  const detail = wecom.locator(wecomVideoPane);
  await detail.getByText('这一段的节奏很好', { exact: true }).waitFor();
  await page.evaluate(() => {
    const login = document.createElement('div');
    login.id = 'douyin_login_comp_flat_panel_title';
    login.style.cssText = 'position:fixed;top:100px;left:100px;z-index:9999';
    login.textContent = '登录后免费畅享高清视频';
    document.body.append(login);
  });
  await detail.getByRole('button', { name: '登录抖音', exact: true }).click();
  await page.locator('#douyin-workspace').waitFor({ state: 'hidden' });
  await page.locator('#douyin_login_comp_flat_panel_title').waitFor();
});

test('the native Douyin controls live inside the rounded conversation slot without a mask', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=compact-player');
  const wecom = await expectView(page, 'wecom');
  await videoCard(wecom, firstVideo).click();
  const dock = wecom.locator(wecomVideoDock);
  const frame = dock.locator(`iframe[data-dw-inline-douyin="${firstVideo}"]`);
  await frame.waitFor();
  assert.ok(await dock.evaluate((node) => parseFloat(getComputedStyle(node).borderTopLeftRadius) > 0));
  assert.equal(await page.locator(iframe('wecom')).evaluate((node) => node.style.clipPath), '');
  assert.equal(await page.locator('[data-dw-player-placed]').count(), 0);
  const embedded = inlinePlayer(wecom);
  const controls = embedded.locator('[data-dw-inline-player] [data-fixture-native-bottom]');
  const overlays = embedded.locator('[data-dw-inline-player] [data-fixture-player-overlay]');
  await controls.getByRole('button', { name: '播放或暂停' }).click();
  assert.ok(await embedded.locator('[data-dw-inline-player] video').evaluate((video) => !video.paused));
  assert.equal(await overlays.count(), 4);
  assert.ok(await overlays.evaluateAll((nodes) => nodes.every((node) =>
    !node.checkVisibility({ opacityProperty: true, visibilityProperty: true }))));
  const before = await frame.boundingBox();
  await page.evaluate(() => window.fixture.moveNativeAncestor(73, 44));
  assert.deepEqual(await frame.boundingBox(), before);
  assert.ok(await nativePlayer(page).evaluate((video) => video.paused));
  assert.equal(await dock.locator('..').locator('[data-douyin-fullscreen]').count(), 0);
  await screenshot(page, 'wecom-compact-player.png');
});

test('switching authors starts the native player before the background detail and its resources are ready', async (t) => {
  const page = await openFixture(t, '/jingxuan?native-player=compact');
  const wecom = await expectView(page, 'wecom');
  const secondVideo = '7420000000000000002';
  const second = middleItem(wecom, secondVideo);
  const slowImage = '**/fixture-cover/199.svg';
  let releaseImage;
  const imagePending = new Promise((resolve) => { releaseImage = resolve; });
  await page.route(slowImage, async (route) => {
    await imagePending;
    await route.abort();
  });
  t.after(releaseImage);
  await page.route(`**/video/${secondVideo}`, (route) => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: fixture.replace('</body>', '<img src="/fixture-cover/199.svg" hidden></body>'),
  }));

  await middleItem(wecom, firstVideo).click();
  await wecom.locator(`[data-comment-id="${commentParent}"]`).waitFor();
  const row = await second.elementHandle();
  await page.evaluate((id) => {
    const card = document.querySelector(`[data-e2e="video-card"][data-aweme-id="${id}"]`);
    card.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    }, { capture: true, once: true });
  }, secondVideo);
  await second.click();
  const frame = wecom.locator(`iframe[data-dw-inline-douyin="${secondVideo}"]`);
  await frame.waitFor();
  const playerFrame = await frame.elementHandle();
  assert.equal(new URL(page.url()).searchParams.get('modal_id'), firstVideo);
  assert.equal(await second.evaluate((current, previous) => current === previous, row), true);
  assert.equal(await second.getAttribute('aria-current'), 'true');

  const embedded = inlinePlayer(wecom);
  const controls = embedded.locator('[data-dw-inline-player] [data-fixture-native-bottom]');
  await controls.waitFor();
  assert.equal(await controls.evaluate((node) => node.ownerDocument.readyState), 'interactive');
  releaseImage();
  await page.waitForURL((url) => url.searchParams.get('modal_id') === secondVideo);
  await wecom.locator(`[data-comment-id="${commentParent}"]`).waitFor();
  assert.equal(await frame.evaluate((current, previous) => current === previous, playerFrame), true);
});

test('the workbench leaves the embedded Douyin page visible until its player initializes', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=visible-player-startup&native-player=compact');
  const wecom = await expectView(page, 'wecom');
  await middleItem(wecom, firstVideo).click();
  const player = inlinePlayer(wecom).locator('[data-dw-inline-player]');
  await player.getByRole('button', { name: '播放或暂停' }).click({ timeout: 3000 });
  assert.ok(await player.locator('video').evaluate((video) => video.readyState >= 2 && !video.paused));
  await wecom.locator(`[data-comment-id="${commentParent}"]`).waitFor();
});

test('WeCom keeps plain video links in the workbench and sends replies through the embedded native panel', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=plain-video-link');
  const wecom = await expectView(page, 'wecom');
  const initial = page.url();
  await middleItem(wecom, firstVideo).click();
  await inlinePlayer(wecom).locator('[data-dw-inline-player] video').waitFor();
  const comment = wecom.locator(`[data-comment-id="${commentParent}"]`);
  await comment.hover();
  await comment.locator('[data-action="reply"]').click();
  const composer = wecom.locator('.wecom-chat-panel > .wecom-composer');
  await composer.getByRole('textbox', { name: '消息' }).fill('从小窗回复原生评论');
  await composer.getByRole('button', { name: '发送', exact: true }).click();
  await page.waitForFunction(() => {
    const chat = document.querySelector('iframe[data-dw-source-view]').contentDocument;
    const player = chat.querySelector('iframe[data-dw-inline-douyin]').contentWindow;
    return player.fixture.snapshot().submissions.length === 1;
  });
  assert.equal(page.url(), initial);
  assert.equal(page.context().pages().length, 1);
  const posted = await inlinePlayer(wecom).locator('body').evaluate((body) => body.ownerDocument.defaultView.fixture.snapshot().submissions);
  assert.deepEqual(posted, [{ videoId: firstVideo, text: '从小窗回复原生评论', replyTo: commentParent }]);
  assert.deepEqual((await snapshot(page)).submissions, []);
});

test('WeCom ignores the empty video when the embedded player has a playable video', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=placeholder-player&native-player=compact');
  const wecom = await expectView(page, 'wecom');
  await videoCard(wecom, firstVideo).click();
  const player = inlinePlayer(wecom).locator('[data-dw-inline-player]');
  await player.getByRole('button', { name: '播放或暂停' }).click();
  const video = player.locator('video');
  assert.ok(await video.evaluate((node) => node.readyState >= 2 && !node.paused));
});

test('WeCom scrolls native video in the conversation and routes fullscreen to the embedded player', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=overlap&native-player=compact', { width: 1147, height: 570 });
  const wecom = await expectView(page, 'wecom');
  await videoCard(wecom, firstVideo).click();
  const pane = wecom.locator(wecomVideoPane);
  await pane.locator(`[data-comment-id="${commentParent}"]`).waitFor();
  const frame = pane.locator(`iframe[data-dw-inline-douyin="${firstVideo}"]`);
  const player = inlinePlayer(wecom).locator('[data-fixture-selected-slide] [data-dw-inline-player]');
  await player.waitFor();
  const original = await player.elementHandle();
  const before = await frame.boundingBox();
  assert.ok(before);
  assert.equal(await pane.evaluate((node) => getComputedStyle(node).overscrollBehaviorY), 'none');
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.wheel(0, 48);
  await page.waitForFunction((selector) => document.querySelector('iframe[data-dw-source-view="wecom"]').contentDocument.querySelector(selector).scrollTop > 0, wecomVideoPane);
  const moved = await frame.boundingBox();
  assert.ok(moved && moved.y < before.y - 10);
  await page.mouse.wheel(0, -48);
  await page.waitForFunction((selector) => document.querySelector('iframe[data-dw-source-view="wecom"]').contentDocument.querySelector(selector).scrollTop === 0, wecomVideoPane);
  assert.equal((await frame.boundingBox()).y, before.y);
  await player.getByRole('button', { name: '全屏', exact: true }).click();
  await page.locator('html[data-dw-inline-fullscreen]').waitFor({ state: 'attached' });
  assert.equal(await page.locator('#douyin-workspace').isVisible(), true);
  await page.evaluate(() => document.exitFullscreen());
  assert.equal(await player.evaluate((current, expected) => current === expected, original), true);

  // The original control can disappear when Douyin switches to a compact toolbar.
  await player.locator('.xgplayer-fullscreen').evaluate((button) => button.remove());
  const fallback = player.getByRole('button', { name: '全屏', exact: true });
  await fallback.waitFor();
  assert.equal(await fallback.textContent(), '');
  assert.equal(await fallback.locator('svg').count(), 1);
  await fallback.click();
  await page.locator('html[data-dw-inline-fullscreen]').waitFor({ state: 'attached' });
  await player.getByRole('button', { name: '退出全屏', exact: true }).click();
  await page.locator('html[data-dw-inline-fullscreen]').waitFor({ state: 'detached' });
  assert.equal(await player.evaluate((current, expected) => current === expected, original), true);
});

test('WeCom retries stalled playback in the same embedded frame without switching players', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=stalled-inline&native-player=compact');
  const wecom = await expectView(page, 'wecom');
  await videoCard(wecom, firstVideo).click();
  const dock = wecom.locator(wecomVideoDock);
  const frame = dock.locator('iframe[data-dw-inline-douyin]');
  await frame.waitFor();
  const frameNode = await frame.elementHandle();
  const inline = inlinePlayer(wecom);
  const controls = inline.locator('[data-dw-inline-player] [data-fixture-native-bottom]');
  await controls.waitFor({ state: 'visible' });
  assert.equal(await inline.locator('[data-dw-inline-player] video').evaluate((video) => video.readyState), 0);
  const retry = dock.getByRole('button', { name: '重试播放' });
  await retry.waitFor({ state: 'visible', timeout: 15000 });
  assert.equal(await page.locator('[data-dw-player-placed]').count(), 0);
  assert.ok(await nativePlayer(page).evaluate((video) => video.paused));
  await retry.click();
  await controls.waitFor({ state: 'visible' });
  assert.equal(await frame.evaluate((current, original) => current === original, frameNode), true);
  await controls.getByRole('button', { name: '播放或暂停' }).click();
  assert.ok(await inline.locator('[data-dw-inline-player] video').evaluate((video) => video.readyState >= 2 && !video.paused));
  assert.equal(await page.locator('[data-dw-player-placed]').count(), 0);
});

test('WeCom groups keep video messages in the conversation and show replies in a separate pane', async (t) => {
  const page = await openFixture(t);
  const wecom = await expectView(page, 'wecom');
  const chat = wecom.locator('.wecom-chat-body');
  const group = wecom.locator('.wecom-conv[data-douyin-group="curated"]');
  await group.getByText('精选群', { exact: true }).click();
  assert.equal(await group.getAttribute('aria-current'), 'true');
  const card = videoCard(chat, firstVideo);
  await card.click();

  const side = wecom.getByRole('complementary', { name: '视频评论' });
  const before = chat.locator(`[data-douyin-group-playing="${firstVideo}"] iframe[data-dw-inline-douyin]`);
  await before.waitFor();
  const frame = await before.elementHandle();
  await side.getByText('这一段的节奏很好', { exact: true }).waitFor();
  assert.ok(await chat.locator('[data-douyin-action="open-video"]').count() >= 2);
  assert.equal(await chat.locator('[data-comment-id]').count(), 0);
  const [chatBox, sideBox] = await Promise.all([chat.boundingBox(), side.boundingBox()]);
  assert.ok(chatBox && sideBox && chatBox.x + chatBox.width <= sideBox.x + 1);
  await inlinePlayer(wecom).locator('[data-dw-inline-player] video').waitFor();
  await chat.locator('.wecom-inline-player-status').waitFor({ state: 'hidden' });
  await screenshot(page, 'wecom-group-comments.png');
  await page.locator('[data-e2e="video-card"][data-aweme-id="7420000000000000002"] [data-e2e="video-desc"]').evaluate((node) => {
    node.textContent = '更新后的视频消息';
  });
  await chat.getByText('更新后的视频消息', { exact: true }).waitFor();
  assert.equal(await before.evaluate((node, original) => node === original, frame), true);

  const parent = side.locator(`[data-comment-id="${commentParent}"]`);
  await parent.locator('[data-douyin-action="expand-replies"]').click();
  const nested = side.locator(`[data-comment-id="${commentChild}"]`);
  await nested.hover();
  await nested.locator('[data-action="reply"]').click();
  await side.getByText('回复 晚风同学', { exact: true }).waitFor();
  await side.getByRole('textbox', { name: '消息' }).fill('群侧栏定向回复');
  await side.getByRole('button', { name: '发送', exact: true }).click();
  await page.waitForFunction(() => window.fixture.snapshot().submissions.length === 1);
  assert.deepEqual((await snapshot(page)).submissions, [{ videoId: firstVideo, text: '群侧栏定向回复', replyTo: commentChild }]);

  await side.getByRole('button', { name: '关闭评论' }).click();
  await side.waitFor({ state: 'hidden' });
  assert.equal(await before.evaluate((node, original) => node === original, frame), true);
  await wecom.getByRole('button', { name: /^评论/ }).click();
  await side.waitFor();
  assert.equal(await before.evaluate((node, original) => node === original, frame), true);

  await middleItem(wecom, firstVideo).click();
  const mainDetail = wecom.locator(wecomVideoPane);
  await mainDetail.locator(`iframe[data-dw-inline-douyin="${firstVideo}"]`).waitFor();
  await mainDetail.locator(`[data-comment-id="${commentParent}"]`).getByText('这一段的节奏很好', { exact: true }).waitFor();
  assert.equal(await mainDetail.getAttribute('data-douyin-replies-for'), null);
  await side.waitFor({ state: 'hidden' });
  assert.equal(await group.getAttribute('aria-current'), null);

  const recommendation = wecom.locator('.wecom-conv[data-douyin-group="recommend"]');
  await recommendation.getByText('推荐群', { exact: true }).click();
  await page.waitForURL((url) => url.searchParams.has('recommend'));
  await side.waitFor({ state: 'hidden' });
  await chat.getByRole('button', { name: '加载下一条推荐' }).click();
  await videoCard(chat, '7420000000000000041').waitFor();
  await videoCard(chat, '7420000000000000042').click();
  await side.getByText('这一段的节奏很好', { exact: true }).waitFor();
  await chat.locator('iframe[data-dw-inline-douyin="7420000000000000042"]').waitFor();
  await middleItem(wecom, '7420000000000000042').click();
  await mainDetail.locator('iframe[data-dw-inline-douyin="7420000000000000042"]').waitFor();
  await mainDetail.locator(`[data-comment-id="${commentParent}"]`).getByText('这一段的节奏很好', { exact: true }).waitFor();
  await side.waitFor({ state: 'hidden' });
});

test('WeCom conversation navigation uses the native Douyin route, including back', async (t) => {
  const page = await openFixture(t);
  const wecom = await expectView(page, 'wecom');
  await openWecomChannels(wecom);
  await wecom.locator('.wecom-conv').filter({ hasText: '音乐' }).first().click();
  await page.waitForURL('**/jingxuan/music');
  await wecom.locator('.wecom-msg-bubble').getByText('琴房排练室的即兴合奏', { exact: true }).waitFor();
  await page.goBack();
  await page.waitForURL(`${douyin}/jingxuan`);
  await wecom.locator('.wecom-msg-bubble').getByText('社区图书馆的周末', { exact: true }).waitFor();
});

test('back from video detail restores the same conversation and scroll position', async (t) => {
  const id = '7420000000000000111';
  const page = await openFixture(t, '/jingxuan/music');
  const view = await expectView(page, 'wecom');
  const card = videoCard(view, id);
  const scroll = view.locator('.wecom-chat-body');
  await card.scrollIntoViewIfNeeded();
  const scrollBefore = await scroll.evaluate((element) => element.scrollTop);
  assert.ok(scrollBefore > 0);
  await card.click();
  await page.waitForURL((url) => url.searchParams.get('modal_id') === id);
  await view.locator(wecomVideoPane).waitFor();
  await view.locator('[data-douyin-action="close-detail"]').click();
  await page.waitForURL((url) => url.pathname === '/jingxuan/music' && !url.searchParams.has('modal_id'));
  await view.locator(wecomVideoPane).waitFor({ state: 'hidden' });
  await card.waitFor();
  assert.equal(await scroll.evaluate((element) => element.scrollTop), scrollBefore);
});

test('WeCom search navigates to Douyin search and displays its results', async (t) => {
  const page = await openFixture(t);
  const view = await expectView(page, 'wecom');
  const query = '建筑笔记';
  const input = view.locator('.wecom-list-search input');
  await input.fill(query);
  await input.press('Enter');
  await page.waitForURL((url) => decodeURIComponent(url.pathname) === `/search/${query}`);
  await view.locator('.wecom-chat-body .wecom-msg-bubble').getByText(`搜索结果 ${query}`, { exact: true }).waitFor();
});

test('WeCom shows a video author image in the main chat and upgrades it when Douyin exposes the avatar', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=avatars');
  const wecom = await expectView(page, 'wecom');
  const card = videoCard(wecom, firstVideo);
  const chatRow = wecom.locator('.wecom-msg').filter({ has: card });
  const avatar = chatRow.locator('.wecom-msg-avatar img');
  await avatar.waitFor();
  assert.equal(await avatar.getAttribute('src'), await card.locator('[data-douyin-card-cover] img').getAttribute('src'));
  const [avatarBox, bubbleBox] = await Promise.all([avatar.boundingBox(), chatRow.locator('.wecom-msg-bubble').boundingBox()]);
  assert.ok(avatarBox && bubbleBox && Math.abs(avatarBox.y - bubbleBox.y) < 1 && avatarBox.x + avatarBox.width < bubbleBox.x);

  await card.click();
  const detail = wecom.locator(wecomVideoPane);
  const author = detail.locator('.wecom-detail-author');
  await author.locator('img[src$="/90.svg"]').waitFor();
  await author.getByText('山雀观察员', { exact: true }).waitFor();
  const [authorBox, mediaBox] = await Promise.all([author.locator('.wecom-msg-avatar').boundingBox(), author.locator('.wecom-detail-media').boundingBox()]);
  assert.ok(authorBox && mediaBox && Math.abs(authorBox.y - mediaBox.y) < 1 && authorBox.x + authorBox.width < mediaBox.x);
  const commentRow = detail.locator(`[data-comment-id="${commentParent}"]`);
  const comment = commentRow.locator('.wecom-msg-avatar img');
  await comment.waitFor();
  assert.match(await comment.getAttribute('src'), /\/91\.svg$/);
  const [commentAvatar, commentBubble] = await Promise.all([comment.boundingBox(), commentRow.locator('.wecom-msg-bubble').boundingBox()]);
  assert.ok(commentAvatar && commentBubble && Math.abs(commentAvatar.y - commentBubble.y) < 1);
  const composer = wecom.locator('.wecom-chat-compose');
  const send = wecom.locator('.wecom-send-btn');
  await send.waitFor({ state: 'hidden' });
  const icons = wecom.locator('.wecom-composer-tools [data-glyph]');
  assert.deepEqual(await icons.evaluateAll((items) => items.map((item) => item.dataset.glyph)), [
    'face', 'scissors', 'picture', 'docs', 'checklist', 'tiles', 'chatSearch',
  ]);
  assert.equal(await icons.locator('svg').count(), 7);
  await wecom.getByRole('button', { name: '插入表情' }).click();
  await wecom.getByRole('button', { name: '👍', exact: true }).click();
  assert.equal(await composer.inputValue(), '👍');
  await send.waitFor();
  await composer.fill('');
  await send.waitFor({ state: 'hidden' });
  await screenshot(page, 'wecom-avatars.png');

  await wecom.locator('[data-douyin-action="close-detail"]').click();
  await chatRow.locator('.wecom-msg-avatar img[src$="/90.svg"]').waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await chatRow.locator('.wecom-msg-avatar img[src$="/90.svg"]').waitFor();
});

test('WeCom renders the native comment layout and jumps to comments in a short viewport', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=native-comments', { width: 1147, height: 570 });
  const wecom = await expectView(page, 'wecom');
  await videoCard(wecom, firstVideo).click();
  const detail = wecom.locator(wecomVideoPane);
  await detail.getByRole('button', { name: '重试加载评论' }).click();
  const parent = detail.locator(`[data-comment-id="${commentParent}"]`);
  await parent.getByText('这一段的节奏很好[捂脸]', { exact: true }).waitFor();
  await parent.getByText('1月前·云南', { exact: true }).waitFor();
  await wecom.getByRole('button', { name: /^评论 \d+$/ }).click();
  const viewport = await detail.boundingBox();
  const comment = await parent.boundingBox();
  assert.ok(viewport && comment && comment.y >= viewport.y && comment.y < viewport.y + viewport.height);
  await parent.locator('[data-douyin-action="expand-replies"]').click();
  await detail.locator(`[data-comment-id="${commentChild}"]`).waitFor();
  await screenshot(page, 'wecom-native-comments.png');
});

test('the original WeCom message and composer support Douyin reply targeting', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=inner-expansion&native-player=compact');
  const wecom = await expectView(page, 'wecom');
  await videoCard(wecom, firstVideo).click();
  const panel = wecom.locator(wecomVideoPane);
  const composer = wecom.locator('.wecom-chat-panel > .wecom-composer');
  await panel.locator('[data-douyin-media]').waitFor();
  const parent = panel.locator(`.wecom-msg[data-comment-id="${commentParent}"]`);
  await parent.getByText('这一段的节奏很好', { exact: true }).waitFor();
  await panel.locator(`.wecom-msg[data-comment-id="${otherComment}"]`).waitFor();
  await screenshot(page, 'wecom-video-comments.png');
  await parent.locator('[data-douyin-action="expand-replies"]').click();
  await wecom.locator(`${wecomVideoPane}[data-douyin-replies-for="${commentParent}"]`).waitFor();
  const child = panel.locator(`.wecom-msg[data-comment-id="${commentChild}"]`);
  await child.getByText('我也喜欢这个机位', { exact: true }).waitFor();
  await panel.locator(`.wecom-msg[data-comment-id="${commentSibling}"]`).waitFor();
  assert.equal(await panel.locator(`.wecom-msg[data-comment-id="${otherComment}"]`).count(), 0);
  await panel.locator('[data-douyin-media]').waitFor();
  await child.hover();
  await child.locator('[data-action="reply"]').click();
  await composer.locator('.wecom-chat-compose').fill('回复来自企微会话输入区');
  await composer.locator('.wecom-send-btn').click();
  await page.waitForFunction(() => window.fixture.snapshot().submissions.length === 1);
  assert.deepEqual((await snapshot(page)).submissions, [{
    videoId: firstVideo, text: '回复来自企微会话输入区', replyTo: commentChild,
  }]);
  await screenshot(page, 'wecom-thread.png');
  await panel.locator('[data-douyin-action="all-comments"]').click();
  await panel.locator(`.wecom-msg[data-comment-id="${otherComment}"]`).waitFor();
});

test('WeCom confirms native quoted replies when two commenters have the same nickname', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=quoted-reply');
  const wecom = await expectView(page, 'wecom');
  await middleItem(wecom, firstVideo).click();
  const parent = wecom.locator(`[data-comment-id="${commentParent}"]`);
  await parent.locator('[data-douyin-action="expand-replies"]').click();
  const child = wecom.locator(`[data-comment-id="${commentChild}"]`);
  await wecom.locator(`[data-comment-id="${commentSibling}"]`).getByText('晚风同学').waitFor();
  await child.locator('[data-action="reply"]').click();
  const composer = wecom.locator('.wecom-chat-panel > .wecom-composer');
  await composer.getByRole('textbox', { name: '消息' }).fill('通过原生引用回复这条评论');
  await composer.getByRole('button', { name: '发送', exact: true }).click();
  await page.waitForFunction(() => window.fixture.snapshot().submissions.length === 1);
  assert.deepEqual((await snapshot(page)).submissions, [{
    videoId: firstVideo, text: '通过原生引用回复这条评论', replyTo: commentChild,
  }]);
});

test('WeCom keeps the draft when the native quote refers to a different comment', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=quoted-reply-mismatch');
  const wecom = await expectView(page, 'wecom');
  await middleItem(wecom, firstVideo).click();
  await wecom.locator(`[data-comment-id="${commentParent}"] [data-douyin-action="expand-replies"]`).click();
  await wecom.locator(`[data-comment-id="${commentChild}"] [data-action="reply"]`).click();
  const composer = wecom.locator('.wecom-chat-panel > .wecom-composer');
  const input = composer.getByRole('textbox', { name: '消息' });
  await input.fill('保留这条未发送的回复');
  await composer.getByRole('button', { name: '发送', exact: true }).click();
  await composer.getByText('无法确认原生回复对象，请使用抖音输入框。').waitFor();
  assert.deepEqual((await snapshot(page)).submissions, []);
  assert.equal(await input.inputValue(), '保留这条未发送的回复');
});

test('WeCom sends through the inline editor on the native reply row', async (t) => {
  const page = await openFixture(t, `/video/${firstVideo}?fixture=inline-reply`);
  const wecom = await expectView(page, 'wecom');
  await wecom.locator(`[data-comment-id="${commentParent}"] [data-douyin-action="expand-replies"]`).click();
  const nativeChild = page.locator(`[data-dw-native-comments] [data-comment-id="${commentChild}"] .comment-item-stats-container`);
  await nativeChild.locator('span').first().evaluate((label) => label.click());

  const composer = wecom.locator('.wecom-chat-panel > .wecom-composer');
  const input = composer.getByRole('textbox', { name: '消息' });
  const submissions = [];
  for (const id of [commentChild, commentSibling]) {
    const text = `发送给楼层 ${id.at(-1)}`;
    const row = wecom.locator(`[data-comment-id="${id}"]`);
    await row.hover();
    await row.locator('[data-action="reply"]').click();
    await input.fill(text);
    await composer.getByRole('button', { name: '发送', exact: true }).click();
    await page.waitForFunction((count) => window.fixture.snapshot().submissions.length === count, submissions.length + 1);
    await wecom.getByText(text, { exact: true }).waitFor();
    submissions.push({ videoId: firstVideo, text, replyTo: id });
  }
  assert.deepEqual((await snapshot(page)).submissions, submissions);
});

test('WeCom restages a Draft.js reply if the embedded editor closes before submission', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=inline-draft-interrupt');
  const wecom = await expectView(page, 'wecom');
  await middleItem(wecom, firstVideo).click();
  await wecom.locator(`[data-comment-id="${commentParent}"] [data-douyin-action="expand-replies"]`).click();
  const row = wecom.locator(`[data-comment-id="${commentSibling}"]`);
  await row.hover();
  await row.locator('[data-action="reply"]').click();
  const composer = wecom.locator('.wecom-chat-panel > .wecom-composer');
  const text = '回复框关闭后仍发给原楼层';
  await composer.getByRole('textbox', { name: '消息' }).fill(text);
  await composer.getByRole('button', { name: '发送', exact: true }).click();
  await page.waitForFunction(() => {
    const chat = document.querySelector('iframe[data-dw-source-view]').contentDocument;
    return chat.querySelector('iframe[data-dw-inline-douyin]').contentWindow.fixture.snapshot().submissions.length === 1;
  });
  const posted = await inlinePlayer(wecom).locator('body').evaluate((body) => body.ownerDocument.defaultView.fixture.snapshot().submissions);
  assert.deepEqual(posted, [{ videoId: firstVideo, text, replyTo: commentSibling }]);
  assert.deepEqual((await snapshot(page)).submissions, []);
});

test('WeCom reveals a reply that arrives after the old timeout inside a collapsed thread', async (t) => {
  const page = await openFixture(t, `/video/${firstVideo}?fixture=delayed-collapsed-reply`);
  const wecom = await expectView(page, 'wecom');
  const row = wecom.locator(`[data-comment-id="${commentParent}"]`);
  await row.hover();
  await row.locator('[data-action="reply"]').click();
  const composer = wecom.locator('.wecom-chat-panel > .wecom-composer');
  const input = composer.getByRole('textbox', { name: '消息' });
  const text = '👍';
  await input.fill(text);
  await composer.getByRole('button', { name: '发送', exact: true }).click();
  await composer.getByText('正在等待抖音确认…', { exact: true }).waitFor();
  await wecom.locator(`[data-douyin-replies-for="${commentParent}"]`).getByText(text, { exact: true }).waitFor();
  assert.equal(await input.inputValue(), '');
  assert.deepEqual((await snapshot(page)).submissions, [{
    videoId: firstVideo, text, replyTo: commentParent,
  }]);
});

async function openMultisiteFixture(t, url) {
  const markup = (await sourceFile('tests/multisite-fixture.html')).toString('utf8');
  const context = await browser.newContext({ viewport: { width: 1280, height: 850 } });
  t.after(() => context.close());
  const allowed = new Set(['www.bilibili.com', 'search.bilibili.com', 'www.zhihu.com', 'zhuanlan.zhihu.com']);
  await context.route('**/*', (route) => {
    const request = route.request();
    const target = new URL(request.url());
    if (allowed.has(target.hostname) && request.resourceType() === 'document') {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: markup });
    }
    if (allowed.has(target.hostname) && target.pathname === '/fixture-cover.svg') {
      return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 32"/>' });
    }
    return route.abort();
  });
  await context.addInitScript({ content: userscript });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (entry) => {
    if (entry.type() === 'error' && /^\[(?:摸鱼伪装|抖音内容工作台)\]/.test(entry.text())) errors.push(entry.text());
  });
  t.after(() => assert.deepEqual(errors, []));
  page.setDefaultTimeout(7500);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  return page;
}

test('Bilibili keeps the original player and native shadow comment replies inside the workbench', async (t) => {
  const page = await openMultisiteFixture(t, 'https://www.bilibili.com/');
  const wecom = await expectView(page, 'wecom');
  await wecom.getByRole('button', { name: '切换到飞书式' }).click();
  const view = await expectView(page, 'feishu');
  const first = middleItem(view, 'BV1r5yzzGEL1');
  await first.getByText('B 站作者', { exact: true }).waitFor();
  await view.locator('.wecom-list-body').getByRole('button', { name: '加载更多' }).click();
  await middleItem(view, 'BV1r5yzzGEL2').getByText('第二位作者', { exact: true }).waitFor();
  await first.click();
  const player = inlinePlayer(view);
  await player.getByRole('button', { name: '测试播放' }).click();
  assert.equal(await player.locator('video').evaluate((node) => node.paused), false);
  assert.equal(page.url(), 'https://www.bilibili.com/');
  const root = view.locator('[data-comment-id="100"]');
  await root.getByText('B 站根评论', { exact: true }).waitFor();
  await root.locator('[data-douyin-action="expand-replies"]').click();
  const child = view.locator('[data-comment-id="101"]');
  await child.getByText('B 站楼中楼', { exact: true }).waitFor();
  await child.hover();
  await child.locator('[data-action="reply"]').click();
  const compose = view.locator('.wecom-composer');
  await compose.getByRole('textbox', { name: '消息' }).fill('B 站定向回复测试');
  await compose.getByRole('button', { name: '发送', exact: true }).click();
  await view.getByText('B 站定向回复测试', { exact: true }).waitFor();
  assert.deepEqual(await player.locator('body').evaluate((body) => body.ownerDocument.defaultView.fixture.submissions),
    [{ id: '101', text: 'B 站定向回复测试' }]);
});

test('Bilibili covers native pages while changing channels, searching, and opening a result', async (t) => {
  const page = await openMultisiteFixture(t, 'https://www.bilibili.com/');
  const view = await expectView(page, 'wecom');
  const opacity = () => page.evaluate(() => [window.fixture.startupOpacity, getComputedStyle(document.documentElement).opacity]);
  assert.deepEqual(await opacity(), ['0', '1']);

  await view.getByText('B 站热门群', { exact: true }).click();
  await page.waitForURL('**/v/popular/all');
  await middleItem(view, 'BV1r5yzzGEL1').waitFor();
  assert.deepEqual(await opacity(), ['0', '1']);
  assert.equal(await view.getByRole('button', { name: '换一换', exact: true }).count(), 0);

  const input = view.locator('.wecom-list-search input');
  await input.fill('测试');
  await input.press('Enter');
  await page.waitForURL((url) => url.hostname === 'search.bilibili.com' && url.searchParams.get('keyword') === '测试');
  await middleItem(view, 'BV1r5yzzGEL1').waitFor();
  assert.deepEqual(await opacity(), ['0', '1']);
  await middleItem(view, 'BV1r5yzzGEL1').click();
  await page.waitForURL('https://www.bilibili.com/video/BV1r5yzzGEL1/');
  await inlinePlayer(view).locator('video').waitFor();
  assert.deepEqual(await opacity(), ['0', '1']);
  assert.equal(await inlinePlayer(view).locator('body').evaluate((node) => node.ownerDocument.defaultView.fixture.startupOpacity), '1');

  await view.locator('body').press('Alt+Shift+KeyW');
  await page.locator('#douyin-workspace-resume').waitFor();
  await page.reload();
  await page.locator('#douyin-workspace-resume').waitFor();
  assert.deepEqual(await opacity(), ['1', '1']);
});

test('Bilibili 换一换 uses the native control and replaces the recommendation batch in the workbench', async (t) => {
  const address = 'https://www.bilibili.com/?fixture-manual-refresh=1';
  const page = await openMultisiteFixture(t, address);
  const view = await expectView(page, 'wecom');
  await view.getByText('B 站推荐群', { exact: true }).click();
  const refresh = view.getByRole('button', { name: '换一换', exact: true });
  const first = middleItem(view, 'BV1r5yzzGEL1');
  await first.waitFor();
  await refresh.click();
  await page.waitForFunction(() => window.fixture.refreshClicks === 1);
  const busy = view.getByRole('button', { name: '正在换…', exact: true });
  await busy.waitFor();
  assert.equal(await busy.isEnabled(), false);
  assert.equal(await first.isVisible(), true);
  await page.evaluate(() => window.fixture.completeRefresh());
  await middleItem(view, 'BV1r5yzzGEL2').getByText('第二位作者', { exact: true }).waitFor();
  await first.waitFor({ state: 'detached' });
  await view.locator('.wecom-chat-body').getByText('B 站下一批视频', { exact: true }).waitFor();
  assert.equal(await refresh.isEnabled(), true);
  assert.equal(await page.evaluate(() => window.fixture.refreshClicks), 1);
  assert.equal(page.url(), address);
});

test('Bilibili mini mode still fills the embedded viewport and keeps native controls usable', async (t) => {
  const page = await openMultisiteFixture(t, 'https://www.bilibili.com/?fixture-mini-player=1');
  await page.setViewportSize({ width: 1147, height: 575 });
  const view = await expectView(page, 'wecom');
  await middleItem(view, 'BV1r5yzzGEL1').click();
  const player = inlinePlayer(view);
  await player.locator('[data-dw-inline-player] video').waitFor();
  const geometry = await player.locator('html').evaluate((root) => {
    const box = root.querySelector('.bpx-player-container').getBoundingClientRect();
    const video = root.querySelector('video');
    const { defaultView: win } = root.ownerDocument;
    return {
      x: box.x, y: box.y, width: box.width, height: box.height,
      viewport: [win.innerWidth, win.innerHeight], client: [root.clientWidth, root.clientHeight],
      overflow: [win.getComputedStyle(root).overflow, win.getComputedStyle(root.ownerDocument.body).overflow],
      fit: win.getComputedStyle(video).objectFit,
    };
  });
  assert.ok(Math.abs(geometry.x) < 1 && Math.abs(geometry.y) < 1, JSON.stringify(geometry));
  assert.ok(Math.abs(geometry.width - geometry.viewport[0]) < 1);
  assert.ok(Math.abs(geometry.height - geometry.viewport[1]) < 1);
  assert.deepEqual(geometry.client, geometry.viewport);
  assert.deepEqual(geometry.overflow, ['hidden', 'hidden']);
  assert.equal(geometry.fit, 'contain');
  await player.locator('.bpx-player-container').hover();
  await player.getByRole('button', { name: '测试播放' }).click();
  assert.equal(await player.locator('video').evaluate((node) => node.paused), false);
  await view.getByText('B 站根评论', { exact: true }).waitFor();
});

test('Zhihu retains its feed across details, renders safe reading content and sends native replies', async (t) => {
  const page = await openMultisiteFixture(t, 'https://www.zhihu.com/');
  const view = await expectView(page, 'wecom');
  const first = middleItem(view, 'answer:5678');
  await first.getByText('知乎回答作者', { exact: true }).waitFor();
  await middleItem(view, 'question:2345').getByText('未提供作者的问题', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.fixture.startupOpacity), '0');
  await view.locator('.wecom-list-body').getByRole('button', { name: '加载更多' }).click();
  await middleItem(view, 'question:4321').getByText('新作者', { exact: true }).waitFor();
  await first.click();
  await page.waitForURL('**/question/1234/answer/5678');
  const reading = view.locator('.wecom-reading-body');
  await reading.getByText('这是保留的原生回答正文。', { exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => [window.fixture.startupOpacity, getComputedStyle(document.documentElement).opacity]), ['0', '1']);
  await view.locator('.wecom-detail-work > .wecom-detail-name + .wecom-detail-media').waitFor();
  assert.equal(await view.locator('.wecom-detail-name').textContent(), '知乎回答作者');
  assert.notEqual(await reading.evaluate((node) => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)');
  assert.equal(await reading.evaluate((node) => getComputedStyle(node).borderTopLeftRadius), '10px');
  assert.equal(await reading.locator('a').getAttribute('href'), null);
  assert.equal(await reading.locator('img').getAttribute('onerror'), null);
  await reading.getByRole('button', { name: '展开全文' }).click();
  await reading.getByText('知乎原生展开后的引用', { exact: true }).waitFor();
  await view.getByRole('button', { name: '切换到飞书式' }).click();
  const feishu = await expectView(page, 'feishu');
  await feishu.locator('.wecom-reading-body').getByText('知乎原生展开后的引用', { exact: true }).waitFor();
  await feishu.getByRole('button', { name: '切换到企微式' }).click();
  await middleItem(view, 'article:123456').waitFor();
  const root = view.locator('[data-comment-id="300"]');
  await root.getByText('知乎根评论', { exact: true }).waitFor();
  await root.locator('[data-douyin-action="expand-replies"]').click();
  const child = view.locator('[data-comment-id="301"]');
  await child.getByText('知乎子评论', { exact: true }).waitFor();
  await child.hover();
  await child.locator('[data-action="reply"]').click();
  const compose = view.locator('.wecom-composer');
  await compose.getByRole('textbox', { name: '消息' }).fill('知乎定向回复测试');
  await compose.getByRole('button', { name: '发送', exact: true }).click();
  await view.getByText('知乎定向回复测试', { exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.fixture.submissions), [{ id: '301', text: '知乎定向回复测试' }]);
  await middleItem(view, 'article:123456').click();
  await page.waitForURL('https://zhuanlan.zhihu.com/p/123456');
  await reading.getByText('跨子域专栏正文', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.fixture.startupOpacity), '0');
});

test('the shared channel selector switches from Bilibili to Zhihu and leaves sign-in native', async (t) => {
  const page = await openMultisiteFixture(t, 'https://www.bilibili.com/');
  const view = await expectView(page, 'wecom');
  await railEntry(view, 'channels').click();
  await view.getByText('知乎', { exact: true }).click();
  await page.waitForURL('https://www.zhihu.com/');
  await view.getByText('知乎热榜群', { exact: true }).click();
  await page.waitForURL('https://www.zhihu.com/hot');
  await middleItem(view, 'question:1234').getByText('知乎热榜问题').waitFor();
  await page.goto('https://www.zhihu.com/signin');
  await page.locator('.SignFlow').waitFor();
  assert.equal(await page.evaluate(() => window.fixture.startupOpacity), '1');
  assert.equal(await page.locator('#douyin-workspace:not([hidden])').count(), 0);
});

test('gallery attachments still open Douyin’s original photo player', async (t) => {
  const page = await openFixture(t);
  const wecom = await expectView(page, 'wecom');
  await wecom.locator(`[data-douyin-action="open-video"][data-item-id="${firstPhoto}"]`).click();
  await page.waitForURL((url) => url.searchParams.get('modal_id') === firstPhoto);
  assert.equal(await page.locator('[data-e2e="photo-player"] img').count(), 2);
  assert.equal(await nativePlayer(page).count(), 0);
});
