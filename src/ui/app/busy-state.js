export function createBusyState({
  getUiBusy,
  storeUiBusy,
  getBusyStatusMessage,
  storeBusyStatusMessage,
  getImportActionsDisabled,
  storeImportActionsDisabled,
  getWorkspaceOperationRunning,
  storeWorkspaceOperationRunning,
  getFigmaImportPending,
  getFigmaFrameHtmlExportPending,
  getHtmlPreview,
  getBackgroundDecomposition,
  getActiveResultImage,
  hasRunningSliceAiTasks,
  updateFigmaFrameHtmlExportButtonState,
  updateFigmaSelectionImportButtonState,
  charCount,
  promptInput,
  generateButton,
  decomposeBackgroundButton,
  placeSourceButton,
  placeAiLayersButton,
  globalLoadingDialog,
  globalLoadingTitle
}) {
  function syncCharacterCount() {
    charCount.textContent = `${promptInput.value.length} / 1000`;
  }

  function syncGlobalLoadingState() {
    const specializedLoading = getHtmlPreview().isPreviewLoadingBlocking()
      || getBackgroundDecomposition().isLoadingOpen();
    const loading = getUiBusy() || specializedLoading;
    document.body.classList.toggle("loading-interaction-locked", loading);
    globalLoadingDialog.classList.toggle("open", getUiBusy() && !specializedLoading);
    globalLoadingDialog.setAttribute("aria-hidden", String(!(getUiBusy() && !specializedLoading)));
    globalLoadingTitle.textContent = getBusyStatusMessage() || "正在处理...";
  }

  function updateImageToCodeButtonState() {
    const disabled = getImportActionsDisabled()
      || getUiBusy()
      || getWorkspaceOperationRunning()
      || getBackgroundDecomposition().hasRunningBackgroundDecomposition()
      || !getActiveResultImage()?.dataUrl;
    decomposeBackgroundButton.disabled = disabled;
  }

  function setImportActionsDisabled(disabled) {
    storeImportActionsDisabled(disabled);
    placeSourceButton.disabled = disabled;
    placeAiLayersButton.disabled = disabled;
    updateImageToCodeButtonState();
  }

  function setWorkspaceOperationRunning(running) {
    storeWorkspaceOperationRunning(running);
    updateImageToCodeButtonState();
  }

  function setBusy(isBusy, message) {
    storeUiBusy(isBusy);
    updateImageToCodeButtonState();
    updateFigmaFrameHtmlExportButtonState();
    updateFigmaSelectionImportButtonState();
    generateButton.disabled = isBusy;
    generateButton.textContent = isBusy ? "生成中..." : "AI生图";
    if (message) {
      storeBusyStatusMessage(message);
    }
    if (!isBusy) {
      storeBusyStatusMessage("");
    }
    syncGlobalLoadingState();
  }

  function releaseBusyIfIdle() {
    if (hasRunningSliceAiTasks() || getFigmaImportPending() || getFigmaFrameHtmlExportPending()) {
      return false;
    }
    setBusy(false);
    return true;
  }

  function tryStartWorkspaceOperation() {
    if (getWorkspaceOperationRunning()) return false;
    setWorkspaceOperationRunning(true);
    return true;
  }

  return {
    releaseBusyIfIdle,
    setBusy,
    setImportActionsDisabled,
    setWorkspaceOperationRunning,
    syncCharacterCount,
    syncGlobalLoadingState,
    tryStartWorkspaceOperation,
    updateImageToCodeButtonState
  };
}
