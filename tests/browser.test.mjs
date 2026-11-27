import assert from 'node:assert/strict';
import { access, mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, before, test } from 'node:test';

const require = createRequire(import.meta.url);
const bundledPlaywright = '/Applications/ChatGPT.app/Contents/Resources/cua_node/lib/node_modules/playwright';
const playwright = loadPlaywright();
const fixtureURL = new URL('./douyin-fixture.html', import.meta.url);
const artifactURL = process.env.WORKSPACE_LEGACY_BUNDLE
  ? pathToFileURL(resolve(process.env.WORKSPACE_LEGACY_BUNDLE))
  : new URL('../dist/douyin-workspace.user.js', import.meta.url);
const douyin = 'https://www.douyin.com';
const firstVideo = '7420000000000000001';
const musicVideo = '7420000000000000011';
const commentParent = '8300000000000000001';
const commentChild = '8300000000000000002';

let browser;
let fixture;
let userscript;

const fixtureCovers = [
  ['#315a69', '#a8c5b3'], ['#705373', '#ebbc9f'], ['#26426a', '#89afb8'],
];

function loadPlaywright() {
  if (process.env.PLAYWRIGHT_MODULE) return require(process.env.PLAYWRIGHT_MODULE);
  try {
    return require('playwright');
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    if (process.platform === 'darwin') {
      try {
        return require(bundledPlaywright);
      } catch (bundledError) {
        if (bundledError.code !== 'MODULE_NOT_FOUND') throw bundledError;
      }
    }
    throw new Error('Install Playwright and its Chromium browser, or set PLAYWRIGHT_MODULE to a Playwright package.');
  }
}

before(async () => {
  try {
    await access(artifactURL);
  } catch {
    throw new Error('Build the installable userscript first with node scripts/build.mjs.');
  }
  [fixture, userscript] = await Promise.all([readFile(fixtureURL, 'utf8'), readFile(artifactURL, 'utf8')]);
  const executablePath = process.env.CHROMIUM_EXECUTABLE;
  const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const installedChrome = !executablePath && process.platform === 'darwin' &&
    await access(macChrome).then(() => true, () => false);
  browser = await playwright.chromium.launch({
    headless: true, executablePath, channel: installedChrome ? 'chrome' : undefined,
  });
});

after(async () => browser?.close());

async function openFixture(t, path = '/jingxuan', { useGrants = true, viewport = { width: 1420, height: 900 } } = {}) {
  const context = await browser.newContext({
    viewport,
    colorScheme: 'light',
  });
  t.after(() => context.close());
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === douyin && route.request().resourceType() === 'document') {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: fixture });
    }
    const cover = url.pathname.match(/^\/fixture-cover\/([012])\.svg$/);
    if (url.origin === douyin && cover) {
      const [sky, hill] = fixtureCovers[Number(cover[1])];
      const body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 176 100"><rect width="176" height="100" fill="${sky}"/><circle cx="130" cy="23" r="12" fill="#f2dbbd"/><path d="M0 83 41 27 93 81 131 51l45 36v13H0" fill="${hill}"/><path d="M0 80q50-16 91 4t85-6v22H0" fill="#152d40"/></svg>`;
      return route.fulfill({ contentType: 'image/svg+xml; charset=utf-8', body });
    }
    return route.abort();
  });
  const gmShim = `
    if (location.origin === '${douyin}') {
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
    }`;
  await context.addInitScript({ content: `${useGrants ? gmShim : ''}\n${userscript}` });
  const page = await context.newPage();
  const uncaught = [];
  page.on('pageerror', (error) => uncaught.push(error.message));
  t.after(() => assert.deepEqual(uncaught, [], 'The userscript should leave no uncaught browser error'));
  page.setDefaultTimeout(6000);
  await page.goto(`${douyin}${path}`, { waitUntil: 'domcontentloaded' });
  return page;
}

const workspace = (page) => page.locator('#douyin-workspace');
const action = (page, name) => workspace(page).locator(`[data-action="${name}"]`);
const videoCard = (page, id) => workspace(page).locator(`[data-item-id="${id}"]`);
const switchTheme = (page, theme) => workspace(page).locator(`button[data-theme="${theme}"]`);

async function expectTheme(page, theme) {
  await page.locator(`#douyin-workspace[data-theme="${theme}"]`).waitFor({ state: 'visible' });
}

