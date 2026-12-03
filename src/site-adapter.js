function siteText(node) {
  return (typeof node === 'string' ? node : node?.textContent || '').replace(/[\u200b\ufeff]/g, '').replace(/\s+/g, ' ').trim();
}

function siteButton(root, label, selector = 'button,[role="button"],a') {
  if (!root) return null;
  return [...root.querySelectorAll(selector)].find((node) =>
    !node.disabled && node.getAttribute('aria-disabled') !== 'true' &&
    label.test(node.getAttribute('aria-label') || node.getAttribute('title') || siteText(node)),
  ) || null;
}

function siteClick(control) {
  if (!control?.isConnected || control.disabled || control.getAttribute('aria-disabled') === 'true') return false;
  control.click();
  return true;
}

function siteImage(node, base) {
  const image = node?.matches?.('img') ? node : node?.querySelector('img');
  return workspaceSiteURL(image?.getAttribute('data-actualsrc') || image?.currentSrc ||
    image?.getAttribute('src') || image?.getAttribute('data-src'), base)?.href || '';
}

function siteEditorValue(editor) {
  return typeof editor?.value === 'string' ? editor.value : editor?.textContent || '';
}

function siteReplyHint(hint, author) {
  if (!author) return false;
  const match = siteText(hint).match(/^回复\s*(?:给\s*)?[@＠]?\s*(.+?)\s*[:：]?$/);
  return match?.[1] === author;
}

function setSiteEditor(page, editor, text) {
  if (siteText(siteEditorValue(editor)) === siteText(text)) return true;
  if (editor.matches('textarea,input')) {
    const prototype = editor.matches('textarea') ? page.HTMLTextAreaElement.prototype : page.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(editor, text);
    editor.dispatchEvent(new page.InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: text }));
    return siteText(siteEditorValue(editor)) === siteText(text);
  }
  if (!editor.isContentEditable) return false;
  const transfer = new page.DataTransfer();
  transfer.setData('text/plain', text);
  if (!siteText(siteEditorValue(editor)) && !editor.dispatchEvent(new page.ClipboardEvent('paste', {
    clipboardData: transfer, bubbles: true, composed: true, cancelable: true,
  }))) return true;
  editor.focus({ preventScroll: true });
  const selection = editor.getRootNode().getSelection?.() || page.getSelection();
  const range = page.document.createRange();
  range.selectNodeContents(editor);
  selection?.removeAllRanges();
  selection?.addRange(range);
  page.document.execCommand('insertText', false, text);
  return siteText(siteEditorValue(editor)) === siteText(text);
}

function scrollSiteEnd(page, element) {
  let scroll = element;
  while (scroll && scroll !== page.document.body) {
    if (/auto|scroll|overlay/.test(page.getComputedStyle(scroll).overflowY) &&
        scroll.scrollHeight > scroll.clientHeight + 2) break;
    scroll = scroll.parentElement;
  }
  if (!scroll || scroll === page.document.body) scroll = page.document.scrollingElement;
  if (!scroll) return false;
  const bottom = scroll.scrollHeight - scroll.clientHeight;
  scroll.scrollTop = bottom;
  scroll.dispatchEvent(new page.Event('scroll', { bubbles: true }));
  return bottom > 0;
}

