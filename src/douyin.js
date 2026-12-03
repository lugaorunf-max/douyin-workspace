// The host remains in charge of loading, navigation, playback, and submitting comments.
// This adapter only reads or operates the ordinary controls exposed in the current page.
function videoIdentity(url) {
  if (!url) return null;
  const detailId = url.searchParams.get("modal_id");
  const match = url.pathname.match(/\/(video|note|slides)\/(\d+)(?:\/|$)/);
  if (match) return { id: match[2], kind: match[1] === "video" ? "video" : "image" };
  if (detailId && /^\d+$/.test(detailId)) return { id: detailId, kind: "" };
  return null;
}

function douyinRoute(url) {
  if (!url) return { kind: "other", channel: "", query: "", detailId: "" };
  const path = url.pathname;
  const detailId = videoIdentity(url)?.id || "";
  const searchMatch = path.match(/^\/(?:root\/)?search\/(.*)/);
  if (searchMatch) {
    let query = searchMatch[1];
    try { query = decodeURIComponent(query); } catch { /* browser URL contains literal percent characters */ }
    return { kind: "search", channel: "search", query, detailId };
  }
  if (path === "/" && url.searchParams.has("recommend")) {
    return { kind: "recommend", channel: "recommend", query: "", detailId };
  }
  if (path.startsWith("/jingxuan") || path === "/") {
    const subpath = path.replace(/^\/jingxuan\/?/, "").replace(/\/$/, "");
    return { kind: "curated", channel: subpath ? "curated:" + subpath : "curated", query: "", detailId };
  }
  if (detailId) return { kind: "detail", channel: "curated", query: "", detailId };
  return { kind: "other", channel: "", query: "", detailId: "" };
}

