function renderDouyinMessageCard(item) {
  const id = workroomEscape(item.id);
  const photo = item.kind === 'image';
  const title = workroomEscape(item.title || (photo ? '图文' : '视频'));
  const cover = workroomURL(item.cover ?? item.coverUrl);
  if (['answer', 'question', 'article'].includes(item.kind)) {
    const summary = item.summary ? `<span class="wecom-reading-summary">${workroomEscape(item.summary)}</span>` : '';
    return `<button type="button" data-douyin-action="open-video" data-item-id="${id}" class="wecom-reading-card">
      <strong>${title}</strong>${summary}</button>`;
  }
  const label = photo ? '查看图文' : '打开视频及评论';
  const image = cover
    ? `<img src="${workroomEscape(cover)}" alt="" loading="lazy" referrerpolicy="no-referrer" style="display:block;width:100%;height:100%;margin:0;object-fit:cover;cursor:inherit">`
    : '';
  const play = photo ? '' : '<span data-douyin-card-play aria-hidden="true" style="position:absolute;inset:0;display:grid;place-items:center">' +
    '<svg width="28" height="28" viewBox="0 0 28 28" fill="none"><circle cx="14" cy="14" r="14" fill="#151820" fill-opacity=".64"/><path d="M11 8.5v11l9-5.5-9-5.5Z" fill="white"/></svg></span>';

  return `<button type="button" data-douyin-action="open-video" data-item-id="${id}" aria-label="${label}，${title}"
    style="display:flex;flex-direction:column;align-items:flex-start;gap:7px;width:fit-content;max-width:min(100%,360px);border:0;padding:0;background:transparent;color:inherit;font:inherit;text-align:start;text-decoration:none;cursor:pointer">
    <span data-douyin-card-title title="${title}" style="display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;max-width:100%;overflow:hidden;color:inherit;text-decoration:none;overflow-wrap:anywhere">${title}</span>
    <span data-douyin-card-cover style="position:relative;display:block;width:136px;max-width:100%;aspect-ratio:2/1;overflow:hidden;border-radius:8px;background:#2f3440">${image}${play}</span>
  </button>`;
}
