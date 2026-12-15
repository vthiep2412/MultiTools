/**
 * Isolated-world YouTube Shorts and Watch seek, frame-step, and Shorts spacebar controls.
 */
(() => {
  const GUARD_SYM = Symbol.for('kq7z.y');
  const seededCfg =
    globalThis.__k9y && typeof globalThis.__k9y === 'object'
      ? { ...globalThis.__k9y }
      : {};
  try {
    delete globalThis.__k9y;
  } catch {
    globalThis.__k9y = undefined;
  }

  if (globalThis[GUARD_SYM]) return;
  Object.defineProperty(globalThis, GUARD_SYM, {
    value: true,
    configurable: false,
    enumerable: false,
    writable: false
  });

  const state = {
    youtubeShortControl: Boolean(seededCfg.youtubeShortControl),
    youtubeVideoControl: Boolean(seededCfg.youtubeVideoControl)
  };

  function applyQolState(raw) {
    if (!raw || typeof raw !== 'object') return;
    state.youtubeShortControl = Boolean(raw.youtubeShortControl);
    state.youtubeVideoControl = Boolean(raw.youtubeVideoControl);
  }

  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    chrome.storage.local.get('qol', (res) => {
      if (res?.qol) applyQolState(res.qol);
    });
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'local' && changes.qol) {
        applyQolState(changes.qol.newValue);
      }
    });
  }

  function isEditableEvent(event) {
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    for (const node of path) {
      if (!(node instanceof Element)) continue;
      if (
        node.tagName === 'INPUT' ||
        node.tagName === 'TEXTAREA' ||
        node.tagName === 'SELECT' ||
        node.isContentEditable
      ) {
        return true;
      }
    }
    const target = event.target;
    if (!(target instanceof Element)) return false;
    return Boolean(
      target.matches('input, textarea, select, [contenteditable="true"], [contenteditable=""]') ||
        target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')
    );
  }

  function getTargetVideo(isShort) {
    if (isShort) {
      const activeRenderer = document.querySelector('ytd-reel-video-renderer[is-active]');
      const activeVideo = activeRenderer && activeRenderer.querySelector('video');
      if (activeVideo) return activeVideo;

      return Array.from(document.querySelectorAll('video')).find((v) => {
        const rect = v.getBoundingClientRect();
        return (
          rect.height > 0 &&
          rect.top < window.innerHeight / 2 &&
          (rect.top >= -100 || rect.bottom > window.innerHeight / 2)
        );
      });
    }

    return (
      document.querySelector('#movie_player video') ||
      document.querySelector('ytd-watch-flexy video') ||
      document.querySelector('video')
    );
  }

  function handleKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;

    const isShort = location.pathname.startsWith('/shorts/');
    const isWatch = location.pathname.startsWith('/watch');
    if (!isShort && !isWatch) return;
    if (isShort && !state.youtubeShortControl) return;
    if (isWatch && !state.youtubeVideoControl) return;

    const isSpaceToggle = isShort && event.code === 'Space';
    const key = String(event.key || '').toLowerCase();
    const isBack = key === 'a' || event.key === 'ArrowLeft';
    const isForward = key === 'd' || event.key === 'ArrowRight';
    const isStepBack = event.key === ',';
    const isStepForward = event.key === '.';

    if (!isSpaceToggle && !isBack && !isForward && !isStepBack && !isStepForward) return;
    if (isEditableEvent(event)) return;

    const video = getTargetVideo(isShort);
    if (!video) return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    if (isSpaceToggle) {
      if (!event.repeat) {
        if (video.paused) {
          Promise.resolve(video.play()).catch(() => {});
        } else {
          video.pause();
        }
      }
      return;
    }

    const seekStep = isShort ? 2.5 : 5;
    const frameStep = 1 / 30;
    const maxDuration = Number.isFinite(video.duration) ? video.duration : Infinity;

    if (isBack) {
      video.currentTime = Math.max(0, video.currentTime - seekStep);
    } else if (isForward) {
      video.currentTime = Math.min(maxDuration, video.currentTime + seekStep);
    } else if (isStepBack) {
      video.pause();
      video.currentTime = Math.max(0, video.currentTime - frameStep);
    } else if (isStepForward) {
      video.pause();
      video.currentTime = Math.min(maxDuration, video.currentTime + frameStep);
    }
  }

  function handleKeyUp(event) {
    if (
      event.code !== 'Space' ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey
    ) {
      return;
    }
    if (!state.youtubeShortControl || !location.pathname.startsWith('/shorts/')) return;
    if (isEditableEvent(event)) return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
  }

  window.addEventListener('keydown', handleKeyDown, { capture: true, passive: false });
  window.addEventListener('keyup', handleKeyUp, { capture: true, passive: false });
})();
