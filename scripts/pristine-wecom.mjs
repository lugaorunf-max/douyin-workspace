// Select exact source declarations from Blackwindow6/linuxdo-wecom-ui, MIT.
// Platform-specific dependencies are supplied by the Douyin adapter.
export function preparePristineWecom(input) {
  const slice = (start, finish) => {
    const a = input.indexOf(start);
    const b = input.indexOf(finish, a + start.length);
    if (a === -1 || b === -1) throw new Error(`WeCom upstream boundary missing: ${start}`);
    return input.slice(a, b);
  };
  const declaration = (name) => {
    const match = input.match(new RegExp(`^  (?:async )?function ${name}\\([^\\n]*\\) \\{[\\s\\S]*?^  \\}`, 'm'));
    if (!match) throw new Error(`WeCom upstream function missing: ${name}`);
    return match[0];
  };
  const constant = (name) => {
    const match = input.match(new RegExp(`^  const ${name} = [^\\n]+`, 'm'));
    if (!match) throw new Error(`WeCom upstream constant missing: ${name}`);
    return match[0];
  };

  const constants = [
    'STYLE_ID', 'ROOT_CLASS', 'LOCK_CLASS', 'RAIL_WIDTH', 'LIST_WIDTH', 'NAV2_WIDTH',
    'STRIP_WIDTH', 'MEMBER_WIDTH', 'TITLEBAR_HEIGHT', 'WATERMARK_TILE_WIDTH',
    'WATERMARK_TILE_HEIGHT', 'WATERMARK_MAX_LENGTH', 'THEME_MODE_VALUES', 'DEFAULT_THEME_MODE',
  ].map(constant);
  const sections = [
    slice('  const AVATAR_COLORS = [', '  /* ============================== 内联 SVG 图标'),
    slice('  const ICONS = {', '  const FAVICON_URI ='),
    slice('  const RAW_CSS = String.raw`', '  /* ============================== 基础设施'),
    slice('  const RAIL_DECO_ITEMS = [', '  /* ---------- 组织 chip'),
    slice('  const THEME_MODE_LABELS =', '  function themeModeDescription('),
  ];
  const functions = [
    'injectStyle', 'escapeHtml', 'avatarColor', 'avatarLetter', 'userDisplayName', 'booleanFlag',
    'normalizeThemeMode', 'themeModeDescription', 'setThemeMenuOpen', 'syncThemeControls',
    'bindThemeControls', 'createThemeControls', 'createThemeMenu', 'bindThemeControlButtons', 'ensureThemeControls',
    'ensureRail', 'ensureListPanel', 'ensureChatPanel', 'ensureMemberPanel', 'memberAvatarHtml',
    'memberRowHtml', 'topicParticipants', 'renderMemberPanel', 'convAvatarHtml', 'convRowHtml',
    'replyReferenceHtml', 'bubbleHtml',
  ].map(declaration);

  return `function createUpstreamWecomPresentation(document, bridge) {
  const window = document.defaultView;
  const {
    applyListNavDom, bindChatPanelEvents, bindListPanelClicks, bindOrgChip, bindRailAvatarNotif,
    bindSearchBox, bindUserCardEvents, bindWatermarkSettings, checkForScriptUpdate, convCategoryTag,
    disguiseAvatarForTopic, disguiseGridAvatar, ensureEditDialog, ensureMaskAvatarToggle, formatTime,
    fullAvatarUrl, getThemeMode, getWatermarkSettings, groupAvatarHtml, isDarkMode, isGridMaskTopic,
    isGroupConversation, isMaskAvatar, isMyPost, isNav2Open, likedPosts, loadMoreList,
    navigateInApp, normalizeUsername, renderOrgChip, renderWatermark, replyReferenceInfo, setNav2Open,
    setThemeMode, syncRail, topicHref, userCardAttributes, wireComposeButton,
  } = bridge;
${[...constants, ...sections, ...functions].join('\n\n')}
  return {
    injectStyle, ensureRail, ensureListPanel, ensureChatPanel, ensureMemberPanel, renderMemberPanel,
    convRowHtml, bubbleHtml, syncThemeControls, setThemeMenuOpen, ICONS, ROOT_CLASS, LOCK_CLASS,
  };
}`;
}
