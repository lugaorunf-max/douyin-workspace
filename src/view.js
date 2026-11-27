const WORKROOM_ICONS = {
  brand: '<path d="M4 6.5h13a2 2 0 0 1 2 2v5.8a2 2 0 0 1-2 2H9.6L5 20v-3.7H4a2 2 0 0 1-2-2V8.5a2 2 0 0 1 2-2Z"/><path d="M7 11.5h7.5M9.5 2.8H19a3 3 0 0 1 3 3v5.7"/>',
  message: '<path d="M19.5 4.5h-15a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3v3l4.5-3h7.5a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2Z"/><path d="M7 9.5h10M7 13h6"/>',
  people: '<circle cx="8.5" cy="8" r="3"/><path d="M3 19v-1.5A3.5 3.5 0 0 1 6.5 14H11a3.5 3.5 0 0 1 3.5 3.5V19M15 5.2a3 3 0 0 1 0 5.6m2.5 3.4c2 .4 3 1.6 3 3.3V19"/>',
  library: '<path d="M5 3.5h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z"/><path d="M3 8.5h18M9 8.5v12M12.5 12.5h5M12.5 16.5h4"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.75"/><path d="m15 15 4.3 4.3"/>',
  video: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="m10 8.7 5.2 3.3-5.2 3.3V8.7Z"/>',
  photo: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="9.5" r="1.3"/><path d="m4 16 4.2-4 3.1 2.8 3.8-4 5 5.2"/>',
  play: '<path d="m9 5 10 7-10 7V5Z"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  previous: '<path d="m15 6-6 6 6 6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  external: '<path d="M14 4h6v6m0-6-9 9"/><path d="M11 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5"/>',
  sun: '<circle cx="12" cy="12" r="3.5"/><path d="M12 2.5v2m0 15v2m9.5-9.5h-2m-15 0h-2m16.2-6.7-1.4 1.4M6.7 17.3l-1.4 1.4m13.4 0-1.4-1.4M6.7 6.7 5.3 5.3"/>',
  send: '<path d="m3 4 18 8-18 8 2.7-8L3 4Zm2.7 8H13"/>',
  reply: '<path d="m9 6-6 5 6 5v-4h4c4 0 6 2 7 5 0-6-3-9-7-9H9V6Z"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
};

function workroomIcon(name, size = 20) {
  return '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    WORKROOM_ICONS[name] + '</svg>';
}

const WORKROOM_THEME_NAMES = {
  wecom: '企微式',
  feishu: '飞书式',
  dingtalk: '钉钉式',
  library: '资料库',
  native: '抖音原版',
};

const WORKROOM_SOURCE_VIEWS = {
  wecom: WECOM_SOURCE_VIEW,
  feishu: FEISHU_SOURCE_VIEW,
};

function workroomChildButton(attribute, id, label, icon) {
  return '<button type="button" class="inline-action" ' + attribute + '="' + workroomEscape(id) + '">' +
    (icon ? workroomIcon(icon, 14) : '') + workroomEscape(label) + '</button>';
}

function workroomAvatar(item, fallBack = '用') {
  const label = workroomText(item.author ?? item.name).trim();
  const image = workroomURL(item.avatar ?? item.avatarUrl);

  return '<span class="avatar" aria-hidden="true">' +
    (image ? '<img src="' + workroomEscape(image) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '') +
    '<span>' + workroomEscape(Array.from(label)[0] || fallBack) + '</span></span>';
}

function workroomChannel(channel, selected, layout) {
  const id = workroomText(channel.id);
  const label = workroomText(channel.label ?? channel.title ?? channel.name) || id;
  const description = workroomText(channel.subtitle ?? channel.preview ?? channel.description);
  const time = workroomText(channel.time ?? channel.date);
  const unread = Number(channel.unread ?? channel.unreadCount);
  const kind = workroomText(channel.kind);
  const color = (Array.from(id).reduce((sum, glyph) => sum + glyph.codePointAt(0), 0) % 5);
  const isSelected = id === selected;
  const source = WORKROOM_SOURCE_VIEWS[layout];
  const image = workroomURL(channel.avatar);
  const fallbackAvatar = source || kind === 'demo' ? workroomEscape(Array.from(label)[0]) :
    workroomIcon(kind === 'search' ? 'search' : 'message', 18);
  const avatarHtml = '<span class="channel-avatar channel-tone-' + color + '" aria-hidden="true">' +
    (image ? '<img src="' + workroomEscape(image) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' :
      fallbackAvatar) + '</span>';

  if (source) {
    return source.channel({ id, title: label, summary: description, time, unread, avatarHtml, selected: isSelected });
  }

  return '<li><button type="button" class="channel' + (isSelected ? ' selected' : '') + '" data-channel-id="' +
    workroomEscape(id) + '"' + (isSelected ? ' aria-current="true"' : '') + '>' +
    avatarHtml + '<span class="channel-label"><span class="channel-line"><strong>' + workroomEscape(label) + '</strong>' +
    (time ? '<time class="channel-time">' + workroomEscape(time) + '</time>' : '') + '</span>' +
    (description ? '<span class="channel-summary">' + workroomEscape(description) + '</span>' : '') + '</span>' +
    (unread > 0 ? '<span class="unread" aria-label="' + unread + ' 条未读">' + (unread > 99 ? '99+' : unread) + '</span>' : '') +
    '</button></li>';
}