async function chooseChannel(page, name) {
  await workspace(page).locator('[data-channel-id]').filter({ hasText: name }).first().click();
}

async function state(page) {
  return page.evaluate(() => window.fixture.snapshot());
}

async function captureTheme(page, name) {
  const directory = process.env.WORKSPACE_THEME_SCREENSHOT_DIR;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: join(directory, `${name}.png`) });
}

test('installs on Douyin only and is packaged as a standalone userscript', () => {
  assert.match(userscript, /^\/\/ ==UserScript==/);
  const header = userscript.split('// ==/UserScript==')[0];
  const matches = [...header.matchAll(/^\/\/\s*@match\s+(\S+)/gm)].map((m) => m[1]);
  assert.deepEqual(matches, ['https://www.douyin.com/*']);
  assert.doesNotMatch(header, /^\/\/\s*@(require|connect)\b/m);
  assert.doesNotMatch(userscript, /^\s*(import|export)\s+/m);
  assert.match(userscript, /Copyright \(c\) 2026 Richy/);
  assert.match(userscript, /Copyright \(c\) 2026 czm15053/);
});

test('loads curated channels, calls native pagination and follows browser history', async (t) => {
  const page = await openFixture(t);
  await expectTheme(page, 'wecom');
  await videoCard(page, firstVideo).waitFor();
  await chooseChannel(page, /知识/);
  await page.waitForURL('**/jingxuan/knowledge');
  await workspace(page).getByText('为什么落叶会变色', { exact: true }).waitFor();
  await chooseChannel(page, /音乐/);
  await page.waitForURL('**/jingxuan/music');
  await videoCard(page, musicVideo).waitFor();
  await action(page, 'more').click();
  await workspace(page).getByText('深夜电台合辑', { exact: true }).waitFor();
  assert.equal((await state(page)).paginationBatches, 1);
  assert.equal(await videoCard(page, '7420000000000000019').count(), 1);
  await page.goBack();
  await page.waitForURL('**/jingxuan/knowledge');
  await workspace(page).getByText('为什么落叶会变色', { exact: true }).waitFor();
});

test('scrolling the chat stream to the end lets the native page load the next batch once', async (t) => {
  const page = await openFixture(t, '/jingxuan/music');
  await videoCard(page, musicVideo).waitFor();
  const list = workspace(page).locator('.stream-scroll');
  await list.hover();
  await page.mouse.wheel(0, 4000);
  await workspace(page).getByText('深夜电台合辑', { exact: true }).waitFor();
  assert.equal((await state(page)).paginationBatches, 1);
  assert.equal(await videoCard(page, '7420000000000000019').count(), 1);
});

test('opens the original player and keeps its real playback active when changing appearance', async (t) => {
  const page = await openFixture(t);
  await expectTheme(page, 'wecom');
  await chooseChannel(page, /音乐/);
  await videoCard(page, musicVideo).click();
  await page.waitForURL(`**/jingxuan/music?modal_id=${musicVideo}`);
  const liveVideo = page.locator('[data-e2e="video-detail"] video');
  const videoHandle = await liveVideo.elementHandle();
  const identity = await liveVideo.getAttribute('data-fixture-media');
  const slot = workspace(page).locator('[data-region="media"]');
  const positioned = page.locator('[data-dw-native-player][data-dw-player-placed]');
  await positioned.waitFor({ state: 'visible' });
  assert.equal(await workspace(page).locator('.detail [data-region="media"]').count(), 1);
  const slotBox = await slot.boundingBox();
  const playerBox = await positioned.boundingBox();
  assert.ok(slotBox && playerBox);
  assert.ok(Math.abs(slotBox.x - playerBox.x) <= 3 && Math.abs(slotBox.y - playerBox.y) <= 3,
    'The visible player should be overlaid in the workspace media slot');
  await liveVideo.evaluate(async (video) => {
    video.currentTime = 21;
    await video.play();
  });
  assert.ok((await state(page)).playRequests >= 1);

  const list = workspace(page).locator('.stream-scroll');
  const scroll = await list.evaluate((element) => {
    element.scrollTop = 180;
    return element.scrollTop;
  });
  assert.ok(scroll > 0, 'The fixture should actually overflow the video list');

  await switchTheme(page, 'feishu').click();
  await expectTheme(page, 'feishu');
  await workspace(page).locator('.video-inline-anchor [data-region="media"]').waitFor();
  assert.equal(await workspace(page).locator('.detail [data-region="media"]').count(), 0);
  assert.equal(await liveVideo.getAttribute('data-fixture-media'), identity);
  assert.equal(await liveVideo.evaluate((video, original) => video === original, videoHandle), true);
  assert.ok(await liveVideo.evaluate((video) => video.currentTime >= 21 && !video.paused));
  assert.equal(new URL(page.url()).searchParams.get('modal_id'), musicVideo);
  await switchTheme(page, 'wecom').click();
  await expectTheme(page, 'wecom');
  await workspace(page).locator('.detail [data-region="media"]').waitFor();
  assert.equal(await liveVideo.getAttribute('data-fixture-media'), identity);
  assert.ok(Math.abs((await list.evaluate((element) => element.scrollTop)) - scroll) <= 1);

  await action(page, 'close').click();
  await liveVideo.waitFor({ state: 'detached' });
  assert.equal(await videoHandle.evaluate((video) => video.paused), true);
  assert.equal(new URL(page.url()).searchParams.has('modal_id'), false);
  await videoCard(page, musicVideo).waitFor();
  assert.ok(Math.abs((await list.evaluate((element) => element.scrollTop)) - scroll) <= 1);
  if (process.env.WORKSPACE_TEST_SCREENSHOT) {
    await page.screenshot({ path: process.env.WORKSPACE_TEST_SCREENSHOT });
  }
});

