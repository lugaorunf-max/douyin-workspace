// Douyin data and events for the verbatim WeCom presentation, loaded into its own document.
const wecomWorkspaceGlyphs = {
  messages: '<path d="M4 10.5c0-3.4 3.4-6 8-6s8 2.6 8 6-3.4 6-8 6c-.9 0-1.8-.1-2.6-.3L5.3 19l.8-4.1C4.8 13.8 4 12.3 4 10.5Z"/><path d="M8.5 10.5h7"/>',
  hash: '<path d="M10 4 7 20M17 4l-3 16M5 9h15M4 15h15"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>',
  docs: '<path d="M6 3.5h8l4 4v13H6zM14 4v4h4M9 12h6m-6 4h6"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="15" rx="2"/><path d="M8 3.5v4m8-4v4M4 10h16M8.5 14h1m4.5 0h1m-6.5 3.5h1m4.5 0h1"/>',
  check: '<path d="m6 12 4 4.2L18 8"/>',
  meeting: '<path d="m4 15 5-5 3 3 4-4 4 4m-16 5 5-5 3 3 4-4 4 4"/>',
  dots: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  workspace: '<path d="M4 20V10l6-3v13H4Zm8 0V4l8 3v13h-8Zm3-10h2m-2 4h2"/>',
  face: '<circle cx="12" cy="12" r="8.8"/><path d="M8.2 13.7c1.7 2.5 5.9 2.5 7.6 0M9 9.3h.1m5.8 0h.1"/>',
  scissors: '<circle cx="5.2" cy="17.7" r="2.6"/><circle cx="18.8" cy="17.7" r="2.6"/><path d="M7.4 15.9 19 4M16.6 15.9 5 4"/>',
  picture: '<rect x="3.2" y="4.4" width="17.6" height="15.2" rx="2"/><circle cx="8.4" cy="9" r="1.2"/><path d="m4 16 4.6-4 3.1 3.1 3.9-4.1 4.4 4.1"/>',
  checklist: '<rect x="4.5" y="5.5" width="15" height="15" rx="2"/><path d="M8.5 3.5v4m7-4v4m-7 6 2.5 2.4 4.5-4.7"/>',
  tiles: '<rect x="4.4" y="4.4" width="5.8" height="5.8" rx="1.3"/><rect x="13.8" y="4.4" width="5.8" height="5.8" rx="1.3"/><rect x="4.4" y="13.8" width="5.8" height="5.8" rx="1.3"/><path d="M14 14.5h5.5M14 18.8h5.5"/>',
  chatSearch: '<path d="M11.5 17.7H7l-3.2 2 .7-3.6C3.4 14.9 3 13.6 3 12c0-4.2 3.8-7.4 8.5-7.4 4.1 0 7.5 2.4 8.3 5.8M7.5 11h.1m3.2 0h.1"/><circle cx="16.8" cy="15.1" r="3.3"/><path d="m19.2 17.5 2.2 2.2"/>',
};

