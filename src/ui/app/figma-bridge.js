export function createFigmaBridge({
  getFigmaSelectionImportPending,
  setFigmaSelectionImportPending,
  getActiveFigmaSelectionImportRequestId,
  setActiveFigmaSelectionImportRequestId,
  getFigmaSelectionImportTimeoutId,
  setFigmaSelectionImportTimeoutId,
  getFigmaImportRequestSequence,
  setFigmaImportRequestSequence,
  getFigmaImportPending,
  setFigmaImportPending,
  getActiveFigmaImportRequestId,
  setActiveFigmaImportRequestId,
  setActiveFigmaImportIdleTimeoutMs,
  getFigmaFrameHtmlExportPending,
  setFigmaFrameHtmlExportPending,
  getActiveFigmaFrameHtmlExportRequestId,
  setActiveFigmaFrameHtmlExportRequestId,
  getFigmaFrameHtmlExportTimeoutId,
  setFigmaFrameHtmlExportTimeoutId,
  getFigmaFrameHtmlExportSelectionEligible,
  getFigmaFrameHtmlExportSelectionReason,
  getFigmaSelectionImportState,
  getUiBusy,
  getIsUiCollapsed,
  setIsUiCollapsed,
  getLastExpandedWindow,
  setLastExpandedWindow,
  getSaveWindowStateTimer,
  setSaveWindowStateTimer,
  figmaImportIdleWatchdog,
  isEmbeddedPluginHost,
  setBusy,
  releaseBusyIfIdle,
  figmaEditableImportIdleTimeoutMs,
  uiWindowStorageKey,
  collapsedUiWindow,
  windowToggle,
  exportFigmaFrameHtmlButton,
  importFigmaSelectionButton
}) {
  function isActiveFigmaSelectionImportRequest(requestId) {
    return Boolean(
      getFigmaSelectionImportPending()
      && requestId
      && requestId === getActiveFigmaSelectionImportRequestId()
    );
  }

  function finishFigmaSelectionImportRequest(requestId) {
    if (requestId && requestId !== getActiveFigmaSelectionImportRequestId()) {
      return false;
    }
    clearTimeout(getFigmaSelectionImportTimeoutId());
    setFigmaSelectionImportTimeoutId(null);
    setFigmaSelectionImportPending(false);
    setActiveFigmaSelectionImportRequestId("");
    updateFigmaSelectionImportButtonState();
    releaseBusyIfIdle();
    return true;
  }

  function completePendingFigmaOperation(operation) {
    const completion = completeFigmaOperation(operation, {
      figmaImportPending: getFigmaImportPending(),
      figmaFrameHtmlExportPending: getFigmaFrameHtmlExportPending()
    });
    setFigmaImportPending(completion.figmaImportPending);
    setFigmaFrameHtmlExportPending(completion.figmaFrameHtmlExportPending);
    updateFigmaFrameHtmlExportButtonState();
    if (completion.shouldReleaseBusy) {
      setBusy(false);
    }
  }

  function beginFigmaImportRequest(timeoutMs = figmaEditableImportIdleTimeoutMs) {
    const nextSequence = getFigmaImportRequestSequence() + 1;
    setFigmaImportRequestSequence(nextSequence);
    const requestId = createFigmaImportRequestId(Date.now(), nextSequence);
    setActiveFigmaImportRequestId(requestId);
    setFigmaImportPending(true);
    setActiveFigmaImportIdleTimeoutMs(timeoutMs);
    figmaImportIdleWatchdog.restart(timeoutMs);
    updateFigmaFrameHtmlExportButtonState();
    return requestId;
  }

  function finishFigmaImportRequest(requestId) {
    if (!isActiveFigmaImportRequest(requestId, {
      figmaImportPending: getFigmaImportPending(),
      activeFigmaImportRequestId: getActiveFigmaImportRequestId()
    })) {
      return false;
    }
    figmaImportIdleWatchdog.stop();
    setActiveFigmaImportRequestId("");
    completePendingFigmaOperation("import");
    return true;
  }

  function finishFigmaFrameHtmlExportRequest(requestId) {
    if (!isActiveFigmaFrameHtmlExportRequest(requestId, {
      figmaFrameHtmlExportPending: getFigmaFrameHtmlExportPending(),
      activeFigmaFrameHtmlExportRequestId: getActiveFigmaFrameHtmlExportRequestId()
    })) {
      return false;
    }
    if (getFigmaFrameHtmlExportTimeoutId() !== null) {
      clearTimeout(getFigmaFrameHtmlExportTimeoutId());
      setFigmaFrameHtmlExportTimeoutId(null);
    }
    setActiveFigmaFrameHtmlExportRequestId("");
    completePendingFigmaOperation("figma-frame-html-export");
    return true;
  }

  function initUiWindowState() {
    const stored = readStoredWindowState();
    if (stored) {
      setLastExpandedWindow(normalizeWindowSize(stored.width, stored.height));
      setUiCollapsed(false, false);
    } else {
      saveWindowState({
        ...getLastExpandedWindow(),
        collapsed: false
      });
    }
  }

  function applyHostWindowState(state) {
    if (!state || typeof state !== "object") {
      return;
    }
    const collapsed = Boolean(state.collapsed);
    if (!collapsed) {
      setLastExpandedWindow(normalizeWindowSize(state.width, state.height));
    }
    setUiCollapsed(collapsed, false);
  }

  function handleViewportResize() {
    if (getIsUiCollapsed()) {
      return;
    }
    setLastExpandedWindow(normalizeWindowSize(window.innerWidth, window.innerHeight));
    window.clearTimeout(getSaveWindowStateTimer());
    setSaveWindowStateTimer(window.setTimeout(() => {
      saveWindowState({
        ...getLastExpandedWindow(),
        collapsed: false
      });
    }, 240));
  }

  function setUiCollapsed(collapsed, notifyHost) {
    setIsUiCollapsed(collapsed);
    document.body.classList.toggle("collapsed", getIsUiCollapsed());
    windowToggle.textContent = getIsUiCollapsed() ? "展开" : "−";
    windowToggle.setAttribute("aria-label", getIsUiCollapsed() ? "展开窗口" : "收起窗口");
    windowToggle.title = getIsUiCollapsed() ? "展开窗口" : "收起窗口";
    const lastExpandedWindow = getLastExpandedWindow();
    const nextState = {
      ...lastExpandedWindow,
      collapsed: getIsUiCollapsed()
    };
    saveWindowState(nextState);
    if (notifyHost) {
      postPluginMessage({
        type: "set-ui-collapsed",
        collapsed: getIsUiCollapsed()
      });
      if (!isEmbeddedPluginHost()) {
        postPluginMessage({
          type: "resize-ui",
          width: getIsUiCollapsed() ? collapsedUiWindow.width : lastExpandedWindow.width,
          height: getIsUiCollapsed() ? collapsedUiWindow.height : lastExpandedWindow.height
        });
      }
    }
  }

  function saveWindowState(state) {
    safeStorageSet(uiWindowStorageKey, JSON.stringify(state));
    postPluginMessage({
      type: "save-ui-window-state",
      state
    });
  }

  function readStoredWindowState() {
    const raw = safeStorageGet(uiWindowStorageKey);
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function postPluginMessage(pluginMessage) {
    if (!isEmbeddedPluginHost()) {
      return;
    }
    parent.postMessage({ pluginMessage }, "*");
  }

  function updateFigmaFrameHtmlExportButtonState() {
    const buttonState = getFigmaFrameHtmlExportButtonState({
      embedded: isEmbeddedPluginHost(),
      selectionEligible: getFigmaFrameHtmlExportSelectionEligible(),
      selectionReason: getFigmaFrameHtmlExportSelectionReason(),
      uiBusy: getUiBusy(),
      figmaImportPending: getFigmaImportPending(),
      figmaFrameHtmlExportPending: getFigmaFrameHtmlExportPending()
    });
    exportFigmaFrameHtmlButton.disabled = buttonState.disabled;
    exportFigmaFrameHtmlButton.setAttribute("aria-disabled", String(buttonState.ariaDisabled));
    exportFigmaFrameHtmlButton.title = buttonState.title;
  }

  function updateFigmaSelectionImportButtonState() {
    const embedded = isEmbeddedPluginHost();
    importFigmaSelectionButton.hidden = !embedded;
    if (!embedded) return;
    const blocked = getUiBusy()
      || getFigmaImportPending()
      || getFigmaFrameHtmlExportPending()
      || getFigmaSelectionImportPending();
    const available = getFigmaSelectionImportState().eligible;
    importFigmaSelectionButton.disabled = blocked;
    importFigmaSelectionButton.setAttribute("aria-disabled", String(blocked || !available));
    importFigmaSelectionButton.title = available
      ? "把当前 Figma 选中的图层或画板导入工作台"
      : (getFigmaSelectionImportState().reason || "请先在画布中选中一个图层或画板");
  }

  return {
    applyHostWindowState,
    beginFigmaImportRequest,
    finishFigmaFrameHtmlExportRequest,
    finishFigmaImportRequest,
    finishFigmaSelectionImportRequest,
    handleViewportResize,
    initUiWindowState,
    isActiveFigmaSelectionImportRequest,
    postPluginMessage,
    readStoredWindowState,
    saveWindowState,
    setUiCollapsed,
    updateFigmaFrameHtmlExportButtonState,
    updateFigmaSelectionImportButtonState
  };
}