test('uses separate conversation shells, working Feishu groups, and a real attachment view', async (t) => {
  const page = await openFixture(t);
  const app = workspace(page);
  const channelMusic = app.locator('[data-channel-id]').filter({ hasText: '音乐' });
  const demoChannel = app.locator('[data-region="demo-channels"] [data-channel-id]').filter({ hasText: '内容评审群' });
  const groups = app.locator('.shell-groups');
  const messageVideo = app.locator(`.message-attachment[data-item-id="${firstVideo}"]`);
  await app.locator('.workroom[data-layout="wecom"]').waitFor();
  await app.locator('.channel-pane .global-search').waitFor();
  await app.locator('.shell-tools button[data-theme="wecom"]').waitFor();
  await groups.waitFor({ state: 'hidden' });
  await app.locator('.chat-subnav').waitFor({ state: 'hidden' });
  await messageVideo.waitFor();
  await captureTheme(page, 'wecom-wide');

  await switchTheme(page, 'feishu').click();
  await app.locator('.workroom[data-layout="feishu"]').waitFor();
  await groups.waitFor();
  await app.locator('.chat-subnav').waitFor();
  await messageVideo.waitFor();
  await captureTheme(page, 'feishu-wide');
  await groups.locator('[data-group="feeds"]').click();
  await channelMusic.waitFor();
  await demoChannel.waitFor({ state: 'hidden' });
  await groups.locator('[data-group="demo"]').click();
  await demoChannel.waitFor();
  await channelMusic.waitFor({ state: 'hidden' });
  await groups.locator('[data-group="all"]').click();
  await demoChannel.waitFor();
  await channelMusic.waitFor();

  await app.locator('[data-chat-tab="attachments"]').click();
  await app.locator(`.library-row[data-item-id="${firstVideo}"]`).waitFor();
  await messageVideo.waitFor({ state: 'hidden' });
  await app.locator('[data-chat-tab="messages"]').click();
  await messageVideo.waitFor();
  assert.equal(new URL(page.url()).pathname, '/jingxuan');
  await app.locator(`[data-media-id="${firstVideo}"] button[data-thread-item-id="${firstVideo}"]`).click();
  await page.waitForURL((url) => url.searchParams.get('modal_id') === firstVideo);
  await app.locator('.workroom.has-thread .detail .comments').getByText('这一段的节奏很好', { exact: true }).waitFor();
});

