function createChatShellControls() {
  const controls = document.createElement('template');
  controls.innerHTML =
    '<div class="shell-search"></div>' +
    '<div class="shell-tools"></div>' +
    '<div class="chat-title-actions"></div>' +
    '<div class="source-chat-head"><span class="source-chat-avatar" aria-hidden="true"></span></div>' +
    // Adapted from X IM's renderListHeader in x/src/ui/list-panel.js.
    '<div class="im-list-chips" aria-label="筛选会话">' +
      '<button type="button" class="im-chip" data-channel-filter="all">消息</button>' +
      '<button type="button" class="im-chip" data-channel-filter="unread">未读</button>' +
    '</div>' +
    '<aside class="shell-groups" aria-label="消息分组">' +
      '<button type="button" data-group="all">' + workroomIcon('message', 18) + '<span>全部</span></button>' +
      '<button type="button" data-group="feeds">' + workroomIcon('video', 18) + '<span>视频</span></button>' +
      '<button type="button" data-group="demo">' + workroomIcon('people', 18) + '<span>本地</span></button>' +
    '</aside>' +
    '<nav class="chat-subnav im-chat-tabs" aria-label="会话视图">' +
      '<button type="button" class="im-chat-tab" data-chat-tab="messages">' + workroomIcon('message', 16) + '消息</button>' +
      '<button type="button" class="im-chat-tab" data-chat-tab="attachments">' + workroomIcon('library', 16) + '附件</button>' +
    '</nav>' +
    '<div class="chat-footer"><button type="button" class="text-button" data-action="open-thread">' +
      workroomIcon('reply', 16) + '查看评论</button></div>' +
    '<button type="button" class="icon-button thread-drawer-close" data-action="close-thread" aria-label="关闭评论" title="关闭评论">' +
      workroomIcon('close', 18) + '</button>';
  const fragment = controls.content;
  const get = (selector) => fragment.querySelector(selector);

  return {
    search: get('.shell-search'),
    tools: get('.shell-tools'),
    titleActions: get('.chat-title-actions'),
    head: get('.source-chat-head'),
    avatar: get('.source-chat-avatar'),
    filters: get('.im-list-chips'),
    groups: get('.shell-groups'),
    tabs: get('.chat-subnav'),
    footer: get('.chat-footer'),
    closeThread: get('.thread-drawer-close'),
  };
}

function placeFeishuSourceSearch(search, railTitle, channelHeading) {
  const above = matchMedia('(min-width: 1051px)').matches ? railTitle : channelHeading;
  if (above.nextElementSibling !== search) above.after(search);
}

function mountChatShell(layout, chrome, shared) {
  const { workroom, topbar, searchForm, viewSwitch, grid, railTitle, channelHeading, streamHeading, detailHeading, closeDetail } = shared;
  const channelPane = channelHeading.parentElement;
  const stream = streamHeading.parentElement;
  const rail = railTitle.parentElement;
  const title = streamHeading.querySelector('.stream-heading-text');
  workroom.dataset.layout = layout;
  rail.classList.toggle('wecom-rail', layout === 'wecom');
  rail.classList.toggle('im-rail', layout === 'feishu');
  channelPane.classList.toggle('wecom-list-panel', layout === 'wecom');
  channelPane.classList.toggle('im-list-panel', layout === 'feishu');
  channelHeading.classList.toggle('im-list-header', layout === 'feishu');
  stream.classList.toggle('wecom-chat-panel', layout === 'wecom');
  stream.classList.toggle('im-chat-panel', layout === 'feishu');
  streamHeading.classList.toggle('wecom-chat-header', layout === 'wecom');
  streamHeading.classList.toggle('im-chat-header', layout === 'feishu');
  title.classList.toggle('wecom-chat-titles', layout === 'wecom');
  title.classList.toggle('im-chat-titles', layout === 'feishu');
  chrome.groups.remove();
  chrome.tabs.remove();
  chrome.search.remove();
  chrome.tools.remove();
  chrome.titleActions.remove();
  chrome.head.remove();
  chrome.filters.remove();
  chrome.footer.remove();
  chrome.closeThread.remove();

  if (layout === 'classic') {
    topbar.hidden = false;
    topbar.append(searchForm, viewSwitch);
    streamHeading.prepend(title);
    detailHeading.append(closeDetail);
    return;
  }

  topbar.hidden = true;
  chrome.search.append(searchForm);
  chrome.tools.append(viewSwitch);
  chrome.head.classList.toggle('wecom-chat-head-main', layout === 'wecom');
  chrome.head.classList.toggle('im-chat-head-main', layout === 'feishu');
  chrome.avatar.classList.toggle('wecom-chat-avatar', layout === 'wecom');
  chrome.avatar.classList.toggle('im-chat-avatar', layout === 'feishu');
  chrome.head.append(title);
  streamHeading.prepend(chrome.head);
  if (layout === 'wecom') {
    channelHeading.append(chrome.search);
    streamHeading.append(chrome.tools);
    detailHeading.append(closeDetail);
    return;
  }

  grid.prepend(chrome.groups);
  channelHeading.append(chrome.filters);
  placeFeishuSourceSearch(chrome.search, railTitle, channelHeading);
  streamHeading.append(chrome.titleActions);
  chrome.titleActions.append(closeDetail, chrome.tools);
  streamHeading.after(chrome.tabs);
  streamHeading.parentElement.append(chrome.footer);
  detailHeading.append(chrome.closeThread);
}
