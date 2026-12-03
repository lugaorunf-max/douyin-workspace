function zhihuReadingHtml(content, base) {
  if (!content) return '';
  const doc = content.ownerDocument;
  const result = doc.createElement('div');
  const allowed = new Set(['P','H1','H2','H3','H4','H5','BR','HR','B','STRONG','I','EM','S','DEL','U','SUP','SUB',
    'OL','UL','LI','BLOCKQUOTE','PRE','CODE','A','IMG','FIGURE','FIGCAPTION','TABLE','THEAD','TBODY','TR','TH','TD']);
  const discard = new Set(['SCRIPT','STYLE','NOSCRIPT','IFRAME','OBJECT','EMBED','FORM','INPUT','BUTTON','SVG','TEMPLATE']);
  function copy(node, parent) {
    if (node.nodeType === 3) {
      parent.append(doc.createTextNode(node.textContent));
      return;
    }
    if (node.nodeType !== 1 || node.namespaceURI !== 'http://www.w3.org/1999/xhtml' ||
        discard.has(node.tagName) || node.hidden || node.getAttribute('aria-hidden') === 'true') return;
    let destination = parent;
    if (allowed.has(node.tagName)) {
      const clean = doc.createElement(node.tagName.toLowerCase());
      if (node.tagName === 'IMG') {
        const url = workspaceSiteURL(node.getAttribute('data-actualsrc') || node.getAttribute('src') ||
          node.getAttribute('data-src'), base);
        if (!url) return;
        clean.src = url.href;
        clean.alt = node.getAttribute('alt') || '';
        clean.loading = 'lazy';
        clean.referrerPolicy = 'no-referrer';
      } else if (node.tagName === 'A') {
        const url = workspaceSiteURL(node.getAttribute('href'), base);
        if (url) {
          clean.href = url.href;
          clean.target = '_blank';
          clean.rel = 'noopener noreferrer';
        }
      }
      parent.append(clean);
      destination = clean;
    }
    for (const child of node.childNodes) copy(child, destination);
  }
  for (const child of content.childNodes) copy(child, result);
  return result.innerHTML;
}

