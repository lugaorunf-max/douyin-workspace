function workroomText(value) {
  if (value && typeof value === 'object') {
    return String(value.name ?? value.nickname ?? value.text ?? '');
  }

  return String(value ?? '');
}

function workroomEscape(value) {
  return workroomText(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]));
}

function workroomURL(value, nativePage = false) {
  if (!value) return '';

  try {
    const url = new URL(String(value), location.href);
    if (url.protocol !== 'https:') return '';
    if (nativePage && !(url.hostname === 'douyin.com' || url.hostname.endsWith('.douyin.com'))) return '';
    return url.href;
  } catch {
    return '';
  }
}