test('projects Douyin conversation and media data through both upstream renderers', async (t) => {
  const page = await openFixture(t, '/jingxuan/music', { viewport: { width: 1147, height: 650 } });
  const app = workspace(page);
  await videoCard(page, musicVideo).waitFor();
  await page.locator(`[data-aweme-id="${musicVideo}"] [data-e2e="video-author"]`).evaluate((node) => {
    node.textContent = '@ 音乐实验室 · 11月18日';
  });
  let nativePlayer;

  for (const [theme, prefix] of [['wecom', 'wecom'], ['feishu', 'im']]) {
    if (theme !== 'wecom') await switchTheme(page, theme).click();
    await expectTheme(page, theme);
    const selected = app.locator(`button.${prefix}-conv[aria-current="true"]`);
    await selected.locator(`.${prefix}-conv-top .${prefix}-conv-name`).filter({ hasText: /^音乐$/ }).waitFor();
    const timestamp = selected.locator(`.${prefix}-conv-time`).filter({ hasText: /^11月18日$/ });
    await timestamp.waitFor();
    await selected.locator(`.${prefix}-conv-msg`)
      .filter({ hasText: /^音乐实验室：琴房排练室的即兴合奏$/ }).waitFor();
    const pane = await app.locator('.channel-pane').boundingBox();
    const timestampBox = await timestamp.boundingBox();
    const badgeBox = await app.locator(`[data-region="demo-channels"] .${prefix}-conv-badge`).first().boundingBox();
    assert.ok(pane && timestampBox && badgeBox);
    assert.ok(timestampBox.x + timestampBox.width <= pane.x + pane.width + 1, `${theme} timestamp fits its conversation pane`);
    assert.ok(badgeBox.x + badgeBox.width <= pane.x + pane.width + 1, `${theme} unread badge fits its conversation pane`);

    const message = app.locator(`article.${prefix}-msg[data-media-id="${musicVideo}"]`);
    await message.locator(`.${prefix}-msg-name`).filter({ hasText: /^音乐实验室$/ }).waitFor();
    await message.locator(`.${prefix}-msg-meta`).filter({ hasText: /11月18日/ }).waitFor();
    const attachment = message.locator(`button[data-item-id="${musicVideo}"]`);
    await attachment.getByText('琴房排练室的即兴合奏', { exact: true }).waitFor();
    const replyLabel = message.locator(`button[data-thread-item-id="${musicVideo}"] span`);
    const textLines = await replyLabel.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getClientRects().length;
    });
    assert.equal(textLines, 1, `${theme} comment action stays on one line`);

    if (theme === 'wecom') {
      await attachment.click();
      await page.waitForURL((url) => url.searchParams.get('modal_id') === musicVideo);
      nativePlayer = await page.locator('[data-dw-native-player] video').elementHandle();
    } else {
      await message.locator('.video-inline-anchor [data-region="media"]').waitFor();
      assert.ok(await page.locator('[data-dw-native-player] video').evaluate((video, original) => video === original, nativePlayer));
    }
    assert.equal(new URL(page.url()).origin, douyin);
  }

  const unread = app.locator('button[data-channel-filter="unread"]');
  const all = app.locator('button[data-channel-filter="all"]');
  const feedRows = app.locator('[data-region="channels"] .im-conv');
  const demoRows = app.locator('[data-region="demo-channels"] .im-conv');
  const videoURL = page.url();
  await unread.click();
  assert.equal(await unread.getAttribute('aria-pressed'), 'true');
  assert.equal(await feedRows.count(), 0);
  assert.equal(await demoRows.count(), 2);
  assert.equal(await demoRows.locator('.im-conv-badge').count(), 2);
  await all.click();
  assert.equal(await all.getAttribute('aria-pressed'), 'true');
  await feedRows.locator('.im-conv-name').filter({ hasText: /^音乐$/ }).waitFor();
  assert.equal(await demoRows.count(), 2);
  assert.equal(page.url(), videoURL);
});

test('uses the native curated cover interaction and fits a long detail title inside the viewport', async (t) => {
  const page = await openFixture(t);
  const title = '这是一段抖音精选可能出现的超长原生视频标题'.repeat(12);
  await page.evaluate(({ id, title }) => {
    const oldCard = document.querySelector(`[data-e2e="video-card"][data-aweme-id="${id}"]`);
    const wrapper = document.createElement('div');
    wrapper.className = 'discover-video-card-item';
    wrapper.dataset.awemeId = id;
    const nativeLink = document.createElement('div');
    nativeLink.className = 'jingxuanVideoCard';
    nativeLink.setAttribute('href', `/video/${id}`);
    const cover = oldCard.querySelector('img').cloneNode(true);
    cover.className = 'discover-video-card-img';
    cover.alt = title;
    cover.addEventListener('click', () => {
      oldCard.click();
      const heading = document.querySelector('[data-e2e="video-detail"] [data-e2e="video-desc"]');
      if (heading) heading.textContent = title;
    });
    nativeLink.append(cover);
    wrapper.append(nativeLink);
    oldCard.replaceWith(wrapper);
  }, { id: firstVideo, title });
  const card = videoCard(page, firstVideo);
  await card.filter({ hasText: title.slice(0, 30) }).click();
  await page.waitForURL(`**/jingxuan?modal_id=${firstVideo}`);
  await switchTheme(page, 'feishu').click();
  const box = await workspace(page).locator('[data-region="media"]').boundingBox();
  assert.ok(box && box.x + box.width <= page.viewportSize().width + 1);
  const close = await action(page, 'close').boundingBox();
  assert.ok(close && close.x + close.width <= page.viewportSize().width + 1);
  await action(page, 'close').click();
  await page.waitForURL(`${douyin}/jingxuan`);
});

