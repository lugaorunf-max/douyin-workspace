const INLINE_DOUYIN_CSS = `
  html[data-dw-inline-page] body { overflow: hidden !important; background: #101318 !important; }
  html[data-dw-inline-page] [data-dw-inline-path] { overflow: visible !important; contain: none !important; transform: none !important; }
  html[data-dw-inline-page] [data-dw-inline-path] > :not(
    [data-dw-inline-path], [data-dw-inline-player], :has([id^="login-full-panel-"], #douyin_login_comp_flat_panel_title),
    [id^="login-full-panel-"], #douyin_login_comp_flat_panel_title
  ) { visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; }
  html[data-dw-inline-page] :is([data-dw-native-comments], #comment-input-container)
    :is([contenteditable="true"], textarea, input) { visibility: visible !important; }
  html[data-dw-inline-page] [data-dw-inline-player] {
    position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important;
    max-width: none !important; max-height: none !important; min-height: 0 !important;
    margin: 0 !important; transform: none !important; visibility: visible !important;
    overflow: hidden !important; background: #101318 !important; z-index: 2147482990 !important;
  }
  html[data-dw-inline-page] [data-dw-inline-player] :is(xg-video-container, .xg-video-container) {
    inset: 0 !important; width: 100% !important; height: 100% !important;
  }
  html[data-dw-inline-page] [data-dw-inline-player] video {
    width: 100% !important; height: 100% !important; inset: 0 !important;
    margin: 0 !important; object-fit: contain !important;
  }
  html[data-dw-inline-page] [data-dw-inline-player] :is(
    xg-top-bar, xg-left-bar, xg-right-bar, #video-info-wrap, #videoSideCard, #videoSideBar,
    [data-e2e="video-share-container"], .xgplayer-page-full-screen
  ) { display: none !important; }
  html[data-dw-inline-page] [data-dw-inline-player] :is(xg-controls,.xgplayer-controls) { z-index: 2147482991 !important; }
  html[data-dw-inline-page] [data-dw-inline-fullscreen-button] {
    position: absolute; inset: auto 6px 6px auto; z-index: 2147482992;
    display: grid; place-items: center; width: 30px; height: 30px; padding: 0;
    border: 0; border-radius: 4px; color: white; background: #101318b3; cursor: pointer;
  }
  html[data-dw-inline-page] [data-dw-inline-fullscreen-button][hidden] { display: none !important; }
  html[data-dw-inline-page] [data-dw-inline-player]:has([data-dw-inline-fullscreen-button]:not([hidden]))
    :is(xg-right-grid, .xg-right-grid) { margin-inline-end: 32px; }
  html[data-dw-inline-page] [data-dw-inline-fullscreen-button]:focus-visible { outline: 2px solid #90baff; }
`;

const INLINE_LOADING_TIMEOUT = 12000;

const INLINE_BILIBILI_CSS = `
  html[data-dw-inline-page],
  html[data-dw-inline-page] > body[data-dw-inline-path] { overflow: hidden !important; }
  /* Keep the site's player anchor visible when its document scrolls to load comments. */
  html[data-dw-inline-page] #playerWrap[data-dw-inline-path] {
    position: fixed !important; inset: 0 !important;
    width: 100% !important; height: 100% !important;
    min-width: 0 !important; max-width: none !important; margin: 0 !important;
  }
  html[data-dw-inline-page] [data-dw-native-comments] { visibility: visible !important; }
  html[data-dw-inline-page] [data-dw-inline-player] :is(.bpx-player-container, .bpx-player-primary-area, .bpx-player-video-area, .bpx-player-video-perch, .bpx-player-video-wrap) {
    width: 100% !important; height: 100% !important; min-width: 0 !important; min-height: 0 !important;
    max-width: none !important; max-height: none !important; margin: 0 !important;
  }
  html[data-dw-inline-page] [data-dw-inline-player] .bpx-player-container[data-screen="mini"] {
    position: absolute !important; inset: 0 !important; transform: none !important;
    border-radius: 0 !important; box-shadow: none !important;
  }
  html[data-dw-inline-page] [data-dw-inline-player] .bpx-player-container[data-screen="mini"] .bpx-player-control-wrap {
    display: block !important; position: absolute !important; inset: auto 0 0 !important;
  }
  html[data-dw-inline-page] [data-dw-inline-player] .bpx-player-container[data-screen="mini"]:is(:hover, :focus-within) .bpx-player-control-bottom {
    transform: none !important; opacity: 1 !important; visibility: visible !important; pointer-events: auto !important;
  }
  html[data-dw-inline-page] [data-dw-inline-player] :is(video, bwp-video) { object-fit: contain !important; }
  html[data-dw-inline-page] [data-dw-inline-player] :is(.bpx-player-sending-area, .bpx-player-top-wrap, .bpx-player-extra-area, .bpx-player-mini-warp) {
    display: none !important;
  }
`;