function createPristineWecom(doc, actions) {
  const win = doc.defaultView;
  const listeners = new win.AbortController();
  const listen = (node, event, callback) => node.addEventListener(event, callback, { signal: listeners.signal });
  const text = (value) => String(value ?? '');
  const escape = (value) => text(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
  const secureURL = (value, sameSite = false) => {
    if (!value) return '';
    try {
      const url = new URL(value, 'https://www.douyin.com/');
      return url.protocol === 'https:' && (!sameSite || url.origin === 'https://www.douyin.com') ? url.href : '';
    } catch {
      return '';
    }
  };

  let model = {};
  let listRows = [];
  let postRows = new Map();
  let detailRows = new Map();
  let selectedListRow;
  let renderedListMode;
  let chatMarkup = '';
  let detailMarkup = '';
  let mediaMarkup = '';
  let bylineMarkup = '';
  let listMode = 'messages';
  let previousContentChannel;
  let membersOpen = false;
  let channelVisible = win.innerWidth > 1000;
  let conversationScroll = 0;
  let restoreConversationScroll = false;
  let commentScroll = 0;
  let threadRequest = '';
  let detailItem;
  let activeDetailId = '';
  let replyBranch = '';
  let replyTarget;
  let postedReply;
  let sending = false;
  let composeScope = '';
  const drafts = new Map();
  const uncertainSubmissions = new Set();
  const briefKey = 'douyin-content-workspace:wecom-channel-previews';
  const groupKey = 'douyin-content-workspace:wecom-group';
  const groupNames = { curated: '精选群', recommend: '推荐群' };
  let selectedGroup = '';
  try { selectedGroup = win.sessionStorage.getItem(groupKey) || ''; } catch { /* tab storage is optional */ }
  let detailMode = '';
  let groupRow;
  let groupCommentsOpen = false;
  const briefs = readBriefs();
  let lastPagination = 0;
  const noop = () => {};

  function darkMode() {
    return model.colorMode === 'dark' ||
      (model.colorMode === 'system' && win.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  function showRailList(mode) {
    listMode = mode;
    channelVisible = false;
    update(model);
    actions.mediaRect?.();
  }

  const presentation = createUpstreamWecomPresentation(doc, {
    applyListNavDom: noop,
    bindChatPanelEvents: noop,
    bindListPanelClicks: noop,
    bindOrgChip: noop,
    bindRailAvatarNotif: noop,
    bindSearchBox: noop,
    bindUserCardEvents: noop,
    bindWatermarkSettings: noop,
    checkForScriptUpdate: noop,
    convCategoryTag: () => '',
    disguiseAvatarForTopic: () => null,
    disguiseGridAvatar: () => '',
    ensureEditDialog: noop,
    ensureMaskAvatarToggle: noop,
    formatTime: displayTime,
    fullAvatarUrl: secureURL,
    getThemeMode: () => model.colorMode || 'light',
    getWatermarkSettings: () => ({ enabled: false }),
    groupAvatarHtml: () => '',
    isDarkMode: darkMode,
    isGridMaskTopic: () => false,
    isGroupConversation: () => false,
    isMaskAvatar: () => false,
    isMyPost: (post) => Boolean(post.mine),
    isNav2Open: () => false,
    likedPosts: new Set(),
    loadMoreList: noop,
    navigateInApp: (path) => showRailList(path === '/unseen' ? 'unread' : 'messages'),
    normalizeUsername: text,
    renderOrgChip: noop,
    renderWatermark: noop,
    replyReferenceInfo: (post) => post.reference,
    setNav2Open: noop,
    setThemeMode: actions.colorMode,
    syncRail: noop,
    topicHref: (topic) => topic.href || '#',
    userCardAttributes: () => '',
    wireComposeButton: noop,
  });

  doc.documentElement.classList.add(presentation.ROOT_CLASS, presentation.LOCK_CLASS);
  presentation.injectStyle();
  const layoutStyle = doc.createElement('style');
  layoutStyle.id = 'douyin-wecom-layout';
  layoutStyle.textContent = WE_COM_LAYOUT_CSS;
  doc.head.append(layoutStyle);
  const rail = presentation.ensureRail();
  const railItems = rail.querySelector('.wecom-rail-items');
  const railBottom = rail.querySelector('.wecom-rail-bottom');
  const chatControl = railItems.querySelector('[data-rail-key="chat"]');
  const unreadBadge = chatControl.querySelector('.wecom-rail-badge');
  unreadBadge.style.removeProperty('display');
  chatControl.querySelector('svg').replaceWith(drawIcon('messages'));
  const channelsControl = railButton('channels', '频道', 'hash');
  const railDecorations = [
    ['邮件', 'mail'], ['文档', 'docs'], ['日程', 'calendar'],
    ['待办', 'check'], ['会议', 'meeting'], ['更多', 'dots'],
  ].map(([label, icon]) => decoration(label, icon, 'wecom-rail-item'));
  rail.setAttribute('aria-label', '抖音工作台导航');
  railItems.setAttribute('role', 'group');
  railItems.setAttribute('aria-label', '内容导航');
  railItems.replaceChildren(chatControl, channelsControl, ...railDecorations);
  rail.querySelector('.wecom-rail-groups').remove();
  railBottom.setAttribute('aria-hidden', 'true');
  railBottom.replaceChildren(decoration('', 'workspace', 'wecom-rail-item'));
  doc.querySelector('.wecom-theme-menu')?.remove();
  const list = presentation.ensureListPanel();
  const panel = presentation.ensureChatPanel();
  const memberPanel = presentation.ensureMemberPanel();
  const listBody = list.querySelector('.wecom-list-body');
  const listFooter = doc.createElement('div');
  const searchBox = list.querySelector('.wecom-list-search input');
  const chatBody = panel.querySelector('.wecom-chat-body');
  const chatHeading = panel.querySelector('.wecom-chat-head-main');
  const chatTitle = panel.querySelector('.wecom-chat-title');
  const chatSubtitle = panel.querySelector('.wecom-chat-sub');
  const memberButton = panel.querySelector('.wecom-chat-tools [title="users"]');
  const refresh = panel.querySelector('.wecom-chat-refresh');
  const commentsButton = doc.createElement('button');
  commentsButton.type = 'button';
  commentsButton.className = 'wecom-icon-btn wecom-comments-jump';
  commentsButton.hidden = true;
  refresh.before(commentsButton);
  const composer = panel.querySelector('.wecom-chat-compose');
  const toolbar = panel.querySelector('.wecom-composer-tools');
  const send = panel.querySelector('.wecom-send-btn');
  const replyBox = panel.querySelector('.wecom-reply-target');
  const status = panel.querySelector('.wecom-compose-status');
  const closeDetail = doc.createElement('button');
  closeDetail.type = 'button';
  closeDetail.className = 'wecom-icon-btn';
  closeDetail.dataset.douyinAction = 'close-detail';
  closeDetail.setAttribute('aria-label', '返回会话');
  closeDetail.title = '返回会话';
  closeDetail.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
  const detailAuthor = doc.createElement('div');
  detailAuthor.className = 'wecom-detail-author';
  const detailAvatar = doc.createElement('span');
  detailAvatar.className = 'wecom-msg-avatar';
  const detailWork = doc.createElement('div');
  detailWork.className = 'wecom-detail-work';
  const detailName = doc.createElement('span');
  detailName.className = 'wecom-detail-name';
  const detailMedia = doc.createElement('div');
  detailMedia.className = 'wecom-detail-media';
  detailWork.append(detailMedia, detailName);
  detailAuthor.append(detailAvatar, detailWork);
  const detailComments = doc.createElement('div');
  detailComments.className = 'wecom-detail-comments';
  const composePanel = composer.closest('.wecom-composer');
  const groupPane = doc.createElement('aside');
  groupPane.className = 'wecom-group-comments';
  groupPane.setAttribute('aria-label', '视频评论');
  groupPane.hidden = true;
  const groupHeader = doc.createElement('div');
  groupHeader.className = 'wecom-group-comments-header';
  const groupHeading = doc.createElement('strong');
  const groupVideoTitle = doc.createElement('div');
  groupVideoTitle.className = 'wecom-group-comments-video';
  const closeGroupPane = doc.createElement('button');
  closeGroupPane.className = 'wecom-icon-btn';
  closeGroupPane.type = 'button';
  closeGroupPane.setAttribute('aria-label', '关闭评论');
  closeGroupPane.title = '关闭评论';
  closeGroupPane.textContent = '×';
  groupHeader.append(groupHeading, closeGroupPane);
  groupPane.append(groupHeader, groupVideoTitle);
  panel.append(groupPane);

  function composerTool(key, label, icon) {
    const button = iconButton(label, icon);
    button.className = 'wecom-icon-btn';
    button.dataset.composerAction = key;
    return button;
  }
  const emojiTool = composerTool('emoji', '插入表情', 'face');
  const linkTool = composerTool('link', '插入作品链接', 'docs');
  const tools = [
    emojiTool, decoration('截图', 'scissors', 'wecom-composer-decoration', true),
    decoration('图片', 'picture', 'wecom-composer-decoration', true), linkTool,
    decoration('待办', 'checklist', 'wecom-composer-decoration', true),
    composerTool('channels', '打开频道列表', 'tiles'), composerTool('search', '搜索抖音', 'chatSearch'),
  ];
  const emojiPicker = doc.createElement('div');
  emojiPicker.id = 'douyin-wecom-emoji';
  emojiPicker.className = 'wecom-composer-emoji';
  emojiPicker.setAttribute('role', 'group');
  emojiPicker.setAttribute('aria-label', '表情');
  emojiPicker.hidden = true;
  emojiTool.setAttribute('aria-expanded', 'false');
  emojiTool.setAttribute('aria-controls', emojiPicker.id);
  for (const emoji of ['😀', '😂', '👍', '❤️', '👏', '🎉']) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = emoji;
    emojiPicker.append(button);
  }
  toolbar.replaceChildren(...tools, status, send, emojiPicker);
  composer.placeholder = '';
  composer.title = '回车发送，Shift+回车换行';

  const brand = rail.querySelector('.me-chip');
  brand.title = '抖音账号头像';
  brand.setAttribute('role', 'img');
  brand.setAttribute('aria-label', '抖音账号头像');
  rail.querySelector('.wecom-current-user-name').textContent = '抖音';
  const railAvatar = rail.querySelector('.wecom-rail-avatar');
  const accountImage = doc.createElement('img');
  accountImage.alt = '';
  accountImage.hidden = true;
  const avatarFallback = doc.createElement('span');
  avatarFallback.textContent = '抖';
  railAvatar.replaceChildren(avatarFallback, accountImage);
  listen(accountImage, 'error', () => {
    accountImage.hidden = true;
    avatarFallback.hidden = false;
  });
  chatControl.setAttribute('aria-label', '消息');
  chatControl.title = '消息';

  function drawIcon(icon) {
    const template = doc.createElement('template');
    template.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${wecomWorkspaceGlyphs[icon]}</svg>`;
    return template.content.firstElementChild;
  }

  function decoration(label, icon, className, caret = false) {
    const item = doc.createElement('span');
    item.className = className;
    item.dataset.glyph = icon;
    item.setAttribute('aria-hidden', 'true');
    item.append(drawIcon(icon));
    if (caret) item.classList.add('with-caret');
    if (label && className === 'wecom-rail-item') {
      const caption = doc.createElement('span');
      caption.textContent = label;
      item.append(caption);
    }
    return item;
  }

  function iconButton(label, icon) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.dataset.glyph = icon;
    button.title = label;
    button.append(drawIcon(icon));
    return button;
  }

  function railButton(key, label, icon) {
    const button = iconButton(label, icon);
    button.className = 'wecom-rail-item';
    button.dataset.railKey = key;
    const caption = doc.createElement('span');
    caption.textContent = label;
    button.append(caption);
    return button;
  }

  function syncRailNavigation() {
    const unread = (model.channels || []).reduce((total, channel) => total + (Number(channel.unread) || 0), 0);
    unreadBadge.textContent = unread > 99 ? '99+' : unread || '';
    unreadBadge.hidden = !unread;
    unreadBadge.setAttribute('aria-hidden', 'true');
    const history = listMode === 'messages' && model.route?.kind === 'history';
    for (const [control, active] of [
      [chatControl, listMode === 'messages' && !history],
      [channelsControl, listMode === 'channels'],
    ]) {
      control.classList.toggle('active', active);
      control.setAttribute('aria-pressed', String(active));
    }
    const avatar = secureURL(model.accountAvatar);
    if ((accountImage.getAttribute('src') || '') !== avatar) {
      if (avatar) accountImage.src = avatar;
      else accountImage.removeAttribute('src');
      accountImage.hidden = !avatar;
      avatarFallback.hidden = Boolean(avatar);
    }
  }

  function readBriefs() {
    try {
      return new Map(JSON.parse(win.sessionStorage.getItem(briefKey) || '[]'));
    } catch {
      return new Map();
    }
  }

  function rememberBrief(channel, item) {
    if (!item || !['curated', 'recommend'].includes(channel?.kind)) return;
    const { id, title, author, avatar, cover } = item;
    const previous = briefs.get(channel.label);
    const time = item.time || (previous?.id === id ? previous.time : '') || '';
    const brief = { id, title, author, avatar, cover, time };
    if (JSON.stringify(previous) === JSON.stringify(brief)) return;
    briefs.set(channel.label, brief);
    try {
      win.sessionStorage.setItem(briefKey, JSON.stringify([...briefs]));
    } catch {
      // The current view still has the preview if tab storage is unavailable.
    }
  }

  function displayTime(value) {
    const date = text(value).match(/^\d{4}-(\d{2})-(\d{2})(?:T.*)?$/);
    return date ? `${Number(date[1])}/${Number(date[2])}` : text(value);
  }

  function isGroup() {
    return Object.hasOwn(groupNames, selectedGroup) && model.selectedChannel === selectedGroup;
  }

  function chooseGroup(id) {
    selectedGroup = id;
    try {
      if (id) win.sessionStorage.setItem(groupKey, id);
      else win.sessionStorage.removeItem(groupKey);
    } catch { /* the current view retains the group */ }
  }

  function buildListRows() {
    const channels = model.channels || [];
    const groups = listMode === 'messages' ? channels.filter((channel) => Object.hasOwn(groupNames, channel.id)).map((channel) => {
      const brief = briefs.get(channel.label);
      return {
        channel, group: true, title: groupNames[channel.id], href: channel.href,
        preview: [brief?.author, brief?.title].filter(Boolean).join(' · '), time: brief?.time,
        selected: channel.id === selectedGroup && isGroup(),
      };
    }) : [];
    if (listMode === 'messages' && !model.demoMessages) {
      const items = model.items?.length ? model.items : model.active ? [model.active] : [];
      return groups.concat(items.map((item) => ({
        item, title: item.author || '作者名未显示', preview: item.title, time: item.time,
        avatar: workAvatar(item), href: item.url,
        selected: !isGroup() && item.id === detailItem?.id,
      })));
    }

    return groups.concat(channels.filter((channel) => listMode === 'channels' ||
      (listMode === 'unread' ? channel.unread > 0 : channel.kind === 'demo')).map((channel) => {
      const brief = briefs.get(channel.label);
      return {
        channel, title: channel.label, unread: channel.unread, href: channel.href,
        preview: channel.preview || [brief?.author, brief?.title].filter(Boolean).join(' · '),
        time: brief?.time || channel.messages?.at(-1)?.time,
        avatar: workAvatar(brief),
        selected: channel.id === model.selectedChannel,
      };
    }));
  }

  function renderList() {
    const rows = buildListRows();
    const modeChanged = renderedListMode !== listMode;
    const contentsChanged = modeChanged || listRows.length !== rows.length || rows.some((entry, index) => {
      const previous = listRows[index];
      return entry.item?.id !== previous.item?.id || entry.channel?.id !== previous.channel?.id ||
        entry.group !== previous.group || entry.title !== previous.title || entry.preview !== previous.preview ||
        entry.time !== previous.time || entry.avatar !== previous.avatar || entry.href !== previous.href ||
        entry.unread !== previous.unread;
    });
    listRows = rows;
    renderedListMode = listMode;

    if (contentsChanged) {
      const scroll = modeChanged ? 0 : listBody.scrollTop;
      listBody.innerHTML = rows.map((entry, index) => {
        const id = index + 1;
        return presentation.convRowHtml({
          id, title: entry.title, unread: entry.unread, created_at: entry.time,
          last_poster_username: entry.preview, href: secureURL(entry.href, true), posters: [{ user_id: id }],
        }, { [id]: { name: entry.title, avatar_template: entry.avatar } });
      }).join('');
      for (const row of listBody.querySelectorAll('.wecom-conv')) {
        const entry = rows[Number(row.dataset.topicId) - 1];
        const summary = row.querySelector('.wecom-conv-msg');
        summary.textContent = entry.preview;
        summary.title = entry.preview;
        row.querySelector('.wecom-conv-time').title = entry.time || '';
        if (entry.item) row.dataset.douyinMidItem = entry.item.id;
        else row.dataset.channelId = entry.channel.id;
        if (entry.group) row.dataset.douyinGroup = entry.channel.id;
      }
      listBody.scrollTop = scroll;
    }
    const footer = listMode === 'messages' ? feedPagination() : '';
    if (footer !== listFooter.innerHTML) listFooter.innerHTML = footer;
    if (footer && listFooter.parentElement !== listBody) listBody.append(listFooter);
    else if (!footer) listFooter.remove();

    const index = rows.findIndex((entry) => entry.selected);
    const selection = index < 0 ? null : listBody.querySelector(`.wecom-conv[data-topic-id="${index + 1}"]`);
    if (selection === selectedListRow) return;
    selectedListRow?.classList.remove('active');
    selectedListRow?.removeAttribute('aria-current');
    selection?.classList.add('active');
    selection?.setAttribute('aria-current', 'true');
    selectedListRow = selection;
  }

  function detailAction(action, label) {
    return `<button type="button" data-douyin-action="${action}" style="background:none;border:0;padding:0;color:var(--wc-text-2);font:inherit;text-align:left;cursor:pointer">${escape(label)}</button>`;
  }

  function feedPagination() {
    if (!model.items?.length || model.nativeGate) return '';
    let content;
    if (model.route?.kind === 'recommend' && model.canStep) {
      content = detailAction('next-recommendation', '加载下一条推荐');
    } else if (['curated', 'search'].includes(model.route?.kind)) {
      if (model.feedState === 'ended') content = '已看到底';
      else if (model.feedState === 'loading') content = '正在加载更多…';
      else if (model.canLoadMore) {
        content = detailAction('load-feed', model.feedState === 'retry' ? '加载超时，点此重试' : '加载更多');
      }
    }
    return content ? `<div class="wecom-feed-pagination">${content}</div>` : '';
  }

  function workAvatar(item) {
    return secureURL(item?.avatar || item?.avatarUrl) || secureURL(item?.cover || item?.coverUrl);
  }

  function appendPost(rows, record, kind, content, parent) {
    const number = rows.length + 1;
    const caption = record.author || record.name || '';
    const reference = parent ? {
      number: parent.number, name: parent.record.author || '抖音', preview: parent.record.text || parent.record.title,
      href: `#post_${parent.number}`,
    } : null;
    const post = {
      id: number, post_number: number, name: caption, username: caption,
      avatar_template: kind === 'video' ? workAvatar(record) : secureURL(record.avatar ?? record.avatarUrl),
      created_at: record.time, cooked: content, mine: Boolean(record.mine), reference,
    };
    const row = { number, record, kind, post };
    rows.push(row);
    return row;
  }

  function appendComments(rows, comments, parent, includeReplies) {
    for (const comment of comments || []) {
      const image = secureURL(comment.media);
      const body = `<p>${escape(comment.text)}</p>` + (image ? `<img src="${escape(image)}" alt="">` : '');
      const replies = Math.max(Number(comment.replyCount) || 0, comment.replies?.length || 0);
      const more = replies || comment.canExpand
        ? `<p>${detailAction('expand-replies', replies ? `查看 ${replies} 条回复` : '查看更多回复')}</p>` : '';
      const row = appendPost(rows, comment, 'comment', body + more, parent);
      if (includeReplies) appendComments(rows, comment.replies, row, true);
    }
  }

  function findComment(comments, id) {
    for (const comment of comments || []) {
      if (comment.id === id) return comment;
      const child = findComment(comment.replies, id);
      if (child) return child;
    }
    return undefined;
  }

  function decorateMessage(message, row) {
    message.dataset.douyinMessageKind = row.kind;
    const meta = message.querySelector('.wecom-msg-meta');
    meta.firstElementChild?.remove();
    if (!row.post.created_at) meta.firstElementChild?.remove();
    if (!row.post.mine) meta.prepend(message.querySelector('.wecom-msg-name'));
    if (!meta.childElementCount) meta.remove();

    const quote = message.querySelector('.wecom-reply-reference');
    if (quote) {
      quote.querySelector('.wecom-reply-reference-label').textContent = row.post.reference.name;
      message.querySelector('.wecom-msg-bubble').prepend(quote);
    }

    const tools = message.querySelector('.wecom-msg-tools');
    const reply = tools.querySelector('[data-action="reply"]');
    if (row.kind === 'demo') {
      tools.remove();
      return;
    }
    tools.replaceChildren(reply);
    if (row.kind === 'video') {
      reply.dataset.douyinAction = 'open-comments';
      reply.title = '查看评论';
      reply.setAttribute('aria-label', '查看评论');
    }
  }

  function renderChat(selectedChannel) {
    const rows = [];
    for (const message of model.demoMessages || []) appendPost(rows, message, 'demo', `<p>${escape(message.text)}</p>`);
    for (const item of model.items || []) {
      appendPost(rows, item, 'video', renderDouyinMessageCard(item));
    }
    const opened = isGroup() ? detailItem || model.active : model.active;
    if (opened && !(model.items || []).some((item) => item.id === opened.id)) {
      appendPost(rows, opened, 'video', renderDouyinMessageCard(opened));
    }
    postRows = new Map(rows.map((row) => [row.number, row]));
    const footer = model.nativeGate ? `<p>${escape(model.nativeGate.message)} ${detailAction('login', '登录')}</p>` :
      feedPagination();
    const markup = rows.map((row) => presentation.bubbleHtml(row.post, '')).join('') + footer;
    if (markup !== chatMarkup) {
      const scroll = restoreConversationScroll ? conversationScroll : chatBody.scrollTop;
      const kept = preserveGroupPlayer(markup, rows);
      if (!kept) chatBody.innerHTML = markup;
      chatMarkup = markup;
      for (const message of chatBody.querySelectorAll('.wecom-msg')) {
        if (message === kept) continue;
        decorateMessage(message, postRows.get(Number(message.dataset.postNumber)));
      }
      chatBody.scrollTop = scroll;
    }
    if (restoreConversationScroll) chatBody.scrollTop = conversationScroll;
    restoreConversationScroll = false;
    panel.dataset.empty = rows.length || model.nativeGate ? '0' : '1';
    chatTitle.textContent = isGroup() ? groupNames[selectedGroup] : selectedChannel?.label || '';
    chatSubtitle.textContent = model.route?.query || '';

    showMembers(membersOpen && rows.length > 0);
    if (!memberPanel.hidden) {
      const posts = rows.map((row) => row.post).filter((post) => post.name && post.name !== '我');
      presentation.renderMemberPanel({}, posts);
    }
  }

  function preserveGroupPlayer(markup, rows) {
    if (detailMode !== 'group' || groupRow?.parentElement !== chatBody ||
        groupRow.dataset.douyinGroupPlaying !== detailItem?.id) return null;
    const selected = rows.find(({ record, kind }) => kind === 'video' && record.id === detailItem.id);
    if (!selected) return null;
    const template = doc.createElement('template');
    template.innerHTML = markup;
    const replacement = template.content.querySelector(`[data-post-number="${selected.number}"]`);
    if (!replacement) return null;
    for (const node of [...chatBody.children]) if (node !== groupRow) node.remove();
    let before = groupRow;
    for (const node of [...template.content.children]) {
      if (node === replacement) before = null;
      else chatBody.insertBefore(node, before);
    }
    groupRow.dataset.postNumber = String(selected.number);
    return groupRow;
  }

  function showMembers(show) {
    memberPanel.hidden = !show;
    if (show) memberPanel.style.removeProperty('display');
    else {
      memberPanel.style.display = 'none';
      doc.documentElement.classList.remove('wecom-members-open');
    }
  }

  function setGroupComments(open) {
    groupCommentsOpen = open;
    groupPane.hidden = !open;
    panel.toggleAttribute('data-douyin-group-comments-open', open);
    const host = open ? groupPane : panel;
    if (composePanel.parentElement !== host) host.append(composePanel);
  }

  function mountDetail(group) {
    const mode = group ? 'group' : 'single';
    if (detailMode === mode) return;
    if (detailMode) unmountDetail();
    detailMode = mode;
    conversationScroll = chatBody.scrollTop;
    membersOpen = false;
    showMembers(false);
    memberButton.disabled = true;
    commentsButton.hidden = false;
    refresh.hidden = true;
    panel.dataset.empty = '0';
    chatHeading.prepend(closeDetail);
    if (group) {
      chatBody.dataset.douyinGroupDetail = '';
      groupPane.append(detailComments);
      setGroupComments(true);
      return;
    }
    chatBody.dataset.douyinDetail = '';
    chatBody.replaceChildren(detailAuthor, detailComments);
    chatBody.scrollTop = 0;
  }

  function unmountDetail() {
    if (!detailMode) return;
    const group = detailMode === 'group';
    detailMode = '';
    if (group) {
      setGroupComments(false);
      delete chatBody.dataset.douyinGroupDetail;
      if (groupRow) delete groupRow.dataset.douyinGroupPlaying;
      groupRow = undefined;
      detailWork.prepend(detailMedia);
    }
    delete chatBody.dataset.douyinDetail;
    delete chatBody.dataset.douyinRepliesFor;
    memberButton.disabled = false;
    commentsButton.hidden = true;
    refresh.hidden = false;
    closeDetail.remove();
    detailAvatar.replaceChildren();
    detailName.textContent = '';
    detailMedia.replaceChildren();
    detailComments.replaceChildren();
    if (!group) {
      chatBody.replaceChildren();
      chatMarkup = '';
    }
    restoreConversationScroll = true;
    detailRows.clear();
    detailMarkup = '';
    mediaMarkup = '';
    bylineMarkup = '';
  }

  function renderDetail() {
    const group = isGroup();
    mountDetail(group);
    let movedRow;
    if (group) {
      renderChat((model.channels || []).find((channel) => channel.id === model.selectedChannel));
      const row = [...chatBody.querySelectorAll('[data-item-id]')]
        .find((card) => card.dataset.itemId === detailItem.id)?.closest('.wecom-msg');
      if (row && row !== groupRow) {
        if (groupRow) delete groupRow.dataset.douyinGroupPlaying;
        groupRow = row;
        groupRow.dataset.douyinGroupPlaying = detailItem.id;
        groupRow.querySelector('.wecom-msg-bubble').append(detailMedia);
        movedRow = groupRow;
      }
    }
    const active = model.active?.id === detailItem.id;
    const cornerStyle = 'display:block;width:100%;height:auto;border-radius:8px';
    const cover = secureURL(detailItem.cover ?? detailItem.coverUrl);
    const author = (active && model.active.author) || detailItem.author || '抖音';
    const avatar = (active && secureURL(model.active.avatar)) || workAvatar(detailItem);
    const authorMarkup = avatar
      ? `<img src="${escape(avatar)}" alt="">`
      : escape(Array.from(author)[0]);
    if (authorMarkup !== bylineMarkup) {
      detailAvatar.innerHTML = authorMarkup;
      bylineMarkup = authorMarkup;
    }
    detailName.textContent = author;
    const media = getVideoItem()
      ? '<div data-douyin-media style="position:relative;aspect-ratio:16/9;border-radius:8px;overflow:hidden;background:#101318"></div>'
      : active && model.previewReady && model.mediaKind === 'image'
        ? `<canvas data-douyin-media width="320" height="180" aria-hidden="true" style="${cornerStyle}"></canvas>`
        : cover ? `<img src="${escape(cover)}" alt="${escape(detailItem.title)}" width="320" height="180" style="${cornerStyle}">` : '';
    if (media !== mediaMarkup) {
      detailMedia.innerHTML = media;
      mediaMarkup = media;
    }
    detailMedia.hidden = !media;
    movedRow?.scrollIntoView({ block: 'nearest' });

    const comments = active ? model.comments || [] : [];
    commentsButton.textContent = comments.length ? `评论 ${comments.length}` : '评论';
    const branch = replyBranch && findComment(comments, replyBranch);
    if (branch) chatBody.dataset.douyinRepliesFor = branch.id;
    else delete chatBody.dataset.douyinRepliesFor;
    if (group) {
      groupHeading.textContent = branch ? '楼中楼' : commentsButton.textContent;
      groupVideoTitle.textContent = detailItem.title || '视频评论';
    } else {
      chatTitle.textContent = detailItem.title || '视频详情';
      chatSubtitle.textContent = branch ? '楼中楼回复' : '视频详情';
    }

    const rows = [];
    appendComments(rows, branch ? [branch] : comments, null, Boolean(branch));
    detailRows = new Map(rows.map((row) => [row.number, row]));
    const body = rows.map((row) => presentation.bubbleHtml(row.post, '')).join('');
    const back = branch ? detailAction('all-comments', '返回全部评论') : '';
    const title = branch || group ? '' : '<div>评论</div>';
    const login = active && (model.previewError || (model.canLogin && !model.canCompose))
      ? detailAction('login', '登录抖音') : '';
    const original = active && model.canOpenOriginalComments && !model.commentsOpen
      ? detailAction('original-comments', '在抖音查看评论') : '';
    const more = !branch && active && model.commentsOpen && model.canLoadMoreComments
      ? detailAction('more-comments', '加载更多评论') : '';
    const emptyText = !active || model.commentsState === 'closed' || model.commentsState === 'loading' ? '正在加载评论…' :
      model.commentsState === 'empty' ? '暂无评论' : '评论暂未加载出来';
    const empty = !branch && !rows.length && !login && !original
      ? `<div role="status" class="wecom-comments-empty">${emptyText}</div>` : '';
    const retry = active && !rows.length && model.canRetryComments ? detailAction('retry-comments', '重试加载评论') : '';
    const markup = back + title + body + login + original + more + empty + retry;
    if (markup !== detailMarkup) {
      detailComments.innerHTML = markup;
      detailMarkup = markup;
      for (const node of detailComments.querySelectorAll('.wecom-msg')) {
        const row = detailRows.get(Number(node.dataset.postNumber));
        node.dataset.commentId = row.record.id;
        decorateMessage(node, row);
      }
    }
  }

  function canSend() {
    return Boolean(canCompose() && composer.value.trim() && !sending &&
      !uncertainSubmissions.has(submissionKey()));
  }

  function canCompose() {
    return Boolean(model.demoMessages || (model.canCompose && detailItem?.id === model.active?.id));
  }

  function submissionKey() {
    return JSON.stringify([composeScope, replyTarget?.id || '', composer.value.trim()]);
  }

  function syncDraft() {
    const nextScope = model.demoMessages ? `demo:${model.selectedChannel}` : model.active?.id || '';
    if (nextScope !== composeScope) {
      toggleEmoji(false);
      if (composeScope) drafts.set(composeScope, { text: composer.value, replyTarget });
      const draft = drafts.get(nextScope);
      composeScope = nextScope;
      composer.value = draft?.text || '';
      replyTarget = draft?.replyTarget;
      status.textContent = '';
    }
    replyBox.hidden = !replyTarget;
    replyBox.querySelector('span').textContent = replyTarget ? `回复 ${replyTarget.author || '评论'}` : '';
    composer.disabled = !canCompose();
    send.disabled = !canSend();
    send.hidden = !composer.value.trim();
    emojiTool.disabled = composer.disabled;
    linkTool.disabled = composer.disabled || !secureURL(detailItem?.url, true);
    if (composer.disabled) toggleEmoji(false);
  }

  function toggleEmoji(open) {
    emojiPicker.hidden = !open;
    emojiTool.setAttribute('aria-expanded', String(open));
  }

  function insertDraft(value) {
    if (composer.disabled || !value) return;
    composer.setRangeText(value, composer.selectionStart, composer.selectionEnd, 'end');
    syncDraft();
    composer.focus();
  }

  async function submit() {
    if (!canSend()) return;
    const value = composer.value.trim();
    const scope = composeScope;
    const key = submissionKey();
    sending = true;
    status.textContent = '正在等待抖音确认…';
    syncDraft();
    try {
      const result = await actions.send?.(value, replyTarget);
      if (result?.pending) uncertainSubmissions.add(key);
      if (scope === composeScope) {
        status.textContent = result === true || result?.ok ? '' : (result?.message || '暂未确认发送');
        if ((result === true || result?.ok) && submissionKey() === key) {
          postedReply = result?.posted;
          composer.value = '';
          replyTarget = undefined;
        }
      }
    } catch {
      if (scope === composeScope) status.textContent = '暂时无法发送，草稿已保留。';
    } finally {
      sending = false;
      syncDraft();
    }
  }

  function resetDetail() {
    detailItem = undefined;
    activeDetailId = '';
    replyBranch = '';
    threadRequest = '';
    commentScroll = 0;
    unmountDetail();
  }

  function selectVideo(item) {
    detailItem = item;
    replyBranch = '';
    commentScroll = 0;
    if (chatBody.hasAttribute('data-douyin-detail')) chatBody.scrollTop = 0;
    if (detailMode === 'group') detailComments.scrollTop = 0;
  }

  function openVideo(item) {
    if (!item) return;
    if (detailItem?.id !== item.id) {
      selectVideo(item);
      activeDetailId = '';
    }
    if (isGroup() && detailMode === 'group' && !groupCommentsOpen) setGroupComments(true);
    threadRequest = item.id;
    update(model);
    actions.mediaRect?.();
    actions.open?.(item);
  }

  function update(nextModel) {
    const channelChanged = model.selectedChannel && model.selectedChannel !== nextModel.selectedChannel;
    model = nextModel;
    if (channelChanged || (!model.active && activeDetailId) || model.demoMessages) resetDetail();
    if (channelChanged) {
      restoreConversationScroll = false;
      chatBody.scrollTop = 0;
    }
    if (model.active && !model.demoMessages && (!detailItem || activeDetailId || detailItem.id === model.active.id)) {
      if (detailItem?.id !== model.active.id) {
        selectVideo(model.active);
        threadRequest = model.active.id;
      }
      activeDetailId = model.active.id;
    }
    if (model.status) status.textContent = model.status;
    const selectedChannel = (model.channels || []).find((channel) => channel.id === model.selectedChannel);
    rememberBrief(selectedChannel, model.items?.[0]);
    doc.documentElement.classList.toggle('wecom-dark', darkMode());
    doc.body.classList.toggle('wecom-dark', darkMode());
    doc.documentElement.classList.toggle('wecom-topic-open', channelVisible);
    syncRailNavigation();
    renderList();
    const confirmed = model.confirmedReplies?.find((reply) =>
      reply.videoId === composeScope && uncertainSubmissions.has(reply.key));
    if (confirmed) {
      uncertainSubmissions.delete(confirmed.key);
      if (submissionKey() === confirmed.key) {
        status.textContent = '';
        composer.value = '';
        replyTarget = undefined;
        postedReply = confirmed;
      }
    }
    const showPosted = postedReply && detailItem?.id === postedReply.videoId &&
      findComment(model.comments || [], postedReply.commentId);
    if (showPosted && postedReply.threadId) replyBranch = postedReply.threadId;
    if (detailItem) renderDetail();
    else renderChat(selectedChannel);
    if (showPosted) {
      [...detailComments.querySelectorAll('[data-comment-id]')]
        .find((node) => node.dataset.commentId === postedReply.commentId)?.scrollIntoView({ block: 'nearest' });
      postedReply = undefined;
    }
    syncDraft();
    if (threadRequest && threadRequest === model.active?.id) {
      if (model.commentsOpen) threadRequest = '';
      else if (model.canOpenComments) {
        threadRequest = '';
        actions.openComments?.();
      }
    }
  }

  function getMediaElement() {
    return detailMedia.querySelector('[data-douyin-media]');
  }

  function getVideoItem() {
    if (!detailItem) return null;
    if (model.active?.id === detailItem.id && (model.previewError || model.mediaKind === 'image')) return null;
    const url = secureURL(detailItem.url, true);
    return detailItem.kind === 'video' && /^\d+$/.test(detailItem.id) && url &&
      new URL(url).pathname.replace(/\/$/, '') === `/video/${detailItem.id}` ? detailItem : null;
  }

  function loadMoreNearEnd(scroller) {
    if (scroller === chatBody && detailMode === 'single') return;
    if (scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 120) return;
    loadFeed(false);
  }

  function loadFeed(explicit) {
    if (model.nativeGate || (!explicit && Date.now() - lastPagination < 650)) return;
    const recommendation = model.route?.kind === 'recommend' && model.canStep;
    if (recommendation) {
      if (!explicit && detailItem) return;
    } else if (!model.canLoadMore || model.feedState === 'loading' || (!explicit && model.feedState === 'retry')) return;
    lastPagination = Date.now();
    if (recommendation) actions.step?.(1);
    else actions.more?.();
  }

  listen(listBody, 'click', (event) => {
    if (event.target.closest('[data-douyin-action="load-feed"], [data-douyin-action="next-recommendation"]')) {
      event.preventDefault();
      loadFeed(true);
      return;
    }
    const row = event.target.closest('.wecom-conv');
    if (!row) return;
    event.preventDefault();
    const entry = listRows[Number(row.dataset.topicId) - 1];
    if (!entry) return;
    channelVisible = true;
    doc.documentElement.classList.add('wecom-topic-open');
    if (entry.item) {
      if (isGroup()) {
        replyBranch = '';
        commentScroll = 0;
      }
      chooseGroup('');
      openVideo(entry.item);
    } else {
      chooseGroup(entry.group ? entry.channel.id : '');
      if (entry.channel.kind === 'history' && model.route?.kind !== 'history') previousContentChannel = model.selectedChannel;
      listMode = 'messages';
      if (entry.group && entry.channel.id === model.selectedChannel && model.route?.kind === entry.channel.kind) {
        if (detailItem) hideVideoDetail();
        else update(model);
        return;
      }
      update(model);
      actions.channel?.(entry.channel);
    }
  });
  listen(listBody, 'scroll', () => {
    if (listMode === 'messages') loadMoreNearEnd(listBody);
  });
  listen(listBody, 'wheel', (event) => {
    if (listMode === 'messages' && event.deltaY > 0) loadMoreNearEnd(listBody);
  });
  listen(searchBox.form, 'submit', (event) => {
    event.preventDefault();
    actions.search?.(searchBox.value);
  });
  listen(composer, 'input', syncDraft);
  listen(composer, 'keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || event.shiftKey) return;
    event.preventDefault();
    void submit();
  });
  listen(send, 'click', () => { void submit(); });
  listen(toolbar, 'click', (event) => {
    const action = event.target.closest('[data-composer-action]')?.dataset.composerAction;
    switch (action) {
      case 'emoji':
        toggleEmoji(emojiPicker.hidden);
        if (!emojiPicker.hidden) emojiPicker.firstElementChild.focus();
        break;
      case 'link': insertDraft(secureURL(detailItem?.url, true)); break;
      case 'channels': showRailList('channels'); break;
      case 'search': focusSearch(); break;
    }
  });
  listen(emojiPicker, 'click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    toggleEmoji(false);
    insertDraft(button.textContent);
  });
  listen(doc, 'click', (event) => {
    if (!toolbar.contains(event.target) && !emojiPicker.hidden) toggleEmoji(false);
  });
  listen(emojiPicker, 'keydown', (event) => {
    if (event.key !== 'Escape') return;
    toggleEmoji(false);
    emojiTool.focus();
  });
  listen(replyBox, 'click', (event) => {
    if (!event.target.closest('.wecom-reply-cancel')) return;
    replyTarget = undefined;
    syncDraft();
    composer.focus();
  });
  listen(chatBody, 'scroll', () => {
    actions.mediaRect?.();
    loadMoreNearEnd(chatBody);
  });
  listen(chatBody, 'wheel', (event) => {
    if (event.deltaY > 0) loadMoreNearEnd(chatBody);
  });
  function handleBubbleAction(event, scope, rows) {
    const control = event.target.closest('[data-douyin-action], [data-action], [data-reply-post-number]');
    const row = rows.get(Number(event.target.closest('.wecom-msg')?.dataset.postNumber));
    if (!control) {
      if (row?.kind === 'comment' && event.target.closest('.wecom-msg-bubble') && !win.getSelection()?.toString()) {
        selectReply(row.record);
      }
      return;
    }
    event.preventDefault();
    if (control.dataset.replyPostNumber) {
      scope.querySelector(`[data-post-number="${Number(control.dataset.replyPostNumber)}"]`)?.scrollIntoView({ block: 'nearest' });
      return;
    }
    switch (control.dataset.douyinAction) {
      case 'open-video':
      case 'open-comments': openVideo(row?.record || model.active); break;
      case 'next-recommendation':
      case 'load-feed': loadFeed(true); break;
      case 'all-comments':
        replyBranch = '';
        renderDetail();
        (detailMode === 'group' ? detailComments : chatBody).scrollTop = commentScroll;
        break;
      case 'expand-replies':
        if (row?.kind === 'comment') {
          const scroller = detailMode === 'group' ? detailComments : chatBody;
          if (!replyBranch) commentScroll = scroller.scrollTop;
          replyBranch = row.record.id;
          if (row.record.canExpand) actions.expandReplies?.(row.record);
          renderDetail();
          if (scroller === detailComments) scroller.scrollTop = 0;
          else detailComments.scrollIntoView({ block: 'start' });
        }
        break;
      case 'more-comments': actions.moreComments?.(); break;
      case 'retry-comments': actions.openComments?.(true); break;
      case 'original-comments': actions.originalComments?.(); break;
      case 'login': actions.login?.(); break;
      default:
        if (control.dataset.action === 'reply' && row?.kind === 'comment') selectReply(row.record);
    }
  }

  function selectReply(comment) {
    if (comment.canReply === false) return;
    replyTarget = comment;
    syncDraft();
    composer.focus();
  }

  function hideVideoDetail() {
    const closedItemId = detailItem?.id;
    if (!closedItemId) return;
    resetDetail();
    renderChat((model.channels || []).find((channel) => channel.id === model.selectedChannel));
    syncDraft();
    const opener = [...chatBody.querySelectorAll('[data-douyin-action="open-video"]')]
      .find((card) => card.dataset.itemId === closedItemId);
    opener?.focus({ preventScroll: true });
    actions.close?.();
    actions.mediaRect?.();
  }

  listen(chatBody, 'click', (event) => {
    if (!detailComments.contains(event.target)) handleBubbleAction(event, chatBody, postRows);
  });
  listen(detailComments, 'click', (event) => handleBubbleAction(event, detailComments, detailRows));
  listen(closeDetail, 'click', hideVideoDetail);
  function hideGroupComments() {
    setGroupComments(false);
    commentsButton.focus({ preventScroll: true });
    actions.mediaRect?.();
  }
  listen(closeGroupPane, 'click', hideGroupComments);
  listen(groupPane, 'keydown', (event) => {
    if (event.key === 'Escape') hideGroupComments();
  });
  listen(doc, 'keydown', (event) => {
    if (!model.canStep || model.route?.kind !== 'recommend' || event.altKey || event.ctrlKey || event.metaKey ||
      event.isComposing || event.target.closest?.('input,textarea,button,a,[contenteditable]')) return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    actions.step?.(event.key === 'ArrowUp' ? -1 : 1);
  });
  listen(panel.querySelector('.wecom-chat-native'), 'click', () => actions.theme?.('native'));
  listen(commentsButton, 'click', () => {
    if (!model.commentsOpen && model.canOpenComments) actions.openComments?.();
    if (detailMode === 'group') {
      setGroupComments(true);
      actions.mediaRect?.();
    } else detailComments.scrollIntoView({ block: 'start' });
  });
  listen(refresh, 'click', () => {
    if (model.active) actions.openComments?.();
    else actions.more?.();
  });
  listen(memberButton, 'click', () => {
    membersOpen = !membersOpen;
    update(model);
    actions.mediaRect?.();
  });
  function focusSearch() {
    showRailList('messages');
    searchBox.focus();
  }

  listen(chatControl, 'click', () => {
    showRailList('messages');
    if (model.route?.kind !== 'history') return;
    const channels = model.channels || [];
    const channel = channels.find(({ id }) => id === previousContentChannel) ||
      channels.find(({ kind }) => kind === 'curated');
    actions.channel?.(channel);
  });
  listen(channelsControl, 'click', () => showRailList('channels'));
  // Preserve the upstream list button and its dimensions, but take search through Douyin.
  listen(list.querySelector('.wecom-list-add'), 'click', () => searchBox.focus());

  return {
    update, getMediaElement, getVideoItem,
    focusSearch,
    destroy: () => listeners.abort(),
  };
}
