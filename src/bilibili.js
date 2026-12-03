function biliFind(root, selector) {
  if (!root) return null;
  const direct = root.querySelector(selector);
  if (direct) return direct;
  for (const child of root.querySelectorAll('*')) {
    const match = child.shadowRoot && biliFind(child.shadowRoot, selector);
    if (match) return match;
  }
  return null;
}

function biliOwner(element, tag) {
  for (let node = element; node; node = node.parentElement || node.getRootNode().host) {
    if (node.localName === tag) return node;
  }
  return null;
}

function bilibiliRoute(location) {
  const path = location.pathname;
  const item = workspaceContent(location.href);
  if (item) return { kind: 'detail', channel: 'curated', detailId: item.id, item };
  if (location.hostname === 'search.bilibili.com') {
    return { kind: 'search', channel: 'search', query: new URLSearchParams(location.search).get('keyword') || '' };
  }
  if (/^\/v\/popular(?:\/|$)/.test(path)) return { kind: 'curated', channel: 'popular' };
  return path === '/' ? { kind: 'curated', channel: 'curated' } : { kind: 'other', channel: '' };
}

function createBilibiliPage(page) {
  const { document, location } = page;
  const playerSelector = '#bilibili-player,.bpx-player-container,#bofqi';
  const cardsSelector = '.bili-video-card,.video-card,.video-page-card-small,.rank-item';
  const replySelector = 'bili-comment-reply-renderer';
  const editorSelector = 'textarea,[contenteditable="true"]';

  function card(node) {
    const title = node.querySelector('.bili-video-card__info--tit,.video-name,.title,.info .title,h3');
    const links = [...node.querySelectorAll('a[href*="/video/"]')];
    const link = (title?.matches('a') ? title : title?.querySelector('a[href]')) || links.at(-1);
    const item = workspaceContent(link?.getAttribute('href'), location.href);
    const name = siteText(title) || siteText(link?.getAttribute('title')) || siteText(link);
    if (!item || !name) return null;
    const author = node.querySelector('.bili-video-card__info--author,.up-name,.name');
    return {
      ...item, title: name,
      author: siteText(author) || siteText(node.querySelector('a[href*="space.bilibili.com"]')),
      time: siteText(node.querySelector('.bili-video-card__info--date,.pubdate')).replace(/^·\s*/, ''),
      cover: siteImage(node.querySelector('picture,.bili-video-card__cover,.cover') || node, location.href),
      duration: siteText(node.querySelector('.bili-video-card__stats__duration,.duration')),
    };
  }

  function cards(root) {
    return [...root.querySelectorAll(cardsSelector)].map(card).filter(Boolean);
  }

  function feed(current) {
    const root = document.querySelector(current.kind === 'search' ? '.search-page,.search-content,main' :
      current.channel === 'popular' ? '.popular-list,.popular-container,main' : '.feed2,.bili-feed4,.bili-feed,.recommended-container,main') || document.body;
    const refresh = current.channel === 'curated'
      ? document.querySelector('button.roll-btn') || siteButton(document, /^换\s*一\s*换$/)
      : null;
    const more = refresh || siteButton(root, /^(?:加载更多|下一页|查看更多)$/);
    return { items: root ? cards(root) : [], container: root, more, refresh, ended: Boolean(root?.querySelector('.no-more,.search-empty')) };
  }

  function detail(current) {
    const player = document.querySelector(playerSelector);
    const title = document.querySelector('h1.video-title,h1');
    const owner = document.querySelector('.up-info-container,.up-info--right,.up-info');
    const author = owner?.querySelector('.up-name,.up-info--name') || document.querySelector('.up-name');
    const related = document.querySelector('#reco_list,.recommend-list-v1,.recommend-list');
    return {
      player, item: title && {
        ...current.item, title: siteText(title),
        author: siteText(author), avatar: siteImage(owner, location.href),
        time: siteText(document.querySelector('.pubdate-text,.video-info-detail .pubdate')),
        cover: workspaceSiteURL(document.querySelector('meta[property="og:image"]')?.content, location.href)?.href || '',
      },
      items: related ? cards(related) : [],
      login: [...document.querySelectorAll('.bili-mini-login')].some((node) => node.getClientRects().length),
    };
  }

  function replyButton(node) {
    const root = node?.shadowRoot;
    const actions = root?.querySelector('bili-comment-action-buttons-renderer')?.shadowRoot || root;
    return actions?.querySelector('#reply button,button#reply') || siteButton(actions, /^回复$/);
  }

  function commentRecord(node, parentId = '') {
    const root = node?.shadowRoot;
    if (!root) return null;
    const data = node.data;
    const header = root.querySelector('#header');
    const authorLink = biliFind(header || root, 'a[href*="space.bilibili.com"], .user-name, #user-name');
    const author = siteText(data?.member?.uname || authorLink);
    const content = root.querySelector('#content');
    const rich = content?.querySelector('bili-rich-text,bili-comment-rich-text')?.shadowRoot;
    const text = siteText(data?.content?.message || rich?.querySelector('#contents,#text') || content);
    if (!text && !author) return null;
    const time = siteText(biliFind(root, '#pubdate,.reply-time,.pubdate')) ||
      (data?.ctime ? new Date(data.ctime * 1000).toLocaleDateString('zh-CN') : '');
    const id = String(data?.rpid_str || node.getAttribute('data-reply-id') || [parentId, author, time, text].join('|'));
    return {
      id, author, text, time, parentId, node,
      avatar: workspaceSiteURL(data?.member?.avatar, location.href)?.href || siteImage(root.querySelector('#user-avatar'), location.href),
      likes: data?.like ? String(data.like) : '', canReply: Boolean(replyButton(node)),
    };
  }

  function threadFor(node) {
    return biliOwner(node, 'bili-comment-thread-renderer');
  }

  function expandReply(node) {
    const root = threadFor(node)?.shadowRoot;
    const replies = root?.querySelector('bili-comment-replies-renderer')?.shadowRoot || root;
    const trigger = replies?.querySelector('#view-more bili-text-button,#more bili-text-button');
    return trigger?.shadowRoot?.querySelector('button') || trigger || replies?.querySelector('#view-more,#more') ||
      siteButton(replies, /^(?:展开|查看|共|更多).*(?:条|回复)|^展开回复$/, 'button,a,[role="button"],.view-more,#view-more');
  }

  function comments() {
    const panel = document.querySelector('bili-comments,#commentapp');
    const host = panel?.matches('bili-comments') ? panel : panel?.querySelector('bili-comments');
    const root = host?.shadowRoot;
    if (!root) return { panel };
    const roots = [root];
    const rows = [];
    for (const thread of root.querySelectorAll('bili-comment-thread-renderer')) {
      const shadow = thread.shadowRoot;
      const node = shadow?.querySelector('bili-comment-renderer');
      const item = commentRecord(node);
      if (!item) continue;
      if (thread.data?.rpid_str) item.id = String(thread.data.rpid_str);
      roots.push(shadow, node.shadowRoot);
      const repliesRoot = shadow.querySelector('bili-comment-replies-renderer')?.shadowRoot || shadow;
      const replies = [...repliesRoot.querySelectorAll(replySelector)].map((child) =>
        commentRecord(child, item.id)).filter(Boolean);
      for (const child of replies) roots.push(child.node.shadowRoot);
      const expand = expandReply(node);
      const count = Number(siteText(repliesRoot.querySelector('#view-more,#more') || expand).match(/\d+/)?.[0]) ||
        Number(node.data?.rcount) || replies.length;
      rows.push({ ...item, replies, replyCount: count || Number(Boolean(expand)), canExpand: Boolean(expand) });
      roots.push(repliesRoot);
    }
    const ended = /没有更多|全部加载|暂无评论|还没有评论/.test(siteText(root.querySelector('#end'))) ||
      /^(?:暂无评论|还没有评论)$/.test(siteText(root.querySelector('#contents')));
    return {
      panel: host, rows, roots, open: rows.length > 0 || ended, ended,
      more: !ended, next: siteButton(root, /^(?:加载更多|查看更多评论|下一页)$/),
      sentinel: root.querySelector('#end'),
      login: [...document.querySelectorAll('.bili-mini-login')].some((node) => node.getClientRects().length),
    };
  }

  function editor(panel, selected, prior, bound) {
    const root = panel?.shadowRoot;
    if (!root) return null;
    if (!selected) return biliFind(root.querySelector('#header') || root, editorSelector);
    const thread = threadFor(selected.node);
    const host = thread?.shadowRoot;
    const box = biliFind(host, 'bili-comment-box');
    const edit = biliFind(box?.shadowRoot || host, editorSelector);
    if (!edit || !selected.node.isConnected) return null;
    const hint = siteText(edit.getAttribute('placeholder') || edit.getAttribute('data-placeholder') ||
      biliFind(box?.shadowRoot, '#placeholder')?.textContent);
    if (/回复/.test(hint)) {
      // Some builds remove the hint after typing. Keep the same verified DOM editor in that case.
      return siteReplyHint(hint, selected.row.author) ? edit : null;
    }
    return edit === bound || (edit !== prior && !selected.row.parentId) ? edit : null;
  }

  function sendButton(edit) {
    const box = biliOwner(edit, 'bili-comment-box');
    const root = box?.shadowRoot || edit.getRootNode();
    const control = biliFind(root, '#pub button,#publish button,#send button,button#send,button#publish,[data-e2e="comment-send"]') ||
      siteButton(root, /^(?:发布|发送)$/);
    return control && !control.disabled && control.getAttribute('aria-disabled') !== 'true' ? control : null;
  }

  function login() {
    return siteClick(document.querySelector('.header-login-entry,.right-entry__outside.go-login-btn') ||
      siteButton(document, /^登录$/));
  }

  const accountAvatar = () => siteImage(document.querySelector('.header-avatar-wrap,.bili-header__avatar'), location.href);
  return { route: () => bilibiliRoute(location), feed, detail, comments, expandReply, replyButton, editor, sendButton, login, accountAvatar };
}