function createZhihuPage(page) {
  const { document, location } = page;
  const articleSelector = '.Post-Main,.Post-Content,.ArticleItem,main,article';
  const answerSelector = '.AnswerItem,[data-za-detail-view-element_name="AnswerItem"]';
  const editorSelector = 'textarea,[contenteditable="true"]';
  const rowSelector = '.CommentItemV2,.CommentItem,[data-comment-id],[id^="comment-"]';

  function route() {
    const path = location.pathname.replace(/\/$/, '') || '/';
    const item = workspaceContent(location.href);
    if (item) return { kind: 'detail', channel: 'curated', detailId: item.id, item };
    if (location.hostname !== 'www.zhihu.com') return { kind: 'other', channel: '' };
    if (path === '/search') {
      return { kind: 'search', channel: 'search', query: new URLSearchParams(location.search).get('q') || '' };
    }
    if (path === '/hot' || path === '/') return { kind: 'curated', channel: path === '/hot' ? 'popular' : 'curated' };
    return { kind: 'other', channel: '' };
  }

  function cardMetadata(node) {
    const raw = node.getAttribute('data-zop') || node.querySelector('.ContentItem[data-zop]')?.getAttribute('data-zop');
    try { return JSON.parse(raw || '{}') || {}; } catch { return {}; }
  }

  function authorInfo(node, metadata) {
    const profile = node.querySelector('.AuthorInfo,.AuthorInfo-head');
    const names = profile?.querySelectorAll('[itemprop="name"],.AuthorInfo-name,.UserLink-link,a[href*="/people/"]') || [];
    return {
      author: [...names].map((name) => siteText(name.getAttribute('content') || name)).find(Boolean) ||
        siteText(node.querySelector('.AuthorInfo-name')) || siteText(metadata.authorName),
      avatar: siteImage((profile || node).querySelector('.AuthorInfo-avatarWrapper,.Avatar'), location.href),
    };
  }

  function contentLink(node, questionId, metadata = cardMetadata(node)) {
    const links = [
      ...node.querySelectorAll('a[href*="/question/"],a[href*="zhuanlan.zhihu.com/p/"],a[href^="/p/"]'),
      ...node.querySelectorAll('meta[itemprop="url"],link[itemprop="url"]'),
    ];
    const targets = links.map((link) => workspaceContent(link.getAttribute('href') || link.getAttribute('content'), location.href))
      .filter(Boolean);
    const full = targets.find(({ kind }) => kind !== 'question');
    if (full) return full;
    const question = questionId || targets[0]?.questionId;
    if (question && /^\d+$/.test(metadata.itemId) && (metadata.type === 'answer' || node.matches(answerSelector))) {
      return workspaceContent(`/question/${question}/answer/${metadata.itemId}`, 'https://www.zhihu.com/');
    }
    return targets[0] || null;
  }

  function card(node, questionId) {
    const metadata = cardMetadata(node);
    const identity = contentLink(node, questionId, metadata);
    if (!identity) return null;
    const title = siteText(node.querySelector('.ContentItem-title,.HotItem-title,h2,h3'));
    if (!title && !questionId) return null;
    return {
      ...identity, title, ...authorInfo(node, metadata),
      summary: siteText(node.querySelector('.RichContent-inner,.HotItem-excerpt,.RichContent')).slice(0, 250),
      time: siteText(node.querySelector('.ContentItem-time,time')),
      cover: siteImage(node.querySelector('.RichContent-cover,.HotItem-img'), location.href),
    };
  }

  function feed(current) {
    const root = document.querySelector(current.kind === 'search' ? '.SearchResult-CardList,.SearchMain,main' :
      current.channel === 'popular' ? '.HotList-list,.HotList,main' : '.Topstory-recommend,.Topstory-main,main') || document.body;
    const items = [...(root?.querySelectorAll(current.channel === 'popular' ? '.HotItem' :
      '.TopstoryItem,.SearchResult-Card,.List-item,.ContentItem') || [])].map((node) => card(node)).filter(Boolean);
    return {
      items, container: root,
      more: siteButton(root, /^(?:加载更多|查看更多|下一页)$/),
      ended: Boolean(root?.querySelector('.SearchResult-Empty,.List-end')) ||
        (current.channel === 'popular' && items.length > 0),
    };
  }

  function detail(current) {
    const questionTitle = document.querySelector('.QuestionHeader-title,h1.Post-Title,h1');
    const answers = [...document.querySelectorAll(answerSelector)];
    const matching = answers.find((item) => contentLink(item, current.item.questionId)?.id === current.detailId);
    const anchor = current.item.kind === 'article'
      ? document.querySelector(articleSelector) || document.querySelector('main')
      : matching || (current.item.kind === 'question' || answers.length === 1 ? answers[0] : null);
    if (!questionTitle || !anchor) return {};
    const body = anchor.querySelector('.RichContent-inner .RichText,.Post-RichText,.RichContent-inner,.RichText.ztext');
    const expandButton = anchor.querySelector('.ContentItem-expandButton') ||
      siteButton(anchor, /^(?:展开阅读全文|阅读全文|展开阅读)$/);
    const commentButton = anchor.querySelector('.BottomActions-CommentBtn') ||
      siteButton(anchor, /^(?:\d[\d,.万 ]*\s*条?\s*评论|添加评论|评论|查看(?:全部)?评论)$/);
    const item = {
      ...current.item, title: siteText(questionTitle), ...authorInfo(anchor, cardMetadata(anchor)),
      time: siteText(anchor.querySelector('.ContentItem-time,.Post-Time,time')),
      bodyHtml: zhihuReadingHtml(body, location.href), canExpandContent: Boolean(expandButton),
      otherAnswers: answers.filter((answer) => answer !== anchor)
        .map((answer) => card(answer, current.item.questionId)).filter(Boolean).slice(0, 24),
    };
    return { item, anchor, expandButton, commentsButton: commentButton,
      login: Boolean(document.querySelector('.signFlowModal,.Modal .SignFlow')) };
  }

  function replyButton(row) {
    return [...row.querySelectorAll('button,[role="button"]')].find((button) =>
      (!button.closest(rowSelector) || button.closest(rowSelector) === row) &&
      /^(?:回复|回复评论)$/.test(siteText(button.getAttribute('aria-label') || button)));
  }

  function expandReply(node) {
    return siteButton(node, /^(?:查看|展开|更多|加载).*(?:回复|评论)|^共\s*\d+\s*条回复$/);
  }

  function comments(detail) {
    const panel = detail.anchor?.querySelector('.Comments-container,.CommentsV2,[data-comment-list],.css-18ld3w0') ||
      [...document.querySelectorAll('[role="dialog"],.Modal,.css-16zdamy')].find((candidate) =>
        !candidate.closest('[hidden],[aria-hidden="true"]') && candidate.querySelector('.CommentContent,.CommentItemV2,[data-comment-id]'));
    if (!panel) return {};
    const elements = new Set();
    for (const body of panel.querySelectorAll('.CommentContent,[data-comment-body]')) {
      let row = body.closest(rowSelector);
      if (!row) {
        // Some article pages render each comment in an anonymous wrapper.
        for (let candidate = body.parentElement; candidate && candidate !== panel; candidate = candidate.parentElement) {
          if (candidate.querySelectorAll('.CommentContent').length !== 1) break;
          if (candidate.querySelector('a[href*="/people/"]')) {
            row = candidate;
            break;
          }
        }
      }
      if (row) elements.add(row);
    }
    const byNode = new Map();
    const rows = [];
    for (const row of elements) {
      let ancestor = row.parentElement;
      while (ancestor && ancestor !== panel && !elements.has(ancestor)) ancestor = ancestor.parentElement;
      const parent = byNode.get(ancestor);
      const author = siteText(row.querySelector('.CommentItemV2-meta .UserLink-link,.UserLink-link,a[href*="/people/"]'));
      const body = siteText(row.querySelector('.CommentContent,[data-comment-body]'));
      if (!body) continue;
      const time = siteText(row.querySelector('.CommentItemV2-time,time'));
      const id = row.getAttribute('data-comment-id') || row.id || [parent?.id, author, time, body].join('|');
      const expand = expandReply(row);
      const comment = {
        id, node: row, author, text: body, time, parentId: parent?.id || '',
        avatar: siteImage(row.querySelector('.Avatar,.UserLink') || row, location.href),
        canReply: Boolean(replyButton(row)), canExpand: Boolean(expand),
        replyCount: Number(siteText(expand).match(/\d+/)?.[0]) || Number(Boolean(expand)), replies: [],
      };
      byNode.set(row, comment);
      if (parent) parent.replies.push(comment);
      else rows.push(comment);
    }
    const next = siteButton(panel, /^(?:下一页|加载更多评论|查看更多评论)$/);
    return {
      panel, rows, next, open: true, ended: /暂无评论|还没有评论/.test(siteText(panel)),
      login: Boolean(panel.querySelector('.SignFlow')),
    };
  }

  function editor(panel, selected, prior, bound) {
    if (!panel) return null;
    const candidates = [...panel.querySelectorAll(editorSelector)].filter((node) =>
      !node.closest('[hidden],[aria-hidden="true"]') && !node.disabled && !node.readOnly);
    if (!selected) return candidates.find((node) => !node.closest(rowSelector) &&
      !/回复/.test(node.getAttribute('placeholder') || node.getAttribute('data-placeholder') || '')) || null;
    const author = selected.row.author;
    for (const node of candidates) {
      const hint = node.getAttribute('placeholder') || node.getAttribute('data-placeholder') ||
        node.getAttribute('aria-label') || node.closest('.CommentEditorV2,.CommentEditor')?.querySelector('[data-placeholder]')?.getAttribute('data-placeholder') || '';
      const owner = node.closest(rowSelector);
      if (/回复/.test(hint) && !siteReplyHint(hint, author)) continue;
      if (owner === selected.node || selected.node.contains(node) || (node === bound && selected.node.isConnected) ||
          (node !== prior && siteReplyHint(hint, author))) return node;
    }
    return null;
  }

  function sendButton(node) {
    return siteButton(node.closest('.CommentEditorV2,.CommentEditor,form,[data-comment-editor]') ||
      node.parentElement?.parentElement, /^(?:发布|发送|评论)$/);
  }

  function login() {
    const button = siteButton(document, /^(?:登录|去登录|立即登录)$/);
    if (!siteClick(button)) location.assign('https://www.zhihu.com/signin');
    return true;
  }

  const accountAvatar = () => siteImage(document.querySelector('.AppHeader-profileAvatar,.AppHeader-profile'), location.href);
  return { route, feed, detail, comments, expandReply, replyButton, editor, sendButton, login, accountAvatar };
}