function createDouyinAdapter(onChange, page = window) {
  const { document, location, history, HTMLInputElement, HTMLTextAreaElement } = page;
  const workOrigin = "https://www.douyin.com";
  const commentRowSelector = [
    '[data-e2e="comment-item"]', '[data-e2e="commentItem"]',
    ".comment-item", "[data-comment-id]",
  ].join(",");
  const expandReplyLabel = /^(?:展开|查看|更多|加载).{0,20}(?:回复|评论)/;
  const curatedPanelSelectors = [
    '.semi-tabs-pane-active[id^="semiTabPanel"]', '[role="tabpanel"]:not([hidden])',
    '[id^="semiTabPanel"]:not([hidden])',
  ];
  const recommendSelectors = ['[data-e2e="feed-active-video"]', ".swiper-slide-active"];
  const modalSelector = '[data-e2e="modal-video-container"], #dy-modal-video-container-waterFall';
  const detailScopeSelector = [...recommendSelectors, '.sliderVideo', '[id="sliderVideo"]',
    '[data-e2e="video-detail"]', '[data-e2e="note-detail"]', '[data-e2e="image-detail"]'].join(',');
  const searchPanelSelectors = [
    '#search-result-container ul[data-e2e="scroll-list"]', '#searchResult [data-e2e="scroll-list"]',
    '.search-horizontal-new-layout [data-e2e="scroll-list"]',
    'ul[data-e2e="scroll-list"]', '[data-e2e="search-result"]', '#searchResult', ".search-result-container",
  ];
  const cardSelector = [
    '[data-e2e="video-card"]', '[data-e2e="feed-item"]', '[data-e2e="search-card"]',
    '[data-e2e="search-result-card"]', ".search-result-card", ".discover-video-card-item[data-aweme-id]",
    "[data-aweme-id]", "[data-video-id]",
  ].join(",");
  const commentPanelSelectors = [
    "[data-e2e='comment-panel']", "#videoSideCard", "#videoSideBar",
    '[data-e2e="comment-list"]', ".comment-list-container", ".comment-container",
  ];
  const inputSelectors = [
    '.comment-input-container [contenteditable="true"]', '.comment-input-container textarea',
    '[data-e2e="comment-input"] [contenteditable="true"]', '[data-e2e="comment-input"][contenteditable="true"]',
    'textarea[data-e2e="comment-input"]', '[contenteditable="true"][role="textbox"]',
    '.comment-input-container input', "textarea", '[contenteditable="true"]',
  ];
  const commentTriggerSelectors = [
    '[data-e2e="feed-comment-icon"]', '[data-e2e="video-player-comment"]',
    'button[aria-label*="评论"]', '[role="button"][aria-label*="评论"]', '.xgplayer-comment',
  ];
  const marks = new Map();
  const channelsById = new Map();
  const videoNodes = new Map();
  const commentNodes = new Map();
  const viewedRecommendations = new Map();
  const feedHistory = new Map();
  const nativeListeners = new Map();
  const uncertainComments = new Map();
  const confirmedReplies = new Map();
  const deferredChannelKey = "douyin-content-workspace:next-channel";
  const lastFeedKey = "douyin-content-workspace:last-feed";
  const keepsDetailList = USE_PRISTINE_VIEWS && page.top === page.self;
  const defaultChannels = [
    { id: "curated", kind: "curated", label: "精选", href: "/jingxuan" },
    { id: "recommend", kind: "recommend", label: "推荐", href: "/?recommend=1" },
  ];
  const interactionSelector = 'button,[role="button"],[aria-label],a,span,p';
  let running = false;
  let observer;
  let routeWatch;
  let scheduled;
  let publishSignature = "";
  let state;
  let nodes = {};
  let currentRouteUrl = "";
  let feedEnteredAt = 0;
  let pendingItem;
  let modalReturnAddress;
  let modalOriginEntry;
  let nativeCommentsRevealed = false;
  let nativeCommentsFor = "";
  let submitting = false;
  let actionTime = 0;
  let deferredChannel;
  let navigationRequest = 0;
  let lastFeed;
  let lastFeedSignature = "";

  function query(root, selectors) {
    if (!root) return null;
    for (const selector of selectors) {
      const node = root.querySelector(selector);
      if (node) return node;
    }
    return null;
  }

  function clean(value) {
    return (value || "").trim().replace(/\s+/g, " ");
  }

  function nodeText(node) {
    return clean(node?.textContent);
  }

  function semanticLabel(node) {
    return clean(node?.getAttribute("aria-label") || node?.getAttribute("title") || nodeText(node));
  }

  function isActive(node) {
    if (!node?.isConnected || node.closest('[hidden],[aria-hidden="true"]')) return false;
    return node.getClientRects().length > 0;
  }

  function isShown(node) {
    if (!isActive(node)) return false;
    const rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height || rect.right <= 0 || rect.bottom <= 0 ||
      rect.left >= page.innerWidth || rect.top >= page.innerHeight) return false;
    for (let element = node; element; element = element.parentElement) {
      const style = page.getComputedStyle(element);
      if (style.visibility !== "visible" || Number(style.opacity) === 0) return false;
    }
    return true;
  }

  function visibleLoginDialog() {
    if (isShown(document.getElementById("douyin_login_comp_flat_panel_title"))) return true;
    const titlePattern = /^(?:登录后免费畅享高清视频|登录后畅享高清(?:视频)?|登录抖音)$/;
    const loginMethod = /扫码登录|验证码登录|密码登录|手机号登录|登录即代表同意/;
    const dialogs = document.querySelectorAll(
      '[role="dialog"], [data-e2e*="login"], [class*="login-modal"], [class*="LoginModal"]',
    );
    if (Array.from(dialogs).some((node) => /登录后免费畅享高清视频|扫码登录|登录抖音/.test(nodeText(node)) && isShown(node))) return true;

    // Some versions mount the login card as regular divs inside the player.
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        return titlePattern.test(clean(node.data)) && !parent?.matches("script,style,template")
          ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      },
    });
    while (walker.nextNode()) {
      const title = walker.currentNode.parentElement;
      if (!isShown(title)) continue;
      let context = title.parentElement;
      for (let depth = 0; context && context !== document.body && depth < 7; depth++, context = context.parentElement) {
        if (loginMethod.test(nodeText(context)) && isShown(context)) return true;
      }
    }
    return false;
  }

  function matchingControl(root, pattern, explicit = []) {
    const direct = query(root, explicit);
    if (direct && isActive(direct)) return direct;
    return Array.from(root?.querySelectorAll(interactionSelector) || []).find((node) => {
      const label = semanticLabel(node);
      if (!label || !pattern.test(label) || !isActive(node)) return false;
      return node.matches("button,[role='button'],a,[aria-label]") ||
        !Array.from(node.children).some((child) => pattern.test(semanticLabel(child)));
    });
  }

  function setMark(name, node, value = "") {
    const attribute = "data-dw-native-" + name;
    const old = marks.get(name);
    if (old && old.node === node && old.value === value) return;
    old?.node.removeAttribute(attribute);
    marks.delete(name);
    if (!node) return;
    node.setAttribute(attribute, value);
    marks.set(name, { node, value });
  }

  function address(raw = location.href) {
    try {
      const url = new URL(raw, workOrigin);
      return url.origin === workOrigin ? url : null;
    } catch {
      return null;
    }
  }

  function mediaUrl(root) {
    const link = root.matches?.('[href]') ? root : query(root, [
      '.jingxuanVideoCard[href]', 'a[href*="/video/"]', 'a[href*="/note/"]',
      'a[href*="/slides/"]', 'a[href*="modal_id="]',
    ]);
    const url = address(link?.getAttribute("href") || "/");
    return videoIdentity(url) ? url : null;
  }

  function imageSource(image) {
    const raw = image?.currentSrc || image?.getAttribute("src") || image?.getAttribute("data-src") || "";
    if (/^data:image\/(?:avif|gif|jpeg|png|svg\+xml|webp)[;,]/i.test(raw)) return raw;
    try {
      const url = new URL(raw, workOrigin);
      return raw && (url.protocol === "https:" || url.protocol === "http:" ||
        (url.protocol === "blob:" && url.origin === workOrigin)) ? url.href : "";
    } catch {
      return "";
    }
  }

  function accountAvatar() {
    const header = document.getElementById('douyin-header');
    const accountLink = [...(header?.querySelectorAll('a[href*="/user/self"]') || [])].find((link) => {
      const url = address(link.getAttribute('href'));
      return url?.origin === workOrigin && /^\/user\/self\/?$/.test(url.pathname) && link.querySelector('img');
    });
    const accountImage = imageSource(accountLink?.querySelector('img'));
    if (accountImage) return accountImage;
    const explicit = query(header, [
      '[data-e2e="header-user-avatar"] img', '[data-e2e="user-avatar"] img',
      'img[data-e2e="header-user-avatar"]', 'img[data-e2e="user-avatar"]',
      '[data-e2e="user-center"] img', '[aria-label="个人主页"] img', '[aria-label="个人中心"] img',
    ]);
    if (explicit) return imageSource(explicit);
    const candidates = [...(header?.querySelectorAll('img[src*="aweme-avatar"], img[data-src*="aweme-avatar"]') || [])]
      .filter((image) => !image.closest('[data-e2e="notice-entry"], [data-e2e="im-entry"], [role="menu"], [role="dialog"]'));
    return candidates.length === 1 ? imageSource(candidates[0]) : '';
  }

  function routes() {
    const url = address();
    const route = douyinRoute(url);
    if (route.kind === "curated") {
      const mapped = [...channelsById.values()].find((channel) => channel.href === url.pathname);
      if (mapped) route.channel = mapped.id;
    }
    return route;
  }

  function safeClick(node) {
    if (!node?.isConnected || typeof node.click !== "function") return false;
    const openExternally = node.matches("a[target]") && node.target !== "_self";
    const originalTarget = openExternally ? node.getAttribute("target") : null;
    if (openExternally) node.setAttribute("target", "_self");
    try {
      node.click();
      return true;
    } finally {
      if (originalTarget) node.setAttribute("target", originalTarget);
    }
  }

  function channelTabs(detail) {
    return Array.from(document.querySelectorAll('[role="tab"][id^="semiTab"],[data-e2e="jingxuan-category"] [role="tab"]'))
      .filter((tab) => !detail?.contains(tab) && isActive(tab) && semanticLabel(tab));
  }

  function readChannels(route, detail) {
    const tabs = new Map();
    const discovered = channelTabs(detail);
    for (const tab of discovered) {
      const label = semanticLabel(tab);
      const previous = [...channelsById.values()].find((channel) => channel.label === label);
      const selected = tab.getAttribute("aria-selected") === "true";
      const tabPath = address(tab.closest("a[href]")?.getAttribute("href") || "/")?.pathname;
      const concretePath = tabPath && tabPath.startsWith("/jingxuan") ? tabPath : "";
      const id = label === "全部" ? "curated" : previous?.id || (
        selected && route.kind === "curated" && route.channel !== "curated" ? route.channel : "curated:" + label
      );
      const href = concretePath || (selected && route.kind === "curated" ? location.pathname : previous?.href || "");
      if (id !== "curated") channelsById.set(id, { id, kind: "curated", label, href });
      tabs.set(id, tab);
    }
    nodes.tabs = tabs;
    const selectedTab = discovered.find((tab) => tab.getAttribute("aria-selected") === "true");
    if (selectedTab && route.kind === "curated") {
      const selection = [...tabs].find(([, node]) => node === selectedTab);
      if (selection) route.channel = selection[0];
    }
    if (running && route.kind === "curated" && discovered.length) finishCategoryNavigation(discovered, selectedTab);
    return [...defaultChannels, ...channelsById.values()];
  }

  function finishCategoryNavigation(tabs, selectedTab) {
    let request = deferredChannel;
    try { request ||= JSON.parse(sessionStorage.getItem(deferredChannelKey)); } catch { /* in-memory request remains */ }
    if (!request) return;
    const target = request.until > Date.now() && tabs.find((tab) => semanticLabel(tab) === request.label);
    if (!target && request.until > Date.now()) return;
    deferredChannel = undefined;
    try { sessionStorage.removeItem(deferredChannelKey); } catch { /* nothing persisted */ }
    if (target && target !== selectedTab) queueMicrotask(() => { safeClick(target); schedule(); });
  }

  function locateFeed(route) {
    if (route.kind === "curated") {
      return query(document, curatedPanelSelectors) ||
        query(document, ['[data-e2e="jingxuan-feed"]', "#douyin-right-container main", "#douyin-right-container"]);
    }
    if (route.kind === "search") return query(document, searchPanelSelectors) || query(document, ["main"]);
    if (route.kind === "recommend") return query(document, [".page-recommend-container", "#slidelist"]);
    return null;
  }

  function findCover(card) {
    const known = query(card, [
      '.discover-video-card-img[alt]', '[data-e2e="video-cover"] img',
      'img[data-e2e="video-cover"]', "img[alt]:not([alt=''])",
    ]);
    if (known) return known;
    return Array.from(card.querySelectorAll("img")).find((image) => {
      const box = image.getBoundingClientRect();
      return box.width >= 60 && box.height >= 40 && imageSource(image);
    });
  }

  function contentRoots(feed) {
    if (!feed) return [];
    const matches = [...feed.querySelectorAll(cardSelector)];
    for (const link of feed.querySelectorAll('a[href*="/video/"],a[href*="/note/"],a[href*="/slides/"],a[href*="modal_id="]')) {
      const container = link.closest(cardSelector) || link.closest("li,article") || link;
      if (findCover(container) || container.textContent.trim()) matches.push(container);
    }
    const candidates = new Set(matches);
    const unique = [...candidates].filter((card) => {
      for (let ancestor = card.parentElement; ancestor && ancestor !== feed; ancestor = ancestor.parentElement) {
        if (candidates.has(ancestor)) return false;
      }
      return true;
    });
    if (unique.length >= 3) return unique;
    // Some curated layouts use anonymous card wrappers. Their cover alt and metadata are exposed.
    const visualCards = [];
    for (const image of feed.querySelectorAll("img[alt]:not([alt=''])")) {
      const alt = clean(image.alt);
      const box = image.getBoundingClientRect();
      if (alt.length < 4 || box.width < 55 || box.height < 40 || !imageSource(image)) continue;
      let candidate = image.parentElement;
      for (let depth = 0; candidate && candidate !== feed && depth < 6; depth++, candidate = candidate.parentElement) {
        const text = nodeText(candidate);
        const covers = candidate.querySelectorAll("img[alt]:not([alt=''])");
        if (covers.length > 2) break;
        if (text.includes(alt.slice(0, Math.min(alt.length, 12))) || /@[^\s].{0,50}(?:·|•)/.test(text)) {
          visualCards.push(candidate);
          break;
        }
      }
    }
    return [...new Set([...unique, ...visualCards])];
  }

  function durationText(root, video) {
    const seconds = video?.duration;
    if (Number.isFinite(seconds) && seconds > 0) {
      const whole = Math.floor(seconds);
      const minutes = Math.floor(whole / 60);
      return minutes + ":" + String(whole % 60).padStart(2, "0");
    }
    const typed = nodeText(query(root, ['[data-e2e="video-duration"]', "[data-duration]", ".duration"]));
    if (typed) return typed;
    const durationNode = Array.from(root.querySelectorAll("span,p,div")).find((element) =>
      element.childElementCount === 0 && /^\d{1,2}:\d{2}(?::\d{2})?$/.test(nodeText(element)),
    );
    return nodeText(durationNode);
  }

  const workIdAttributes = ['data-aweme-id', 'data-video-id', 'data-item-id', 'data-note-id'];

  function ownWorkId(node) {
    if (!node) return '';
    return workIdAttributes.map((name) => node.getAttribute(name)).find((value) => /^\d{10,30}$/.test(value || '')) ||
      node.getAttribute('class')?.match(/(?:^|\s)video_(\d{10,30})(?=\s|$)/)?.[1] || '';
  }

  function workId(root) {
    return ownWorkId(root) || ownWorkId(query(root, workIdAttributes.map((name) => `[${name}]`)));
  }

  function cleanAuthor(text) {
    return clean(text).replace(/^@\s*/, "").split(/\s+[·•]\s+/, 1)[0];
  }

  function workTime(root, author, authorLabel) {
    const stamp = query(root, ['[data-e2e="video-publish-time"]', 'time']);
    const explicit = nodeText(stamp) || clean(stamp?.getAttribute('datetime'));
    if (explicit) return explicit;

    const sibling = nodeText(author?.nextElementSibling);
    const notes = [sibling.match(/^[·•]\s*(.+)$/)?.[1], ...authorLabel.split(/\s*[·•]\s*/).slice(1)];
    return notes.find((note) => note && /^(?:刚刚|(?:今天|昨天|前天)(?:\s+\d{1,2}:\d{2})?|\d+\s*(?:秒|分钟|小时|天|周|个?月|年)前|(?:\d{4}年)?\d{1,2}月\d{1,2}日|(?:\d{4}[-/])?\d{1,2}[-/]\d{1,2})$/.test(note)) || '';
  }

  function readItem(root, route, active = false, video) {
    if (!root) return null;
    const url = mediaUrl(root);
    const media = videoIdentity(url);
    const image = findCover(root);
    const titleNode = query(root, [
      '[data-e2e="video-desc"]', '[data-e2e="video-title"]',
      '[data-e2e="search-card-title"]', "h1", "h2", "h3", "[data-title]",
    ]);
    const title = clean(titleNode?.getAttribute("title") || titleNode?.getAttribute("data-title") ||
      nodeText(titleNode) || image?.alt || root.getAttribute("aria-label") ||
      (active ? pendingItem?.title : "") ||
      (active && route.kind === "detail" ? document.title.replace(/\s+-\s+抖音$/, "") : ""));
    if (!title || /^广告$|^广告详情$|^直播中$/.test(title)) return null;
    const authorContainer = query(root, [
      '[data-e2e="video-author"]', '[data-e2e="video-share-author"]',
      '[data-e2e="video-author-nickname"]', '[data-e2e="user-info"]',
      '[data-e2e="search-card-author"]', '#video-info-wrap a[href*="/user/"]', 'a[href*="/user/"]',
    ]);
    const authorNode = authorContainer?.matches('[data-e2e="user-info"]')
      ? Array.from(authorContainer.querySelectorAll('a[href*="/user/"]')).find((link) => nodeText(link)) || authorContainer
      : authorContainer;
    const nativeAuthor = semanticLabel(authorNode);
    const authorHint = nativeAuthor ? null : Array.from(root.querySelectorAll("span,p,div")).find((element) => {
      const text = nodeText(element);
      return text.length < 80 && /^@\s*[^@]/.test(text) && !Array.from(element.children).some((child) => /^@/.test(nodeText(child)));
    });
    const authorLabel = nativeAuthor || nodeText(authorHint);
    const author = cleanAuthor(authorLabel || (active ? pendingItem?.author : ""));
    const time = workTime(root, authorNode || authorHint, authorLabel) || (active ? pendingItem?.time || "" : "");
    const playerAvatar = active ? query(root, ['[data-e2e="live-avatar"] img']) : null;
    const avatar = imageSource(query(authorContainer, ["img"])) ||
      imageSource(query(root, ['[data-e2e="video-avatar"] img', 'img[data-e2e="video-avatar"]'])) ||
      (playerAvatar?.closest('a[href*="/user/"]') ? imageSource(playerAvatar) : "");
    const cover = (active ? pendingItem?.cover || "" : "") || clean(video?.poster) || imageSource(image);
    const id = (active ? route.detailId : "") || media?.id || workId(root) ||
      (active && pendingItem?.id) || ["work", title, author, cover.split("?", 1)[0]].join("|");
    const gallery = root.matches('[data-e2e="image-detail"],[data-e2e="note-detail"]') ||
      root.querySelector('[data-e2e="slides-container"],[data-e2e="photo-player"],[data-e2e="image-player"]');
    const routeMediaKind = active ? videoIdentity(address())?.kind : "";
    const kind = routeMediaKind || media?.kind || (gallery || /图文|组图/.test(root.getAttribute("aria-label") || "") ? "image" : "") ||
      (active && pendingItem?.kind) || "video";
    const canonical = /^\d+$/.test(id) ? workOrigin + "/" + (kind === "image" ? "note" : "video") + "/" + id : "";
    return {
      id, title, author, avatar, cover, kind, time, duration: durationText(root, video),
      url: media?.id === id && !url.searchParams.has("modal_id") ? url.href : canonical,
    };
  }

  function locateDetails(route, feed) {
    const modals = route.detailId ? [...document.querySelectorAll(modalSelector)].filter(isActive) : [];
    const standalone = route.kind === "detail" ?
      query(document, [
        '[data-e2e="video-detail"]', '[data-e2e="note-detail"]', '[data-e2e="image-detail"]',
        ".video-detail-container", ".note-detail-container", "main",
      ]) : null;
    const dialog = route.detailId && !modals.length && !standalone
      ? Array.from(document.querySelectorAll('[role="dialog"]')).find((element) =>
          isActive(element) && (element.matches('[data-e2e="video-detail"],[data-e2e="image-detail"]') ||
            element.querySelector('video,[data-e2e="video-detail"],[data-e2e="image-detail"],[data-e2e="image-player"]')),
        ) : null;
    let detail = null;
    let scope = null;
    if (route.detailId) {
      for (const root of [...modals, standalone, dialog].filter(Boolean)) {
        const candidates = [root, ...root.querySelectorAll(detailScopeSelector)];
        const match = candidates.find((node) => ownWorkId(node) === route.detailId && isActive(node));
        if (match) {
          scope = match;
          detail = match.closest(modalSelector) || root;
          break;
        }
      }
      if (!detail) {
        detail = modals[0] || standalone || dialog;
        const current = query(detail, recommendSelectors) || detail;
        if (!ownWorkId(current)) scope = current;
      }
    } else if (route.kind === 'recommend') {
      scope = query(feed || document, recommendSelectors) || feed;
    }
    const video = scope?.querySelector("video");
    const player = video?.closest(".basePlayerContainer,.xgplayer,.douyin-player") ||
      query(scope, [
        '[data-e2e="image-player"]', '[data-e2e="photo-player"]', '[data-e2e="slides-container"]',
        ".playerContainer", ".basePlayerContainer", '[data-e2e="player-container"]', '[data-e2e="player"]',
      ]) || video || null;
    return { detail, scope, player, video };
  }

  function locateComments(scope) {
    if (!scope) return null;
    const candidates = commentPanelSelectors.flatMap((selector) => [...scope.querySelectorAll(selector)]);
    const hydrated = candidates.find((panel) => isActive(panel) && panel.querySelector(commentRowSelector));
    const ready = hydrated || candidates.find((panel) => isActive(panel) &&
      (inputSelectors.some((selector) => panel.querySelector(selector)) || /评论|暂无/.test(nodeText(panel))));
    return ready || null;
  }

  function commentPart(row, selectors) {
    for (const selector of selectors) {
      const match = Array.from(row.querySelectorAll(selector)).find((node) =>
        node.closest(commentRowSelector) === row,
      );
      if (match) return match;
    }
    return null;
  }

  function isReplyingTo(row) {
    return Array.from(row?.querySelectorAll(".comment-item-stats-container span") || []).some((node) =>
      node.closest(commentRowSelector) === row && nodeText(node) === "回复中",
    );
  }

  function readComment(row, parent) {
    const datePattern = /^(?:刚刚|今天|昨天|前天|\d{1,4}[-年/]\d{1,2}|\d{1,2}月\d{1,2}日|\d+\s*(?:秒|分钟|小时|天|周|星期|个?月|年)前)/;
    const authorLine = commentPart(row, ['.comment-item-info-wrap']);
    const adjacentBody = authorLine?.nextElementSibling;
    const adjacentDate = adjacentBody?.nextElementSibling;
    const hasAdjacentDate = datePattern.test(nodeText(adjacentDate));
    const adjacentActions = adjacentDate?.nextElementSibling;
    const nativeActionRow = adjacentActions?.matches('.comment-item-stats-container') ||
      adjacentActions?.querySelector('.comment-item-stats-container');
    const authorNode = commentPart(row, [
      '[data-e2e="comment-user-name"]', '[data-e2e="comment-user"]',
      '[data-e2e="comment-author"]', '.comment-item-info-wrap a[href*="/user/"]',
      ".comment-user-name", ".comment-nickname", 'a[href*="/user/"]',
    ]);
    const textNode = commentPart(row, [
      '[data-e2e="comment-content"]', '[data-e2e="comment-text"]', ".comment-content",
      ".comment-text", ".comment-item-text", ".comment-item-content", "[data-comment-text]",
    ]) || (hasAdjacentDate || nativeActionRow ? adjacentBody : null);
    const author = cleanAuthor(semanticLabel(authorNode));
    const timeNode = commentPart(row, [
      '[data-e2e="comment-time"]', ".comment-time", ".comment-item-time", "time",
    ]);
    const lines = (row.innerText || "").split("\n").map(clean).filter(Boolean);
    const dateIndex = lines.findIndex((part) => datePattern.test(part));
    const time = nodeText(timeNode) || (hasAdjacentDate ? nodeText(adjacentDate) : "") || (dateIndex >= 0 ? lines[dateIndex] : "");
    const likes = nodeText(commentPart(row, [
      '[data-e2e="comment-like-count"]', '[data-e2e="comment-like"]', ".comment-like-count",
    ]));
    const images = [...(textNode?.querySelectorAll('img[src]') || [])];
    const emoji = images.filter((image) => /^\[[^\]]+\]$/.test(image.alt));
    const media = images.find((image) => !emoji.includes(image));
    let commentText = nodeText(textNode);
    if (emoji.length) {
      const copy = textNode.cloneNode(true);
      for (const image of copy.querySelectorAll('img[alt]')) {
        if (/^\[[^\]]+\]$/.test(image.alt)) image.replaceWith(image.alt);
      }
      commentText = nodeText(copy);
    }
    const authorIndex = author ? lines.findIndex((part) => cleanAuthor(part) === author) : -1;
    const textLines = dateIndex > authorIndex && authorIndex >= 0
      ? lines.slice(authorIndex + 1, dateIndex).filter((line) => !/^(?:作者|置顶|赞过|回复)$/.test(line)) : [];
    if (textLines.length > 1 && /^(?:\.\.\.|…)$/.test(textLines[0])) textLines.shift();
    const text = textNode ? commentText || (media ? media.alt || "图片评论" : "") : textLines.join("\n");
    if (!text) return null;
    const avatar = imageSource(commentPart(row, [
      '[data-e2e="comment-avatar"] img', 'img[data-e2e="comment-avatar"]', '.comment-item-avatar img',
      'a[href*="/user/"] img', ".comment-avatar img",
    ]));
    const expansion = Array.from(row.querySelectorAll(interactionSelector)).find((node) =>
      node.closest(commentRowSelector) === row && expandReplyLabel.test(semanticLabel(node)),
    );
    const countText = semanticLabel(expansion);
    const id = row.getAttribute("data-comment-id") || row.getAttribute("data-cid") ||
      (row.id === "comment-item" ? "" : row.id) || [parent?.id || "comment", author, text, time].join("|");
    const replyCount = Number(countText.match(/\d+/)?.[0]) || (
      Number(row.getAttribute("data-reply-count")) || (expansion ? 1 : 0)
    );
    return {
      id, author, avatar, text, time, likes, replyCount, parentId: parent?.id || "",
      canExpand: Boolean(expansion), canReply: Boolean(commentPart(row, [
        '[data-e2e="comment-reply"]', '[data-e2e="reply-button"]', 'button[aria-label*="回复"]',
      ]) || matchingControl(row, /^回复$/) || isReplyingTo(row)),
      media: imageSource(media), replies: [],
    };
  }

  function commentTree(panel) {
    commentNodes.clear();
    if (!panel) return [];
    const comments = [];
    const byNode = new Map();
    for (const row of panel.querySelectorAll(commentRowSelector)) {
      if (!isActive(row)) continue;
      const ancestor = row.parentElement?.closest(commentRowSelector);
      const parentRow = ancestor || commentParentRow(panel, row);
      const parent = byNode.get(parentRow);
      const comment = readComment(row, parent);
      if (!comment || commentNodes.has(comment.id)) continue;
      commentNodes.set(comment.id, row);
      byNode.set(row, comment);
      (parent ? parent.replies : comments).push(comment);
    }
    return comments;
  }

  function commentParentRow(panel, row) {
    const parentId = row.getAttribute("data-parent-id") || row.getAttribute("data-reply-to");
    if (parentId) return commentNodes.get(parentId);
    const branch = row.closest('[data-e2e="comment-replies"],[data-e2e="sub-comment-list"],.sub-comments,.comment-reply-list');
    if (!branch || branch === panel) return null;
    const section = branch.parentElement;
    const top = section?.querySelector(commentRowSelector);
    return top && !branch.contains(top) ? top : null;
  }

  function scrollContainer(element) {
    let node = element;
    while (node && node !== document.body) {
      const overflow = getComputedStyle(node).overflowY;
      if (/auto|scroll|overlay/.test(overflow) && node.scrollHeight > node.clientHeight + 2) return node;
      node = node.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }

  function scrollEnd(container) {
    if (!container) return false;
    container.scrollTop = container.scrollHeight;
    container.dispatchEvent(new Event("scroll", { bubbles: true }));
    schedule();
    return true;
  }

  function rememberFeed(route, entries, current) {
    const key = route.kind + "/" + route.channel + "/" + route.query;
    if (!feedHistory.has(key)) feedHistory.set(key, new Map());
    const historyForRoute = feedHistory.get(key);
    for (const entry of entries) {
      const previous = historyForRoute.get(entry.id);
      historyForRoute.set(entry.id, { ...entry, time: entry.time || previous?.time || "", avatar: entry.avatar || previous?.avatar || "" });
    }
    const opened = historyForRoute.get(current?.id);
    if (opened) historyForRoute.set(opened.id, { ...opened, time: opened.time || current.time, avatar: opened.avatar || current.avatar });
    if (feedHistory.size > 24) feedHistory.delete(feedHistory.keys().next().value);
    return [...historyForRoute.values()];
  }

  function retainFeed(items) {
    if (!items.length) return;
    const candidates = items.slice(0, 80).filter((item) => videoIdentity(address(item.url))?.id === item.id);
    if (!candidates.length) return;
    const signature = JSON.stringify(candidates);
    if (signature === lastFeedSignature) return;
    lastFeed = candidates;
    lastFeedSignature = signature;
    try { page.sessionStorage.setItem(lastFeedKey, signature); } catch { /* the current document keeps the list */ }
  }

  function detailItems(route, active) {
    if (lastFeed === undefined) {
      try {
        const saved = JSON.parse(page.sessionStorage.getItem(lastFeedKey) || "[]");
        lastFeed = Array.isArray(saved)
          ? saved.slice(0, 80).filter((item) => item?.id && videoIdentity(address(item.url))?.id === item.id) : [];
      } catch { lastFeed = []; }
    }
    const items = new Map(lastFeed.map((item) => [item.id, item]));
    if (!items.size) {
      for (const row of document.querySelectorAll('[data-e2e="aweme-relate"] li')) {
        const media = videoIdentity(mediaUrl(row));
        if (!media || items.has(media.id)) continue;
        const item = readItem(row, route);
        if (item) items.set(item.id, item);
        if (items.size >= 80) break;
      }
    }
    const list = [...items.values()];
    return active && !items.has(active.id) ? [active, ...list] : list;
  }

  function read() {
    const route = routes();
    const baseAddress = location.pathname + (route.kind === "recommend" ? "?recommend=1" : "");
    if (currentRouteUrl !== baseAddress) {
      currentRouteUrl = baseAddress;
      feedEnteredAt = Date.now();
      pendingItem = undefined;
      nativeCommentsRevealed = false;
    }
    const feed = locateFeed(route);
    const { detail, scope, player, video } = locateDetails(route, feed);
    const panel = locateComments(scope) || (scope && detail && detail !== scope ? locateComments(detail) : null) ||
      (route.kind === "recommend" && scope !== feed ? locateComments(feed) : null) ||
      (route.kind === "detail" ? locateComments(document) : null);
    const lazyCommentList = route.kind === "detail" && query(document, ['[data-e2e="comment-list"]', ".comment-mainContent"]);
    const channels = readChannels(route, detail);
    const entries = [];
    videoNodes.clear();

    if (route.kind === "curated" || route.kind === "search") {
      for (const card of contentRoots(feed)) {
        if (!isActive(card) || card.closest('[data-e2e="modal-video-container"]')) continue;
        const item = readItem(card, route);
        if (!item || videoNodes.has(item.id)) continue;
        videoNodes.set(item.id, card);
        entries.push(item);
      }
    }
    const current = readItem(scope, route, true, video);
    if (current && scope) {
      videoNodes.set(current.id, scope);
      if (route.kind === "recommend" && !route.detailId) {
        viewedRecommendations.set(current.id, current);
        if (viewedRecommendations.size > 300) viewedRecommendations.delete(viewedRecommendations.keys().next().value);
      }
    }
    const active = current || (route.detailId && pendingItem?.id === route.detailId ? pendingItem : null);
    if (nativeCommentsRevealed && nativeCommentsFor !== active?.id) nativeCommentsRevealed = false;
    let items;
    if (route.kind === "recommend") items = [...viewedRecommendations.values()];
    else if (route.kind === "detail") items = keepsDetailList ? detailItems(route, active) : [active].filter(Boolean);
    else items = rememberFeed(route, entries, current);
    if (keepsDetailList && ["curated", "search", "recommend"].includes(route.kind)) retainFeed(items);
    const comments = commentTree(panel);
    if (active && uncertainComments.size) reconcileReplies(active.id, comments);
    const loginHint = query(scope || detail, ['.comment-input-un-login-container']) ||
      matchingControl(panel, /^(?:登录|立即登录|(?:请先)?登录后.{0,35}(?:评论|回复)|请先登录)$/);
    const searchLogin = route.kind === "search" && !entries.length && Boolean(matchingControl(
      document, /^登录后即可搜索更多精彩视频$/,
      ['[data-e2e="search-login"]', '#search-result-container .search-login-mask'],
    ));
    const opening = Boolean(route.detailId || route.kind === "recommend");
    const loginDialog = (opening || route.kind === "search") && visibleLoginDialog();
    const nativeGate = searchLogin || (route.kind === "recommend" && !active && loginDialog);
    const trigger = query(scope, commentTriggerSelectors) || (scope ? query(detail, commentTriggerSelectors) : null);
    const listScroll = feed ? scrollContainer(
      feed.closest(".jingxuan-scroll-element") || query(feed, [".jingxuan-scroll-element", ".jingxuanFeedList"]) ||
      videoNodes.get(entries.at(-1)?.id) || feed,
    ) : null;
    const feedTail = (query(feed, [".jingxuan-scroll-element"]) || feed)?.lastElementChild;
    const feedTailText = nodeText(feedTail);
    const feedRetry = /服务超时|加载失败|网络异常|重新刷新/.test(feedTailText) &&
      matchingControl(feedTail, /^(?:刷新|重试|重新加载|点击重试)$/);
    const feedLoading = !feedRetry && /^(?:正在加载(?:更多)?(?:中)?|加载中)[.…]*$/.test(feedTailText);
    const ended = /^(?:没有更多(?:了)?|已经到底了|暂无搜索结果)$/.test(feedTailText) ||
      (feed && matchingControl(feed, /^(?:没有更多(?:了)?|已经到底了|暂无搜索结果)$/));
    const commentsEnded = panel && matchingControl(panel, /^(?:没有更多评论(?:了)?|暂无评论|评论已全部加载)$/);
    const commentRetry = panel && matchingControl(panel, /^(?:点击|请点击)?(?:重试|重新加载|刷新)(?:评论|数据)?$/, ['[data-e2e="comment-retry"]']);
    const commentLoading = panel && !comments.length && !commentRetry && matchingControl(panel, /^(?:正在)?加载中[.…]*$/);
    const commentsState = panel ? loginHint ? 'login' : comments.length ? 'ready' :
      commentRetry ? 'error' : commentsEnded ? 'empty' : commentLoading ? 'loading' : 'unavailable' :
      trigger || lazyCommentList ? 'closed' : 'unavailable';

    const canOpenComments = Boolean(trigger || panel || lazyCommentList);
    nodes = { ...nodes, detail, feed, scope, player, video, panel, lazyCommentList, trigger, commentRetry, listScroll, feedRetry };
    if (running) {
      setMark("feed", feed);
      setMark("detail", detail);
      setMark("active", scope);
      setMark("player", player);
      setMark("comments", panel);
      setMark("comments-interactive", nativeCommentsRevealed ? panel : null);
      setMark("aux", query(document, ["#douyin-header", "#douyin-navigation"]));
    }
    const realCuratedFeed = feed?.matches([...curatedPanelSelectors, '[data-e2e="jingxuan-feed"]'].join(","));
    const realSearchFeed = feed?.matches(searchPanelSelectors.join(","));
    const rendered = Boolean(
      route.kind === "curated" && (realCuratedFeed || entries.length) ||
      route.kind === "search" && (realSearchFeed || entries.length || searchLogin) ||
      route.kind === "recommend" && (scope || feed) ||
      route.kind === "detail" && (detail || player),
    );
    const nativePageReady = rendered || (document.readyState === "complete" &&
      (route.kind === "other" || Date.now() - feedEnteredAt > 6500));
    return {
      route, channels, items, active, comments, nativePageReady, accountAvatar: accountAvatar(),
      compatible: route.kind !== "other" && (USE_PRISTINE_VIEWS || !nativePageReady || rendered),
      nativeDetail: opening && Boolean(player),
      mediaKind: opening ? active?.kind || (video ? "video" : "image") : "",
      canLoadMore: Boolean(listScroll && (route.kind === "curated" || route.kind === "search") && !ended && !searchLogin),
      feedState: ended ? "ended" : feedRetry ? "retry" : feedLoading ? "loading" : "ready",
      canCompose: Boolean(panel && !loginHint && (getEditor(panel) || getComposer(panel))),
      canStep: route.kind === "recommend" || Boolean(route.detailId && items.length > 1),
      canOpenComments,
      canRetryComments: Boolean(commentRetry),
      canLoadMoreComments: Boolean(panel && comments.length && !commentsEnded),
      commentsOpen: Boolean(panel),
      commentsState,
      confirmedReplies: [...confirmedReplies.values()].filter((reply) => reply.videoId === active?.id),
      nativeLogin: Boolean(nativeGate || loginDialog),
      nativeGate,
      loading: !rendered && !nativePageReady,
    };
  }

  function update() {
    scheduled = undefined;
    if (!running) return;
    state = read();
    const signature = JSON.stringify(state);
    if (publishSignature === signature) return;
    publishSignature = signature;
    onChange?.(state);
  }

  function schedule() {
    if (running && scheduled === undefined) scheduled = setTimeout(update, 65);
  }

  function start() {
    if (running) return state;
    running = true;
    publishSignature = "";
    observer = new MutationObserver((changes) => {
      if (changes.some(({ target }) => !target.parentElement?.closest("[data-dw-workspace]"))) schedule();
    });
    observer.observe(document.body || document.documentElement, {
      subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: [
        "aria-selected", "aria-hidden", "hidden", "data-e2e", "data-comment-show", "data-comment-id",
        "src", "href", "alt", "poster", "contenteditable",
      ],
    });
    for (const event of ["popstate", "pageshow", "hashchange", "loadedmetadata"]) {
      page.addEventListener(event, schedule, true);
      nativeListeners.set(event, schedule);
    }
    let lastUrl = location.href;
    routeWatch = setInterval(() => {
      if (lastUrl !== location.href || !state?.nativePageReady) {
        lastUrl = location.href;
        schedule();
      }
    }, 450);
    update();
    return state;
  }

  function stop() {
    if (!running) return;
    running = false;
    navigationRequest += 1;
    observer.disconnect();
    clearInterval(routeWatch);
    clearTimeout(scheduled);
    scheduled = undefined;
    for (const [event, listener] of nativeListeners) page.removeEventListener(event, listener, true);
    nativeListeners.clear();
    for (const name of [...marks.keys()]) setMark(name, null);
    nativeCommentsRevealed = false;
  }

  function destroy() {
    stop();
    feedHistory.clear();
    channelsById.clear();
    viewedRecommendations.clear();
    videoNodes.clear();
    commentNodes.clear();
    uncertainComments.clear();
    confirmedReplies.clear();
  }

  function navigate(target) {
    const channel = typeof target === "string"
      ? (state?.channels || defaultChannels).find((entry) => entry.id === target) : target;
    if (!channel) return false;
    const request = ++navigationRequest;
    const original = location.href;
    if (state?.route.detailId) pause();
    const tab = nodes.tabs?.get(channel.id);
    if (tab && safeClick(tab)) {
      retryNativeNavigation(request, original, () => {
        const label = channel.id === "curated" ? "全部" : channel.label;
        const current = channelTabs(nodes.detail).find((entry) => semanticLabel(entry) === label);
        return current?.getAttribute("aria-selected") !== "true" && safeClick(current);
      });
      schedule();
      return true;
    }
    if (!channel.href && channel.kind === "curated") {
      deferredChannel = { label: channel.label, until: Date.now() + 8000 };
      try { sessionStorage.setItem(deferredChannelKey, JSON.stringify(deferredChannel)); } catch { /* same-page navigation still works */ }
    }
    const url = address(channel.href || "/jingxuan");
    if (!url) return false;
    const link = Array.from(document.querySelectorAll("#douyin-navigation a[href]")).find((node) => {
      const href = address(node.getAttribute("href"));
      return href?.pathname === url.pathname &&
        href.searchParams.get("recommend") === url.searchParams.get("recommend");
    });
    if (!link || !safeClick(link)) location.assign(url.href);
    schedule();
    return true;
  }

  function search(queryText) {
    const keyword = clean(queryText);
    if (!keyword) return false;
    navigationRequest += 1;
    if (state?.route.detailId) pause();
    const url = new URL("/search/" + encodeURIComponent(keyword), workOrigin);
    url.searchParams.set("type", "video");
    if (url.href !== location.href) location.assign(url.href);
    return true;
  }

  // The curated page can render its initial HTML before attaching UI handlers.
  // Keep a retry tied to the user's intent and the same route.
  function retryNativeNavigation(request, origin, click, fallback) {
    if (location.href !== origin) return;
    const delays = document.readyState === "complete" ? [700] : [450, 1200, 2500, 4000];
    const stillCurrent = () => running && navigationRequest === request && location.href === origin;
    for (const [index, delay] of delays.entries()) {
      setTimeout(() => {
        if (!stillCurrent()) return;
        if (click()) schedule();
        if (index === delays.length - 1 && fallback) {
          setTimeout(() => { if (stillCurrent()) location.assign(fallback); }, 750);
        }
      }, delay);
    }
  }

  function clickWithoutLeaving(node) {
    const link = node?.closest("a[target]");
    const target = link?.getAttribute("target");
    const preventNavigation = (event) => {
      if (!event.destination.sameDocument && event.cancelable) event.preventDefault();
    };
    const preventLink = (event) => {
      if (event.target.closest?.("a[href]")) event.preventDefault();
    };
    page.navigation?.addEventListener("navigate", preventNavigation);
    page.addEventListener("click", preventLink);
    try {
      if (target) link.setAttribute("target", "_self");
      return safeClick(node);
    } finally {
      if (target) link.setAttribute("target", target);
      page.removeEventListener("click", preventLink);
      page.navigation?.removeEventListener("navigate", preventNavigation);
    }
  }

  function open(item, inPlace = false) {
    if (!item) return false;
    const request = ++navigationRequest;
    const original = location.href;
    const candidate = videoNodes.get(item.id);
    if (candidate && candidate === nodes.scope && (state?.route.kind === "recommend" || state?.route.detailId)) return true;
    pendingItem = item;
    if (state?.route.detailId && nodes.video && state.active?.id !== item.id) pause();
    const coverControl = query(candidate, ['img.discover-video-card-img[alt]']);
    const link = candidate?.matches("[href]") ? candidate :
      query(candidate, ['.jingxuanVideoCard[href]', 'a[href*="/video/"]', 'a[href*="/note/"]', 'a[href*="modal_id="]']);
    if (!state?.route.detailId) {
      modalReturnAddress = location.href;
      modalOriginEntry = { index: page.navigation?.currentEntry?.index, length: history.length };
    }
    const click = inPlace ? clickWithoutLeaving : safeClick;
    if (candidate && click(coverControl || link || candidate)) {
      const url = address(item.url || "/");
      if (videoIdentity(url) && url.href !== original) {
        retryNativeNavigation(request, original, () => {
          const live = videoNodes.get(item.id);
          if (!live) return false;
          return click(query(live, ['img.discover-video-card-img', '.jingxuanVideoCard[href]', 'a[href*="/video/"]', 'a[href*="/note/"]']) || live);
        }, inPlace ? undefined : url.href);
      }
      schedule();
      return true;
    }
    const url = address(item.url || "/");
    if (!videoIdentity(url)) return false;
    if (!inPlace) location.assign(url.href);
    return true;
  }

  function close() {
    navigationRequest += 1;
    if (!routes().detailId) return false;
    pause();
    nativeCommentsRevealed = false;
    const button = matchingControl(nodes.detail, /^(?:关闭|返回|退出播放)$/, [
      '[data-e2e="close-btn"]', '[data-e2e="close-button"]', '[data-e2e="video-close"]',
      'button[aria-label="关闭"]', '[aria-label="关闭播放器"]', ".xgplayer-close",
    ]);
    if (!safeClick(button)) {
      const current = address();
      if (current.searchParams.has("modal_id")) {
        current.searchParams.delete("modal_id");
        const returnUrl = address(modalReturnAddress || "/");
        const currentEntryIndex = window.navigation?.currentEntry?.index;
        const hasModalEntry = Number.isInteger(currentEntryIndex) && Number.isInteger(modalOriginEntry?.index)
          ? currentEntryIndex > modalOriginEntry.index : history.length > (modalOriginEntry?.length || history.length);
        if (modalReturnAddress && hasModalEntry && returnUrl?.pathname === current.pathname) history.back();
        else location.assign(current.href);
      } else {
        location.assign(modalReturnAddress || workOrigin + "/jingxuan");
      }
    }
    schedule();
    return true;
  }

  function more() {
    if (Date.now() - actionTime < 550 || !state?.canLoadMore || state.feedState === "loading") return false;
    actionTime = Date.now();
    if (nodes.feedRetry) {
      const retried = safeClick(nodes.feedRetry);
      if (retried) schedule();
      return retried;
    }
    const button = matchingControl(nodes.feed, /^(?:加载更多|查看更多(?:视频)?|更多视频)$/);
    return safeClick(button) || scrollEnd(nodes.listScroll);
  }

  function step(direction) {
    const reverse = direction === -1 || direction === "prev" || direction === "previous";
    const selector = reverse ?
      '.xgplayer-playswitch-prev,.douyin-player-playswitch-prev,[data-e2e="previous-video"],[data-e2e="video-switch-prev-arrow"]' :
      '.xgplayer-playswitch-next,.douyin-player-playswitch-next,[data-e2e="next-video"],[data-e2e="video-switch-next-arrow"]';
    const control = query(nodes.scope || nodes.detail || nodes.feed, [selector]) || query(nodes.detail || nodes.feed, [selector]);
    if (safeClick(control)) {
      schedule();
      return true;
    }
    if (state?.route.kind === "recommend") {
      const target = document.activeElement;
      if (target?.matches?.("textarea,input,[contenteditable='true']")) target.blur();
      const key = reverse ? "ArrowUp" : "ArrowDown";
      document.dispatchEvent(new KeyboardEvent("keydown", { key, code: key, bubbles: true, cancelable: true }));
      schedule();
      return true;
    }
    const currentIndex = state?.items.findIndex((item) =>
      item.id === state.active?.id || item.id === pendingItem?.id,
    ) ?? -1;
    const item = state?.items[currentIndex + (reverse ? -1 : 1)];
    return currentIndex >= 0 && Boolean(item && open(item));
  }

  function pause() {
    if (!nodes.video) return false;
    nodes.video.pause();
    return true;
  }

  function openComments(retry = false) {
    if (retry && nodes.commentRetry && safeClick(nodes.commentRetry)) {
      schedule();
      return true;
    }
    if (nodes.panel) return true;
    if (nodes.lazyCommentList) {
      nodes.lazyCommentList.scrollIntoView({ block: "start" });
      schedule();
      return true;
    }
    const opened = safeClick(nodes.trigger);
    if (opened) schedule();
    return opened;
  }

  function revealComments() {
    if (!openComments()) return false;
    nativeCommentsRevealed = true;
    nativeCommentsFor = state?.active?.id || "";
    if (nodes.panel) setMark("comments-interactive", nodes.panel);
    schedule();
    return true;
  }

  function moreComments() {
    if (!nodes.panel) return false;
    const moreButton = matchingControl(nodes.panel, /^(?:加载|查看)更多(?:评论)?$/);
    const commentList = query(nodes.panel, ['[data-e2e="comment-list"]', ".comment-list", ".comment-list-container"]);
    const commentRows = [...nodes.panel.querySelectorAll(commentRowSelector)];
    const scroll = scrollContainer(commentRows[0] || commentList || nodes.panel);
    if (safeClick(moreButton) || (scroll !== document.scrollingElement && scrollEnd(scroll))) return true;
    const last = commentRows.at(-1);
    if (!last) return false;
    last.scrollIntoView({ block: "end" });
    schedule();
    return true;
  }

  function expandComment(id) {
    const row = commentNodes.get(id);
    // Douyin may attach the handler to the label's container inside the button.
    const label = row && commentPart(row, ['.comment-reply-expand-btn span:not([role="img"])']);
    const control = isActive(label) && expandReplyLabel.test(semanticLabel(label)) ? label :
      matchingControl(row, expandReplyLabel, [
        '[data-e2e="comment-expand-replies"]', '[data-e2e="comment-more-replies"]',
      ]);
    if (control?.closest(commentRowSelector) !== row || !safeClick(control)) return false;
    schedule();
    return true;
  }

  function getComposer(panel) {
    const selectors = [
      "#comment-input-container", ".comment-input-container", '[data-e2e="comment-composer"]',
      '[data-e2e="comment-input"]', ".comment-input-wrap",
    ];
    const composer = query(panel, selectors) || query(nodes.scope || nodes.detail, selectors);
    return composer && isActive(composer) ? composer : null;
  }

  function findEditor(scope, row = null) {
    if (!scope) return null;
    const available = (editor) => editor.closest(commentRowSelector) === row &&
      isActive(editor) && !editor.disabled && !editor.readOnly;
    if (scope.matches('[contenteditable="true"],textarea,input[type="text"]') && available(scope)) return scope;
    for (const selector of inputSelectors) {
      const editor = Array.from(scope.querySelectorAll(selector)).find(available);
      if (editor) return editor;
    }
    return null;
  }

  function getEditor(panel) {
    return findEditor(getComposer(panel) || panel);
  }

  function getInlineReplyEditor(row) {
    return row ? findEditor(commentPart(row, [".comment-input-inner-container"]), row) : null;
  }

  function fieldValue(editor) {
    return typeof editor?.value === "string" ? editor.value : editor?.innerText ?? editor?.textContent ?? "";
  }

  function setInputText(editor, value) {
    if (clean(fieldValue(editor)) === clean(value)) return true;
    if (editor instanceof HTMLInputElement || editor instanceof HTMLTextAreaElement) {
      const base = editor instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(base, "value").set.call(editor, value);
      editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
      editor.dispatchEvent(new Event("change", { bubbles: true }));
      return clean(fieldValue(editor)) === clean(value);
    }

    if (editor.matches(".public-DraftEditor-content") && !clean(fieldValue(editor))) {
      // Let the controlled editor import the draft into its own state, without moving focus across frames.
      const data = new page.DataTransfer();
      data.setData("text/plain", value);
      const paste = new page.ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
      if (!editor.dispatchEvent(paste)) return true;
    }

    editor.focus({ preventScroll: true });
    const selection = page.getSelection();
    const range = document.createRange();
    range.selectNodeContents(editor);
    selection?.removeAllRanges();
    selection?.addRange(range);
    const changed = document.execCommand?.("insertText", false, value);
    if (!changed) {
      editor.textContent = value;
      editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
    }
    return clean(fieldValue(editor)) === clean(value);
  }

  function matchingComment(id, comments) {
    for (const comment of comments) {
      if (comment.id === id) return comment;
      const match = matchingComment(id, comment.replies);
      if (match) return match;
    }
    return null;
  }

  function flatComments(comments) {
    return comments.flatMap((comment) => [comment, ...flatComments(comment.replies)]);
  }

  function reconcileReplies(videoId, comments) {
    const rows = flatComments(comments);
    for (const [key, reply] of uncertainComments) {
      if (reply.videoId !== videoId) continue;
      if (reply.editor.isConnected && reply.editor.getAttribute("contenteditable") === "false" &&
          clean(fieldValue(reply.editor)) === reply.message) continue;
      const posted = rows.find((comment) => !reply.before.has(comment.id) && clean(comment.text) === reply.message &&
        (reply.targetId ? comment.parentId === reply.threadId || comment.parentId === reply.targetId : !comment.parentId));
      if (posted) {
        const receipt = { key, videoId, commentId: posted.id, threadId: reply.threadId };
        confirmedReplies.set(key, receipt);
        if (confirmedReplies.size > 24) confirmedReplies.delete(confirmedReplies.keys().next().value);
        uncertainComments.delete(key);
      } else if (reply.threadId && !reply.expanded && (!reply.editor.isConnected || !clean(fieldValue(reply.editor)))) {
        const thread = matchingComment(reply.threadId, comments);
        if (thread?.canExpand && !thread.replies.length) {
          reply.expanded = true;
          expandComment(thread.id);
        }
      }
    }
  }

  function waitUntil(check, timeout) {
    const until = Date.now() + timeout;
    return new Promise((resolve) => {
      function poll() {
        const result = check();
        if (result || Date.now() >= until) resolve(result);
        else setTimeout(poll, 80);
      }
      poll();
    });
  }

  function commentPage() {
    const item = state?.active;
    const url = address(item?.url || "/");
    if (url && /^\/(?:video|note|slides)\/\d+/.test(url.pathname)) return url.href;
    const id = state?.route.detailId || item?.id;
    if (!/^\d+$/.test(id || "")) return "";
    return workOrigin + "/" + (item?.kind === "image" ? "note" : "video") + "/" + id;
  }

  function login() {
    const button = matchingControl(document, /^(?:请先登录|立即登录|登录)$/, [
      '#comment-input-container .comment-input-un-login-container',
      '#douyin-header [data-e2e="login-button"]', '#douyin-header button[aria-label="登录"]',
    ]);
    return safeClick(button);
  }

  function replyLabels(editor) {
    const composer = getComposer(nodes.panel);
    return [
      editor.getAttribute("placeholder"), editor.getAttribute("data-placeholder"), editor.getAttribute("aria-label"),
      nodeText(query(composer, ['[data-e2e="comment-reply-target"]', '.comment-reply-target'])),
    ].filter(Boolean);
  }

  function replyTargetId(editor) {
    return editor.closest("[data-reply-to]")?.getAttribute("data-reply-to") ||
      getComposer(nodes.panel)?.getAttribute("data-reply-to") || "";
  }

  function replyLabelAuthor(label) {
    const matched = clean(label).match(/^(?:回复\s*(?:给\s*)?|Reply to\s+)[@＠]?\s*(.+?)\s*[:：]?$/i);
    return matched?.[1] || "";
  }

  function matchesInlineReplyEditor(editor, row, author) {
    if (!row || editor.closest(commentRowSelector) !== row || !isReplyingTo(row)) return false;
    const placeholder = editor.ownerDocument.getElementById(editor.getAttribute("aria-describedby") || "");
    const label = editor.closest(".comment-input-inner-container")?.contains(placeholder) ? nodeText(placeholder) : "";
    // Draft.js removes its placeholder when text is entered; the active row remains the target.
    return !label || replyLabelAuthor(label) === author;
  }

  function nativeReplyQuote(editor) {
    const quote = editor.closest(".comment-input-inner-container")?.previousElementSibling;
    const label = nodeText(quote?.firstElementChild);
    const prefix = /^回复\s*[@＠]\s*/;
    return prefix.test(label) ? { quote, label: label.replace(prefix, "") } : null;
  }

  function matchesNativeReplyQuote(label, target, row) {
    if (!target.author || !label.startsWith(target.author) || !row?.isConnected) return false;
    const excerpt = label.slice(target.author.length).match(/^\s*[:：]\s*(.*)$/)?.[1];
    return Boolean(excerpt && clean(excerpt) === clean(target.text) && isReplyingTo(row));
  }

  function hasReplyTarget(editor) {
    return Boolean(replyTargetId(editor) || nativeReplyQuote(editor) || replyLabels(editor).some((label) => {
      const author = replyLabelAuthor(label);
      return author && author !== "评论";
    }));
  }

  async function reply(text, commentId) {
    const message = (text || "").trim();
    if (!message) return { ok: false, reason: "请输入评论。" };
    if (submitting) return { ok: false, reason: "上一条评论正在提交。" };
    if (!state?.active || !nodes.panel) return { ok: false, reason: "请先打开视频评论。" };
    if (state.commentsState === "login") return { ok: false, reason: "登录抖音后可发表评论。" };
    const session = location.href;
    const activeId = state.active.id;
    const submissionKey = JSON.stringify([activeId, commentId || "", message]);
    if (uncertainComments.has(submissionKey)) {
      return { ok: false, pending: true, reason: "这条回复正在等待抖音确认，出现后会显示在这里。" };
    }
    const stillCurrent = () => running && location.href === session && state?.active?.id === activeId;
    const messagesBefore = new Set(flatComments(state.comments).map((comment) => comment.id));
    const target = commentId ? matchingComment(commentId, state.comments) : null;
    if (commentId && !target) return { ok: false, reason: "找不到要回复的评论，请重新选择。" };

    submitting = true;
    try {
      const currentRow = () => commentId ? commentNodes.get(commentId) : null;
      const currentEditor = () => getInlineReplyEditor(currentRow()) || getEditor(nodes.panel);
      const openReplyEditor = () => {
        const row = currentRow();
        const control = matchingControl(row, /^回复$/, [
          '[data-e2e="comment-reply"]', '[data-e2e="reply-button"]', 'button[aria-label*="回复"]',
        ]);
        return Boolean(row && control?.closest(commentRowSelector) === row && safeClick(control));
      };
      const oldEditor = currentEditor();
      const uniqueAuthor = target?.author && flatComments(state.comments)
        .filter((comment) => comment.author === target.author).length === 1;
      const matchesEditor = (candidate, allowSharedLabel = true) => {
        if (!candidate) return false;
        if (!target) return !hasReplyTarget(candidate);
        if (candidate.closest(commentRowSelector)) return matchesInlineReplyEditor(candidate, currentRow(), target.author);
        const targetId = replyTargetId(candidate);
        if (targetId) return targetId === commentId;
        const quote = nativeReplyQuote(candidate);
        if (quote) return matchesNativeReplyQuote(quote.label, target, currentRow());
        const displayedAuthor = replyLabels(candidate).map(replyLabelAuthor).find(Boolean);
        return allowSharedLabel && uniqueAuthor && displayedAuthor === target.author;
      };
      if (target) {
        if (!matchesEditor(oldEditor, false) && !openReplyEditor()) {
          return { ok: false, reason: "抖音未开放该条评论的回复入口。" };
        }
      } else if (oldEditor && hasReplyTarget(oldEditor)) {
        const cancel = matchingControl(getComposer(nodes.panel), /^取消回复$/, [
          '[data-e2e="cancel-comment-reply"]', '[aria-label="取消回复"]',
        ]);
        const closeQuote = nativeReplyQuote(oldEditor)?.quote.querySelector(":scope > svg.DADTc4UZ");
        if (!safeClick(cancel)) {
          if (!isActive(closeQuote)) return { ok: false, reason: "请先在抖音原生输入框取消上一条回复。" };
          closeQuote.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
        }
      }

      const waitForEditor = () => waitUntil(() => {
        if (!stillCurrent()) return null;
        const candidate = currentEditor();
        return matchesEditor(candidate) ? candidate : null;
      }, 1300);

      let editor = await waitForEditor();
      if (!stillCurrent()) return { ok: false, reason: "视频已切换，草稿已保留。" };
      if (!editor) return { ok: false, reason: target ? "无法确认原生回复对象，请使用抖音输入框。" : "抖音评论输入框尚未就绪。" };

      const waitForSendButton = () => waitUntil(() => {
        if (!stillCurrent()) return null;
        const current = currentEditor();
        if (!matchesEditor(current) || clean(fieldValue(current)) !== clean(message)) return null;
        const composer = current.closest(commentRowSelector) ? current.closest(".comment-input-inner-container") : null;
        const scope = composer || getComposer(nodes.panel) || current.parentElement?.parentElement;
        const control = matchingControl(scope, /^(?:发送|发布)$/, [
          '[data-e2e="comment-send"]', '[data-e2e="publish-comment"]', '[aria-label="发送"]',
          '.commentInput-right-ct .wchsYBpK:has(> svg)',
        ]);
        return control && !control.disabled && control.getAttribute("aria-disabled") !== "true" ? { control, editor: current } : null;
      }, 1000);
      const wasInline = Boolean(editor.closest(commentRowSelector));
      const staged = setInputText(editor, message);
      let submission = staged ? await waitForSendButton() : null;
      if (!submission && wasInline && stillCurrent()) {
        const row = currentRow();
        const replacement = getInlineReplyEditor(row);
        if (!isReplyingTo(row) && openReplyEditor()) editor = await waitForEditor();
        else editor = replacement;
        if (editor && matchesInlineReplyEditor(editor, currentRow(), target.author) &&
            !clean(fieldValue(editor)) && stillCurrent() && setInputText(editor, message)) {
          submission = await waitForSendButton();
        }
      }
      if (!stillCurrent()) return { ok: false, reason: "视频已切换，草稿已保留。" };
      const readyEditor = currentEditor();
      if (!matchesEditor(readyEditor) || clean(fieldValue(readyEditor)) !== clean(message)) {
        return { ok: false, reason: "抖音的回复框已关闭或清空，草稿已保留。" };
      }
      if (submission?.editor !== readyEditor) {
        return { ok: false, reason: "抖音的发送按钮还未就绪，草稿已保留。" };
      }
      const thread = target && state.comments.find((comment) => comment.id === target.id || matchingComment(target.id, comment.replies));
      const receipt = { videoId: activeId, targetId: target?.id, threadId: thread?.id || target?.parentId || target?.id,
        message: clean(message), before: messagesBefore, editor: readyEditor };
      confirmedReplies.delete(submissionKey);
      uncertainComments.set(submissionKey, receipt);
      if (uncertainComments.size > 120) uncertainComments.delete(uncertainComments.keys().next().value);
      if (!safeClick(submission.control)) {
        uncertainComments.delete(submissionKey);
        return { ok: false, reason: "抖音的发送按钮还未就绪，草稿已保留。" };
      }
      schedule();
      await waitUntil(() => !stillCurrent() || confirmedReplies.has(submissionKey), 12000);
      const posted = confirmedReplies.get(submissionKey);
      return posted ? { ok: true, posted } : {
        ok: false, pending: true,
        reason: readyEditor.isConnected && readyEditor.getAttribute("contenteditable") === "false"
          ? "抖音仍在提交，回复出现后会显示在这里。"
          : "回复暂未出现在评论列表，草稿已保留。",
      };
    } finally {
      submitting = false;
    }
  }

  return {
    read, getSnapshot: () => state || read(), start, stop, destroy, navigate, search, open, close, more, step, pause,
    hasPendingReply: (videoId) => [...uncertainComments.values()].some((reply) => reply.videoId === videoId),
    openComments, revealComments, moreComments, expandComment, reply, commentPage, login,
  };
}
