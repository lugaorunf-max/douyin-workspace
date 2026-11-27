// Blackwindow6/linuxdo-wecom-ui · MIT © 2026 Richy · 0ba07ea
// linuxdo-wecom.user.js: convRowHtml (5059) and bubbleHtml (6118).
// The original presentation receives normalized Douyin values and actions.
const WECOM_SOURCE_VIEW = (() => {
  function convRowHtml({ id, title, summary, time, unread, avatarHtml, selected }) {
    const count = Number.isFinite(Number(unread)) ? Math.max(0, Math.trunc(Number(unread))) : 0;
    return `
      <li><button type="button" class="channel wecom-conv${selected ? ' active selected' : ''}" data-channel-id="${workroomEscape(id)}"${selected ? ' aria-current="true"' : ''}>
        <span class="wecom-conv-avatar" aria-hidden="true">${avatarHtml}</span>
        <span class="wecom-conv-info">
          <span class="wecom-conv-top">
            <span class="wecom-conv-title"><span class="wecom-conv-name">${workroomEscape(title)}</span></span>
            ${time ? `<time class="wecom-conv-time">${workroomEscape(time)}</time>` : ''}
          </span>
          <span class="wecom-conv-bottom">
            <span class="wecom-conv-msg">${workroomEscape(summary)}</span>
            ${count ? `<span class="wecom-conv-badge unread" aria-label="${count} 条未读">${count > 99 ? '99+' : count}</span>` : ''}
          </span>
        </span>
      </button></li>`;
  }

  function bubbleHtml({ name, time, avatarHtml, bodyHtml, actionsHtml, mine }, media = false) {
    return `
        <span class="wecom-msg-avatar" aria-hidden="true">${avatarHtml}</span>
        <div class="wecom-msg-content">
          <span class="wecom-msg-name">${workroomEscape(name || (mine ? '我' : '抖音'))}</span>
          <div class="wecom-msg-bubble">${bodyHtml}</div>
          ${media ? '<div class="video-inline-anchor"></div>' : ''}
          ${time ? `<span class="wecom-msg-meta"><time>${workroomEscape(time)}</time></span>` : ''}
          ${actionsHtml ? `<div class="wecom-msg-tools">${actionsHtml}</div>` : ''}
        </div>`;
  }

  function message({ id, name, time, avatarHtml, attachmentHtml, threadButtonHtml, mine }) {
    const side = mine ? 'me' : 'other';
    return `
      <article class="conversation-item message-media wecom-msg wecom-msg-${side}" data-media-id="${workroomEscape(id)}"${mine ? ' data-mine="1"' : ''}>
        ${bubbleHtml({ name, time, avatarHtml, bodyHtml: attachmentHtml, actionsHtml: threadButtonHtml, mine }, true)}
      </article>`;
  }

  function comment({ id, name, time, avatarHtml, bodyHtml, actionsHtml, childrenHtml, mine }) {
    const side = mine ? 'me' : 'other';
    return `
      <li class="comment-item" data-comment-id="${workroomEscape(id)}">
        <div class="comment-entry wecom-msg wecom-msg-${side}"${mine ? ' data-mine="1"' : ''}>
          ${bubbleHtml({ name, time, avatarHtml, bodyHtml, actionsHtml, mine })}
        </div>
        ${childrenHtml}
      </li>`;
  }

  return { channel: convRowHtml, message, comment };
})();