function createInlineWorkspaceMedia(onChange) {
  let mounted;
  let saved;

  function snapshot(video) {
    if (!video) return null;
    return { time: video.currentTime, paused: video.paused, muted: video.muted, volume: video.volume, rate: video.playbackRate };
  }

  function restore(video, state) {
    if (!video || !state) return;
    video.muted = state.muted;
    video.volume = state.volume;
    video.playbackRate = state.rate;
    if (Number.isFinite(state.time) && (state.time === 0 || video.readyState >= 1)) video.currentTime = state.time;
    if (state.paused) video.pause();
    else video.play().catch(() => {});
  }

  function watchBackground(entry, video) {
    if (entry.background === video) return;
    entry.background?.removeEventListener('play', entry.pauseBackground);
    entry.background = video;
    entry.backgroundWasPlaying = Boolean(video && !video.paused);
    video?.addEventListener('play', entry.pauseBackground);
    video?.pause();
  }

  function unmount(resumeNative = false) {
    if (!mounted) return;
    const entry = mounted;
    mounted = undefined;
    const background = entry.background;
    const playback = snapshot(entry.video) || entry.restore || (resumeNative && snapshot(background));
    if (playback && !entry.video && !entry.restore && (entry.backgroundWasPlaying || entry.autoplay)) playback.paused = false;
    if (playback) saved = { id: entry.id, playback, source: resumeNative ? entry.background : undefined };
    entry.abort.abort();
    entry.comments?.destroy();
    clearTimeout(entry.loadingTimer);
    clearTimeout(entry.documentTimer);
    entry.stopDocument?.();
    watchBackground(entry, undefined);
    entry.frame.remove();
    entry.status.remove();
    if (resumeNative) restore(background, playback);
  }

  function fail(entry) {
    if (mounted !== entry || entry.unavailable) return;
    entry.unavailable = true;
    entry.status.style.display = 'grid';
    entry.message.textContent = '播放器暂未就绪';
    entry.retry.hidden = false;
    if (entry.original) entry.original.hidden = false;
  }

  function load(entry) {
    entry.stopDocument?.();
    entry.comments?.destroy();
    entry.comments = undefined;
    entry.previousDocument = entry.frame.contentDocument;
    entry.document = undefined;
    entry.video?.pause();
    entry.video = undefined;
    entry.unavailable = false;
    entry.message.textContent = '正在加载抖音播放器…';
    entry.retry.hidden = true;
    if (entry.original) entry.original.hidden = true;
    entry.status.style.display = 'grid';
    clearTimeout(entry.loadingTimer);
    clearTimeout(entry.documentTimer);
    entry.loadingTimer = setTimeout(() => {
      clearTimeout(entry.documentTimer);
      fail(entry);
    }, INLINE_LOADING_TIMEOUT);
    entry.frame.src = entry.url;
    function watchDocument() {
      if (connectDocument(entry, entry.frame.contentDocument)) return;
      entry.documentTimer = setTimeout(watchDocument, 80);
    }
    entry.documentTimer = setTimeout(watchDocument, 80);
  }

  function connectDocument(entry, doc) {
    if (mounted !== entry || doc === entry.previousDocument || !doc?.head || !doc.body) return false;
    const work = workspaceContent(doc.location?.href);
    if (work?.id !== entry.id || doc.location.origin !== location.origin) return false;
    clearTimeout(entry.documentTimer);
    if (entry.document === doc) return true;
    entry.previousDocument = undefined;
    entry.document = doc;
    try { prepareDocument(entry, doc); } catch { fail(entry); }
    onChange();
    return true;
  }

  function prepareDocument(entry, doc) {
    entry.stopDocument?.();
    const style = doc.createElement('style');
    const bili = entry.site.id === 'bilibili';
    const nativePlayerSelector = bili ? '#bilibili-player,#bofqi,.bpx-player-container' :
      '.basePlayerContainer, .xgplayer, .douyin-player, [data-e2e="player-container"]';
    style.textContent = INLINE_DOUYIN_CSS + (bili ? INLINE_BILIBILI_CSS : '');
    let path = [];
    let player;
    let fullscreenButton;
    let scheduled = 0;
    const events = new AbortController();
    const listen = (target, name, handler, options) => target.addEventListener(name, handler, { ...options, signal: events.signal });

    function syncFullscreenButton() {
      if (!player || player.matches('video')) return;
      const native = player.querySelector(bili ? '.bpx-player-ctrl-full,.bilibili-player-video-btn-fullscreen' :
        '.xgplayer-fullscreen, xg-fullscreen, [data-e2e="video-player-fullscreen"], button[aria-label="全屏"]:not([data-dw-inline-fullscreen-button])');
      const area = player.getBoundingClientRect();
      const bounds = native?.getBoundingClientRect();
      const x = bounds && bounds.left + bounds.width / 2;
      const y = bounds && bounds.top + bounds.height / 2;
      const nativeVisible = bounds && bounds.width > 0 && bounds.height > 0 &&
        x > area.left && x < area.right && y > area.top && y < area.bottom &&
        !native.matches('[disabled], [aria-disabled="true"]') &&
        doc.defaultView.getComputedStyle(native).visibility === 'visible';
      if (!fullscreenButton && nativeVisible) return;
      if (!fullscreenButton) {
        fullscreenButton = doc.createElement('button');
        fullscreenButton.type = 'button';
        fullscreenButton.setAttribute('data-dw-inline-fullscreen-button', '');
        listen(fullscreenButton, 'click', (event) => {
          event.stopPropagation();
          const transition = doc.fullscreenElement ? doc.exitFullscreen() : player.requestFullscreen();
          transition.catch(() => {
            fullscreenButton.setAttribute('aria-label', '浏览器未允许全屏');
          });
        });
      }
      if (fullscreenButton.parentElement !== player) player.append(fullscreenButton);
      if (fullscreenButton.hidden !== Boolean(nativeVisible)) fullscreenButton.hidden = Boolean(nativeVisible);
      const full = Boolean(doc.fullscreenElement);
      const label = full ? '退出全屏' : '全屏';
      if (fullscreenButton.getAttribute('aria-label') !== label) {
        fullscreenButton.setAttribute('aria-label', label);
        const icon = full ? 'M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4' : 'M9 4H4v5m16 0V4h-5m5 11v5h-5m-6 0H4v-5';
        fullscreenButton.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icon}"/></svg>`;
      }
    }

    function readPlayer() {
      scheduled = 0;
      if (player && !player.isConnected) {
        doc.documentElement.removeAttribute('data-dw-inline-page');
        for (const node of path) node.removeAttribute('data-dw-inline-path');
        path = [];
        player = undefined;
        entry.video = undefined;
      }
      const item = /^\d+$/.test(entry.id) ? doc.querySelector(
        `.sliderVideo.video_${entry.id}, [data-e2e="video-detail"][data-aweme-id="${entry.id}"]`,
      ) : null;
      const active = item || doc.querySelector('[data-e2e="feed-active-video"], .swiper-slide-active');
      const scope = (bili && doc.querySelector(nativePlayerSelector)) || active || doc;
      const candidates = [...scope.querySelectorAll(active || bili ? 'video' :
        '.basePlayerContainer video, .xgplayer video, .douyin-player video, [data-e2e="player-container"] video, video[controls]')].filter((video) => {
        const owner = video.closest('[data-aweme-id], [data-video-id], .sliderVideo');
        const ownerId = owner?.dataset.awemeId || owner?.dataset.videoId ||
          owner?.getAttribute('class')?.match(/\bvideo_(\d+)\b/)?.[1];
        return !/^\d+$/.test(ownerId) || ownerId === entry.id;
      });
      const video = candidates.find((node) => !node.error && node.readyState >= 2) ||
        candidates.find((node) => !node.error && (node.currentSrc || node.getAttribute('src'))) ||
        (candidates.length === 1 && !candidates[0].error ? candidates[0] : null);
      if (!video && (!candidates.length || candidates.some((node) => !node.error))) return;
      if (!video) {
        fail(entry);
        return;
      }
      const current = (bili && doc.querySelector('#bilibili-player,#bofqi')) ||
        video.closest(nativePlayerSelector) || video;
      if (current !== player) {
        for (const node of path) node.removeAttribute('data-dw-inline-path');
        player?.removeAttribute('data-dw-inline-player');
        if (!style.isConnected) doc.head.append(style);
        player = current;
        path = [];
        doc.body.setAttribute('data-dw-inline-path', '');
        for (let node = player.parentElement; node && node !== doc.body; node = node.parentElement) {
          node.setAttribute('data-dw-inline-path', '');
          path.push(node);
        }
        player.setAttribute('data-dw-inline-player', '');
        // The outer loading panel already covers the iframe. Keep Douyin visible to its own startup code.
        doc.documentElement.setAttribute('data-dw-inline-page', '');
      }
      entry.video = video;
      syncFullscreenButton();
      if (video.readyState >= 2) {
        entry.unavailable = false;
        clearTimeout(entry.loadingTimer);
      }
      if (!entry.unavailable) entry.status.style.display = 'none';
      if (entry.restore && video.readyState >= 1) {
        restore(video, entry.restore);
        entry.restore = undefined;
      }
      if (entry.autoplay && video.readyState >= 1) {
        entry.autoplay = false;
        video.play().catch(() => {});
      }
    }

    function schedule() {
      if (!scheduled) scheduled = requestAnimationFrame(readPlayer);
    }

    const observer = new MutationObserver(schedule);
    const layoutAttributes = bili ? ['data-e2e', 'src', 'class', 'hidden', 'data-screen'] : ['data-e2e', 'src', 'class', 'hidden'];
    observer.observe(doc, { childList: true, subtree: true, attributes: true, attributeFilter: layoutAttributes });
    listen(doc.defaultView, 'resize', schedule);
    listen(doc, 'fullscreenchange', schedule);
    listen(doc, 'loadeddata', schedule, { capture: true });
    listen(doc, 'loadedmetadata', schedule, { capture: true });
    listen(doc, 'canplay', schedule, { capture: true });
    listen(doc, 'DOMContentLoaded', schedule);
    listen(doc, 'error', schedule, { capture: true });
    listen(doc, 'wheel', (event) => {
      if (doc.fullscreenElement ||
        !event.cancelable || event.ctrlKey || event.metaKey || event.shiftKey ||
        Math.abs(event.deltaY) <= Math.abs(event.deltaX) || event.target.closest?.('.xgplayer-volume, [role="slider"]')) return;
      const scroll = entry.slot.closest('.wecom-chat-body');
      if (!scroll) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? scroll.clientHeight : 1;
      scroll.scrollTop += event.deltaY * unit;
      event.preventDefault();
      event.stopPropagation();
    }, { capture: true, passive: false });
    entry.stopDocument = () => {
      observer.disconnect();
      if (scheduled) cancelAnimationFrame(scheduled);
      events.abort();
    };
    readPlayer();
  }

  function mount(slot, item, background) {
    if (!slot || !item?.url) {
      unmount();
      return true;
    }
    if (mounted?.slot === slot && mounted.id === item.id && mounted.frame.isConnected) {
      watchBackground(mounted, background);
      return true;
    }
    unmount();
    const url = new URL(item.url, location.origin);
    const site = workspaceSite(url);
    if (!site || url.origin !== location.origin || workspaceContent(url.href)?.id !== item.id) return true;
    const doc = slot.ownerDocument;
    const frame = doc.createElement('iframe');
    frame.dataset.dwInlineDouyin = item.id;
    frame.title = `${site.label}原生播放器`;
    frame.allow = 'autoplay; fullscreen';
    frame.allowFullscreen = true;
    frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0';
    const status = doc.createElement('div');
    status.className = 'wecom-inline-player-status';
    const message = doc.createElement('span');
    message.setAttribute('role', 'status');
    const retry = doc.createElement('button');
    retry.type = 'button';
    retry.textContent = '重试播放';
    status.append(message, retry);
    let original;
    if (site.id === 'bilibili') {
      original = doc.createElement('a');
      original.href = url.href;
      original.target = '_top';
      original.textContent = '打开 B 站原页';
      status.append(original);
    }
    const playback = saved?.id === item.id ? (saved.source === background && background ? snapshot(background) : saved.playback) : undefined;
    const entry = { id: item.id, site, url: url.href, slot, frame, status, message, retry, original, abort: new AbortController(), restore: playback };
    entry.pauseBackground = (event) => {
      entry.backgroundWasPlaying = true;
      event.currentTarget.pause();
    };
    mounted = entry;
    watchBackground(entry, background);
    retry.addEventListener('click', () => load(entry), { signal: entry.abort.signal });
    frame.addEventListener('load', () => connectDocument(entry, frame.contentDocument), { signal: entry.abort.signal });
    load(entry);
    slot.append(frame, status);
    return true;
  }

  function play() {
    if (!mounted) return;
    if (mounted.video?.readyState >= 1) mounted.video.play().catch(() => {});
    else mounted.autoplay = true;
  }

  function commentAdapter(id) {
    if (!mounted) return null;
    if (mounted.id !== id) {
      mounted.comments?.destroy();
      mounted.comments = undefined;
      return null;
    }
    if (!mounted.document?.defaultView) return null;
    if (!mounted.comments) {
      mounted.comments = createWorkspaceAdapter(mounted.site, onChange, mounted.document.defaultView);
      mounted.comments.start();
    }
    return mounted.comments;
  }

  return { mount, unmount, play, commentAdapter };
}