function workroomMediaItem(item, selection, layout) {
  const id = workroomText(item.id);
  const title = workroomText(item.title ?? item.text ?? item.description ?? item.desc).trim() || '查看内容';
  const name = workroomText(item.author ?? item.name).trim() || '抖音';
  const duration = workroomText(item.duration);
  const time = workroomText(item.time ?? item.date);
  const cover = workroomURL(item.cover ?? item.coverUrl);
  const isPhoto = ['photo', 'image', 'note', 'graphic'].includes(item.kind ?? item.type);
  const kind = isPhoto ? '图文' : '视频';
  const isSelected = id === selection;
  const source = WORKROOM_SOURCE_VIEWS[layout];
  const avatarHtml = workroomAvatar(item, '荐');
  const attachmentHtml =
    '<button type="button" class="media-card' + (source ? ' message-attachment' : '') + (isSelected ? ' selected' : '') + '" data-item-id="' +
    workroomEscape(id) + '"' + (isSelected ? ' aria-current="true"' : '') + '>' +
    '<span class="attachment-preview">' + workroomIcon(isPhoto ? 'photo' : 'video', 23) +
    (cover ? '<img src="' + workroomEscape(cover) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '') +
    '</span><span class="attachment-caption"><strong>' + workroomEscape(title) + '</strong>' +
    '<span class="attachment-meta">' + kind +
    (duration ? '<span class="meta-dot" aria-hidden="true"></span>' + workroomEscape(duration) : '') +
    '</span></span><span class="attachment-arrow">' + workroomIcon('next', 17) + '</span></button>';

  if (source) {
    const threadButtonHtml = '<button type="button" class="message-thread-action" data-thread-item-id="' +
      workroomEscape(id) + '">' + workroomIcon('reply', 15) + '<span>评论</span></button>';
    return source.message({ id, name, time, avatarHtml, attachmentHtml, threadButtonHtml });
  }

  return '<article class="conversation-item" data-media-id="' + workroomEscape(id) + '">' +
    '<div class="message-sender">' + avatarHtml + '<span class="sender-name">' + workroomEscape(name) + '</span>' +
    (time ? '<time>' + workroomEscape(time) + '</time>' : '') + '</div>' + attachmentHtml + '</article>';
}

function workroomLibraryItem(item, selection) {
  const id = workroomText(item.id);
  const title = workroomText(item.title ?? item.text ?? item.description ?? item.desc).trim() || '查看内容';
  const isPhoto = ['photo', 'image', 'note', 'graphic'].includes(item.kind ?? item.type);

  return '<button type="button" class="library-row" data-item-id="' + workroomEscape(id) + '"' +
    (id === selection ? ' aria-current="true"' : '') + '>' +
    '<span class="library-item-title">' + workroomIcon(isPhoto ? 'photo' : 'video', 19) +
    '<strong>' + workroomEscape(title) + '</strong></span><span>' +
    workroomEscape(item.author ?? item.name) + '</span><span>' +
    workroomEscape(item.duration || (isPhoto ? '图文' : '视频')) + '</span></button>';
}

function workroomComment(comment, layout) {
  const id = workroomText(comment.id);
  const replies = comment.replies ?? comment.children ?? [];
  const count = Number(comment.replyCount ?? comment.repliesCount ?? replies.length);
  const canExpand = comment.canExpand ?? (count > replies.length);
  const name = workroomText(comment.author ?? comment.name) || '抖音用户';
  const time = workroomText(comment.time ?? comment.date);
  const text = workroomText(comment.text ?? comment.content ?? comment.message);
  const quote = workroomText(comment.quote?.text ?? comment.quote ?? comment.replyToText);
  const media = workroomURL(comment.media ?? comment.image);
  const likes = workroomText(comment.likes);

  const avatarHtml = workroomAvatar(comment);
  const bodyHtml = (quote && layout !== 'feishu' ? '<blockquote>' + workroomEscape(quote) + '</blockquote>' : '') +
    (text ? '<p>' + workroomEscape(text) + '</p>' : '') +
    (media ? '<a class="comment-media" href="' + workroomEscape(media) + '" target="_blank" rel="noopener noreferrer">' +
      '<img src="' + workroomEscape(media) + '" alt="评论图片" loading="lazy" referrerpolicy="no-referrer"></a>' : '');
  const actionsHtml = '<div class="comment-actions">' +
    (comment.canReply === false ? '' : workroomChildButton('data-reply-comment', id, '回复', 'reply')) +
    (canExpand ? workroomChildButton('data-expand-comment', id, count && replies.length === 0 ? '查看 ' + count + ' 条回复' : '查看更多回复', 'down') : '') +
    (likes ? '<span class="comment-likes">' + workroomEscape(likes) + ' 赞</span>' : '') + '</div>';
  const childrenHtml = replies.length
    ? '<ul class="comment-children">' + replies.map((reply) => workroomComment(reply, layout)).join('') + '</ul>' : '';
  const source = WORKROOM_SOURCE_VIEWS[layout];
  if (source) {
    return source.comment({
      id, name, time, avatarHtml, bodyHtml, actionsHtml, childrenHtml,
      quote, quoteName: workroomText(comment.quote?.author),
    });
  }

  return '<li class="comment-item" data-comment-id="' + workroomEscape(id) + '">' +
    '<div class="comment-entry">' + avatarHtml +
    '<div class="comment-content"><div class="comment-byline"><strong>' + workroomEscape(name) +
    '</strong>' + (time ? '<time>' + workroomEscape(time) + '</time>' : '') + '</div>' +
    bodyHtml + actionsHtml + '</div></div>' + childrenHtml + '</li>';
}

function workroomFindComment(comments, id) {
  for (const comment of comments) {
    if (String(comment.id) === id) return comment;
    const nested = workroomFindComment(comment.replies ?? comment.children ?? [], id);
    if (nested) return nested;
  }

  return null;
}

function workroomDemoMessage(message) {
  const sender = workroomText(message.author ?? message.sender ?? message.name);
  const time = workroomText(message.time);
  const own = message.mine || message.own || message.self || message.isSelf;
  return '<div class="demo-line' + (own ? ' self' : '') + '">' +
    workroomAvatar({ author: sender, avatar: message.avatar }) + '<div class="demo-entry">' +
    '<div class="message-sender"><span class="sender-name">' + workroomEscape(sender || '我') + '</span>' +
    (time ? '<time>' + workroomEscape(time) + '</time>' : '') + '</div><div class="demo-bubble">' +
    workroomEscape(message.text ?? message.content ?? message.message) + '</div></div></div>';
}