test('restores the original site and remembers an appearance across reloads without privileged grants', async (t) => {
  const page = await openFixture(t, '/jingxuan', { useGrants: false });
  await expectTheme(page, 'wecom');
  await switchTheme(page, 'feishu').click();
  await expectTheme(page, 'feishu');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expectTheme(page, 'feishu');
  await switchTheme(page, 'native').click();
  await workspace(page).waitFor({ state: 'hidden' });
  await page.locator('#douyin-navigation').waitFor({ state: 'visible' });
  await page.getByRole('tab', { name: '音乐' }).click();
  await page.waitForURL('**/jingxuan/music');
  await page.locator(`[data-e2e="video-card"][data-aweme-id="${musicVideo}"]`).waitFor({ state: 'visible' });
  await page.locator('#douyin-workspace-resume').click();
  await expectTheme(page, 'feishu');
  await videoCard(page, musicVideo).waitFor();
});

test('delegates search to the native site and opens a video from the result list', async (t) => {
  const page = await openFixture(t);
  const search = workspace(page).getByRole('searchbox', { name: '搜索抖音内容' });
  await search.fill('建筑笔记');
  await search.press('Enter');
  await page.waitForURL((url) => decodeURIComponent(url.pathname) === '/search/建筑笔记');
  await workspace(page).getByText('搜索结果 建筑笔记', { exact: true }).waitFor();
  await videoCard(page, '7420000000000000051').click();
  await page.waitForURL((url) => url.searchParams.get('modal_id') === '7420000000000000051');
  await page.locator('[data-e2e="video-detail"] video').waitFor({ state: 'attached' });
});

test('keeps the native gallery available through the same detail flow', async (t) => {
  const page = await openFixture(t);
  await videoCard(page, '7420000000000000003').click();
  await page.waitForURL((url) => url.searchParams.get('modal_id') === '7420000000000000003');
  await page.locator('[data-dw-native-player] [alt="蓝门的第一张图"], [data-dw-native-player][data-e2e="photo-player"] [alt="蓝门的第一张图"]').first().waitFor({ state: 'visible' });
  await switchTheme(page, 'feishu').click();
  assert.equal(await page.locator('[data-e2e="photo-player"] img').count(), 2);
  await action(page, 'close').click();
  await page.locator('[data-e2e="photo-player"]').waitFor({ state: 'detached' });
});

test('attaches recommendation controls to native next/previous and avoids duplicate history cards', async (t) => {
  const page = await openFixture(t);
  await chooseChannel(page, /推荐/);
  await page.waitForURL((url) => url.searchParams.has('recommend'));
  const first = '7420000000000000041';
  const second = '7420000000000000042';
  await videoCard(page, first).waitFor();
  await action(page, 'next').click();
  await videoCard(page, second).waitFor();
  assert.equal((await state(page)).recommendIndex, 1);
  await action(page, 'previous').click();
  await page.waitForFunction(() => window.fixture.snapshot().recommendIndex === 0);
  assert.equal(await videoCard(page, first).count(), 1);
  assert.equal(await videoCard(page, second).count(), 1);
});

