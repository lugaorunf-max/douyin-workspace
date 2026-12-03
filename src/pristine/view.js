function createPristineWorkspaceView(actions) {
  const host = document.createElement('div');
  host.id = 'douyin-workspace';
  host.setAttribute('data-dw-workspace', '');
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none';
  let surface;
  let model;
  let mediaFrame = 0;
  let observedMedia;
  const observer = new ResizeObserver(schedulePosition);
  const inlineMedia = createInlineWorkspaceMedia(actions.mediaChanged);

  function schedulePosition() {
    if (mediaFrame) return;
    mediaFrame = requestAnimationFrame(() => {
      mediaFrame = 0;
      if (!host.hidden) actions.mediaRect();
    });
  }

  function clearOpening() {
    surface?.frame.style.removeProperty('clip-path');
  }

  function openSurface() {
    const frame = document.createElement('iframe');
    frame.allow = 'autoplay; fullscreen';
    frame.allowFullscreen = true;
    frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;pointer-events:auto';
    host.append(frame);
    const doc = frame.contentDocument;
    let view;
    try {
      doc.open();
      doc.write('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"></head><body></body></html>');
      doc.close();
      view = createPristineChat(doc, actions);
    } catch (error) {
      frame.remove();
      throw error;
    }
    observer.observe(frame);
    doc.addEventListener('scroll', schedulePosition, { passive: true, capture: true });
    doc.addEventListener('click', schedulePosition, { passive: true });
    doc.addEventListener('transitionend', schedulePosition);
    doc.addEventListener('keydown', (event) => {
      if (model?.theme === 'feishu' && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey &&
          !event.repeat && !event.isComposing && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        view.focusSearch();
        return;
      }
      if (!event.altKey || !event.shiftKey || event.repeat || event.isComposing) return;
      const target = event.target;
      if (target?.closest?.('input,textarea,[contenteditable]')) return;
      const mode = { KeyW: 'native', Digit1: 'wecom', Digit2: 'feishu' }[event.code];
      if (!mode) return;
      event.preventDefault();
      actions.theme(mode);
    });
    return { frame, doc, view };
  }

  function setVisible(visible) {
    if (!visible) {
      inlineMedia.unmount(true);
      clearOpening();
    }
    host.hidden = !visible;
  }

  function update(nextModel) {
    model = nextModel;
    setVisible(true);
    if (host.dataset.theme !== model.theme) host.dataset.theme = model.theme;
    surface ||= openSurface();
    if (surface.frame.dataset.dwSourceView !== model.theme) {
      surface.frame.dataset.dwSourceView = model.theme;
      surface.frame.title = `${WORKSPACE_THEME_LABELS[model.theme]}会话视图`;
    }
    surface.view.update(model);

    const media = surface.view.getMediaElement();
    if (media !== observedMedia) {
      if (observedMedia) observer.unobserve(observedMedia);
      observedMedia = media;
      if (media) observer.observe(media);
    }
  }

  function getMediaRect() {
    if (!surface || model?.mediaKind !== 'image') return null;
    const { frame, doc, view } = surface;
    const media = view.getMediaElement();
    if (!model?.previewReady || host.hidden || !media?.isConnected) {
      clearOpening();
      return null;
    }

    const bounds = media.getBoundingClientRect();
    const outer = frame.getBoundingClientRect();
    let visible = {
      left: Math.max(bounds.left, 0),
      top: Math.max(bounds.top, 0),
      right: Math.min(bounds.right, outer.width),
      bottom: Math.min(bounds.bottom, outer.height),
    };
    const getStyle = (element) => doc.defaultView.getComputedStyle(element);
    for (let node = media; node && node !== doc.body; node = node.parentElement) {
      const style = getStyle(node);
      if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) {
        clearOpening();
        return null;
      }
      if (node === media) continue;
      const box = node.getBoundingClientRect();
      if (/^(auto|scroll|hidden|clip)$/.test(style.overflowX)) {
        visible.left = Math.max(visible.left, box.left);
        visible.right = Math.min(visible.right, box.right);
      }
      if (/^(auto|scroll|hidden|clip)$/.test(style.overflowY)) {
        visible.top = Math.max(visible.top, box.top);
        visible.bottom = Math.min(visible.bottom, box.bottom);
      }
    }
    if (visible.right <= visible.left || visible.bottom <= visible.top || bounds.width < 32 || bounds.height < 32) {
      clearOpening();
      return null;
    }

    // Native photo albums remain in the parent document.
    const { left, top, right, bottom } = visible;
    const hole = `${left}px ${top}px, ${right}px ${top}px, ${right}px ${bottom}px, ${left}px ${bottom}px, ${left}px ${top}px`;
    frame.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${hole})`;
    return {
      left: outer.left + bounds.left,
      top: outer.top + bounds.top,
      right: outer.left + bounds.right,
      bottom: outer.top + bounds.bottom,
      width: bounds.width,
      height: bounds.height,
      radius: getStyle(media).borderRadius,
      clip: {
        left: left - bounds.left,
        top: top - bounds.top,
        right: bounds.right - right,
        bottom: bounds.bottom - bottom,
      },
    };
  }

  function updateInlineMedia(background) {
    const item = surface?.view.getVideoItem();
    if (!item) {
      inlineMedia.unmount();
      return false;
    }
    clearOpening();
    return inlineMedia.mount(surface.view.getMediaElement(), item, model.nativePlayerId === item.id ? background : undefined);
  }

  function playInlineMedia() {
    inlineMedia.play();
  }

  function isInlineFullscreen(element) {
    if (!surface || element !== surface.frame) return false;
    return Boolean(surface.doc.fullscreenElement?.hasAttribute('data-dw-inline-douyin'));
  }

  function scrollMedia(delta, mode) {
    const scroller = surface?.view.getMediaElement()?.closest('.wecom-chat-body');
    if (!scroller) return false;
    const unit = mode === 1 ? 16 : mode === 2 ? scroller.clientHeight : 1;
    scroller.scrollTop += delta * unit;
    return true;
  }

  return {
    host,
    update,
    setVisible,
    getMediaRect,
    updateInlineMedia,
    inlineCommentAdapter: inlineMedia.commentAdapter,
    playInlineMedia,
    isInlineFullscreen,
    scrollMedia,
    clearOpening,
    focusSearch: () => surface?.view.focusSearch?.(),
    destroy() {
      inlineMedia.unmount();
      if (mediaFrame) cancelAnimationFrame(mediaFrame);
      observer.disconnect();
      surface?.view.destroy?.();
      host.remove();
    },
  };
}