function createWorkspaceView(actions) {
  const host = document.createElement('div');
  host.id = 'douyin-workspace';
  host.setAttribute('data-dw-workspace', '');
  host.hidden = true;
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = WORKSPACE_CSS;
  shadow.append(style);

  const workroom = document.createElement('div');
  workroom.className = 'workroom';
  workroom.innerHTML =
    '<aside class="rail" aria-label="工作台">' +
      '<div class="brand-mark" aria-label="内容工作台" title="内容工作台">' + workroomIcon('brand', 24) + '</div>' +
      '<span class="rail-title" hidden>内容工作台</span>' +
      '<button type="button" class="rail-button" data-action="messages" title="会话">' + workroomIcon('message', 20) + '<span>会话</span></button>' +
      '<button type="button" class="rail-button" data-action="library" title="资料库">' + workroomIcon('library', 20) + '<span>资料库</span></button>' +
      '<div class="rail-spacer"></div><button type="button" class="rail-button rail-appearance" data-action="appearance" title="切换外观">' +
        workroomIcon('sun', 20) + '<span>外观</span></button></aside>' +
    '<section class="surface">' +
      '<header class="topbar"><span class="workroom-name">内容工作台</span>' +
        '<form class="global-search" role="search">' + workroomIcon('search', 18) +
          '<input type="search" aria-label="搜索抖音内容" placeholder="搜索视频、作者或关键词" autocomplete="off">' +
          '<button type="submit" title="搜索" aria-label="搜索">' + workroomIcon('next', 16) + '</button>' +
        '</form>' +
        '<div class="view-switch" aria-label="界面样式">' +
          '<button type="button" data-theme="wecom">企微式</button><button type="button" data-theme="feishu">飞书式</button>' +
          '<button type="button" class="original-switch" data-theme="native">抖音原版' + workroomIcon('external', 13) + '</button>' +
          '<button type="button" class="theme-menu-button" data-action="theme-menu" aria-expanded="false" aria-label="更多主题" title="更多主题">' +
            workroomIcon('more', 18) + '</button>' +
          '<div class="theme-menu" hidden><button type="button" data-theme="dingtalk">钉钉式</button>' +
            '<button type="button" data-theme="library">资料库</button>' +
            '<label>外观<select aria-label="外观"><option value="system">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option></select></label>' +
          '</div>' +
        '</div></header>' +
      '<div class="workspace-grid">' +
        '<nav class="channel-pane" aria-label="分区会话"><div class="pane-heading shell-channel-heading"><h2>会话</h2></div>' +
          '<div class="channel-scroll"><ul class="channel-list" data-region="channels"></ul>' +
            '<div class="demo-channels" hidden><h3>本地示例</h3><ul class="channel-list" data-region="demo-channels"></ul></div></div></nav>' +
        '<main class="stream" aria-label="内容列表"><div class="pane-heading stream-heading"><div class="stream-heading-text">' +
          '<h1></h1><p class="stream-description" hidden></p></div><div class="conversation-nav" hidden>' +
            '<button type="button" class="icon-button" data-action="previous" aria-label="上一条" title="上一条">' + workroomIcon('previous', 19) + '</button>' +
            '<button type="button" class="icon-button" data-action="next" aria-label="下一条" title="下一条">' + workroomIcon('next', 19) + '</button>' +
          '</div></div><div class="stream-scroll"><div class="stream-list" data-region="items"></div><div class="demo-list" data-region="demo" hidden></div>' +
          '<div class="stream-status"><p class="empty-stream" hidden></p><button type="button" class="text-button" data-action="more" hidden>加载更多</button></div>' +
          '</div><div class="demo-compose" hidden></div></main>' +
        '<section class="detail" aria-label="视频预览和评论" hidden>' +
          '<header class="detail-heading"><div><span class="detail-label">内容预览</span><h2></h2></div>' +
            '<button type="button" class="icon-button" data-action="close" aria-label="关闭预览" title="关闭预览">' + workroomIcon('close', 19) + '</button></header>' +
          '<div class="detail-media"><div class="media-slot" data-region="media" aria-label="原生播放区域"><div class="media-wait">' +
            workroomIcon('video', 34) + '<p></p><a class="native-link" target="_blank" rel="noopener noreferrer" hidden>在抖音打开' + workroomIcon('external', 15) + '</a>' +
          '</div></div></div>' +
          '<section class="comments" aria-label="评论"><div class="comments-heading"><h3>评论</h3>' +
            '<a class="detail-original" target="_blank" rel="noopener noreferrer" aria-label="在抖音打开原视频" title="在抖音打开原视频" hidden>' + workroomIcon('external', 16) + '</a></div>' +
            '<div class="comment-scroll"><p class="comment-empty" hidden></p>' +
              '<button type="button" class="text-button" data-action="open-comments" hidden>查看评论</button>' +
              '<button type="button" class="text-button" data-action="original-comments" hidden>打开原站评论</button>' +
              '<button type="button" class="text-button" data-action="login" data-region="comment-login" hidden>登录抖音</button>' +
              '<ul class="comment-list" data-region="comments"></ul>' +
              '<button type="button" class="text-button" data-action="more-comments" hidden>加载更多评论</button>' +
            '</div>' +
            '<form class="compose compose-dock"><div class="reply-preview" hidden><span></span><button type="button" class="icon-button" data-action="cancel-reply" aria-label="取消回复">' +
              workroomIcon('close', 15) + '</button></div>' +
              '<div class="compose-row"><textarea rows="2" aria-label="评论正文" placeholder="写一条评论"></textarea>' +
              '<button type="submit" class="primary-button" data-action="send">' + workroomIcon('send', 17) + '<span>发送</span></button></div>' +
              '<button type="button" class="text-button native-editor" data-action="reveal-comments" hidden>使用原站输入框</button>' +
              '<div class="compose-status" role="status" hidden></div>' +
            '</form></section>' +
        '</section>' +
      '</div>' +
    '</section>' +
    '<div class="announcement" role="status" hidden></div>';
  shadow.append(workroom);

  const get = (selector) => workroom.querySelector(selector);
  const topbar = get('.topbar');
  const viewSwitch = get('.view-switch');
  const grid = get('.workspace-grid');
  const railTitle = get('.rail-title');
  const railMessages = get('.rail-button[data-action="messages"] span');
  const channelHeading = get('.shell-channel-heading');
  const channelHeadingText = get('.shell-channel-heading h2');
  const channelEmpty = document.createElement('p');
  channelEmpty.className = 'channel-empty';
  channelEmpty.hidden = true;
  const streamHeader = get('.stream-heading');
  const detailHeader = get('.detail-heading');
  const detailLabel = get('.detail-label');
  const chatChrome = createChatShellControls();
  const groupButtons = [...chatChrome.groups.querySelectorAll('[data-group]')];
  const channelFilters = [...chatChrome.filters.querySelectorAll('[data-channel-filter]')];
  const chatTabs = [...chatChrome.tabs.querySelectorAll('[data-chat-tab]')];
  const searchForm = get('.global-search');
  const searchInput = get('input[type="search"]');
  const channelsPane = get('.channel-scroll');
  channelsPane.append(channelEmpty);
  const channelsList = get('[data-region="channels"]');
  const demoSection = get('.demo-channels');
  const demoChannels = get('[data-region="demo-channels"]');
  const streamScroll = get('.stream-scroll');
  const streamPane = get('.stream');
  const streams = get('[data-region="items"]');
  const demoList = get('[data-region="demo"]');
  const streamHeading = get('.stream-heading h1');
  const streamDescription = get('.stream-description');
  const streamEmpty = get('.empty-stream');
  const login = document.createElement('button');
  login.type = 'button';
  login.className = 'text-button';
  login.dataset.action = 'login';
  login.textContent = '登录抖音';
  login.hidden = true;
  streamEmpty.after(login);
  const more = get('[data-action="more"]');
  const navigation = get('.conversation-nav');
  const detail = get('.detail');
  const detailTitle = get('.detail-heading h2');
  const closeDetail = get('[data-action="close"]');
  const detailMedia = get('.detail-media');
  const mediaSlot = get('.media-slot');
  const mediaText = get('.media-wait p');
  const nativeLinks = [...workroom.querySelectorAll('.native-link,.detail-original')];
  const commentScroll = get('.comment-scroll');
  const commentsSection = get('.comments');
  const demoCompose = get('.demo-compose');
  const commentList = get('[data-region="comments"]');
  const commentEmpty = get('.comment-empty');
  const openComments = get('[data-action="open-comments"]');
  const originalComments = get('[data-action="original-comments"]');
  const commentLogin = get('[data-region="comment-login"]');
  const revealComments = get('[data-action="reveal-comments"]');
  const moreComments = get('[data-action="more-comments"]');
  const compose = get('.compose');
  const composer = get('.compose textarea');
  const send = get('[data-action="send"]');
  const status = get('.compose-status');
  const announcement = get('.announcement');
  const replyPreview = get('.reply-preview');
  const replyLabel = get('.reply-preview span');
  const themeToggle = get('[data-action="theme-menu"]');
  const themeMenu = get('.theme-menu');
  const colorMode = get('select');

  const variables = {
    model: {},
    channel: '',
    video: '',
    reply: null,
    sendInProgress: '',
    lastChatTheme: 'wecom',
    lastRect: '',
    scrollPositions: new Map(),
    drafts: new Map(),
    replies: new Map(),
    pendingSubmissions: new Map(),
    isDemo: false,
    lastScrollTop: 0,
    nextScrollLoadAt: 0,
    focusItem: '',
    group: 'all',
    unreadOnly: false,
    chatTab: 'messages',
    drawnChatTab: 'messages',
    threadId: '',
    dismissedThread: '',
    pendingThread: '',
    revealItem: '',
    channelBriefs: new Map(),
  };
  let announcementTimer = 0;
  let mediaFrame = 0;

  const previousMarkup = new WeakMap();
  const setMarkup = (element, content) => {
    if (previousMarkup.get(element) === content) return;
    const focused = shadow.activeElement;
    const key = element.contains(focused) && [
      'data-channel-id', 'data-item-id', 'data-thread-item-id', 'data-expand-comment', 'data-reply-comment',
    ].find((attribute) => focused.hasAttribute(attribute));
    const value = key && focused.getAttribute(key);
    element.innerHTML = content;
    previousMarkup.set(element, content);
    if (key) {
      const replacement = [...element.querySelectorAll('[' + key + ']')]
        .find((node) => node.getAttribute(key) === value);
      replacement?.focus({ preventScroll: true });
    }
  };
  const showText = (element, content) => {
    element.textContent = content;
    element.hidden = !content;
  };
  const setMenuOpen = (open) => {
    themeMenu.hidden = !open;
    themeToggle.setAttribute('aria-expanded', String(open));
  };
  const clearMediaOpening = () => {
    streamPane.removeAttribute('data-inline-cutout');
  };
  let activeMessage = null;
  const getMediaRect = () => {
    const inline = mediaSlot.classList.contains('inline-media');
    if (!inline || host.hidden || !mediaSlot.classList.contains('ready')) clearMediaOpening();
    if (host.hidden || !mediaSlot.classList.contains('ready') || (!inline && detail.hidden)) return null;

    const { left, top, width, height, right, bottom } = mediaSlot.getBoundingClientRect();
    if (!width || !height) {
      clearMediaOpening();
      return null;
    }
    const clip = { top: 0, right: 0, bottom: 0, left: 0 };
    if (inline) {
      const pane = streamPane.getBoundingClientRect();
      const scroll = streamScroll.getBoundingClientRect();
      const visible = {
        left: Math.max(left, scroll.left, 0),
        top: Math.max(top, scroll.top, 0),
        right: Math.min(right, scroll.right, document.documentElement.clientWidth),
        bottom: Math.min(bottom, scroll.bottom, document.documentElement.clientHeight),
      };
      if (visible.right - visible.left < 1 || visible.bottom - visible.top < 1) {
        clearMediaOpening();
        return null;
      }
      const paneEdges = { left: pane.left, right: pane.left, top: pane.top, bottom: pane.top };
      for (const edge of Object.keys(visible)) {
        streamPane.style.setProperty('--inline-hole-' + edge, `${visible[edge] - paneEdges[edge]}px`);
      }
      clip.top = visible.top - top;
      clip.right = right - visible.right;
      clip.bottom = bottom - visible.bottom;
      clip.left = visible.left - left;
      streamPane.setAttribute('data-inline-cutout', '');
    }
    return { left, top, width, height, right, bottom, clip };
  };
  const scheduleMediaRect = () => {
    if (mediaFrame) return;
    mediaFrame = requestAnimationFrame(() => {
      mediaFrame = 0;
      const rect = getMediaRect();
      const key = JSON.stringify(rect);
      if (key === variables.lastRect) return;

      variables.lastRect = key;
      actions.mediaRect?.(rect);
    });
  };

  const announce = (message) => {
    clearTimeout(announcementTimer);
    showText(announcement, message);
    if (message) announcementTimer = setTimeout(() => showText(announcement, ''), 4200);
  };

  const channelButtons = () => [...channelsList.querySelectorAll('[data-channel-id]'), ...demoChannels.querySelectorAll('[data-channel-id]')];
  const applySelection = (button, selected) => {
    button.classList.toggle('selected', selected);
    if (button.matches('.wecom-conv, .im-conv')) button.classList.toggle('active', selected);
    if (selected) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  };

  const applyComposeState = () => {
    const permitted = variables.isDemo || Boolean(variables.model.canCompose);
    const pending = variables.sendInProgress !== '';
    const text = composer.value.trim();
    composer.disabled = !permitted;
    send.disabled = !permitted || pending || !text || variables.pendingSubmissions.get(variables.video) === text;
    send.setAttribute('aria-busy', String(pending));
    composer.placeholder = variables.isDemo ? '回复这段本地会话' : permitted ? '写一条评论' : variables.model.canOpenComments
      ? '打开评论后即可查看发言入口' : '在抖音中登录后发表评论';
    replyPreview.hidden = !variables.reply;
    replyLabel.textContent = variables.reply
      ? '回复 ' + (workroomText(variables.reply.author ?? variables.reply.name).trim() || '抖音用户') : '';
  };

  const setReply = (comment) => {
    variables.reply = comment;
    if (variables.video) variables.replies.set(variables.video, comment);
    applyComposeState();
  };

  function openVideoThread(item) {
    const id = workroomText(item?.id);
    if (!id) return;
    variables.threadId = id;
    variables.pendingThread = id;
    variables.dismissedThread = '';
    if (id === workroomText(variables.model.active?.id)) {
      update(variables.model);
    } else {
      variables.focusItem = id;
      variables.revealItem = id;
      actions.open?.(item);
    }
  }

  const submitComment = async () => {
    if (send.disabled) return;

    const text = composer.value.trim();
    const video = variables.video;
    const reply = variables.reply;
    const demo = variables.isDemo;
    variables.sendInProgress = video || 'pending';
    showText(status, '正在发送');
    applyComposeState();

    let result = false;
    try {
      result = await actions.send?.(text, reply);
    } catch (error) {
      result = { ok: false, message: error?.message };
    } finally {
      variables.sendInProgress = '';
    }

    const ok = result === true || result?.ok === true;
    if (result?.pending) variables.pendingSubmissions.set(video, text);
    if (ok && workroomText(variables.drafts.get(video)).trim() === text) {
      variables.drafts.delete(video);
    }
    if (ok && variables.replies.get(video) === reply) variables.replies.delete(video);
    if (variables.video === video) {
      if (ok && composer.value.trim() === text) composer.value = '';
      if (ok && variables.reply === reply) setReply(null);
      showText(status, result?.message || (ok ? (demo ? '已添加到本地会话' : '评论已提交') : '评论未能发送，草稿已保留'));
    } else {
      announce(result?.message || (ok ? '评论已提交' : '评论未能发送，草稿已保留'));
    }
    applyComposeState();
  };

  searchForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (searchInput.dataset.composing === 'true') return;
    const query = searchInput.value.trim();
    if (query) actions.search?.(query);
  });
  searchInput.addEventListener('compositionend', () => {
    searchInput.dataset.composing = 'false';
  });
  searchInput.addEventListener('compositionstart', () => {
    searchInput.dataset.composing = 'true';
  });
  searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229 && searchInput.dataset.composing !== 'true') return;
    if (event.key === 'Enter') event.stopPropagation();
  });
  colorMode.addEventListener('change', () => actions.colorMode?.(colorMode.value));

  composer.addEventListener('input', () => {
    if (variables.video) variables.drafts.set(variables.video, composer.value);
    showText(status, '');
    applyComposeState();
  });
  composer.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    submitComment();
  });
  compose.addEventListener('submit', (event) => {
    event.preventDefault();
    submitComment();
  });
  streamScroll.addEventListener('scroll', (event) => {
    if (mediaSlot.classList.contains('inline-media')) scheduleMediaRect();
    const previousTop = variables.lastScrollTop;
    const top = streamScroll.scrollTop;
    variables.lastScrollTop = top;
    const model = variables.model;
    const distanceRemaining = streamScroll.scrollHeight - streamScroll.clientHeight - top;
    if (!event.isTrusted || top <= previousTop || distanceRemaining > 115 || variables.isDemo ||
        !model.canLoadMore || model.loading || model.loadingMore || Date.now() < variables.nextScrollLoadAt) return;
    variables.nextScrollLoadAt = Date.now() + 850;
    actions.more?.();
  }, { passive: true });

  workroom.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button && !button.disabled) {
      if ('theme' in button.dataset) {
        setMenuOpen(false);
        actions.theme?.(button.dataset.theme);
        return;
      }

      if ('channelId' in button.dataset) {
        const channel = (variables.model.channels ?? []).find((entry) => String(entry.id) === button.dataset.channelId);
        if (channel) actions.channel?.(channel);
        return;
      }

      if ('group' in button.dataset) {
        variables.group = button.dataset.group;
        update(variables.model);
        return;
      }

      if ('channelFilter' in button.dataset) {
        variables.unreadOnly = button.dataset.channelFilter === 'unread';
        update(variables.model);
        return;
      }

      if ('chatTab' in button.dataset) {
        variables.chatTab = button.dataset.chatTab;
        update(variables.model);
        return;
      }

      if ('threadItemId' in button.dataset) {
        const item = (variables.model.items ?? []).find((entry) => String(entry.id) === button.dataset.threadItemId);
        openVideoThread(item || (String(variables.model.active?.id) === button.dataset.threadItemId ? variables.model.active : null));
        return;
      }

      if ('itemId' in button.dataset) {
        const item = (variables.model.items ?? []).find((entry) => String(entry.id) === button.dataset.itemId);
        if (item) {
          variables.focusItem = button.dataset.itemId;
          variables.revealItem = button.dataset.itemId;
          variables.chatTab = 'messages';
          if (String(variables.model.active?.id) === button.dataset.itemId) update(variables.model);
          else actions.open?.(item);
        }
        return;
      }

      if ('expandComment' in button.dataset || 'replyComment' in button.dataset) {
        const comment = workroomFindComment(variables.model.comments ?? [], button.dataset.expandComment ?? button.dataset.replyComment);
        if (!comment) return;
        if ('expandComment' in button.dataset) actions.expandReplies?.(comment);
        else {
          setReply(comment);
          if (!composer.disabled) composer.focus();
          else if (variables.model.canOpenComments) actions.openComments?.();
        }
        return;
      }

      switch (button.dataset.action) {
        case 'messages':
          actions.theme?.(variables.lastChatTheme);
          break;
        case 'library':
          actions.theme?.('library');
          break;
        case 'theme-menu':
        case 'appearance':
          setMenuOpen(themeMenu.hidden);
          if (button.dataset.action === 'appearance' && !themeMenu.hidden) colorMode.focus();
          return;
        case 'more':
          actions.more?.();
          break;
        case 'previous':
          actions.step?.(-1);
          break;
        case 'next':
          actions.step?.(1);
          break;
        case 'close':
          actions.close?.();
          break;
        case 'open-thread':
          openVideoThread(variables.model.active);
          break;
        case 'close-thread':
          variables.dismissedThread = workroomText(variables.model.active?.id);
          variables.threadId = '';
          variables.pendingThread = '';
          update(variables.model);
          chatChrome.footer.querySelector('button')?.focus({ preventScroll: true });
          break;
        case 'open-comments':
          actions.openComments?.();
          break;
        case 'original-comments':
          actions.originalComments?.(variables.model.active);
          break;
        case 'reveal-comments':
          actions.revealComments?.(variables.model.active, variables.reply);
          break;
        case 'login':
          actions.login?.();
          break;
        case 'more-comments':
          actions.moreComments?.();
          break;
        case 'cancel-reply':
          setReply(null);
          break;
      }
    }

    if (!themeMenu.hidden && !themeMenu.contains(event.target)) setMenuOpen(false);
  });
  workroom.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !themeMenu.hidden) {
      event.stopPropagation();
      setMenuOpen(false);
      themeToggle.focus();
    }
  });

  const resizeObserver = new ResizeObserver(scheduleMediaRect);
  resizeObserver.observe(mediaSlot);
  const onResize = () => {
    if (workroom.dataset.layout === 'feishu') {
      const focused = shadow.activeElement === searchInput;
      placeFeishuSourceSearch(chatChrome.search, railTitle, channelHeading);
      if (focused) searchInput.focus({ preventScroll: true });
    }
    scheduleMediaRect();
  };
  window.addEventListener('resize', onResize);

  function update(model) {
    const oldModel = variables.model;
    const theme = Object.hasOwn(WORKROOM_THEME_NAMES, model.theme) ? model.theme : 'wecom';
    const oldTheme = host.dataset.theme;
    const layout = theme === 'wecom' || theme === 'feishu' ? theme : 'classic';
    const lastLayout = workroom.dataset.layout;
    const previousScroll = streamScroll.scrollTop;
    variables.model = model;
    if (model.status !== oldModel.status) announce(workroomText(model.status));
    host.dataset.theme = theme;
    host.dataset.colorMode = model.colorMode || 'system';
    colorMode.value = host.dataset.colorMode;
    host.hidden = theme === 'native' || model.enabled === false;
    if (lastLayout !== layout) {
      const focus = shadow.activeElement;
      mountChatShell(layout, chatChrome, {
        workroom, topbar, searchForm, viewSwitch, grid, railTitle, channelHeading,
        streamHeading: streamHeader, detailHeading: detailHeader, closeDetail,
      });
      railTitle.hidden = layout !== 'wecom';
      railMessages.textContent = layout === 'feishu' ? '消息' : '会话';
      channelHeadingText.hidden = layout === 'feishu';
      searchInput.placeholder = layout === 'classic' ? '搜索视频、作者或关键词' : layout === 'feishu' ? '搜索' : '搜索视频或作者';
      if (focus && shadow.contains(focus)) focus.focus({ preventScroll: true });
    }

    if (theme !== 'library' && theme !== 'native') variables.lastChatTheme = theme;
    for (const button of workroom.querySelectorAll('[data-theme]')) {
      button.setAttribute('aria-pressed', String(button.dataset.theme === theme));
    }
    get('[data-action="messages"]').setAttribute('aria-pressed', String(theme !== 'library'));
    get('[data-action="library"]').setAttribute('aria-pressed', String(theme === 'library'));

    const route = typeof model.route === 'string' ? { kind: model.route } : model.route ?? {};
    const selected = workroomText(model.selectedChannel?.id ?? model.selectedChannel ?? route.channel?.id ?? route.channel);
    const previousChannel = variables.channel;
    variables.channel = selected;
    const query = workroomText(route.query ?? model.query);
    const oldQuery = workroomText(oldModel.route?.query ?? oldModel.query);

    if (query !== oldQuery && shadow.activeElement !== searchInput) searchInput.value = query;
    if (!query && previousChannel !== selected && shadow.activeElement !== searchInput) searchInput.value = '';

    const channels = model.channels ?? [];
    const channel = channels.find((entry) => String(entry.id) === selected);
    const demo = Array.isArray(model.demoMessages) && (channel?.kind === 'demo' || model.isDemo || model.demo === true);
    variables.isDemo = demo;
    const items = model.items ?? [];
    if (!demo && selected && items[0]) {
      const recent = items[0];
      const title = workroomText(recent.title ?? recent.description).trim();
      const author = workroomText(recent.author ?? recent.name).trim();
      const preview = author && title ? `${author}：${title}` : title || author;
      variables.channelBriefs.set(selected, { preview, time: recent.time, avatar: recent.avatar });
    }
    const group = layout === 'feishu' ? variables.group : 'all';
    const unread = layout === 'feishu' && variables.unreadOnly;
    const visibleChannels = unread ? channels.filter((entry) => Number(entry.unread ?? entry.unreadCount) > 0) : channels;
    const channelRow = (entry) => {
      const latest = variables.channelBriefs.get(String(entry.id));
      const time = entry.kind === 'demo' ? entry.messages?.at(-1)?.time : entry.time;
      return workroomChannel({ ...entry, time, ...latest }, '', layout);
    };
    for (const button of groupButtons) button.setAttribute('aria-pressed', String(button.dataset.group === group));
    for (const button of channelFilters) {
      const selectedFilter = (button.dataset.channelFilter === 'unread') === unread;
      button.classList.toggle('active', selectedFilter);
      button.setAttribute('aria-pressed', String(selectedFilter));
    }
    const channelScrollTop = channelsPane.scrollTop;
    setMarkup(channelsList, group === 'demo' ? '' : visibleChannels.filter((entry) => entry.kind !== 'demo').map(channelRow).join(''));
    setMarkup(demoChannels, group === 'feeds' ? '' : visibleChannels.filter((entry) => entry.kind === 'demo').map(channelRow).join(''));
    demoSection.hidden = !demoChannels.children.length;
    showText(channelEmpty, unread && !channelsList.children.length && demoSection.hidden ? '没有未读会话' : '');
    channelsPane.scrollTop = channelScrollTop;
    for (const button of channelButtons()) applySelection(button, button.dataset.channelId === selected);

    const channelName = workroomText(channel?.label ?? channel?.title ?? channel?.name);
    streamHeading.textContent = query ? '搜索 “' + query + '”' : channelName || (demo ? '本地会话' : '精选');
    if (layout !== 'classic') {
      const latest = variables.channelBriefs.get(selected);
      setMarkup(chatChrome.avatar, workroomAvatar({ name: channelName, avatar: latest?.avatar }, '荐'));
    }
    showText(streamDescription, demo ? '本地示例会话' : workroomText(model.streamSummary ?? channel?.detail));
    navigation.hidden = demo || !Boolean(model.canStep ?? (route.kind === 'recommend' || route.kind === 'recommended'));
    const controls = model.canStep;
    get('[data-action="previous"]').disabled = controls?.previous === false;
    get('[data-action="next"]').disabled = controls?.next === false;

    const active = demo ? null : model.active;
    const video = workroomText(active?.id ?? model.videoId);
    const chatTab = layout === 'feishu' && !demo ? variables.chatTab : 'messages';
    const oldScrollKey = [lastLayout, previousChannel, variables.drawnChatTab].join('|');
    const scrollKey = [layout, selected, chatTab].join('|');
    if (lastLayout && oldScrollKey !== scrollKey) variables.scrollPositions.set(oldScrollKey, previousScroll);
    variables.drawnChatTab = chatTab;
    chatChrome.tabs.hidden = demo;
    for (const tab of chatTabs) tab.setAttribute('aria-pressed', String(tab.dataset.chatTab === chatTab));
    const libraryRows = theme === 'library' || chatTab === 'attachments';
    const feedItems = active && layout === 'feishu' && !items.some((item) => String(item.id) === video)
      ? [active, ...items] : items;
    const listItems = feedItems.map((item) => libraryRows
      ? workroomLibraryItem(item, '') : workroomMediaItem(item, '', layout)).join('');
    const headers = '<div class="library-labels" aria-hidden="true"><span>名称</span><span>作者</span><span>类型 / 时长</span></div>';
    setMarkup(streams, libraryRows ? headers + listItems : listItems);
    streams.hidden = demo;
    for (const button of streams.querySelectorAll('[data-item-id]')) applySelection(button, Boolean(video) && button.dataset.itemId === video);

    demoList.hidden = !demo;
    setMarkup(demoList, demo ? model.demoMessages.map(workroomDemoMessage).join('') : '');
    const gate = model.nativeGate;
    const gateMessage = typeof gate === 'boolean' ? (gate ? '登录抖音后可继续查看当前内容。' : '') :
      workroomText(gate?.message || gate);
    showText(streamEmpty, !demo ? (gateMessage || (items.length === 0
      ? (model.loading ? '正在加载内容…' : workroomText(model.emptyMessage || '这里还没有可显示的内容')) : '')) : '');
    login.hidden = demo || !(model.canLogin ?? gate) || Boolean(active && model.detailOpen !== false);
    more.hidden = demo || !model.canLoadMore;
    more.disabled = Boolean(model.loading || model.loadingMore);
    if (oldTheme !== theme || previousChannel !== selected) streamScroll.dataset.view = theme;

    const activePreview = Boolean(active && model.detailOpen !== false);
    const threadOpen = activePreview && layout === 'feishu' && variables.dismissedThread !== video &&
      (variables.threadId === video || Boolean(model.commentsOpen));
    const wasDetailOpen = !detail.hidden;
    const detailFocused = detail.contains(shadow.activeElement);
    detail.hidden = !activePreview || (layout === 'feishu' && !threadOpen);
    detailMedia.hidden = layout === 'feishu';
    detailLabel.hidden = layout === 'feishu';
    closeDetail.hidden = !activePreview;
    chatChrome.footer.hidden = !activePreview || threadOpen;
    workroom.classList.toggle('has-detail', activePreview);
    workroom.classList.toggle('has-thread', threadOpen);

    const useInlineMedia = activePreview && layout === 'feishu' && chatTab === 'messages';
    const inlineMessage = useInlineMedia
      ? [...streams.querySelectorAll('[data-media-id]')].find((node) => node.dataset.mediaId === video) : null;
    if (activeMessage !== inlineMessage) {
      activeMessage?.removeAttribute('data-inline-open');
      activeMessage = inlineMessage;
      activeMessage?.setAttribute('data-inline-open', '');
    }
    const mediaParent = activeMessage?.querySelector('.video-inline-anchor') || detailMedia;
    if (mediaSlot.parentElement !== mediaParent) mediaParent.append(mediaSlot);
    mediaSlot.classList.toggle('inline-media', mediaParent !== detailMedia);

    streamScroll.scrollTop = oldScrollKey === scrollKey
      ? previousScroll : variables.scrollPositions.get(scrollKey) ?? (previousChannel === selected ? previousScroll : 0);
    if (activeMessage && variables.revealItem === video) {
      const playerBox = mediaSlot.getBoundingClientRect();
      const scrollBox = streamScroll.getBoundingClientRect();
      if (playerBox.top < scrollBox.top + 12 || playerBox.top > scrollBox.bottom - Math.min(playerBox.height, 120)) {
        streamScroll.scrollTop += playerBox.top - scrollBox.top - 12;
      }
    }
    if (activePreview && variables.revealItem === video) variables.revealItem = '';
    variables.lastScrollTop = streamScroll.scrollTop;

    if (wasDetailOpen && detail.hidden && detailFocused && variables.focusItem) {
      const card = [...streams.querySelectorAll('[data-item-id]')]
        .find((button) => button.dataset.itemId === variables.focusItem);
      card?.focus({ preventScroll: true });
    } else if (!wasDetailOpen && !detail.hidden && variables.focusItem &&
        getComputedStyle(streamPane).display === 'none') {
      closeDetail.focus({ preventScroll: true });
    }
    demoCompose.hidden = !demo;
    const composeParent = demo ? demoCompose : commentsSection;
    if (compose.parentElement !== composeParent) composeParent.append(compose);
    if (demo) revealComments.hidden = true;
    const oldVideo = variables.video;
    const draftContext = demo ? 'demo:' + selected : activePreview ? video : '';
    if (oldVideo !== draftContext) {
      variables.video = draftContext;
      composer.value = variables.drafts.get(draftContext) ?? '';
      setReply(variables.replies.get(draftContext) ?? null);
      showText(status, '');
    }
    if (!activePreview) {
      mediaSlot.classList.remove('ready');
      clearMediaOpening();
      if (demo) applyComposeState();
      scheduleMediaRect();
      return;
    }

    const mediaReady = Boolean(model.previewReady ?? model.nativeDetail);
    mediaSlot.classList.toggle('ready', mediaReady);
    const title = workroomText(active.title ?? active.text ?? active.description ?? active.desc);
    detailTitle.textContent = title || '内容预览';
    detailTitle.title = title;
    mediaText.textContent = model.previewError
      ? workroomText(model.previewError) : '正在打开抖音原生预览…';
    const nativeURL = workroomURL(active.url ?? active.href, true);
    for (const link of nativeLinks) {
      link.hidden = !nativeURL;
      if (nativeURL) link.href = nativeURL;
      else link.removeAttribute('href');
    }

    if (variables.pendingThread === video && (model.commentsOpen || model.canOpenComments)) {
      variables.pendingThread = '';
      if (!model.commentsOpen) actions.openComments?.();
    }
    if (detail.hidden) {
      scheduleMediaRect();
      return;
    }

    const isCommentsOpen = model.commentsOpen ?? Boolean(model.comments?.length || model.canCompose);
    const comments = model.comments ?? [];
    const commentsLoading = model.commentsState === 'loading' || model.commentsLoading;
    const oldCommentScroll = commentScroll.scrollTop;
    setMarkup(commentList, comments.map((comment) => workroomComment(comment, layout)).join(''));
    commentScroll.scrollTop = video === oldVideo ? oldCommentScroll : 0;

    openComments.hidden = !model.canOpenComments || isCommentsOpen;
    originalComments.hidden = Boolean(isCommentsOpen && model.canCompose) ||
      !Boolean(model.canOpenOriginalComments ?? (nativeURL && actions.originalComments));
    commentLogin.hidden = model.canCompose || !(model.canLogin ?? (gate || model.commentsState === 'login'));
    revealComments.hidden = !Boolean(model.canRevealComments ?? (isCommentsOpen && actions.revealComments));
    moreComments.hidden = !(model.canLoadMoreComments ?? model.canMoreComments);
    moreComments.disabled = Boolean(commentsLoading);
    showText(commentEmpty, comments.length ? '' : commentsLoading ? '正在加载评论…' :
      model.commentsState === 'login' ? '登录后可发表评论和回复。' :
      isCommentsOpen ? workroomText(model.commentsMessage || '暂无评论') :
        (model.canOpenComments ? '' : workroomText(model.commentsMessage || '在原生预览中打开评论')));
    applyComposeState();
    scheduleMediaRect();
  }

  return {
    host,
    update,
    getMediaRect,
    focusSearch: () => searchInput.focus(),
    notify: announce,
    destroy() {
      clearTimeout(announcementTimer);
      cancelAnimationFrame(mediaFrame);
      resizeObserver.disconnect();
      window.removeEventListener('resize', onResize);
      host.remove();
    },
  };
}