test('shows live nested replies and submits only the explicit target through the native editor', async (t) => {
  const page = await openFixture(t);
  const app = workspace(page);
  await videoCard(page, firstVideo).click();
  await action(page, 'open-comments').click();
  const wecomComment = app.locator(`li[data-comment-id="${commentParent}"] > .wecom-msg`);
  await wecomComment.locator('.wecom-msg-name').filter({ hasText: /^河岸同学$/ }).waitFor();
  await wecomComment.locator('.wecom-msg-meta').filter({ hasText: /昨天/ }).waitFor();
  await wecomComment.getByText('这一段的节奏很好', { exact: true }).waitFor();
  await app.locator(`[data-expand-comment="${commentParent}"]`).click();
  await app.locator(`[data-comment-id="${commentParent}"] [data-comment-id="${commentChild}"]`)
    .getByText('我也喜欢这个机位', { exact: true }).waitFor();
  await app.locator(`[data-reply-comment="${commentChild}"]`).click();
  const editor = app.locator('textarea[aria-label="评论正文"]');
  await editor.fill('回给子评论的集成测试文本');
  await captureTheme(page, 'wecom-thread-wide');
  await switchTheme(page, 'feishu').click();
  await expectTheme(page, 'feishu');
  assert.equal(await editor.inputValue(), '回给子评论的集成测试文本');
  const imChild = app.locator(`li.im-msg[data-comment-id="${commentParent}"] li.im-msg[data-comment-id="${commentChild}"]`);
  await imChild.locator('.im-msg-name').filter({ hasText: /^晚风同学$/ }).waitFor();
  await imChild.locator('.im-msg-meta').filter({ hasText: /昨天/ }).waitFor();
  await imChild.getByText('我也喜欢这个机位', { exact: true }).waitFor();
  const player = page.locator('[data-dw-native-player] video');
  const identity = await player.getAttribute('data-fixture-media');
  await app.locator('.workroom[data-layout="feishu"].has-thread .detail .comments').waitFor();
  await action(page, 'close-thread').click();
  await app.locator('.detail .comments').waitFor({ state: 'hidden' });
  await app.locator('.video-inline-anchor [data-region="media"]').waitFor();
  assert.equal(await player.getAttribute('data-fixture-media'), identity);
  await app.locator(`button[data-thread-item-id="${firstVideo}"]`).click();
  await app.locator('.workroom[data-layout="feishu"].has-thread .detail .comments').waitFor();
  assert.equal(await editor.inputValue(), '回给子评论的集成测试文本');
  await app.locator('.reply-preview').getByText(/晚风同学/).waitFor();
  assert.deepEqual((await state(page)).submissions, []);
  if (process.env.WORKSPACE_DETAIL_SCREENSHOT) {
    await page.screenshot({ path: process.env.WORKSPACE_DETAIL_SCREENSHOT });
  }
  await captureTheme(page, 'feishu-thread-wide');
  await action(page, 'send').click();
  await page.waitForFunction(() => window.fixture.snapshot().submissions.length === 1);
  assert.deepEqual((await state(page)).submissions, [{
    videoId: firstVideo, text: '回给子评论的集成测试文本', replyTo: commentChild,
  }]);
  await workspace(page).getByText('回给子评论的集成测试文本', { exact: true }).waitFor();
});

test('keeps native comments operational but visually suppressed until Original is restored', async (t) => {
  const page = await openFixture(t);
  await videoCard(page, firstVideo).click();
  await action(page, 'open-comments').click();
  await workspace(page).getByText('这一段的节奏很好', { exact: true }).waitFor();
  const sourcePane = page.locator('#videoSideCard');
  const inspect = (node) => {
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    return { opacity: style.opacity, pointers: style.pointerEvents, width: rect.width, height: rect.height };
  };
  const masked = await sourcePane.evaluate(inspect);
  assert.equal(masked.opacity, '0');
  assert.equal(masked.pointers, 'none');
  assert.ok(masked.width > 0 && masked.height > 0, 'The adapter still needs mounted native comment nodes');
  assert.equal(await sourcePane.locator('textarea').count(), 1);
  await switchTheme(page, 'native').click();
  await workspace(page).waitFor({ state: 'hidden' });
  await sourcePane.waitFor();
  const original = await sourcePane.evaluate(inspect);
  assert.equal(original.opacity, '1');
  assert.notEqual(original.pointers, 'none');
  assert.ok(original.width > 0 && original.height > 0);
  assert.deepEqual((await state(page)).submissions, []);
});

