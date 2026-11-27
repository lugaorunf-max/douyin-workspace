function createPristineFeishu(doc, actions) {
  const frame = doc.defaultView;
  const settings = new Map([['x-im-skin', 'feishu']]);
  const events = new AbortController();
  const drafts = new Map();
  const nothing = () => {};
  const none = () => [];
  const unsupported = async () => ({ ok: false, msg: '这个入口暂无抖音对应操作' });
  let model = {};
  let channelKey = '';
  let draftKey = '';
  let threadId = '';
  let dismissedThread = '';
  let branchId = '';
  let requestedComments = '';
  let unreadOnly = false;
  let dockedMedia = null;
  let revealMediaFor = '';
  let pending = false;
  let pendingReply;
  let observedDrawer;
  let lastCommentPageAt = 0;
  let lastFeedPageAt = 0;
  let feedSignature;
  let detailPinId;
  let detailSignature;
  let listSignature;
  let lastStatus;
  let externalSettings = false;
  const get = (selector, root = doc) => root?.querySelector(selector);
  const key = (value) => String(value ?? '');

  function trustedMedia(value) {
    if (!value) return '';
    try {
      const url = new URL(value, 'https://www.douyin.com');
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
    } catch { return ''; }
  }

  function transcript(comments = model.comments, includeReplies = true) {
    const out = [];
    function walk(comments, parent) {
      for (const comment of comments || []) {
        const id = key(comment.id);
        const who = comment.author || comment.name || '抖音用户';
        out.push({
          id, name: who, handle: who, text: comment.text || '', time: comment.time || '',
          avatar: trustedMedia(comment.avatar), replyCount: comment.replyCount || 0,
          likeCount: comment.likes || '', comment,
          photos: comment.media ? [trustedMedia(comment.media)].filter(Boolean) : [],
          ...(parent ? { replyRef: { handle: parent.handle, href: `#${parent.id}`, snippet: parent.text.slice(0, 64) } } : {}),
        });
        if (includeReplies) walk(comment.replies, out.at(-1));
      }
    }
    walk(comments);
    return out;
  }

  function selectPost(id) {
    return (model.items || []).find((item) => key(item.id) === key(id)) ||
      (key(model.active?.id) === key(id) ? model.active : undefined);
  }

  function projectedPost(item, inFeed = false) {
    const post = {
      id: key(item.id), name: item.author || '抖音', handle: item.author || '',
      avatar: trustedMedia(item.avatar), time: item.time || '', href: trustedMedia(item.url),
    };
    const isImage = item.kind === 'image';
    if (inFeed && !isImage) return { ...post, html: renderDouyinMessageCard(item) };

    const cover = trustedMedia(item.cover);
    return {
      ...post, text: item.title || '',
      ...(isImage ? { photos: cover ? [cover] : [] } : { video: { poster: cover } }),
    };
  }

  function selected() {
    return (model.channels || []).find((channel) => key(channel.id) === key(model.selectedChannel));
  }

  function routeAction(path) {
    const index = { '/home': 'recommend', '/messages': 'curated', '/i/history': 'local:recent', '/explore': 'curated' };
    const channel = (model.channels || []).find((item) => item.id === index[path]);
    if (channel) actions.channel(channel);
    else ui.toast('请从抖音会话中选择内容');
  }

  async function submit(target, text) {
    if (pending) return false;
    if (!model.canCompose && !model.demoMessages) {
      if (model.canLogin) actions.login();
      else if (model.active) actions.openComments();
      else ui.toast('请先打开要评论的视频');
      return false;
    }
    const recipient = target ? transcript().find((row) => row.id === key(target))?.comment : undefined;
    const activeId = key(model.active?.id);
    if (target && !recipient && key(target) !== activeId) {
      ui.toast('找不到要回复的评论');
      return false;
    }
    const submittedDraft = draftKey;
    pending = true;
    try {
      const result = await actions.send(text, recipient);
      if (result === true || result?.ok) {
        drafts.delete(submittedDraft);
        return true;
      }
      if (result?.message) ui.toast(result.message);
      return false;
    } finally {
      pending = false;
      frame.setTimeout(() => {
        if (!events.signal.aborted) render();
      }, 0);
    }
  }

  function requestFeedPage() {
    if (!model.canLoadMore || model.loading || Date.now() - lastFeedPageAt < 800) return;
    lastFeedPageAt = Date.now();
    actions.more();
  }

  const ui = linkPristineFeishu({
    document: doc,
    window: frame,
    location: { pathname: '/home', search: '', reload: nothing },
    history: { length: 1, back: () => actions.close(), pushState: nothing, replaceState: nothing },
    localStorage: {
      getItem: (name) => settings.get(name) ?? null,
      setItem(name, value) {
        settings.set(name, String(value));
        if (externalSettings) return;
        if (name === 'x-im-skin' && value !== 'feishu') actions.theme(value);
        else if (name === 'x-im-view' && value === 'native') actions.theme('native');
        else if (name === 'x-im-color-theme') actions.colorMode(value === 'auto' ? 'system' : value);
        else if (/^x-im-mask/.test(name)) queueMicrotask(render);
        else if (name === 'x-im-hide-media') queueMicrotask(syncDock);
      },
      removeItem: (name) => settings.delete(name),
    },
    modules: {
      'bridge/router.js': {
        routeKind: () => 'home', chatIdFromRoute: () => selected()?.id || 'home',
        pinnedById: () => ({ id: selected()?.id || 'home', name: selected()?.label || '抖音' }),
      },
      'bridge/x-dom.js': {
        nativeDisplayName: () => '抖音', nativeAvatarSrc: () => '', nativeProfilePath: () => '',
        extractTweet: () => null, allTweetArticles: none, findTweetArticle: () => null,
        extractDmConversations: none, extractDmMessages: none, extractUserCells: none, extractProfilePage: () => null,
        openCompose: () => model.canLogin && !model.canCompose ? actions.login() : compose()?.focus(),
        currentDmId: () => '', currentHomeTab: () => 'for-you',
        navigateX: routeAction, clickHomeTab: nothing, openSearch: (query) => actions.search(query),
        badgeCount: () => 0, loadMoreFeed: requestFeedPage, refreshHomeFeed: () => actions.more(),
        switchFollowingSort: async () => false, kickNativeVideo: nothing,
      },
      'bridge/tweet.js': {
        sendViaModal: (text) => submit(null, text), replyViaModal: (id, text) => submit(id, text),
        sendDmViaNative: (text) => submit(null, text),
        toggleLike: unsupported, toggleRetweet: unsupported, toggleBookmark: unsupported,
        toggleFollowOnProfile: unsupported, toggleFollowViaCaret: unsupported, toggleTweetFollow: unsupported,
        getProfileFollowState: () => false,
      },
      'bridge/feed-api.js': {
        fetchTweetDetail: async () => null, fetchNotificationsTimeline: async () => null,
        fetchSearchTimeline: async () => null, posterVideoSrc: () => '', requestXTranslation: async () => '',
      },
    },
  });

  const style = doc.createElement('style');
  style.id = ui.STYLE_ID;
  style.textContent = ui.skinCss();
  doc.head.append(style);
  ui.ensureShell();
  ui.onColorThemeChange(() => ui.ensureRail());
  const drawerResize = new frame.ResizeObserver(() => actions.mediaRect?.());

  function compose() { return get('.im-chat-compose'); }
  function panel() { return get('.im-chat-panel'); }

  function syncComposerContent() {
    const box = compose();
    if (box) box.classList.toggle('has-content', Boolean(box.textContent?.trim()));
  }

  function rememberReply(id, name) {
    if (!id) return;
    if (pending) {
      ui.toast('正在发送抖音评论');
      return;
    }
    const open = Boolean(get('.im-detail-view.is-open'));
    ui.startReply(id, name);
    if (open) {
      ui.setDetailOpen(true);
      compose()?.focus();
    }
  }

  function syncDock(inform = true) {
    const activeId = key(model.active?.id);
    const drawer = get('.im-detail-view.is-open');
    const slot = drawer && threadId === activeId
      ? get('.im-thread-pin .im-video, .im-thread-pin-photos', drawer) : null;
    const media = activeId && model.previewReady &&
      !doc.documentElement.classList.contains('im-hide-media') ? slot || null : null;
    if (dockedMedia !== media) {
      dockedMedia?.classList.remove('is-playing');
      dockedMedia?.removeAttribute('data-dw-media-slot');
      dockedMedia = media;
      if (media) {
        media.classList.add('is-playing');
        media.setAttribute('data-dw-media-slot', '');
      }
    }
    if (media && revealMediaFor === activeId) {
      revealMediaFor = '';
      media.scrollIntoView({ block: 'nearest' });
    }
    if (inform) actions.mediaRect?.();
  }

  function showThread(item) {
    const id = key(item.id);
    dismissedThread = '';
    if (threadId !== id) {
      threadId = id;
      requestedComments = '';
    }
    branchId = '';
    if (key(model.active?.id) !== threadId) actions.open(item);
    render();
    actions.mediaRect?.();
  }

  function moveComposer(drawer) {
    const chat = panel();
    const composer = get('.im-composer', chat);
    const destination = drawer || chat;
    if (composer.parentElement !== destination) destination.append(composer);
  }

  function threadButton(label, attribute, id) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'im-thread-pin-act';
    button.setAttribute(attribute, id ?? '');
    button.textContent = label;
    return button;
  }

  function renderThreadPin(body, item) {
    const pin = projectedPost(item);
    pin.handle = '';
    ui.renderDetailThread({ pin, replies: [] });
    const card = get('.im-thread-pin', body);
    const actionsBar = get('.im-thread-pin-actions', card);
    for (const control of actionsBar?.querySelectorAll('.im-thread-pin-act') || []) {
      if (!['reply', 'open'].includes(control.dataset.act)) control.remove();
    }
    if (pin.video) {
      const template = doc.createElement('template');
      template.innerHTML = ui.msgHtml(pin, true);
      const video = get('.im-video', template.content);
      if (video) get('.im-thread-pin-body', card)?.append(video);
    }
    get('.im-chat-empty', body)?.remove();
    const header = doc.createElement('div');
    header.setAttribute('data-douyin-thread-header', '');
    const comments = doc.createElement('div');
    comments.setAttribute('data-douyin-thread-comments', '');
    body.append(header, comments);
  }

  function showBranch(comment) {
    const nextId = key(comment.id);
    const changed = branchId !== nextId;
    branchId = nextId;
    if (comment.canExpand !== false) actions.expandReplies(comment);
    render();
    if (changed) get('.im-detail-view.is-open [data-douyin-thread-header]')?.scrollIntoView({ block: 'nearest' });
    actions.mediaRect?.();
  }

  function renderThread() {
    const activeId = key(model.active?.id);
    if (!threadId || !activeId || activeId !== threadId) {
      ui.setDetailOpen(false);
      moveComposer();
      return;
    }
    const drawer = ui.ensureDetailView();
    if (!drawer) return;
    if (observedDrawer !== drawer) {
      if (observedDrawer) drawerResize.unobserve(observedDrawer);
      observedDrawer = drawer;
      drawerResize.observe(drawer);
      drawer.dataset.douyinDetailMode = 'main';
      drawer.style.width = '100%';
      drawer.style.boxSizing = 'border-box';
      get('.im-detail-body', drawer).style.overscrollBehaviorY = 'none';
      get('.im-detail-gutter', drawer)?.remove();
    }
    ui.setDetailOpen(true);
    moveComposer(drawer);
    if (requestedComments !== activeId && (model.commentsOpen || model.canOpenComments)) {
      requestedComments = activeId;
      if (!model.commentsOpen) queueMicrotask(() => {
        if (key(model.active?.id) === activeId) actions.openComments();
      });
    }
    const detailBody = get('.im-detail-body', drawer);
    if (detailPinId !== activeId || !get('[data-douyin-thread-comments]', detailBody)) {
      detailPinId = activeId;
      detailSignature = undefined;
      renderThreadPin(detailBody, model.active);
      get('.im-detail-title', drawer).textContent = model.active.title || '视频详情';
      detailBody.scrollTop = 0;
    }
    const comment = branchId ? transcript().find((row) => row.id === branchId)?.comment : undefined;
    const rows = comment ? transcript([comment]) : transcript(model.comments, false);
    const signature = JSON.stringify([branchId, rows, model.canLogin, model.previewError, model.commentsOpen, model.canLoadMoreComments]);
    if (detailSignature === signature) return;
    detailSignature = signature;
    get('.im-detail-sub', drawer).textContent = comment?.author ? `楼中楼 · ${comment.author}` : branchId ? '楼中楼' : '评论区';
    if (branchId) detailBody.setAttribute('data-douyin-replies-for', branchId);
    else detailBody.removeAttribute('data-douyin-replies-for');
    const header = get('[data-douyin-thread-header]', detailBody);
    header.replaceChildren();
    if (branchId) header.append(threadButton('返回全部评论', 'data-douyin-all-comments'));
    const replies = get('[data-douyin-thread-comments]', detailBody);
    replies.innerHTML = rows.map((row) => ui.msgHtml(row, true)).join('');
    const records = new Map(rows.map((row) => [row.id, row.comment]));
    for (const bubble of replies.querySelectorAll('.im-msg')) {
      const entry = records.get(bubble.dataset.id);
      const count = Math.max(Number(entry?.replyCount) || 0, entry?.replies?.length || 0);
      const details = get('.im-msg-meta', bubble);
      if (details && entry?.canReply !== false) {
        details.append(threadButton('回复', 'data-douyin-comment-reply', key(entry.id)));
      }
      if (details && (count || entry?.canExpand) && (branchId !== key(entry.id) || entry?.canExpand)) {
        const label = branchId === key(entry.id) && entry.replies?.length ? '查看更多回复' : count ? `${count} 条回复` : '查看回复';
        details.append(threadButton(label, 'data-douyin-replies', key(entry.id)));
      }
    }
    const pinReply = get('.im-thread-pin-act[data-act="reply"] span', detailBody);
    if (pinReply) pinReply.textContent = `${model.comments?.length || 0} 条评论`;
    if (!rows.length || model.previewError) {
      const empty = doc.createElement('div');
      empty.className = 'im-chat-empty';
      const status = doc.createElement('p');
      if (model.previewError) status.textContent = '请登录抖音后播放视频';
      else if (model.canLogin) status.textContent = '请登录抖音后查看评论';
      else status.textContent = model.commentsOpen ? '暂无评论' : '正在加载抖音评论…';
      empty.append(status);
      if (model.canLogin) empty.append(threadButton('登录抖音', 'data-douyin-comment-login'));
      replies.prepend(empty);
    }
    if (!branchId && model.canLoadMoreComments) {
      replies.append(threadButton('加载更多评论', 'data-douyin-more-comments'));
    }
  }

  function render() {
    const card = panel();
    const feed = get('.im-feed-col', card);
    const list = get('.im-list-body');
    const opened = selected();
    const latest = model.items?.[0];
    const chan = key(model.selectedChannel);
    const name = opened?.label || '抖音';
    const title = get('.im-chat-title', card);
    if (title.textContent !== name) title.textContent = name;
    const sub = get('.im-chat-sub', card);
    const preview = opened?.preview || '';
    if (sub.textContent !== preview) sub.textContent = preview;
    const avatar = get('.im-chat-avatar', card);
    if (avatar.dataset.channel !== chan) {
      avatar.dataset.channel = chan;
      avatar.innerHTML = ui.personAvatarHtml('im-chat-avatar', name, '', chan);
    }
    get('.im-list-chips [data-chip="all"]')?.classList.toggle('active', !unreadOnly);
    get('.im-list-chips [data-chip="unread"]')?.classList.toggle('active', unreadOnly);
    const listHtml = (model.channels || [])
      .filter((channel) => !unreadOnly || channel.unread > 0)
      .map((channel) => ui.convRow({
        id: key(channel.id), name: channel.label, href: '#', active: key(channel.id) === chan,
        preview: key(channel.id) === chan && latest ? latest.title : channel.preview || '',
        unread: channel.unread || 0, time: key(channel.id) === chan ? latest?.time || '' : '',
      })).join('');
    if (listHtml !== listSignature) {
      listSignature = listHtml;
      const scroll = list.scrollTop;
      list.innerHTML = listHtml || '<div class="im-list-status">暂无会话</div>';
      list.scrollTop = scroll;
    }
    const posts = model.demoMessages
      ? model.demoMessages.map((message) => ({ id: key(message.id), name: message.author, text: message.text, time: message.time, mine: message.mine }))
      : (model.items || []).map((item) => projectedPost(item, true));
    if (model.active && !posts.some((post) => post.id === key(model.active.id))) posts.push(projectedPost(model.active, true));
    const feedHtml = posts.map((post) => ui.msgHtml(post)).join('');
    if (feedHtml !== feedSignature || chan !== channelKey) {
      const scroll = chan === channelKey ? feed.scrollTop : 0;
      channelKey = chan;
      feedSignature = feedHtml;
      feed.innerHTML = feedHtml || '<div class="im-chat-empty"><p>暂无消息</p></div>';
      if (!model.demoMessages) {
        for (const row of feed.querySelectorAll('.im-msg')) {
          if (!selectPost(row.dataset.id)) continue;
          const footer = doc.createElement('div');
          footer.className = 'im-msg-meta';
          footer.append(threadButton('评论', 'data-douyin-video-comments', row.dataset.id));
          get('.im-msg-content', row)?.append(footer);
        }
      }
      if (!feedHtml && model.nativeGate?.message) get('.im-chat-empty p', feed).textContent = model.nativeGate.message;
      feed.scrollTop = scroll;
    }

    const nextDraft = key(model.active?.id) || chan;
    if (!pending && draftKey !== nextDraft) {
      if (draftKey) drafts.set(draftKey, compose().innerText || '');
      draftKey = nextDraft;
      compose().innerText = drafts.get(draftKey) || '';
      if (card.dataset.replyId) get('.im-reply-bar-x', card)?.click();
    }
    renderThread();
    feed.inert = Boolean(get('.im-detail-view.is-open'));
    if (pendingReply && pendingReply.id === key(model.active?.id) && (model.canCompose || model.canOpenComments)) {
      const { id, name } = pendingReply;
      pendingReply = undefined;
      if (model.canOpenComments && !model.commentsOpen && requestedComments !== id) {
        requestedComments = id;
        queueMicrotask(() => {
          if (key(model.active?.id) === id) actions.openComments();
        });
      }
      rememberReply(id, name);
    }
    if (!pending) compose().setAttribute('contenteditable', 'true');
    compose().dataset.placeholder = model.demoMessages ? '发消息…' : card.dataset.replyId ?
      `回复 @${card.dataset.replyHandle || '对方'} … 回车发布，Shift+回车换行` : '评论… 回车发布，Shift+回车换行';
    syncComposerContent();
    syncDock(false);
  }

  function handleClick(event) {
    const target = event.target;
    const block = () => { event.preventDefault(); event.stopPropagation(); };
    const videoCard = target.closest('[data-douyin-action="open-video"][data-item-id]');
    if (videoCard) {
      block();
      const item = selectPost(videoCard.dataset.itemId);
      if (item) {
        revealMediaFor = key(item.id);
        showThread(item);
      }
      return;
    }
    const videoComments = target.closest('[data-douyin-video-comments]');
    if (videoComments) {
      block();
      const item = selectPost(videoComments.dataset.douyinVideoComments);
      if (item) showThread(item);
      return;
    }
    const branch = target.closest('[data-douyin-replies]');
    if (branch) {
      block();
      const row = transcript().find((entry) => entry.id === branch.dataset.douyinReplies);
      if (row) showBranch(row.comment);
      return;
    }
    const reply = target.closest('[data-douyin-comment-reply]');
    if (reply) {
      block();
      const row = transcript().find((entry) => entry.id === reply.dataset.douyinCommentReply);
      if (row) rememberReply(row.id, row.name);
      return;
    }
    if (target.closest('[data-douyin-all-comments]')) {
      block();
      branchId = '';
      render();
      return;
    }
    if (target.closest('[data-douyin-more-comments]')) {
      block();
      actions.moreComments();
      return;
    }
    if (target.closest('[data-douyin-comment-login]')) {
      block();
      actions.login();
      return;
    }
    if (target.closest('.im-detail-back')) {
      block();
      dismissedThread = threadId;
      threadId = '';
      branchId = '';
      revealMediaFor = '';
      pendingReply = undefined;
      render();
      actions.mediaRect?.();
      actions.close();
      return;
    }
    const chip = target.closest('.im-list-chips [data-chip]');
    if (chip) {
      block();
      unreadOnly = chip.dataset.chip === 'unread';
      render();
      return;
    }
    const row = target.closest('.im-conv');
    if (row) {
      block();
      const channel = (model.channels || []).find((item) => key(item.id) === row.dataset.id);
      if (channel) {
        threadId = '';
        dismissedThread = '';
        branchId = '';
        revealMediaFor = '';
        pendingReply = undefined;
        actions.channel(channel);
      }
      return;
    }

    const message = target.closest('.im-msg');
    const item = message && selectPost(message.dataset.id);
    if (item && target.closest('.im-msg-photos')) {
      block();
      revealMediaFor = key(item.id);
      showThread(item);
      return;
    }
    const confirmation = target.closest('.im-send-confirm > span');
    if (confirmation?.textContent.includes('推文')) confirmation.textContent = '确认发布这条抖音评论？';

    const pinAction = target.closest('.im-thread-pin-act');
    if (pinAction?.dataset.act === 'open') {
      block();
      actions.originalComments();
      return;
    }
    if (pinAction?.dataset.act === 'reply') {
      block();
      rememberReply(key(model.active?.id), model.active?.author);
      actions.mediaRect?.();
      return;
    }
    const quote = target.closest('.im-reply-quote[data-href^="#"]');
    if (quote) {
      block();
      const id = quote.dataset.href.slice(1);
      [...doc.querySelectorAll('.im-detail-body .im-msg')].find((entry) => entry.dataset.id === id)
        ?.scrollIntoView({ block: 'nearest' });
      return;
    }
    const tool = target.closest('.im-msg-tool');
    if (!message) return;
    const id = message.dataset.id;
    const comment = message.closest('.im-detail-body') && transcript().find((entry) => entry.id === id);
    if (!tool) {
      // Source bubbles open their thread on click. For a comment in the native
      // thread this means expanding its replies instead of opening an X route.
      if (!target.closest('.im-msg-bubble') || target.closest('a, img, button')) return;
      if (comment) {
        block();
        if (comment.comment.replyCount || comment.comment.replies?.length || comment.comment.canExpand) showBranch(comment.comment);
      } else if (item) {
        block();
        showThread(item);
      }
      return;
    }
    if (tool.dataset.action === 'thread') {
      block();
      if (comment && (comment.comment.replyCount || comment.comment.replies?.length || comment.comment.canExpand)) showBranch(comment.comment);
      else if (item) showThread(item);
    } else if (tool.dataset.action === 'reply') {
      block();
      if (comment) rememberReply(comment.id, comment.name);
      else if (item) {
        pendingReply = { id: key(item.id), name: item.author };
        showThread(item);
      }
      actions.mediaRect?.();
    }
  }

  function handleScroll(event) {
    const scroller = event.target;
    if (!scroller?.classList) return;
    if (scroller.classList.contains('im-feed-col')) {
      actions.mediaRect?.();
      if (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 130) requestFeedPage();
    } else if (scroller.classList.contains('im-detail-body') && !branchId && model.canLoadMoreComments &&
        scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 100 && Date.now() - lastCommentPageAt > 800) {
      lastCommentPageAt = Date.now();
      actions.moreComments();
    }
  }

  doc.addEventListener('click', handleClick, { capture: true, signal: events.signal });
  doc.addEventListener('scroll', handleScroll, { capture: true, passive: true, signal: events.signal });
  doc.addEventListener('input', (event) => {
    if (event.target === compose()) syncComposerContent();
  }, { capture: true, signal: events.signal });
  doc.addEventListener('keydown', (event) => {
    if (event.target === compose() && event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) {
      event.stopImmediatePropagation();
    }
  }, { capture: true, signal: events.signal });
  const skinLabels = new frame.MutationObserver(() => {
    const original = get('.xim-skin-item[data-mode="native"] > span');
    if (original && original.textContent !== '抖音原版') original.textContent = '抖音原版';
    const confirm = get('.im-send-confirm > span');
    if (confirm?.textContent.includes('推文')) confirm.textContent = '确认发布这条抖音评论？';
  });
  skinLabels.observe(doc.body, { childList: true, subtree: true });

  return {
    update(snapshot) {
      const activeId = key(snapshot.active?.id);
      if (activeId && snapshot.route?.detailId && dismissedThread !== activeId &&
        (!threadId || (threadId === key(model.active?.id) && threadId !== activeId))) {
        threadId = activeId;
        branchId = '';
        requestedComments = '';
      }
      model = snapshot;
      const color = snapshot.colorMode === 'system' ? 'auto' : snapshot.colorMode || 'auto';
      if (settings.get('x-im-color-theme') !== color) {
        externalSettings = true;
        ui.setColorTheme(color);
        externalSettings = false;
      }
      if (model.status && model.status !== lastStatus) ui.toast(model.status);
      lastStatus = model.status;
      render();
    },
    getMediaElement: () => dockedMedia,
    getMediaOccluders: () => [...doc.querySelectorAll('.im-detail-view.is-open, .xim-skin-menu, .im-img-modal, .im-video-modal, .im-quote-pop')],
    focusSearch: () => get('input[type="search"]')?.focus(),
    destroy() {
      events.abort();
      drawerResize.disconnect();
      skinLabels.disconnect();
      ui.removeShell();
      style.remove();
    },
  };
}
