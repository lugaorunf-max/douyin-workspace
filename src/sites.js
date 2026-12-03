const WORKSPACE_SITES = [
  {
    id: 'douyin', label: '抖音', hosts: ['www.douyin.com'],
    home: 'https://www.douyin.com/jingxuan', groups: { curated: '精选群', recommend: '推荐群' },
  },
  {
    id: 'bilibili', label: 'B 站', hosts: ['www.bilibili.com', 'search.bilibili.com'],
    home: 'https://www.bilibili.com/', groups: { curated: 'B 站推荐群', popular: 'B 站热门群' },
    channels: [
      { id: 'curated', kind: 'curated', label: 'B 站推荐', href: 'https://www.bilibili.com/' },
      { id: 'popular', kind: 'curated', label: 'B 站热门', href: 'https://www.bilibili.com/v/popular/all' },
    ],
    search: (query) => `https://search.bilibili.com/all?keyword=${encodeURIComponent(query)}`,
  },
  {
    id: 'zhihu', label: '知乎', hosts: ['www.zhihu.com', 'zhuanlan.zhihu.com'],
    home: 'https://www.zhihu.com/', groups: { curated: '知乎推荐群', popular: '知乎热榜群' },
    channels: [
      { id: 'curated', kind: 'curated', label: '知乎推荐', href: 'https://www.zhihu.com/' },
      { id: 'popular', kind: 'curated', label: '知乎热榜', href: 'https://www.zhihu.com/hot' },
    ],
    search: (query) => `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(query)}`,
  },
];

function workspaceSite(url = location) {
  return WORKSPACE_SITES.find((site) => site.hosts.includes(url.hostname));
}

function workspaceSiteURL(value, base = location.href) {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    return url.protocol === 'https:' && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

function workspaceContent(value, base = location.href) {
  const url = workspaceSiteURL(value, base);
  const site = url && workspaceSite(url);
  if (!site) return null;
  const path = url.pathname.replace(/\/$/, '');
  if (site.id === 'douyin') {
    const match = path.match(/^\/video\/(\d+)$/);
    return match && { id: match[1], kind: 'video', url: url.href };
  }
  if (site.id === 'bilibili' && url.hostname === 'www.bilibili.com') {
    const match = path.match(/^\/video\/(BV[\da-zA-Z]{10}|av\d+)$/);
    if (!match) return null;
    const part = url.searchParams.get('p');
    const href = `https://www.bilibili.com/video/${match[1]}/${/^\d+$/.test(part) ? `?p=${part}` : ''}`;
    return { id: match[1], kind: 'video', url: href };
  }
  if (site.id !== 'zhihu') return null;
  const article = url.hostname === 'zhuanlan.zhihu.com' && path.match(/^\/p\/(\d+)$/);
  if (article) return { id: `article:${article[1]}`, kind: 'article', url: url.origin + path };
  if (url.hostname !== 'www.zhihu.com') return null;
  const question = path.match(/^\/question\/(\d+)(?:\/answer\/(\d+))?$/);
  if (!question) return null;
  return {
    id: question[2] ? `answer:${question[2]}` : `question:${question[1]}`,
    questionId: question[1], kind: question[2] ? 'answer' : 'question', url: url.origin + path,
  };
}

function createWorkspaceAdapter(site, onChange, page = window) {
  if (site.id === 'douyin') return createDouyinAdapter(onChange, page);
  const native = site.id === 'bilibili' ? createBilibiliPage(page) : createZhihuPage(page);
  return createNativeSiteAdapter(site, native, onChange, page);
}
