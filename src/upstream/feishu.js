/* Adapted from czm15053/linuxdo-idea-ui (MIT), commit adbc05c.
 * x/src/ui/list-panel.js: convRow
 * x/src/ui/chat-panel.js: msgHtml and reply-quote layout
 * The workspace supplies Douyin content and handles navigation, playback, and replies.
 */
const FEISHU_SOURCE_VIEW = (() => {
  function convRow({ id, title, summary, time, unread, avatarHtml, selected }) {
    const preview = String(summary ?? '').replace(/\s+/g, ' ').trim();
    const unreadCount = Number(unread);
    return `<li>
      <button type="button" class="channel im-conv${selected ? ' active selected' : ''}"
        data-channel-id="${workroomEscape(id)}"${selected ? ' aria-current="true"' : ''}>
        <span class="im-conv-avatar" aria-hidden="true">${avatarHtml}</span>
        <span class="im-conv-info">
          <span class="im-conv-top">
            <span class="im-conv-name">${workroomEscape(title)}</span>
            <time class="im-conv-time">${workroomEscape(time)}</time>
          </span>
          <span class="im-conv-bottom">
            <span class="im-conv-msg">${workroomEscape(preview)}</span>
            ${unreadCount > 0 ? `<span class="im-conv-badge" aria-label="${unreadCount} 条未读">${unreadCount > 99 ? '99+' : unreadCount}</span>` : ''}
          </span>
        </span>
      </button>
    </li>`;
  }

  function replyQuote(quote, quoteName) {
    if (!quote) return '';

    return `<blockquote class="im-reply-quote">
      <span class="im-reply-quote-tag">回复</span>
      <span class="im-reply-quote-main">
        ${quoteName ? `<strong class="im-quote-name">${workroomEscape(quoteName)}</strong>` : ''}
        <span class="im-quote-body">${workroomEscape(quote)}</span>
      </span>
    </blockquote>`;
  }

  function msgHtml({ name, time, avatarHtml, bubbleHtml, toolsHtml, inThread }) {
    const meta = time ? `<time class="im-msg-meta">${workroomEscape(time)}</time>` : '';

    return `<span class="im-msg-avatar" aria-hidden="true">${avatarHtml}</span>
      <div class="im-msg-content">
        <span class="im-msg-head">
          <span class="im-msg-name">${workroomEscape(name)}</span>${inThread ? '' : meta}
        </span>
        <div class="im-msg-bubble">${bubbleHtml}</div>
        ${inThread ? meta : ''}
        <div class="im-msg-tools">${toolsHtml}</div>
      </div>`;
  }

  function message({ id, name, time, avatarHtml, attachmentHtml, threadButtonHtml }) {
    const bubbleHtml = `${attachmentHtml}<div class="video-inline-anchor"></div>`;
    return `<article class="conversation-item message-media im-msg im-msg-other" data-media-id="${workroomEscape(id)}">
      ${msgHtml({ name, time, avatarHtml, bubbleHtml, toolsHtml: threadButtonHtml })}
    </article>`;
  }

  function comment({ id, name, time, avatarHtml, bodyHtml, actionsHtml, childrenHtml = '', quote, quoteName }) {
    return `<li class="comment-item im-msg im-msg-other" data-comment-id="${workroomEscape(id)}">
      <div class="im-msg-entry">
        ${msgHtml({ name, time, avatarHtml, bubbleHtml: replyQuote(quote, quoteName) + bodyHtml, toolsHtml: actionsHtml, inThread: true })}
      </div>
      ${childrenHtml}
    </li>`;
  }

  return { channel: convRow, message, comment };
})();