test('clips the inline player at the Feishu scroll boundary and preserves it offscreen at 1147×519', async (t) => {
  const page = await openFixture(t, '/jingxuan/music', { viewport: { width: 1147, height: 519 } });
  const app = workspace(page);
  await app.locator('.workroom[data-layout="wecom"]').waitFor();
  await captureTheme(page, 'wecom-1147x519');
  await switchTheme(page, 'feishu').click();
  await app.locator('.workroom[data-layout="feishu"]').waitFor();
  await videoCard(page, musicVideo).click();
  const viewport = page.viewportSize();
  const inlineSlot = app.locator('.video-inline-anchor [data-region="media"]');
  await inlineSlot.waitFor();
  const slotBox = await inlineSlot.boundingBox();
  assert.ok(slotBox && slotBox.x >= 0 && slotBox.x + slotBox.width <= viewport.width + 1);
  const player = page.locator('[data-dw-native-player] video');
  const original = await player.elementHandle();
  await player.evaluate(async (video) => {
    video.currentTime = 12;
    await video.play();
  });
  await captureTheme(page, 'feishu-inline-1147x519');
  const stream = app.locator('.stream-scroll');
  const geometry = await stream.evaluate((scroller) => {
    const slot = scroller.querySelector('.video-inline-anchor [data-region="media"]');
    scroller.scrollTop += slot.getBoundingClientRect().top - scroller.getBoundingClientRect().top + 24;
    return { height: slot.getBoundingClientRect().height };
  });
  await page.waitForFunction(() => {
    const native = document.querySelector('[data-dw-native-player][data-dw-player-placed]');
    const topClip = native && getComputedStyle(native).clipPath.match(/^inset\(([\d.]+)px/);
    return Number(topClip?.[1]) >= 20;
  });
  const clipped = await page.locator('[data-dw-native-player][data-dw-player-placed]').boundingBox();
  assert.ok(clipped && Math.abs(clipped.height - geometry.height) <= 2, 'The unoccluded part keeps native video scale');
  await stream.evaluate((scroller) => { scroller.scrollTop = scroller.scrollHeight; });
  await page.locator('[data-dw-native-player][data-dw-player-suppressed]').waitFor({ state: 'attached' });
  assert.ok(await player.evaluate((video, identity) => video === identity && !video.paused && video.currentTime >= 12, original));
  await stream.evaluate((scroller) => { scroller.scrollTop = 0; });
  await page.locator('[data-dw-player-placed]:not([data-dw-player-suppressed])').waitFor({ state: 'attached' });
  await app.locator(`button[data-thread-item-id="${musicVideo}"]`).click();
  const drawer = app.locator('.workroom.has-thread .detail');
  await drawer.waitFor();
  const drawerBox = await drawer.boundingBox();
  assert.ok(drawerBox && drawerBox.x >= 0 && drawerBox.x + drawerBox.width <= viewport.width + 1);
  await captureTheme(page, 'feishu-thread-1147x519');
});

test('expands nested replies when the native listener is attached inside the button', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=inner-expansion');
  await videoCard(page, firstVideo).click();
  await action(page, 'open-comments').click();
  const thread = workspace(page).locator(`[data-comment-id="${commentParent}"]`);
  await thread.getByRole('button', { name: '查看 2 条回复' }).click();
  await thread.locator(`[data-comment-id="${commentChild}"]`).waitFor({ timeout: 2500 });
});

test('never simulates a successful post for a guest with no native editor', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=guest');
  await videoCard(page, firstVideo).click();
  await action(page, 'open-comments').click();
  await workspace(page).getByText('这一段的节奏很好', { exact: true }).waitFor();
  const send = action(page, 'send');
  assert.ok(await send.count() === 0 || await send.isDisabled());
  assert.deepEqual((await state(page)).submissions, []);
});

test('waits for standalone details to hydrate and triggers lazy native comments', async (t) => {
  const page = await openFixture(t, `/video/${firstVideo}?fixture=late-detail`);
  await expectTheme(page, 'wecom');
  await page.locator('[data-dw-player-placed] video').waitFor({ state: 'attached' });
  await action(page, 'open-comments').click();
  await workspace(page).getByText('这一段的节奏很好', { exact: true }).waitFor();
  assert.deepEqual((await state(page)).submissions, []);
});

