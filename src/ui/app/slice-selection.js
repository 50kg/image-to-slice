export function createSliceSelection({
  getCurrentManifest,
  getActiveResultImage,
  getActiveSliceId,
  setActiveSliceId,
  getSliceSelectionAnchorId,
  setSliceSelectionAnchorId,
  getAiCompletePreview,
  setAiCompletePreview,
  getSliceSettingsId,
  setSliceSettingsId,
  getSliceEditor,
  getBackgroundDecomposition,
  selectedSliceIds,
  sliceAiControllers,
  refreshSliceVisibility,
  ensureImageSliceState,
  closeSliceSettingsDrawer,
  renderCutModules,
  renderSliceSettingsDrawer,
  releaseBusyIfIdle,
  fetchBackend,
  sliceSettingsDrawer,
  sliceSettingsBody,
  cutGrid
}) {
  function getActiveSliceAsset(id) {
    const activeImage = getActiveResultImage();
    ensureImageSliceState(activeImage);
    return activeImage?.sliceManifest?.assets.find((asset) => asset.id === id) || null;
  }

  function getSelectedSliceAssets() {
    const assets = getActiveResultImage()?.sliceManifest?.assets || [];
    const activeSliceId = getActiveSliceId();
    const validSelected = assets.filter((asset) => selectedSliceIds.has(asset.id));
    if (activeSliceId && !selectedSliceIds.has(activeSliceId)) {
      const activeAsset = assets.find((asset) => asset.id === activeSliceId);
      return activeAsset ? [activeAsset] : [];
    }
    if (validSelected.length > 0) return validSelected;
    const activeAsset = assets.find((asset) => asset.id === activeSliceId);
    return activeAsset ? [activeAsset] : [];
  }

  function isSliceSelected(id) {
    return getSelectedSliceAssets().some((asset) => asset.id === id);
  }

  function clearSliceSelection(shouldRender = true) {
    selectedSliceIds.clear();
    setActiveSliceId(null);
    setSliceSelectionAnchorId(null);
    if (!shouldRender) {
      setAiCompletePreview(null);
      setSliceSettingsId(null);
      sliceSettingsDrawer.classList.remove("open");
      sliceSettingsDrawer.setAttribute("aria-hidden", "true");
      return;
    }
    closeSliceSettingsDrawer();
    refreshSliceVisibility();
    renderCutModules(getCurrentManifest());
  }

  function selectOnlySlice(id) {
    selectedSliceIds.clear();
    if (id) selectedSliceIds.add(id);
    setActiveSliceId(id || null);
    setSliceSelectionAnchorId(id || null);
  }

  function toggleSliceSelection(id) {
    const effectiveIds = getSelectedSliceAssets().map((asset) => asset.id);
    selectedSliceIds.clear();
    effectiveIds.forEach((selectedId) => selectedSliceIds.add(selectedId));
    if (selectedSliceIds.has(id)) {
      selectedSliceIds.delete(id);
    } else {
      selectedSliceIds.add(id);
    }
    setActiveSliceId(selectedSliceIds.has(id) ? id : [...selectedSliceIds].at(-1) || null);
    setSliceSelectionAnchorId(getActiveSliceId());
  }

  function selectSliceRange(id, orderedIds, additive = false) {
    const selectedAssets = getSelectedSliceAssets();
    const anchorIsSelected = selectedAssets.some((asset) => asset.id === getSliceSelectionAnchorId());
    const anchorId = anchorIsSelected ? getSliceSelectionAnchorId() : getActiveSliceId() || id;
    const anchorIndex = orderedIds.indexOf(anchorId);
    const targetIndex = orderedIds.indexOf(id);
    if (anchorIndex < 0 || targetIndex < 0) {
      selectOnlySlice(id);
      return;
    }
    if (!additive) selectedSliceIds.clear();
    const start = Math.min(anchorIndex, targetIndex);
    const end = Math.max(anchorIndex, targetIndex);
    orderedIds.slice(start, end + 1).forEach((sliceId) => selectedSliceIds.add(sliceId));
    setActiveSliceId(id);
    setSliceSelectionAnchorId(anchorId);
  }

  function selectAllSliceAssets() {
    const assets = getActiveResultImage()?.sliceManifest?.assets || [];
    selectedSliceIds.clear();
    assets.forEach((asset) => selectedSliceIds.add(asset.id));
    if (!getActiveSliceId() || !selectedSliceIds.has(getActiveSliceId())) {
      setActiveSliceId(assets.at(-1)?.id || null);
    }
    setSliceSelectionAnchorId(getActiveSliceId());
  }

  function setSliceAiProcessing(asset, label, processing) {
    if (!asset) return;
    asset.aiProcessing = processing;
    asset.aiProcessingLabel = processing ? label : "";
    refreshSliceVisibility();
    renderCutModules(getCurrentManifest());
    if (sliceSettingsDrawer.classList.contains("open") && getSliceSettingsId() === asset.id) {
      renderSliceSettingsDrawer();
    }
  }

  function hasRunningSliceAiTasks() {
    return getBackgroundDecomposition().hasRunningBackgroundDecomposition()
      || getSliceEditor().isProcessing()
      || (getCurrentManifest()?.resultImages || []).some((image) =>
        (image.sliceManifest?.assets || []).some((asset) => asset.aiProcessing)
      );
  }

  function beginSliceAiRequest(asset, progressId) {
    sliceAiControllers.get(asset.id)?.controller.abort();
    const controller = new AbortController();
    sliceAiControllers.set(asset.id, { controller, progressId });
    return controller;
  }

  function finishSliceAiRequest(asset, controller) {
    if (sliceAiControllers.get(asset.id)?.controller === controller) {
      sliceAiControllers.delete(asset.id);
    }
  }

  function cancelSliceAiRequest(id) {
    const request = sliceAiControllers.get(id);
    const asset = getActiveSliceAsset(id);
    if (!request || !asset?.aiProcessing) return;
    fetchBackend(`/api/progress/${encodeURIComponent(request.progressId)}/cancel`, { method: "POST" }).catch(() => {});
    request.controller.abort();
    sliceAiControllers.delete(id);
    if (getAiCompletePreview()?.sliceId === id) setAiCompletePreview(null);
    setSliceAiProcessing(asset, "", false);
    releaseBusyIfIdle();
  }

  function startAiProgressPolling(progressId, onProgress) {
    let stopped = false;
    const poll = async () => {
      if (stopped) return;
      try {
        const response = await fetch(`${PROXY_BASE_URL}/api/progress/${encodeURIComponent(progressId)}`);
        if (response.ok) {
          const progress = await response.json();
          onProgress(progress);
          if (progress.status !== "running") stopped = true;
        }
      } catch {
        // The main AI request reports connection failures; progress polling is best-effort.
      }
    };
    const timer = setInterval(poll, 1000);
    poll();
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }

  function updateSliceAiProgress(asset, progress, fallbackMessage = "正在请求 AI 处理切图") {
    if (!asset?.aiProcessing) return;
    const message = progress?.message && !/AI 处理完成/.test(progress.message)
      ? progress.message
      : fallbackMessage;
    asset.aiProcessingLabel = `${message} · ${progress.elapsedSeconds}s`;
    asset.aiProgressLogs = [];
    const item = cutGrid.querySelector(`[data-slice-id="${asset.id}"]`);
    const loading = item?.querySelector(".cut-ai-loading-label");
    if (loading) {
      loading.textContent = asset.aiProcessingLabel;
    }
    const settingsButton = sliceSettingsBody.querySelector(`[data-preview-ai-complete="${asset.id}"]`);
    if (settingsButton) settingsButton.textContent = asset.aiProcessingLabel;
  }

  function getSliceOverlapRegions(id) {
    const activeImage = getActiveResultImage();
    ensureImageSliceState(activeImage);
    const assets = activeImage?.sliceManifest?.assets || [];
    const target = assets.find((asset) => asset.id === id);
    if (!target) return [];
    const a = target.placement;
    return assets.flatMap((asset) => {
      if (asset.id === id || asset.hidden) return [];
      const b = asset.placement;
      const x = Math.max(a.x, b.x);
      const y = Math.max(a.y, b.y);
      const right = Math.min(a.x + a.width, b.x + b.width);
      const bottom = Math.min(a.y + a.height, b.y + b.height);
      return right > x && bottom > y ? [{ x, y, width: right - x, height: bottom - y }] : [];
    });
  }

  return {
    beginSliceAiRequest,
    cancelSliceAiRequest,
    clearSliceSelection,
    finishSliceAiRequest,
    getActiveSliceAsset,
    getSelectedSliceAssets,
    getSliceOverlapRegions,
    hasRunningSliceAiTasks,
    isSliceSelected,
    selectAllSliceAssets,
    selectOnlySlice,
    selectSliceRange,
    setSliceAiProcessing,
    startAiProgressPolling,
    toggleSliceSelection,
    updateSliceAiProgress
  };
}
