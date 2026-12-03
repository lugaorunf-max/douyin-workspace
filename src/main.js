const WORKSPACE_SETTING_PREFIX = 'douyin-content-workspace.v1.';

function readWorkspaceSetting(key, fallback) {
  try {
    if (typeof GM_getValue === 'function') return GM_getValue(WORKSPACE_SETTING_PREFIX + key, fallback);
    const value = localStorage.getItem(WORKSPACE_SETTING_PREFIX + key);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

function holdWorkspaceStartup() {
  if (!USE_PRISTINE_VIEWS || window.top !== window.self) return;
  const site = workspaceSite()?.id;
  const supported = site === 'douyin' ? douyinRoute(new URL(location.href)).kind !== 'other'
    : site === 'bilibili' ? bilibiliRoute(location).kind !== 'other'
    : site === 'zhihu' && (workspaceContent(location.href) ||
      (location.hostname === 'www.zhihu.com' && /^\/(?:hot\/?|search\/?)?$/.test(location.pathname)));
  if (!supported || readWorkspaceSetting('theme', 'wecom') === 'native') return;

  let root;
  let opacity;
  let priority;
  const observer = new MutationObserver(attach);
  const timeout = setTimeout(reveal, 12000);
  function attach() {
    root = document.documentElement;
    if (!root) return;
    opacity = root.style.getPropertyValue('opacity');
    priority = root.style.getPropertyPriority('opacity');
    root.style.setProperty('opacity', '0', 'important');
    observer.disconnect();
  }
  function reveal() {
    clearTimeout(timeout);
    observer.disconnect();
    if (root?.style.getPropertyValue('opacity') === '0' && root.style.getPropertyPriority('opacity') === 'important') {
      root.style.setProperty('opacity', opacity, priority);
    }
  }
  if (document.documentElement) attach();
  else observer.observe(document, { childList: true });
  return reveal;
}

function startDouyinWorkspace() {
  const site = workspaceSite();
  if (!site || window.top !== window.self || (!USE_PRISTINE_VIEWS && site.id !== 'douyin')) return;
  const siteChannels = USE_PRISTINE_VIEWS ? WORKSPACE_SITES.filter(({ id }) => id !== site.id)
    .map(({ id, label, home }) => ({ id: `site:${id}`, kind: 'site', label, href: home })) : [];

  const themeLabels = site.id === 'douyin' ? WORKSPACE_THEME_LABELS : { ...WORKSPACE_THEME_LABELS, native: `${site.label}原版` };
  const themes = new Set(Object.keys(themeLabels));
  const colorModes = new Set(['system', 'light', 'dark']);
  const root = document.documentElement;
  const recentChannel = { id: 'local:recent', kind: 'history', label: '浏览记录', preview: '回看最近打开的内容' };
  const demos = [
    {
      id: 'local:review', kind: 'demo', label: '内容评审群', avatarText: '评', unread: 2,
      messages: [
        { id: 'review-1', author: '许宁', text: '我把这周的候选素材过了一遍，留了三条。', time: '10:08' },
        { id: 'review-2', author: '林舟', text: '先过第一条吧，看一下前五秒的节奏。', time: '10:12' },
      ],
    },
    {
      id: 'local:lin', kind: 'demo', label: '林舟', avatarText: '林', unread: 1,
      messages: [
        { id: 'lin-1', author: '林舟', text: '下午开会之前，方便把你挑出来的参考发一下吗？', time: '11:26' },
        { id: 'lin-2', author: '我', mine: true, text: '好，我看完两条就整理。', time: '11:28' },
        { id: 'lin-3', author: '林舟', text: '收到，先发链接就行。', time: '11:29' },
      ],
    },
  ];

  function writeSetting(key, value) {
    try {
      if (typeof GM_setValue === 'function') GM_setValue(WORKSPACE_SETTING_PREFIX + key, value);
      else localStorage.setItem(WORKSPACE_SETTING_PREFIX + key, JSON.stringify(value));
    } catch {
      // The current tab can still use preferences when persistent storage is unavailable.
    }
  }

  function readArray(key) {
    const value = readWorkspaceSetting(key, []);
    return Array.isArray(value) ? value : [];
  }

  const savedTheme = readWorkspaceSetting('theme', 'wecom');
  const savedColorMode = readWorkspaceSetting('color', 'system');
  let theme = themes.has(savedTheme) ? savedTheme : 'wecom';
  let colorMode = colorModes.has(savedColorMode) ? savedColorMode : 'system';
  const savedOfficeTheme = readWorkspaceSetting('officeTheme', 'wecom');
  let lastOfficeTheme = theme !== 'native' ? theme : savedOfficeTheme;
  if (!themes.has(lastOfficeTheme) || lastOfficeTheme === 'native') lastOfficeTheme = 'wecom';
  if (theme !== savedTheme) writeSetting('theme', theme);
  if (lastOfficeTheme !== savedOfficeTheme) writeSetting('officeTheme', lastOfficeTheme);

  let view;
  let resumeButton;
  let localChannel;
  let localOriginRoute;
  let dismissedRecommendation;
  let recommendationOpen = false;
  let quietVideo;
  let temporaryNative = false;
  let scheduledFrame = 0;
  let openFrame = 0;
  let openTimer = 0;
  let placementFrame = 0;
  let placedPlayer;
  let layoutPath = [];
  let compactPath = [];
  let placementTarget;
  let status;
  let statusTimer;
  let lastModel;
  let pendingVideo;
  let commentSource;
  let replySource;
  let waitForNativeCommentsUntil = 0;
  let commentFallbackTimer;
  let adapterRunning = false;
  let failed = false;
  const recentKey = site.id === 'douyin' ? 'recent' : `recent:${site.id}`;
  let recent = readArray(recentKey).filter((item) => item && item.id && workUrl(item.url));
  const readDemos = new Set(readArray('readDemos'));
  const storedDemoReplies = readWorkspaceSetting('demoReplies', {});
  const demoReplies = storedDemoReplies && typeof storedDemoReplies === 'object' ? storedDemoReplies : {};

  const adapter = createWorkspaceAdapter(site, scheduleRender);
  const readAdapter = USE_PRISTINE_VIEWS ? adapter.getSnapshot : adapter.read;

  function workUrl(candidate) {
    if (!candidate || typeof candidate !== 'string') return '';
    const url = workspaceSiteURL(candidate, location.origin);
    return url && site.hosts.includes(url.hostname) ? url.href : '';
  }

  function remember(item) {
    const url = workUrl(item?.url);
    if (!item?.id || !url || !item.title) return;
    const previous = recent.find((entry) => entry.id === item.id);
    const time = item.time || previous?.time || '';
    const avatar = item.avatar || previous?.avatar || '';
    const author = item.author || previous?.author || '';
    if (recent[0] === previous && previous?.title === item.title && (previous.time || '') === time &&
        (previous.avatar || '') === avatar && (previous.author || '') === author) return;
    const { id, title, cover, duration, kind } = item;
    recent = [{ id, title, author, avatar, cover, duration, kind, time, url }, ...recent.filter((entry) => entry.id !== id)].slice(0, 80);
    writeSetting(recentKey, recent);
  }

  function notify(message) {
    if (!message) return;
    status = message;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      status = undefined;
      scheduleRender();
    }, 4400);
    scheduleRender();
  }

  function stopTrackingPlayer() {
    if (placementFrame) cancelAnimationFrame(placementFrame);
    placementFrame = 0;
    placementTarget = undefined;
  }

  function clearCompactPlayer() {
    placedPlayer?.removeAttribute('data-dw-player-compact');
    for (const element of compactPath) element.removeAttribute('data-dw-player-track');
    compactPath = [];
  }

  function clearPlacement() {
    stopTrackingPlayer();
    clearCompactPlayer();
    if (placedPlayer) {
      placedPlayer.removeAttribute('data-dw-player-placed');
      placedPlayer.removeAttribute('data-dw-player-suppressed');
      for (const name of ['left', 'top', 'width', 'height', 'radius', 'clip']) {
        placedPlayer.style.removeProperty(`--dw-player-${name}`);
      }
      placedPlayer = undefined;
    }
    for (const element of layoutPath) element.removeAttribute('data-dw-layout-path');
    layoutPath = [];
  }

  function isolatedPath(player) {
    const path = [];
    let parent = player.parentElement;
    while (parent && parent !== document.body) {
      path.push(parent);
      parent = parent.parentElement;
    }
    return path;
  }

  function setCompactPlayer(player) {
    const compact = usesMessageCards() &&
      lastModel.mediaKind !== 'image' && (player.matches('video') || Boolean(player.querySelector('video')));
    if (!compact) {
      clearCompactPlayer();
      return;
    }
    if (player.hasAttribute('data-dw-player-compact')) return;
    player.setAttribute('data-dw-player-compact', '');
    const boundary = layoutPath.findIndex((element) => element.matches('[data-dw-native-active], [data-dw-native-detail]'));
    compactPath = layoutPath.slice(0, boundary >= 0 ? boundary + 1 : 1);
    for (const element of compactPath) element.setAttribute('data-dw-player-track', '');
  }

  function alignPlayer() {
    if (!placedPlayer?.isConnected || !placementTarget) return;
    const box = placedPlayer.getBoundingClientRect();
    const style = placedPlayer.style;
    const dx = placementTarget.left - box.left;
    const dy = placementTarget.top - box.top;
    if (Math.abs(dx) >= 0.5) style.setProperty('--dw-player-left', `${(parseFloat(style.getPropertyValue('--dw-player-left')) || 0) + dx}px`);
    if (Math.abs(dy) >= 0.5) style.setProperty('--dw-player-top', `${(parseFloat(style.getPropertyValue('--dw-player-top')) || 0) + dy}px`);
  }

  function trackPlayer() {
    placementFrame = 0;
    if (!placementTarget || !placedPlayer?.isConnected) return;
    // Douyin can move a containing block of its native player without a resize
    // event. Keep its viewport coordinates tied to the workbench's media slot.
    alignPlayer();
    placementFrame = requestAnimationFrame(trackPlayer);
  }

  function positionPlayer() {
    if (view?.host.isConnected && !view.host.hidden && view.updateInlineMedia?.(getMarkedVideo())) {
      clearPlacement();
      return;
    }
    if (!view?.host.isConnected || view.host.hidden || !lastModel?.previewReady || root.hasAttribute('data-dw-fullscreen')) {
      view?.clearOpening?.();
      clearPlacement();
      return;
    }
    const player = document.querySelector('[data-dw-native-player]:not([data-dw-native-player="inactive"])');
    if (!player) {
      view.clearOpening?.();
      clearPlacement();
      return;
    }

    if (player !== placedPlayer || (player.hasAttribute('data-dw-player-placed') &&
      (layoutPath[0] ?? document.body) !== player.parentElement)) {
      clearPlacement();
      placedPlayer = player;
    }

    const rect = view.getMediaRect();
    const clip = rect && [
      Math.max(0, rect.clip?.top || 0, -rect.top),
      Math.max(0, rect.clip?.right || 0, rect.right - innerWidth),
      Math.max(0, rect.clip?.bottom || 0, rect.bottom - innerHeight),
      Math.max(0, rect.clip?.left || 0, -rect.left),
    ];
    if (!rect || rect.width < 32 || rect.height < 32 ||
      clip[1] + clip[3] >= rect.width || clip[0] + clip[2] >= rect.height) {
      // The original element continues playback at its last geometry offscreen.
      stopTrackingPlayer();
      clearCompactPlayer();
      player.setAttribute('data-dw-player-suppressed', '');
      return;
    }

    if (!player.hasAttribute('data-dw-player-placed')) {
      layoutPath = isolatedPath(player);
      for (const element of layoutPath) element.setAttribute('data-dw-layout-path', '');
      player.setAttribute('data-dw-player-placed', '');
    }

    player.removeAttribute('data-dw-player-suppressed');
    setCompactPlayer(player);
    placementTarget = rect;
    const style = player.style;
    style.setProperty('--dw-player-width', `${rect.width}px`);
    style.setProperty('--dw-player-height', `${rect.height}px`);
    style.setProperty('--dw-player-radius', rect.radius || '12px');
    style.setProperty('--dw-player-clip', clip.some(Boolean) ? `inset(${clip.map((inset) => `${inset}px`).join(' ')})` : 'none');

    alignPlayer();
    if (!placementFrame) placementFrame = requestAnimationFrame(trackPlayer);
  }

  function renderResumeButton(label) {
    if (!resumeButton) {
      resumeButton = document.createElement('button');
      resumeButton.id = 'douyin-workspace-resume';
      resumeButton.type = 'button';
      resumeButton.addEventListener('click', () => setTheme(lastOfficeTheme));
    }
    resumeButton.textContent = label;
    if (!resumeButton.isConnected) document.body.append(resumeButton);
  }

  function showNative(showResume, label = '开启内容工作台') {
    cancelScheduledOpen();
    clearTimeout(commentFallbackTimer);
    waitForNativeCommentsUntil = 0;
    pendingVideo = undefined;
    commentSource = undefined;
    keepRecommendationQuiet();
    root.removeAttribute('data-dw-mode');
    clearPlacement();
    if (view?.setVisible) view.setVisible(false);
    else view?.host.remove();
    if (showResume) renderResumeButton(label);
    else resumeButton?.remove();
  }

  function beginAdapter() {
    if (adapterRunning) return;
    adapterRunning = true;
    try {
      adapter.start();
    } catch (error) {
      failed = true;
      stopAdapter();
      console.error('[抖音内容工作台] 初始化失败', error);
    }
  }

  function stopAdapter() {
    if (!adapterRunning) return;
    adapterRunning = false;
    adapter.stop();
  }

  function setTheme(value) {
    if (!themes.has(value)) return;
    failed = false;
    theme = value;
    temporaryNative = false;
    writeSetting('theme', value);
    if (value === 'native') stopAdapter();
    else {
      lastOfficeTheme = value;
      writeSetting('officeTheme', value);
      beginAdapter();
    }
    render();
  }

  function setColorMode(value) {
    if (!colorModes.has(value)) return;
    colorMode = value;
    writeSetting('color', value);
    render();
  }

  function routeKey(route) {
    return [route?.kind, route?.channel, route?.query].join('|');
  }

  function isRecommendationFeed(route) {
    return route.kind === 'recommend' && !route.detailId;
  }

  function usesMessageCards() {
    return USE_PRISTINE_VIEWS && theme !== 'native';
  }

  function getMarkedVideo() {
    const player = document.querySelector('[data-dw-native-player]:not([data-dw-native-player="inactive"])');
    return player?.matches('video') ? player : player?.querySelector('video');
  }

  function pauseRecommendation(event) {
    event.currentTarget.pause();
  }

  function keepRecommendationQuiet(video) {
    if (quietVideo === video) return;
    quietVideo?.removeEventListener('play', pauseRecommendation);
    quietVideo = video;
    video?.addEventListener('play', pauseRecommendation);
    video?.pause();
  }

  function addDemoReply(text) {
    const thread = demos.find(({ id }) => id === localChannel?.id);
    if (!thread || !text.trim()) return;
    const key = thread.id;
    const previous = Array.isArray(demoReplies[key]) ? demoReplies[key] : [];
    const time = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(new Date());
    demoReplies[key] = [...previous, { id: `demo-${Date.now()}`, author: '我', mine: true, text, time }].slice(-100);
    writeSetting('demoReplies', demoReplies);
    render();
    return { ok: true };
  }

  function runAction(action, failure) {
    try {
      const result = action();
      if (result === false && failure) notify(failure);
      else if (result?.then) result.catch(() => notify(failure || '抖音页面暂时没有响应。'));
      scheduleRender();
      return result;
    } catch (error) {
      console.warn('[抖音内容工作台]', error);
      notify(failure || '抖音页面暂时没有响应。');
      return false;
    }
  }

  function originalLogin() {
    const dialog = readAdapter().nativeLogin;
    temporaryNative = true;
    showNative(true, '返回内容工作台');
    if (!dialog) adapter.login?.();
  }

  function originalComments() {
    const target = workUrl(lastModel?.active?.url || adapter.commentPage?.());
    if (!target) return notify('暂时找不到这条内容的原站详情。');
    if (new URL(target).origin === location.origin && new URL(target).pathname === location.pathname && (site.id !== 'douyin' || !location.search)) {
      temporaryNative = true;
      showNative(true, '返回内容工作台');
      if (site.id === 'douyin') {
        document.querySelector('[data-e2e="comment-list"], #comment-input-container')?.scrollIntoView({ block: 'start' });
      } else adapter.revealComments?.();
      return;
    }
    location.assign(target);
  }

  function cancelScheduledOpen() {
    if (openFrame) cancelAnimationFrame(openFrame);
    clearTimeout(openTimer);
    openFrame = 0;
    openTimer = 0;
  }

  function openItem(item) {
    localChannel = undefined;
    const snapshot = readAdapter();
    const inRecommendation = isRecommendationFeed(snapshot.route);
    const fromCard = usesMessageCards() && inRecommendation;
    const resume = inRecommendation && (dismissedRecommendation === item.id ||
      (fromCard && snapshot.active?.id === item.id));
    dismissedRecommendation = undefined;
    if (resume) {
      pendingVideo = undefined;
      if (fromCard) recommendationOpen = true;
      keepRecommendationQuiet();
      render();
      if (fromCard && view?.playInlineMedia) view.playInlineMedia();
      else getMarkedVideo()?.play().catch(() => notify('点击原生播放按钮继续观看。'));
      return;
    }
    const url = workUrl(item.url);
    const inPlace = USE_PRISTINE_VIEWS && item.kind === 'video' && url &&
      new URL(url).origin === location.origin && workspaceContent(url)?.id === item.id;
    pendingVideo = inPlace ? item : undefined;
    clearTimeout(commentFallbackTimer);
    waitForNativeCommentsUntil = inPlace ? Date.now() + 900 : 0;
    if (inPlace) commentFallbackTimer = setTimeout(scheduleRender, 900);
    if (USE_PRISTINE_VIEWS && snapshot.active?.id === item.id) return scheduleRender();
    runAction(() => adapter.open(item, Boolean(inPlace)), '暂时无法打开这条内容。');
  }

  const actions = {
    theme: setTheme,
    colorMode: setColorMode,
    mediaRect: positionPlayer,
    mediaChanged: scheduleRender,
    channel(channel) {
      if (!channel) return;
      cancelScheduledOpen();
      pendingVideo = undefined;
      recommendationOpen = false;
      if (channel.kind === 'site') {
        const target = WORKSPACE_SITES.find(({ id }) => `site:${id}` === channel.id);
        if (target) location.assign(target.home);
        return;
      }
      if (channel.kind === 'demo' || channel.kind === 'history') {
        adapter.pause();
        localChannel = channel;
        localOriginRoute = routeKey(readAdapter().route);
        if (channel.kind === 'demo') {
          readDemos.add(channel.id);
          writeSetting('readDemos', [...readDemos]);
        }
        render();
        return;
      }
      localChannel = undefined;
      runAction(() => adapter.navigate(channel), '暂时无法打开这个分区。');
    },
    open(item) {
      if (!item) return;
      if (!USE_PRISTINE_VIEWS) return openItem(item);
      cancelScheduledOpen();
      // Paint the new conversation before activating the background Douyin detail for comments.
      openFrame = requestAnimationFrame(() => {
        openFrame = 0;
        openTimer = setTimeout(() => {
          openTimer = 0;
          openItem(item);
        }, 0);
      });
    },
    close() {
      cancelScheduledOpen();
      pendingVideo = undefined;
      runAction(() => {
        const snapshot = readAdapter();
        adapter.pause();
        if (isRecommendationFeed(snapshot.route)) {
          recommendationOpen = false;
          dismissedRecommendation = snapshot.active?.id;
          return true;
        }
        return adapter.close();
      });
    },
    search(value) {
      const query = typeof value === 'string' ? value.trim().slice(0, 100) : '';
      if (!query) return;
      cancelScheduledOpen();
      pendingVideo = undefined;
      localChannel = undefined;
      runAction(() => adapter.search(query), '暂时无法打开站内搜索。');
    },
    more() {
      if (!localChannel) runAction(() => adapter.more());
    },
    refreshFeed() {
      if (!localChannel) runAction(() => adapter.refreshFeed?.(), 'B 站推荐暂时无法刷新。');
    },
    step(direction) {
      cancelScheduledOpen();
      pendingVideo = undefined;
      dismissedRecommendation = undefined;
      runAction(() => adapter.step(direction < 0 ? -1 : 1), '这一页暂时没有更多可以切换的内容。');
    },
    openComments(retry = false) {
      runAction(() => (commentSource || adapter).openComments(retry), '暂时无法打开评论，可以查看原视频页。');
    },
    expandContent() {
      runAction(() => adapter.expandContent?.(), '请打开原网页查看完整内容。');
    },
    expandReplies(comment) {
      runAction(() => (commentSource || adapter).expandComment(comment?.id ?? comment), '暂时无法展开这条回复。');
    },
    moreComments() {
      runAction(() => (commentSource || adapter).moreComments(), '评论暂时没有更多内容。');
    },
    async send(text, replyTo) {
      if (localChannel?.kind === 'demo') return addDemoReply(text);
      const source = commentSource || adapter;
      replySource = source;
      try {
        const result = await source.reply(text, replyTo?.id ?? replyTo);
        if (result === true || result?.ok) return { ok: true, posted: result?.posted };
        return {
          ok: false,
          pending: result?.pending,
          message: result?.message || result?.reason || '原站暂未确认发送，草稿已保留。',
        };
      } catch {
        return { ok: false, message: '暂时无法发送，草稿已保留。' };
      } finally {
        if (replySource === source) replySource = undefined;
        scheduleRender();
      }
    },
    originalComments,
    revealComments() {
      runAction(() => adapter.revealComments?.());
      temporaryNative = true;
      showNative(true, '返回内容工作台');
      document.querySelector('#comment-input-container, [data-e2e="comment-list"]')?.scrollIntoView({ block: 'center' });
    },
    login: originalLogin,
  };

  function scheduleRender() {
    if (!scheduledFrame) scheduledFrame = requestAnimationFrame(render);
  }

  function render() {
    if (scheduledFrame) cancelAnimationFrame(scheduledFrame);
    scheduledFrame = 0;
    if (!document.body) return;
    if (theme === 'native' || temporaryNative || failed) {
      showNative(true, temporaryNative || failed ? '返回内容工作台' : '开启内容工作台');
      return;
    }

    try {
      const snapshot = readAdapter();
      if (snapshot.compatible === false) {
        showNative(false);
        return;
      }
      if (localChannel && routeKey(snapshot.route) !== localOriginRoute) localChannel = undefined;
      const inRecommendation = isRecommendationFeed(snapshot.route);
      if (!inRecommendation) recommendationOpen = false;
      const recommendationList = usesMessageCards() && inRecommendation && !recommendationOpen;
      keepRecommendationQuiet(recommendationList ? getMarkedVideo() : undefined);

      const visibleDemos = demos.map((thread) => ({
        ...thread,
        unread: readDemos.has(thread.id) ? 0 : thread.unread,
        preview: (demoReplies[thread.id]?.at?.(-1) || thread.messages.at(-1)).text,
      }));
      const thread = visibleDemos.find(({ id }) => id === localChannel?.id);
      const isLocal = Boolean(localChannel);
      const items = localChannel?.kind === 'history' ? recent : thread ? [] : (snapshot.items || []);
      if (snapshot.route.kind !== 'recommend' || snapshot.active?.id !== dismissedRecommendation) {
        dismissedRecommendation = undefined;
      }
      if (pendingVideo?.id === snapshot.active?.id && snapshot.nativeDetail) pendingVideo = undefined;
      const active = isLocal || dismissedRecommendation || (recommendationList && !pendingVideo)
        ? null : pendingVideo || snapshot.active;
      const matchedOuter = active && snapshot.active?.id === active.id;
      const sendingInline = active && replySource && replySource !== adapter && replySource.getSnapshot().active?.id === active.id;
      const currentInline = active && commentSource !== adapter ? commentSource?.getSnapshot() : null;
      const trackingInline = currentInline?.active?.id === active?.id && active &&
        (commentSource.hasPendingReply(active.id) || currentInline.confirmedReplies.length);
      const allowInline = sendingInline || trackingInline || (Date.now() >= waitForNativeCommentsUntil && (!matchedOuter ||
        !snapshot.commentsOpen || snapshot.commentsState === 'unavailable'));
      const inlineAdapter = view?.inlineCommentAdapter?.(
        active?.kind === 'video' && allowInline ? active.id : null,
      );
      const embedded = inlineAdapter?.getSnapshot();
      const matchedInline = active && embedded?.active?.id === active.id;
      const useInline = matchedInline && (sendingInline || trackingInline || embedded.commentsOpen || !matchedOuter || !snapshot.canOpenComments);
      commentSource = useInline ? inlineAdapter : matchedOuter ? adapter : undefined;
      const discussion = useInline ? embedded : matchedOuter ? snapshot : {};
      remember(active);
      const savedProfiles = USE_PRISTINE_VIEWS || theme === 'wecom' ? new Map(recent.map((item) => [item.id, item])) : null;
      const selectedChannel = localChannel?.id || snapshot.selectedChannel || snapshot.route?.channel;
      const model = {
        ...snapshot,
        theme,
        colorMode,
        channels: [...(snapshot.channels || []), ...siteChannels, recentChannel, ...visibleDemos],
        selectedChannel,
        route: isLocal ? { ...snapshot.route, kind: localChannel.kind, channel: selectedChannel } : snapshot.route,
        items: savedProfiles ? items.map((item) => {
          const saved = savedProfiles.get(item.id);
          if (!saved) return item;
          return { ...item, avatar: item.avatar || saved.avatar, author: item.author || (site.id === 'zhihu' && saved.author) || '' };
        }) : items,
        active,
        nativePlayerId: snapshot.active?.id,
        comments: discussion.comments || [],
        confirmedReplies: discussion.confirmedReplies || [],
        canLoadMore: !isLocal && snapshot.canLoadMore,
        canRefreshFeed: !isLocal && snapshot.canRefreshFeed,
        canCompose: Boolean(discussion.canCompose),
        canOpenComments: Boolean(discussion.canOpenComments),
        canRetryComments: Boolean(discussion.canRetryComments),
        canLoadMoreComments: Boolean(discussion.canLoadMoreComments),
        commentsOpen: Boolean(discussion.commentsOpen),
        commentsState: discussion.commentsState || 'loading',
        canStep: !isLocal && snapshot.canStep,
        canOpenOriginalComments: Boolean(active && workUrl(active.url || adapter.commentPage?.())),
        canRevealComments: Boolean(matchedOuter && (snapshot.commentsOpen || snapshot.commentsState === 'closed')),
        canLogin: !isLocal && (snapshot.nativeLogin || discussion.commentsState === 'login'),
        nativeGate: !isLocal && snapshot.nativeGate ? {
          message: site.id === 'douyin'
            ? snapshot.route.kind === 'search' ? '登录抖音后可查看搜索结果。' : '当前内容需要登录抖音。'
            : `登录${site.label}后可查看当前内容。`,
        } : undefined,
        demoMessages: thread && [...thread.messages, ...(Array.isArray(demoReplies[thread.id]) ? demoReplies[thread.id] : [])],
        previewReady: Boolean(matchedOuter && snapshot.nativeDetail && !snapshot.nativeLogin),
        previewError: matchedOuter && snapshot.nativeLogin
          ? site.id === 'douyin' ? '抖音打开了登录窗口，可从下方跳回原站登录。' : `请在${site.label}登录后继续。`
          : undefined,
        loading: !isLocal && snapshot.loading,
        status,
      };

      if (!view) view = USE_PRISTINE_VIEWS ? createPristineWorkspaceView(actions) : createWorkspaceView(actions);
      resumeButton?.remove();
      if (!view.host.isConnected) document.body.append(view.host);
      root.setAttribute('data-dw-mode', theme);
      lastModel = model;
      view.update(model);
      positionPlayer();
    } catch (error) {
      failed = true;
      stopAdapter();
      showNative(true, '返回内容工作台');
      console.error('[抖音内容工作台] 页面适配失败', error);
    }
  }

  function onFullscreen() {
    root.toggleAttribute('data-dw-fullscreen', Boolean(document.fullscreenElement));
    root.toggleAttribute('data-dw-inline-fullscreen', Boolean(view?.isInlineFullscreen?.(document.fullscreenElement)));
    positionPlayer();
  }

  function onPlayerWheel(event) {
    if (!event.cancelable || !placementTarget || !placedPlayer?.contains(event.target) ||
      root.hasAttribute('data-dw-fullscreen') || event.ctrlKey || event.metaKey || event.shiftKey ||
      Math.abs(event.deltaY) <= Math.abs(event.deltaX) ||
      event.target.closest?.('.xgplayer-volume, [role="slider"]')) return;
    const deltaMode = event.deltaMode;
    if (!view?.scrollMedia?.(event.deltaY, deltaMode)) return;
    event.preventDefault();
    event.stopPropagation();
    positionPlayer();
  }

  if (typeof GM_addStyle === 'function') GM_addStyle(NATIVE_CSS);
  else {
    const sheet = document.createElement('style');
    sheet.textContent = NATIVE_CSS;
    (document.head || root).append(sheet);
  }
  if (typeof GM_registerMenuCommand === 'function') {
    for (const mode of themes) GM_registerMenuCommand(`切换到${themeLabels[mode]}`, () => setTheme(mode));
    for (const [mode, label] of [['system', '跟随系统'], ['light', '浅色'], ['dark', '深色']]) {
      GM_registerMenuCommand(`外观 · ${label}`, () => setColorMode(mode));
    }
  }
  window.addEventListener('resize', positionPlayer, { passive: true });
  document.addEventListener('fullscreenchange', onFullscreen);
  document.addEventListener('wheel', onPlayerWheel, { capture: true, passive: false });
  document.addEventListener('keydown', (event) => {
    if (!event.altKey || !event.shiftKey || event.repeat || event.isComposing) return;
    const target = event.composedPath()[0];
    if (target instanceof Element && target.closest('input, textarea, [contenteditable]')) return;
    const mode = event.code === 'KeyW' ? (theme === 'native' || temporaryNative ? lastOfficeTheme : 'native') :
      USE_PRISTINE_VIEWS ? { Digit1: 'wecom', Digit2: 'feishu' }[event.code] : undefined;
    if (!mode) return;
    event.preventDefault();
    setTheme(mode);
  });
  window.addEventListener('pageshow', scheduleRender);
  if (theme !== 'native') beginAdapter();
  render();
}

const revealWorkspace = holdWorkspaceStartup();
function startWorkspace() {
  // Startup mounts the workspace in this task. Restore visibility before the
  // adapters measure native controls so login dialogs remain detectable.
  revealWorkspace?.();
  startDouyinWorkspace();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startWorkspace, { once: true });
else startWorkspace();