test('hands an open login prompt back to the real site without replacing the player', async (t) => {
  const page = await openFixture(t);
  await videoCard(page, firstVideo).click();
  await page.locator('[data-dw-player-placed] video').waitFor();
  const video = page.locator('[data-dw-native-player] video');
  await video.evaluate((node) => node.dataset.fixtureKept = 'yes');
  await page.evaluate(() => {
    const prompt = document.createElement('div');
    prompt.id = 'fixture-login-prompt';
    prompt.style.cssText = 'position:fixed;inset:200px auto auto 300px;background:white;padding:48px;z-index:9999';
    for (const text of ['登录后免费畅享高清视频', '扫码登录', '密码登录']) {
      const label = document.createElement('div');
      label.textContent = text;
      prompt.append(label);
    }
    document.body.append(prompt);
  });
  await workspace(page).getByText(/抖音打开了登录窗口/).waitFor();
  assert.equal(await video.getAttribute('data-fixture-kept'), 'yes');
  await action(page, 'login').filter({ visible: true }).click();
  assert.equal(await workspace(page).count(), 0);
  await page.locator('#fixture-login-prompt').waitFor();
  await page.evaluate(() => document.querySelector('#fixture-login-prompt').remove());
  await page.locator('#douyin-workspace-resume').click();
  await expectTheme(page, 'wecom');
  assert.equal(await page.locator('[data-dw-player-placed] video').getAttribute('data-fixture-kept'), 'yes');
});

test('retains the draft when the native editor names the wrong reply target and supports contenteditable', async (t) => {
  const page = await openFixture(t, '/jingxuan?fixture=rich');
  await videoCard(page, firstVideo).click();
  await action(page, 'open-comments').click();
  await workspace(page).locator(`[data-expand-comment="${commentParent}"]`).click();
  await workspace(page).locator(`[data-reply-comment="${commentChild}"]`).click();
  const editor = workspace(page).locator('textarea[aria-label="评论正文"]');
  await editor.fill('验证原生富文本回复对象');
  await action(page, 'send').click();
  await workspace(page).locator('.compose-status').getByText(/无法确认原生回复对象/).waitFor();
  assert.equal(await editor.inputValue(), '验证原生富文本回复对象');
  assert.deepEqual((await state(page)).submissions, []);

  await action(page, 'cancel-reply').click();
  await action(page, 'send').click();
  await workspace(page).locator('.compose-status').getByText(/回复.*草稿|请先.*回复|原生.*回复/).waitFor();
  assert.equal(await editor.inputValue(), '验证原生富文本回复对象');
  assert.deepEqual((await state(page)).submissions, [], 'A previously selected native reply must not receive a top-level draft');

  const correctId = '8300000000000000003';
  await workspace(page).locator(`[data-reply-comment="${correctId}"]`).click();
  await action(page, 'send').click();
  await page.waitForFunction(() => window.fixture.snapshot().submissions.length === 1);
  assert.deepEqual((await state(page)).submissions, [{
    videoId: firstVideo, text: '验证原生富文本回复对象', replyTo: correctId,
  }]);
});

test('adds document and third chat themes through the menu and keeps demo conversations local', async (t) => {
  const page = await openFixture(t);
  await expectTheme(page, 'wecom');
  await action(page, 'theme-menu').click();
  await switchTheme(page, 'dingtalk').click();
  await expectTheme(page, 'dingtalk');
  await videoCard(page, firstVideo).waitFor();
  await action(page, 'theme-menu').click();
  await switchTheme(page, 'library').click();
  await expectTheme(page, 'library');
  await videoCard(page, firstVideo).waitFor();
  await action(page, 'theme-menu').click();
  await workspace(page).getByRole('combobox', { name: '外观' }).selectOption('dark');
  await page.locator('#douyin-workspace[data-color-mode="dark"]').waitFor();
  await switchTheme(page, 'wecom').click();
  await expectTheme(page, 'wecom');
  assert.equal(await workspace(page).getAttribute('data-color-mode'), 'dark');
  const initialURL = page.url();
  const reviewChannel = workspace(page).locator('[data-region="demo-channels"] [data-channel-id]').filter({ hasText: '内容评审群' });
  await reviewChannel.locator('[aria-label="2 条未读"]').waitFor();
  await reviewChannel.click();
  await workspace(page).locator('[data-region="demo"]').waitFor();
  await reviewChannel.locator('.unread').waitFor({ state: 'detached' });
  await workspace(page).locator('.demo-compose textarea').fill('这条消息留在本地');
  await action(page, 'send').click();
  await workspace(page).locator('[data-region="demo"]').getByText('这条消息留在本地', { exact: true }).waitFor();
  assert.equal(page.url(), initialURL);
  assert.deepEqual((await state(page)).submissions, []);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await reviewChannel.click();
  await workspace(page).locator('[data-region="demo"]').getByText('这条消息留在本地', { exact: true }).waitFor();
});
