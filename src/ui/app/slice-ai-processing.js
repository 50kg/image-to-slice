export function createSliceAiProcessing({
  getCurrentManifest,
  getActiveResultImage,
  getActiveResultIndex,
  getActiveSliceId,
  setActiveSliceId,
  getAiCompletePreview,
  setAiCompletePreview,
  getRepairPreviewActive,
  sliceCropVersions,
  getActiveSliceAsset,
  getBackgroundDecomposition,
  ensureImageSliceState,
  renderCutModules,
  renderSliceOverlay,
  refreshSliceVisibility,
  scheduleWorkspaceDraftSave,
  recordSliceHistory,
  setSliceAiProcessing,
  beginSliceAiRequest,
  finishSliceAiRequest,
  startAiProgressPolling,
  updateSliceAiProgress,
  setStatus,
  hideStatus,
  setBusy,
  releaseBusyIfIdle,
  cropImageRegion,
  removeEdgeBackground,
  rasterAssetToEditableSvg,
  createRepairedPreviewImage,
  requestAiInpaint,
  fetchBackend,
  loadImageElement,
  resultGrid,
  transparentAllButton
}) {
  async function prepareDetectedSliceAsset(activeImage, detected, index, batchId, signal) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const placement = normalizeSlicePlacement(detected.bbox, getCurrentManifest()?.screen);
    const dataUrl = await cropImageRegion(activeImage.dataUrl, placement);
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    return {
      id: `slice_ai_${batchId}_${index}`,
      name: String(detected.name || `slice_${String(index).padStart(2, "0")}`),
      kind: detected.kind,
      type: "manual_slice",
      source: "ai-bbox",
      aiBatchId: batchId,
      confidence: detected.confidence,
      containsEmbeddedText: detected.containsEmbeddedText === true,
      placement,
      radius: 0,
      transparent: false,
      aiTransparent: false,
      aiCompleted: false,
      aiRedrawn: false,
      selected: true,
      originalDataUrl: dataUrl,
      dataUrl,
      transparentDataUrl: null,
      aiTransparentDataUrl: null,
      svgData: null
    };
  }

  function getOrCreateAiCompleteEditableCopy(activeImage, sourceAsset) {
    ensureImageSliceState(activeImage);
    const assets = activeImage?.sliceManifest?.assets || [];
    const existing = assets.find((asset) => asset.aiCompleteSourceAssetId === sourceAsset.id);
    if (existing) return existing;
    const sourceName = String(sourceAsset.name || "slice")
      .replace(/_(?:ai_original|local_composite|AI原图|AI完整图|局部合成)$/, "");
    const name = reserveSliceAssetName(
      `${sourceName}_original_copy`,
      new Set(assets.map((asset) => asset.name))
    );
    const copy = createAiCompleteEditableCopy({
      sourceAsset,
      id: `${sourceAsset.id}_editable_${Date.now().toString(36)}`,
      name,
    });
    const sourceIndex = assets.findIndex((asset) => asset.id === sourceAsset.id);
    assets.splice(sourceIndex < 0 ? assets.length : sourceIndex + 1, 0, copy);
    scheduleWorkspaceDraftSave();
    return copy;
  }

  function createAiInpaintResultId(prefix = "ai_inpaint") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function installAiInpaintResultPair({
    assets,
    sourceAsset,
    compositeDataUrl,
    rawFullDataUrl
  }) {
    if (
      !Array.isArray(assets)
      || !sourceAsset
      || !compositeDataUrl
      || !rawFullDataUrl
    ) {
      throw new Error("AI 补图候选数据不完整");
    }
    const existingGroupId = sourceAsset.aiInpaintResultGroupId;
    const groupId = existingGroupId || createAiInpaintResultId("ai_inpaint_group");
    const pair = createAiInpaintResultPair({
      compositeAsset: sourceAsset,
      compositeDataUrl,
      rawFullDataUrl,
      groupId,
      rawFullId: createAiInpaintResultId(`${sourceAsset.id}_raw_full`)
    });
    if (existingGroupId) {
      for (let index = assets.length - 1; index >= 0; index -= 1) {
        const candidate = assets[index];
        if (candidate !== sourceAsset && candidate.aiInpaintResultGroupId === existingGroupId) {
          assets.splice(index, 1);
        }
      }
    }
    Object.assign(sourceAsset, pair.composite);
    const sourceIndex = assets.indexOf(sourceAsset);
    assets.splice(
      sourceIndex < 0 ? assets.length : sourceIndex + 1,
      0,
      pair.rawFull
    );
    normalizeSliceAssetNames(assets);
    return {
      composite: sourceAsset,
      rawFull: pair.rawFull
    };
  }

  function confirmProcessedSliceReset(asset) {
    return window.confirm(getProcessedSliceResetMessage(asset));
  }

  async function appendDetectedSliceAssets(activeImage, detectedAssets, batchId, signal) {
    const assets = Array.isArray(detectedAssets) ? detectedAssets : [];
    if (assets.length === 0) {
      return 0;
    }
    const startIndex = activeImage.sliceManifest?.assets?.length || 0;
    ensureImageSliceState(activeImage);
    const usedNames = new Set(activeImage.sliceManifest.assets.map((asset) => asset.name));
    const preparedAssets = [];
    recordSliceHistory({
      actionType: "ai-bbox-batch",
      batchId,
      addedCount: assets.length
    });
    for (const [offset, detected] of assets.entries()) {
      const index = startIndex + offset + 1;
      const name = detected?.name ? `：${detected.name}` : "";
      getBackgroundDecomposition().setLoadingDescription(`正在添加普通切图 ${offset + 1} / ${assets.length}${name}`);
      await new Promise((resolve) => requestAnimationFrame(() => resolve()));
      const prepared = await prepareDetectedSliceAsset(activeImage, {
        ...detected,
        name: reserveSliceAssetName(detected?.name, usedNames)
      }, index, batchId, signal);
      preparedAssets.push(prepared);
      activeImage.sliceManifest.assets.push(prepared);
      setActiveSliceId(prepared.id);
      const card = resultGrid.querySelector(".result-card.slice-mode");
      const layer = card?.querySelector(".slice-layer");
      const image = card?.querySelector(".result-canvas img");
      if (card && layer && image) renderSliceOverlay(card, layer, image);
    }
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    setActiveSliceId(preparedAssets.at(-1)?.id || getActiveSliceId());
    refreshSliceVisibility();
    renderCutModules(getCurrentManifest());
    scheduleWorkspaceDraftSave();
    return preparedAssets.length;
  }

  async function addSliceAsset(placement) {
    const activeImage = getActiveResultImage();
    if (!activeImage) {
      return;
    }
    ensureImageSliceState(activeImage);
    const previewImage = resultGrid.querySelector(".result-card.slice-mode .result-canvas img");
    const sourceDataUrl = getRepairPreviewActive() && previewImage?.src
      ? previewImage.src
      : activeImage.dataUrl;
    const index = activeImage.sliceManifest.assets.length + 1;
    const id = `slice_${getActiveResultIndex() + 1}_${Date.now().toString(36)}_${index}`;
    const name = reserveSliceAssetName(
      "",
      new Set(activeImage.sliceManifest.assets.map((asset) => asset.name))
    );
    const normalizedPlacement = normalizeSlicePlacement(placement, getCurrentManifest()?.screen);
    const dataUrl = await cropImageRegion(sourceDataUrl, normalizedPlacement);
    const repair = await createSliceRepairPatch(sourceDataUrl, normalizedPlacement);
    recordSliceHistory();
    const asset = {
      id,
      name,
      type: "manual_slice",
      placement: normalizedPlacement,
      radius: 0,
      transparent: false,
      aiTransparent: false,
      aiCompleted: false,
      aiRedrawn: false,
      selected: true,
      originalDataUrl: dataUrl,
      dataUrl,
      transparentDataUrl: null,
      aiTransparentDataUrl: null,
      svgData: null,
      ...repair
    };
    activeImage.sliceManifest.assets.push(asset);
    setActiveSliceId(id);
    if (getRepairPreviewActive()) {
      const repairedPreview = await createRepairedPreviewImage(activeImage);
      const previewImage = resultGrid.querySelector(".result-card.slice-mode .result-canvas img");
      if (previewImage) previewImage.src = repairedPreview;
    }
    const card = resultGrid.querySelector(".result-card.slice-mode");
    const layer = card?.querySelector(".slice-layer");
    const image = card?.querySelector(".result-canvas img");
    if (card && layer && image) renderSliceOverlay(card, layer, image);
    renderCutModules(getCurrentManifest());
    scheduleWorkspaceDraftSave();
  }

  async function updateSliceAssetCrop(id) {
    const activeImage = getActiveResultImage();
    const asset = getActiveSliceAsset(id);
    if (!activeImage || !asset || asset.aiProcessing) {
      return;
    }
    if (asset.isAiProcessedVariant || isLockedAiCompleteAsset(asset)) {
      return;
    }
    const version = (sliceCropVersions.get(id) || 0) + 1;
    sliceCropVersions.set(id, version);
    const placement = { ...asset.placement };
    const dataUrl = await cropImageRegion(activeImage.dataUrl, placement);
    const repair = await createSliceRepairPatch(activeImage.dataUrl, placement);
    if (
      sliceCropVersions.get(id) !== version
      || getActiveSliceAsset(id) !== asset
      || ["x", "y", "width", "height"].some((field) => asset.placement[field] !== placement[field])
    ) {
      return;
    }
    preserveAiProcessedSliceVariant(activeImage, asset);
    asset.dataUrl = dataUrl;
    Object.assign(asset, repair);
    asset.originalDataUrl = asset.dataUrl;
    asset.transparentDataUrl = null;
    asset.aiTransparentDataUrl = null;
    asset.aiTransparentPlacement = null;
    asset.aiCompletedDataUrl = null;
    asset.aiCompletedPlacement = null;
    asset.aiRedrawnPlacement = null;
    asset.lastAiOperation = null;
    asset.transparent = false;
    asset.aiTransparent = false;
    asset.aiCompleted = false;
    asset.aiRedrawn = false;
    asset.svgData = null;
    asset.auditFailed = false;
    asset.auditFailureReason = "";
    delete asset.transparencyRestoreState;
    delete asset.transparencyRestoreDataUrl;
    delete asset.svgRestoreState;
    delete asset.processedResetConfirmed;
    asset.radii = getSliceRadii(asset, getCurrentManifest()?.screen);
    asset.radius = Math.max(...Object.values(asset.radii));
    scheduleWorkspaceDraftSave();
  }

  function preserveAiProcessedSliceVariant(activeImage, asset) {
    if (asset.isAiProcessedVariant) return;
    let suffix = "";
    let processedDataUrl = asset.dataUrl;
    let processedPlacement = null;
    const operation = asset.lastAiOperation
      || (asset.aiRedrawn && asset.svgData ? "redrawSvg" : "")
      || (asset.aiTransparent && asset.aiTransparentDataUrl ? "transparent" : "");
    if (operation === "transparent" && asset.aiTransparentDataUrl) {
      suffix = "ai_transparent";
      processedDataUrl = asset.aiTransparentDataUrl;
      processedPlacement = asset.aiTransparentPlacement;
    } else if (operation === "redrawSvg" && asset.svgData) {
      suffix = "ai_redraw_svg";
      processedPlacement = asset.aiRedrawnPlacement;
    }
    if (!suffix) return;
    const placement = normalizeSlicePlacement(processedPlacement || asset.placement, getCurrentManifest()?.screen);
    const repeatedSuffix = new RegExp(`(?:_${suffix})+$`);
    const baseName = String(asset.name || "slice").replace(repeatedSuffix, "");
    const processedName = reserveSliceAssetName(
      `${baseName}_${suffix}`,
      new Set(activeImage.sliceManifest.assets.map((entry) => entry.name))
    );
    const processedAsset = {
      ...asset,
      id: `${asset.id}_processed_${Date.now().toString(36)}`,
      name: processedName,
      placement: { ...placement },
      selected: false,
      aiCompleteSourceAssetId: null,
      isAiProcessedVariant: true,
      processedResetConfirmed: false,
      aiProcessing: false,
      aiProcessingLabel: "",
      originalDataUrl: processedDataUrl,
      dataUrl: processedDataUrl
    };
    delete processedAsset.transparencyRestoreState;
    delete processedAsset.transparencyRestoreDataUrl;
    delete processedAsset.svgRestoreState;
    const sourceIndex = activeImage.sliceManifest.assets.findIndex((entry) => entry.id === asset.id);
    activeImage.sliceManifest.assets.splice(Math.max(0, sourceIndex), 0, processedAsset);
  }

  async function makeSliceTransparent(id) {
    const asset = getActiveSliceAsset(id);
    if (!asset) {
      return;
    }
    setBusy(true, `正在本地透明化切图：${asset.name}`);
    try {
      const restoreState = createSliceTransparencyRestoreState(asset);
      const sourceDataUrl = restoreState.dataUrl;
      const transparentDataUrl = await removeEdgeBackground(sourceDataUrl);
      recordSliceHistory();
      applySliceTransparencyResult(asset, {
        dataUrl: transparentDataUrl,
        ai: false
      });
      setActiveSliceId(id);
      refreshSliceVisibility();
      renderCutModules(getCurrentManifest());
      scheduleWorkspaceDraftSave();
    } catch (error) {
      setStatus(`透明化失败：${error.message || String(error)}`, "error");
    } finally {
      releaseBusyIfIdle();
    }
  }

  function restoreSliceTransparency(asset) {
    const restoreDataUrl = getSliceTransparencyRestoreDataUrl(asset);
    if (!restoreDataUrl) {
      return;
    }
    recordSliceHistory();
    restoreSliceTransparencyState(asset);
    setActiveSliceId(asset.id);
    refreshSliceVisibility();
    renderCutModules(getCurrentManifest());
    scheduleWorkspaceDraftSave();
  }

  async function makeAllSlicesTransparent() {
    const activeImage = getActiveResultImage();
    ensureImageSliceState(activeImage);
    const assets = activeImage?.sliceManifest?.assets || [];
    const pendingAssets = assets.filter((asset) => !asset.transparent);
    if (pendingAssets.length === 0) {
      renderCutModules(getCurrentManifest());
      return;
    }

    setBusy(true, `正在批量本地透明化 ${pendingAssets.length} 个切图…`);
    transparentAllButton.disabled = true;
    let changed = false;
    try {
      const processedAssets = [];
      for (const asset of pendingAssets) {
        const restoreState = createSliceTransparencyRestoreState(asset);
        const sourceDataUrl = restoreState.dataUrl;
        processedAssets.push({
          asset,
          restoreState,
          sourceDataUrl,
          transparentDataUrl: await removeEdgeBackground(sourceDataUrl)
        });
      }
      recordSliceHistory();
      processedAssets.forEach(({ asset, transparentDataUrl }) => {
        applySliceTransparencyResult(asset, {
          dataUrl: transparentDataUrl,
          ai: false
        });
      });
      changed = true;
      setActiveSliceId(pendingAssets[pendingAssets.length - 1].id);
      refreshSliceVisibility();
      renderCutModules(getCurrentManifest());
    } catch (error) {
      renderCutModules(getCurrentManifest());
      setStatus(`批量透明化失败：${error.message || String(error)}`, "error");
    } finally {
      if (changed) scheduleWorkspaceDraftSave();
      releaseBusyIfIdle();
    }
  }

  async function makeSliceAiTransparent(id) {
    const asset = getActiveSliceAsset(id);
    if (!asset || asset.aiProcessing) {
      return;
    }
    setBusy(true, `正在请求 AI 生成透明 PNG：${asset.name}`, true);
    setSliceAiProcessing(asset, "正在请求 AI 生成透明 PNG · 0s", true);
    const progressId = createAiProgressId("transparent");
    const controller = beginSliceAiRequest(asset, progressId);
    const stopProgress = startAiProgressPolling(progressId, (progress) => updateSliceAiProgress(asset, progress, "正在请求 AI 生成透明 PNG"));
    try {
      const restoreState = createSliceTransparencyRestoreState(asset);
      const sourceDataUrl = restoreState.dataUrl;
      const response = await fetchBackend("/api/assets/ai-redraw", {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataUrl: sourceDataUrl,
          name: asset.name,
          width: asset.placement.width,
          height: asset.placement.height,
          prompt: buildAiTransparentPrompt(asset),
          progressId,
          quality: "high"
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || `AI transparent request failed: ${response.status}`);
      }
      const image = result.images && result.images[0];
      if (!image?.dataUrl) {
        throw new Error("AI 透明没有返回图片");
      }
      const transparentDataUrl = result.requiresLocalTransparency
        ? await removeEdgeBackground(image.dataUrl)
        : image.dataUrl;
      recordSliceHistory();
      applySliceTransparencyResult(asset, {
        dataUrl: transparentDataUrl,
        ai: true
      });
      setActiveSliceId(id);
      refreshSliceVisibility();
      renderCutModules(getCurrentManifest());
      scheduleWorkspaceDraftSave();
      setStatus(`已生成 AI 透明 PNG：${asset.name}。原切图仍保留。`, "success");
    } catch (error) {
      if (error?.name !== "AbortError") {
        setStatus(`AI 透明 PNG 失败：${error.message || String(error)}`, "error");
      }
    } finally {
      stopProgress();
      finishSliceAiRequest(asset, controller);
      if (getAiCompletePreview()?.sliceId === id) setAiCompletePreview(null);
      setSliceAiProcessing(asset, "", false);
      releaseBusyIfIdle();
    }
  }

  async function makeSliceAiComplete(id, regions) {
    const asset = getActiveSliceAsset(id);
    if (!asset || asset.aiProcessing || !regions?.length) return;
    setSliceAiProcessing(asset, "正在请求 AI 补齐背景 · 0s", true);
    const progressId = createAiProgressId("complete");
    const controller = beginSliceAiRequest(asset, progressId);
    const stopProgress = startAiProgressPolling(progressId, (progress) => updateSliceAiProgress(asset, progress, "正在请求 AI 补齐背景"));
    try {
      const sourceDataUrl = asset.dataUrl;
      const maskDataUrl = createAiCompleteRegionsMaskDataUrl(asset.placement, regions);
      const blendMaskDataUrl = await createInnerFeatherMaskDataUrl(
        maskDataUrl,
        Math.round(clampNumber(Math.min(asset.placement.width, asset.placement.height) * 0.008, 3, 12, 6))
      );
      const image = await requestAiInpaint({
        fetchBackend,
        signal: controller.signal,
        sourceDataUrl,
        maskDataUrl,
        name: asset.name,
        width: asset.placement.width,
        height: asset.placement.height,
        prompt: buildAiCompletePrompt(asset, regions),
        completeRegions: regions.map((region) => ({
          x: Math.round(region.x - asset.placement.x),
          y: Math.round(region.y - asset.placement.y),
          width: Math.round(region.width),
          height: Math.round(region.height)
        })),
        progressId
      });
      setSliceAiProcessing(asset, "正在本地合成补齐结果", true);
      const completedDataUrl = await compositeAiInpaintResult(
        sourceDataUrl,
        image.dataUrl,
        blendMaskDataUrl
      );
      recordSliceHistory();
      asset.aiCompletedDataUrl = completedDataUrl;
      asset.dataUrl = completedDataUrl;
      asset.aiCompleted = true;
      asset.aiCompletedPlacement = { ...asset.placement };
      asset.lastAiOperation = "complete";
      delete asset.transparencyRestoreState;
      delete asset.transparencyRestoreDataUrl;
      delete asset.svgRestoreState;
      delete asset.aiCompleteSourceAssetId;
      asset.transparent = false;
      asset.aiTransparent = false;
      asset.aiRedrawn = false;
      asset.svgData = null;
      installAiInpaintResultPair({
        assets: getActiveResultImage().sliceManifest.assets,
        sourceAsset: asset,
        compositeDataUrl: completedDataUrl,
        rawFullDataUrl: image.dataUrl
      });
      setActiveSliceId(id);
      if (getAiCompletePreview()?.sliceId === id) setAiCompletePreview(null);
      refreshSliceVisibility();
      renderCutModules(getCurrentManifest());
      scheduleWorkspaceDraftSave();
      hideStatus();
    } catch (error) {
      if (getAiCompletePreview()?.sliceId === id) {
        setAiCompletePreview({ ...getAiCompletePreview(), processing: false });
        refreshSliceVisibility();
      }
      if (error?.name !== "AbortError") {
        setStatus(`AI 补齐失败：${error.message || String(error)}`, "error");
      }
    } finally {
      stopProgress();
      finishSliceAiRequest(asset, controller);
      setSliceAiProcessing(asset, "", false);
    }
  }

  async function createInnerFeatherMaskDataUrl(maskDataUrl, radius) {
    const mask = await loadImageElement(maskDataUrl);
    const width = Math.max(1, mask.naturalWidth || mask.width);
    const height = Math.max(1, mask.naturalHeight || mask.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("无法创建 AI 补齐羽化蒙版");
    context.drawImage(mask, 0, 0, width, height);
    const imageData = context.getImageData(0, 0, width, height);
    const distances = new Uint16Array(width * height);
    const maxDistance = 65535;
    for (let index = 0; index < distances.length; index += 1) {
      distances[index] = imageData.data[index * 4] > 0 ? maxDistance : 0;
    }
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const index = y * width + x;
        if (distances[index] === 0) continue;
        if (x > 0) distances[index] = Math.min(distances[index], distances[index - 1] + 1);
        if (y > 0) distances[index] = Math.min(distances[index], distances[index - width] + 1);
      }
    }
    for (let y = height - 1; y >= 0; y -= 1) {
      for (let x = width - 1; x >= 0; x -= 1) {
        const index = y * width + x;
        if (distances[index] === 0) continue;
        if (x + 1 < width) distances[index] = Math.min(distances[index], distances[index + 1] + 1);
        if (y + 1 < height) distances[index] = Math.min(distances[index], distances[index + width] + 1);
      }
    }
    const featherRadius = Math.max(1, Math.round(radius));
    for (let index = 0; index < distances.length; index += 1) {
      const alpha = distances[index] === 0 ? 0 : Math.min(1, distances[index] / featherRadius);
      const smoothAlpha = alpha * alpha * (3 - 2 * alpha);
      const value = Math.round(smoothAlpha * 255);
      imageData.data[index * 4] = value;
      imageData.data[index * 4 + 1] = value;
      imageData.data[index * 4 + 2] = value;
      imageData.data[index * 4 + 3] = 255;
    }
    context.putImageData(imageData, 0, 0);
    return canvas.toDataURL("image/png");
  }

  async function compositeAiInpaintResult(sourceDataUrl, completedDataUrl, maskDataUrl) {
    const [source, completed, mask] = await Promise.all([
      loadImageElement(sourceDataUrl),
      loadImageElement(completedDataUrl),
      loadImageElement(maskDataUrl)
    ]);
    const width = Math.max(1, source.naturalWidth || source.width);
    const height = Math.max(1, source.naturalHeight || source.height);
    const sourceCanvas = document.createElement("canvas");
    const completedCanvas = document.createElement("canvas");
    const maskCanvas = document.createElement("canvas");
    sourceCanvas.width = completedCanvas.width = maskCanvas.width = width;
    sourceCanvas.height = completedCanvas.height = maskCanvas.height = height;
    const sourceContext = sourceCanvas.getContext("2d");
    const completedContext = completedCanvas.getContext("2d");
    const maskContext = maskCanvas.getContext("2d");
    if (!sourceContext || !completedContext || !maskContext) throw new Error("无法创建 AI 补齐合成画布");
    sourceContext.drawImage(source, 0, 0, width, height);
    completedContext.drawImage(completed, 0, 0, width, height);
    maskContext.drawImage(mask, 0, 0, width, height);
    const sourcePixels = sourceContext.getImageData(0, 0, width, height);
    const completedPixels = completedContext.getImageData(0, 0, width, height).data;
    const maskPixels = maskContext.getImageData(0, 0, width, height).data;
    for (let index = 0; index < sourcePixels.data.length; index += 4) {
      const selectionAlpha = maskPixels[index] / 255;
      if (selectionAlpha === 0) continue;
      for (let channel = 0; channel < 4; channel += 1) {
        sourcePixels.data[index + channel] = Math.round(
          sourcePixels.data[index + channel] * (1 - selectionAlpha)
            + completedPixels[index + channel] * selectionAlpha
        );
      }
    }
    sourceContext.putImageData(sourcePixels, 0, 0);
    return sourceCanvas.toDataURL("image/png");
  }

  async function convertSliceToSvg(id) {
    const asset = getActiveSliceAsset(id);
    if (!asset) {
      return;
    }
    setBusy(true, `正在本地转换 SVG：${asset.name}`);
    try {
      const svgData = await rasterAssetToEditableSvg(asset.dataUrl, asset.placement.width, asset.placement.height);
      recordSliceHistory();
      applySliceSvgResult(asset, { svgData, ai: false });
      setActiveSliceId(id);
      refreshSliceVisibility();
      renderCutModules(getCurrentManifest());
      scheduleWorkspaceDraftSave();
    } catch (error) {
      setStatus(`SVG 转换失败：${error.message || String(error)}`, "error");
    } finally {
      setBusy(false);
    }
  }

  function restoreSliceSvg(asset) {
    if (!asset) {
      return;
    }
    recordSliceHistory();
    restoreSliceSvgState(asset);
    setActiveSliceId(asset.id);
    refreshSliceVisibility();
    renderCutModules(getCurrentManifest());
    scheduleWorkspaceDraftSave();
  }

  async function redrawSliceToSvg(id) {
    const asset = getActiveSliceAsset(id);
    if (!asset || asset.aiProcessing) {
      return;
    }
    setBusy(true, `正在请求 AI 重绘 SVG：${asset.name}`, true);
    setSliceAiProcessing(asset, "正在请求 AI 重绘 SVG · 0s", true);
    const progressId = createAiProgressId("redraw_svg");
    const controller = beginSliceAiRequest(asset, progressId);
    const stopProgress = startAiProgressPolling(progressId, (progress) => updateSliceAiProgress(asset, progress, "正在请求 AI 重绘 SVG"));
    try {
      const response = await fetchBackend("/api/assets/redraw-svg", {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataUrl: asset.dataUrl,
          name: asset.name,
          width: asset.placement.width,
          height: asset.placement.height,
          prompt: buildAiRedrawPrompt(asset),
          progressId
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(formatAiRedrawError(response.status, result.error));
      }
      if (!result.svg) {
        throw new Error("AI 重绘没有返回 SVG");
      }
      setSliceAiProcessing(asset, "正在校验 SVG 结果", true);
      const svgData = normalizeVectorSvg(result.svg, asset.placement.width, asset.placement.height);
      recordSliceHistory();
      applySliceSvgResult(asset, { svgData, ai: true });
      setActiveSliceId(id);
      refreshSliceVisibility();
      renderCutModules(getCurrentManifest());
      scheduleWorkspaceDraftSave();
      setStatus(`已生成 AI 重绘 SVG：${asset.name}。`, "success");
    } catch (error) {
      if (error?.name !== "AbortError") {
        setStatus(`AI 重绘 SVG 失败：${error.message || String(error)}`, "error");
      }
    } finally {
      stopProgress();
      finishSliceAiRequest(asset, controller);
      setSliceAiProcessing(asset, "", false);
      releaseBusyIfIdle();
    }
  }

  function createAiCompleteRegionsMaskDataUrl(placement, regions) {
    const width = Math.max(1, Math.round(placement.width));
    const height = Math.max(1, Math.round(placement.height));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("无法创建 AI 补齐蒙版");
    context.fillStyle = "#000";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#fff";
    regions.forEach((region) => {
      const x = Math.max(0, Math.round(region.x - placement.x));
      const y = Math.max(0, Math.round(region.y - placement.y));
      const regionWidth = Math.min(width - x, Math.round(region.width));
      const regionHeight = Math.min(height - y, Math.round(region.height));
      if (regionWidth <= 0 || regionHeight <= 0) return;
      context.fillRect(x, y, regionWidth, regionHeight);
    });
    return canvas.toDataURL("image/png");
  }

  return {
    addSliceAsset,
    appendDetectedSliceAssets,
    compositeAiInpaintResult,
    confirmProcessedSliceReset,
    convertSliceToSvg,
    createAiCompleteRegionsMaskDataUrl,
    createAiInpaintResultId,
    createInnerFeatherMaskDataUrl,
    getOrCreateAiCompleteEditableCopy,
    installAiInpaintResultPair,
    makeAllSlicesTransparent,
    makeSliceAiComplete,
    makeSliceAiTransparent,
    makeSliceTransparent,
    prepareDetectedSliceAsset,
    preserveAiProcessedSliceVariant,
    redrawSliceToSvg,
    restoreSliceSvg,
    restoreSliceTransparency,
    updateSliceAssetCrop
  };
}