function createNativeSiteAdapter(site, native, onChange, page) {
  const { document, location } = page;
  const isTop = page.top === page.self;
  const cacheKey = `douyin-content-workspace:feed:${site.id}`;
  const feeds = new Map();
  const pending = new Map();
  const receipts = new Map();
  let state;
  let current = {};
  let comments = new Map();
  let observer;
  let running = false;
  let timer;
  let watchdog;
  let signature = '';
  let lastFeed;
  let savedFingerprint = '';
  let lastAction = 0;
  let refreshRequest;
  let refreshFailed = false;
  let sending = false;
  let previousAddress = '';
  let routeSince = 0;
  let observedRoots = new WeakSet();

  function saveFeed(items, route) {
    if (!isTop || !items.length) return;
    lastFeed = { items: items.slice(0, 80), channel: route.channel, href: location.href };
    const value = JSON.stringify(lastFeed);
    if (value === savedFingerprint) return;
    savedFingerprint = value;
    try { page.sessionStorage.setItem(cacheKey, value); } catch { /* memory cache remains available */ }
  }

  function savedFeed() {
    if (!isTop) return null;
    if (lastFeed !== undefined) return lastFeed;
    try {
      const saved = JSON.parse(page.sessionStorage.getItem(cacheKey) || 'null');
      lastFeed = saved && Array.isArray(saved.items) ? saved : null;
    } catch { lastFeed = null; }
    return lastFeed;
  }

  function read() {
    const route = native.route();
    if (previousAddress !== location.href) {
      previousAddress = location.href;
      routeSince = Date.now();
      lastAction = 0;
      refreshRequest = undefined;
      refreshFailed = false;
    }
    let items = [];
    let active = null;
    let discussion = {};
    let feed = {};
    let detail = {};
    if (route.kind === 'detail') {
      const saved = savedFeed();
      if (saved?.channel) route.channel = saved.channel;
      detail = native.detail(route);
      active = detail.item || null;
      if (active) discussion = native.comments(detail) || {};
      const list = new Map((saved?.items || detail.items || []).map((item) => [item.id, item]));
      if (active && !list.has(active.id)) list.set(active.id, active);
      items = [...list.values()];
    } else if (route.kind === 'curated' || route.kind === 'search') {
      feed = native.feed(route);
      const key = `${route.channel}:${route.query || ''}`;
      // Keep the existing batch visible until the native control returns new cards.
      const refreshed = refreshRequest && feed.items?.some((item) => !refreshRequest.before.has(item.id));
      const list = (refreshed ? undefined : feeds.get(key)) || new Map();
      if (refreshed || (refreshRequest && Date.now() >= refreshRequest.deadline)) {
        refreshFailed = !refreshed;
        refreshRequest = undefined;
      }
      for (const item of feed.items || []) list.set(item.id, item);
      if (list.size > 300) list.delete(list.keys().next().value);
      feeds.set(key, list);
      if (feeds.size > 8) feeds.delete(feeds.keys().next().value);
      items = [...list.values()];
      saveFeed(items, route);
    }

    comments = new Map();
    function projectRow({ node, replies = [], ...row }) {
      comments.set(row.id, { node, row });
      return { ...row, replies: replies.map(projectRow) };
    }
    const rows = (discussion.rows || []).map(projectRow);
    if (observer) {
      for (const root of discussion.roots || []) {
        if (!root || observedRoots.has(root)) continue;
        observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true,
          attributeFilter: ['disabled', 'aria-disabled', 'contenteditable', 'hidden'] });
        observedRoots.add(root);
      }
    }
    for (const [key, submission] of pending) {
      if (submission.videoId !== active?.id) continue;
      if (submission.editor.isConnected && submission.editor.getAttribute('contenteditable') === 'false' &&
          siteText(siteEditorValue(submission.editor)) === submission.message) continue;
      const posted = [...comments.values()].find(({ row }) =>
        !submission.before.has(row.id) && siteText(row.text) === submission.message &&
        (submission.threadId ? row.parentId === submission.threadId : !row.parentId));
      if (posted) {
        receipts.set(key, { key, videoId: active.id, commentId: posted.row.id, threadId: submission.threadId });
        if (receipts.size > 24) receipts.delete(receipts.keys().next().value);
        pending.delete(key);
      }
    }

    if (detail.player !== current.player) current.player?.removeAttribute('data-dw-native-player');
    if (running && !detail.player?.hasAttribute('data-dw-native-player')) detail.player?.setAttribute('data-dw-native-player', '');
    if (discussion.panel !== current.discussion?.panel) current.discussion?.panel?.removeAttribute('data-dw-native-comments');
    if (running && !discussion.panel?.hasAttribute('data-dw-native-comments')) discussion.panel?.setAttribute('data-dw-native-comments', '');
    current = { ...detail, feed, discussion };
    const loading = route.kind !== 'other' && !active && !items.length && !feed.ended;
    return {
      route, items, active, channels: site.channels, compatible: route.kind !== 'other',
      accountAvatar: native.accountAvatar?.(),
      loading, mediaKind: active?.kind, nativeDetail: Boolean(detail.player),
      nativePageReady: !loading, feedState: feed.ended ? 'ended' : feed.loading ? 'loading' : 'ready',
      canLoadMore: Boolean(items.length && !feed.ended && feed.container),
      canRefreshFeed: Boolean(feed.refresh),
      feedRefreshState: refreshRequest ? 'loading' : refreshFailed ? 'retry' : 'ready',
      nativeLogin: Boolean(detail.login), comments: rows,
      commentsOpen: Boolean(discussion.panel && (rows.length || discussion.open)),
      commentsState: rows.length ? 'ready' : discussion.login ? 'login' :
        discussion.ended ? 'empty' : discussion.panel ? 'loading' : 'closed',
      canOpenComments: Boolean(discussion.panel || detail.commentsButton),
      canLoadMoreComments: Boolean(discussion.more || discussion.next),
      canCompose: Boolean((rows.some((row) => row.canReply || row.replies.some((reply) => reply.canReply)) ||
        native.editor(discussion.panel)) && !detail.login && !discussion.login),
      confirmedReplies: [...receipts.values()].filter((receipt) => receipt.videoId === active?.id),
    };
  }

  function update() {
    timer = undefined;
    if (!running) return;
    state = read();
    const next = JSON.stringify(state);
    if (next === signature) return;
    signature = next;
    onChange();
  }

  function schedule() {
    if (running && !timer) timer = page.setTimeout(update, 90);
  }

  function start() {
    if (running) return state;
    running = true;
    signature = '';
    observedRoots = new WeakSet();
    observer = new page.MutationObserver(schedule);
    observer.observe(document.body || document.documentElement, {
      subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ['href', 'src', 'hidden', 'aria-busy', 'contenteditable'],
    });
    page.addEventListener('popstate', schedule);
    page.addEventListener('loadedmetadata', schedule, true);
    // Feed routes can change through history.replaceState and an open shadow root can hydrate silently.
    watchdog = page.setInterval(() => {
      if (location.href !== previousAddress || pending.size || refreshRequest || (!state?.nativePageReady && Date.now() - routeSince < 18000) ||
          (state?.route.kind === 'detail' && !state.commentsOpen)) schedule();
    }, 550);
    update();
    return state;
  }

  function stop() {
    if (!running) return;
    running = false;
    observer.disconnect();
    observer = undefined;
    page.removeEventListener('popstate', schedule);
    page.removeEventListener('loadedmetadata', schedule, true);
    page.clearInterval(watchdog);
    page.clearTimeout(timer);
    timer = undefined;
    refreshRequest = undefined;
    refreshFailed = false;
    current.player?.removeAttribute('data-dw-native-player');
    current.discussion?.panel?.removeAttribute('data-dw-native-comments');
  }

  function destroy() {
    stop();
    pending.clear();
    receipts.clear();
    comments.clear();
  }

  function go(value) {
    const url = workspaceSiteURL(value, location.href);
    if (!url || !site.hosts.includes(url.hostname)) return false;
    if (url.href !== location.href) location.assign(url.href);
    return true;
  }

  function open(item, inPlace) {
    if (!workspaceContent(item?.url, location.href)) return false;
    return inPlace || go(item.url);
  }

  function close() {
    pause();
    if (native.route().kind === 'detail') return go(savedFeed()?.href || site.home);
    return true;
  }

  function pause() {
    current.player?.querySelector('video')?.pause();
  }

  function more() {
    if (!state?.canLoadMore || current.feed.loading || refreshRequest || Date.now() - lastAction < 550) return false;
    lastAction = Date.now();
    const loaded = siteClick(current.feed.more) || scrollSiteEnd(page, current.feed.container);
    schedule();
    return loaded;
  }

  function refreshFeed() {
    if (!current.feed.refresh || refreshRequest || Date.now() - lastAction < 550) return false;
    const before = new Set(current.feed.items.map(({ id }) => id));
    if (!siteClick(current.feed.refresh)) return false;
    lastAction = Date.now();
    refreshRequest = { before, deadline: lastAction + 10000 };
    refreshFailed = false;
    schedule();
    return true;
  }

  function openComments() {
    if (current.discussion.panel) {
      current.discussion.panel.scrollIntoView({ block: 'start' });
      schedule();
      return true;
    }
    if (!siteClick(current.commentsButton)) return false;
    schedule();
    return true;
  }

  function expandComment(id) {
    const target = comments.get(id);
    const opened = Boolean(target && siteClick(native.expandReply(target.node)));
    if (opened) schedule();
    return opened;
  }

  function moreComments() {
    const { next, panel, sentinel } = current.discussion;
    const loaded = siteClick(next);
    if (!loaded && sentinel) sentinel.scrollIntoView({ block: 'nearest' });
    schedule();
    return loaded || Boolean(sentinel) || (panel && scrollSiteEnd(page, panel));
  }

  function waitFor(check, timeout) {
    const end = Date.now() + timeout;
    return new Promise((resolve) => {
      function poll() {
        const result = check();
        if (result || Date.now() >= end || !running) resolve(result);
        else page.setTimeout(poll, 80);
      }
      poll();
    });
  }

  async function reply(text, commentId) {
    const message = siteText(text);
    const active = state?.active;
    if (!message || !active || sending) return { ok: false, reason: '评论输入框尚未就绪，草稿已保留。' };
    const key = JSON.stringify([active.id, commentId || '', text.trim()]);
    if (pending.has(key)) return { ok: false, pending: true, reason: '原站还在确认这条回复。' };
    const selected = commentId ? comments.get(commentId) : null;
    if (commentId && !selected) return { ok: false, reason: '原评论已变化，请重新选择回复对象。' };
    const address = location.href;
    const stillCurrent = () => running && location.href === address && state?.active?.id === active.id;
    const before = new Set(comments.keys());
    const threadId = selected?.row.parentId || selected?.row.id;
    sending = true;
    try {
      const prior = native.editor(current.discussion.panel);
      if (selected && !siteClick(native.replyButton(selected.node))) {
        return { ok: false, reason: '原站未开放此评论的回复入口，草稿已保留。' };
      }
      let bound;
      const verifiedEditor = () => native.editor(current.discussion.panel, selected, prior, bound);
      const editor = await waitFor(() => stillCurrent() && verifiedEditor(), 1600);
      bound = editor;
      if (!editor || !setSiteEditor(page, editor, text.trim())) {
        return { ok: false, reason: '原站回复框尚未就绪，草稿已保留。' };
      }
      const control = await waitFor(() => stillCurrent() && siteText(siteEditorValue(editor)) === message &&
        verifiedEditor() === editor && native.sendButton(editor), 1400);
      if (!control || !stillCurrent() || verifiedEditor() !== editor ||
          siteText(siteEditorValue(editor)) !== message || !siteClick(control)) {
        return { ok: false, reason: '原站回复对象或发送状态已变化，草稿已保留。' };
      }
      pending.set(key, { videoId: active.id, before, threadId, message, editor });
      if (pending.size > 80) pending.delete(pending.keys().next().value);
      receipts.delete(key);
      schedule();
      const posted = await waitFor(() => receipts.get(key), 12000);
      return posted ? { ok: true, posted } :
        { ok: false, pending: true, reason: '原站还在确认回复，确认后会显示在这里。' };
    } finally {
      sending = false;
    }
  }

  return {
    start, stop, destroy, read, getSnapshot: () => state || read(), open, close, pause, more, refreshFeed,
    navigate: (channel) => go(channel?.href),
    search: (query) => go(site.search(query)),
    openComments, revealComments: openComments, expandComment, moreComments,
    expandContent: () => siteClick(current.expandButton),
    commentPage: () => state?.active?.url,
    login: () => native.login(),
    hasPendingReply: (id) => [...pending.values()].some((submission) => submission.videoId === id),
    reply,
  };
}
