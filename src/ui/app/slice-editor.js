export function createSliceEditor({
  getActiveSliceAsset,
  getActiveResultImage,
  getCurrentManifest,
  setActiveSliceId,
  recordSliceHistory,
  refreshSliceVisibility,
  renderCutModules,
  scheduleWorkspaceDraftSave,
  installAiInpaintResultPair,
  requestAiInpaint,
  fetchBackend,
  setStatus,
  hideStatus,
  setBusy,
  releaseBusyIfIdle,
  startAiProgressPolling,
  createAiProgressId,
  compositeAiInpaintResult,
  loadImageElement,
  getSliceRadiusCssValue,
  clampNumber,
  doc = document
}) {
  const preview = doc.getElementById("sliceImagePreview");
  const previewClose = doc.getElementById("sliceImagePreviewClose");
  const stage = doc.getElementById("sliceImageEditorStage");
  const baseCanvas = doc.getElementById("sliceImageEditorBase");
  const maskCanvas = doc.getElementById("sliceImageEditorMask");
  const sizeInput = doc.getElementById("sliceImageEditorSize");
  const sizeValue = doc.getElementById("sliceImageEditorSizeValue");
  const completeButton = doc.getElementById("sliceImageEditorComplete");
  const cancelAiButton = doc.getElementById("sliceImageEditorCancelAi");
  const saveButton = doc.getElementById("sliceImageEditorSave");
  const unsavedDialog = doc.getElementById("sliceImageEditorUnsaved");
  const unsavedCancelClose = doc.getElementById("sliceImageEditorCancelClose");
  const unsavedDiscard = doc.getElementById("sliceImageEditorDiscard");
  const unsavedConfirmSave = doc.getElementById("sliceImageEditorConfirmSave");
  const toolButtons = [...doc.querySelectorAll("[data-slice-editor-tool]")];
  const baseContext = baseCanvas.getContext("2d");
  const maskContext = maskCanvas.getContext("2d");

  let state = null;

  async function open(id) {
    const asset = getActiveSliceAsset(id);
    if (!asset || asset.aiProcessing) return;
    try {
      const image = await loadImageElement(asset.dataUrl);
      const width = Math.max(1, image.naturalWidth || Math.round(asset.placement.width));
      const height = Math.max(1, image.naturalHeight || Math.round(asset.placement.height));
      baseCanvas.width = width;
      baseCanvas.height = height;
      maskCanvas.width = width;
      maskCanvas.height = height;
      baseContext.clearRect(0, 0, width, height);
      baseContext.drawImage(image, 0, 0, width, height);
      maskContext.clearRect(0, 0, width, height);
      stage.style.setProperty("--slice-editor-aspect", String(width / height));
      stage.style.borderRadius = getSliceRadiusCssValue(asset, getCurrentManifest()?.screen);
      stage.style.overflow = "hidden";
      const initialBrushSize = Math.round(clampNumber(Math.min(width, height) * 0.04, 2, 24, 8));
      state = {
        assetId: id,
        tool: "brush",
        brushSize: initialBrushSize,
        dirty: false,
        drawing: false,
        pointerId: null,
        lastPoint: null,
        processing: false,
        hasMask: false,
        progressLabel: "",
        controller: null,
        progressId: null,
        pendingAiInpaintRawFullDataUrl: null
      };
      sizeInput.value = String(initialBrushSize);
      unsavedDialog.hidden = true;
      updateUi();
      preview.classList.add("open");
      preview.setAttribute("aria-hidden", "false");
    } catch (error) {
      setStatus(`无法打开切图编辑器：${error.message || String(error)}`, "error");
    }
  }

  function finishClose() {
    stage.classList.remove("ai-processing");
    preview.classList.remove("open");
    preview.setAttribute("aria-hidden", "true");
    unsavedDialog.hidden = true;
    baseContext.clearRect(0, 0, baseCanvas.width, baseCanvas.height);
    maskContext.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
    state = null;
  }

  function requestClose() {
    if (!state || state.processing) return;
    if (state.dirty) {
      unsavedDialog.hidden = false;
      return;
    }
    finishClose();
  }

  function hideUnsavedDialog() {
    unsavedDialog.hidden = true;
  }

  async function save() {
    const asset = getActiveSliceAsset(state?.assetId);
    if (!asset || !state?.dirty || state.processing) return false;
    const activeImage = getActiveResultImage();
    const originalDataUrl = asset.originalDataUrl || asset.dataUrl;
    const savedDataUrl = baseCanvas.toDataURL("image/png");
    recordSliceHistory();
    asset.dataUrl = savedDataUrl;
    asset.originalDataUrl = originalDataUrl;
    asset.transparentDataUrl = null;
    asset.aiTransparentDataUrl = null;
    asset.aiTransparentPlacement = null;
    asset.aiCompletedDataUrl = asset.dataUrl;
    asset.aiCompletedPlacement = { ...asset.placement };
    asset.aiRedrawnPlacement = null;
    asset.transparent = false;
    asset.aiTransparent = false;
    asset.aiCompleted = true;
    asset.aiRedrawn = false;
    asset.svgData = null;
    asset.lastAiOperation = "complete";
    asset.isAiProcessedVariant = false;
    asset.processedResetConfirmed = false;
    delete asset.transparencyRestoreState;
    delete asset.transparencyRestoreDataUrl;
    delete asset.svgRestoreState;
    delete asset.aiCompleteSourceAssetId;
    if (state.pendingAiInpaintRawFullDataUrl && activeImage?.sliceManifest?.assets) {
      installAiInpaintResultPair({
        assets: activeImage.sliceManifest.assets,
        sourceAsset: asset,
        compositeDataUrl: savedDataUrl,
        rawFullDataUrl: state.pendingAiInpaintRawFullDataUrl
      });
    }
    state.dirty = false;
    setActiveSliceId(asset.id);
    refreshSliceVisibility();
    renderCutModules(getCurrentManifest());
    scheduleWorkspaceDraftSave();
    updateUi();
    return true;
  }

  function setTool(tool) {
    if (!state || !["brush", "eraser"].includes(tool)) return;
    state.tool = tool;
    updateUi();
  }

  function setBrushSize(size) {
    if (!state) return;
    state.brushSize = Math.round(clampNumber(size, 1, 200, 24));
    sizeInput.value = String(state.brushSize);
    updateUi();
  }

  function updateUi() {
    if (!state) return;
    stage.classList.toggle("ai-processing", state.processing);
    toolButtons.forEach((button) => {
      button.classList.toggle("active", button.dataset.sliceEditorTool === state.tool);
      button.disabled = state.processing;
    });
    sizeInput.disabled = state.processing;
    sizeValue.value = `${state.brushSize}px`;
    completeButton.disabled = state.processing || !state.hasMask;
    completeButton.textContent = state.processing
      ? (state.progressLabel || "正在请求 AI 补齐背景 · 0s")
      : "AI补齐";
    cancelAiButton.hidden = !state.processing;
    saveButton.disabled = state.processing || !state.dirty;
    previewClose.disabled = state.processing;
  }

  function getPoint(event) {
    const rect = maskCanvas.getBoundingClientRect();
    const scaleX = baseCanvas.width / rect.width;
    const scaleY = baseCanvas.height / rect.height;
    return {
      x: clampNumber((event.clientX - rect.left) * scaleX, 0, baseCanvas.width, 0),
      y: clampNumber((event.clientY - rect.top) * scaleY, 0, baseCanvas.height, 0)
    };
  }

  function drawSegment(context, from, to, size) {
    context.lineCap = "round";
    context.lineJoin = "round";
    context.lineWidth = size;
    context.beginPath();
    if (from) {
      context.moveTo(from.x, from.y);
      context.lineTo(to.x, to.y);
      context.stroke();
      return;
    }
    context.arc(to.x, to.y, size / 2, 0, Math.PI * 2);
    context.fill();
  }

  function drawStroke(event) {
    if (!state || state.processing) return;
    const point = getPoint(event);
    const previousPoint = state.lastPoint;
    const size = state.brushSize;
    if (state.tool === "eraser") {
      [baseContext, maskContext].forEach((context) => {
        context.save();
        context.globalCompositeOperation = "destination-out";
        context.strokeStyle = "rgba(0, 0, 0, 1)";
        context.fillStyle = "rgba(0, 0, 0, 1)";
        drawSegment(context, previousPoint, point, size);
        context.restore();
      });
      state.dirty = true;
    } else {
      maskContext.save();
      maskContext.globalCompositeOperation = "source-over";
      maskContext.strokeStyle = "rgba(255, 64, 64, 1)";
      maskContext.fillStyle = "rgba(255, 64, 64, 1)";
      drawSegment(maskContext, previousPoint, point, size);
      maskContext.restore();
      state.hasMask = true;
    }
    state.lastPoint = point;
    updateUi();
  }

  function hasMask() {
    if (!state || !maskCanvas.width || !maskCanvas.height) return false;
    const pixels = maskContext.getImageData(0, 0, maskCanvas.width, maskCanvas.height).data;
    for (let index = 3; index < pixels.length; index += 4) {
      if (pixels[index] > 0) return true;
    }
    return false;
  }

  function createMaskDataUrl() {
    const width = maskCanvas.width;
    const height = maskCanvas.height;
    const source = maskContext.getImageData(0, 0, width, height);
    const canvas = doc.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("无法创建 AI 补齐蒙版");
    const output = context.createImageData(width, height);
    for (let index = 0; index < source.data.length; index += 4) {
      const value = source.data[index + 3];
      output.data[index] = value;
      output.data[index + 1] = value;
      output.data[index + 2] = value;
      output.data[index + 3] = 255;
    }
    context.putImageData(output, 0, 0);
    return canvas.toDataURL("image/png");
  }

  function buildCompletePrompt(asset) {
    return [
      `Reconstruct the painted region in the edited slice named "${asset?.name || "ui_asset"}".`,
      "Reference image 1 is the complete current edited image. Transparent pixels are intentional erased pixels and must be used as the actual source state.",
      "Reference image 2 is a black-and-white mask aligned pixel-for-pixel with image 1. Reconstruct only its white pixels; black pixels are context and must remain unchanged.",
      "Use the full first image to infer colors, texture, lighting, perspective, and missing content.",
      "Match the protected source pixels' white balance, color temperature, tint, exposure, gamma, contrast, saturation, black point, and white point exactly.",
      "Do not apply global relighting, HDR, auto-enhancement, cinematic grading, sharpening, or color styling.",
      "Return one full image at the same aspect ratio without cropping, resizing, adding text, or redesigning the asset."
    ].join("\n");
  }

  async function compositeMask(sourceDataUrl, completedDataUrl, maskDataUrl) {
    const width = baseCanvas.width;
    const height = baseCanvas.height;
    const compositeDataUrl = await compositeAiInpaintResult(sourceDataUrl, completedDataUrl, maskDataUrl);
    const composite = await loadImageElement(compositeDataUrl);
    baseContext.clearRect(0, 0, width, height);
    baseContext.drawImage(composite, 0, 0, width, height);
    maskContext.clearRect(0, 0, width, height);
    state.hasMask = false;
  }

  async function makeAiComplete() {
    const editorState = state;
    const asset = getActiveSliceAsset(editorState?.assetId);
    if (!editorState || !asset || editorState.processing) return;
    if (!editorState.hasMask || !hasMask()) {
      editorState.hasMask = false;
      updateUi();
      setStatus("请先用画笔涂抹需要 AI 补齐的区域。", "warning");
      return;
    }
    editorState.processing = true;
    editorState.progressLabel = "正在请求 AI 补齐背景 · 0s";
    editorState.progressId = createAiProgressId("editor_complete");
    editorState.controller = new AbortController();
    setBusy(true, `正在请求 AI 补齐背景：${asset.name}`);
    updateUi();
    const stopProgress = startAiProgressPolling(editorState.progressId, (progress) => {
      if (state !== editorState || !editorState.processing) return;
      const message = progress?.message && !/AI 处理完成/.test(progress.message)
        ? progress.message
        : "正在请求 AI 补齐背景";
      editorState.progressLabel = `${message} · ${progress.elapsedSeconds}s`;
      updateUi();
    });
    try {
      const sourceDataUrl = baseCanvas.toDataURL("image/png");
      const maskDataUrl = createMaskDataUrl();
      const image = await requestAiInpaint({
        fetchBackend,
        signal: editorState.controller.signal,
        sourceDataUrl,
        maskDataUrl,
        name: asset.name,
        width: baseCanvas.width,
        height: baseCanvas.height,
        prompt: buildCompletePrompt(asset),
        progressId: editorState.progressId
      });
      editorState.progressLabel = "正在本地合成补齐结果";
      updateUi();
      await compositeMask(sourceDataUrl, image.dataUrl, maskDataUrl);
      editorState.pendingAiInpaintRawFullDataUrl = image.dataUrl;
      editorState.dirty = true;
      hideStatus();
    } catch (error) {
      if (error?.name !== "AbortError") {
        setStatus(`AI 补齐失败：${error.message || String(error)}`, "error");
      }
    } finally {
      stopProgress();
      if (state === editorState) {
        editorState.processing = false;
        editorState.progressLabel = "";
        editorState.controller = null;
        editorState.progressId = null;
        updateUi();
      }
      releaseBusyIfIdle();
    }
  }

  function cancelAiComplete() {
    if (!state?.processing) return;
    if (state.progressId) {
      fetchBackend(`/api/progress/${encodeURIComponent(state.progressId)}/cancel`, { method: "POST" }).catch(() => {});
    }
    state.controller?.abort();
    state.processing = false;
    state.progressLabel = "";
    updateUi();
    hideStatus();
    releaseBusyIfIdle();
  }

  function handleEscapeKey(event) {
    if (event.key !== "Escape" || !preview.classList.contains("open")) return false;
    event.preventDefault();
    if (!unsavedDialog.hidden) {
      hideUnsavedDialog();
    } else {
      requestClose();
    }
    return true;
  }

  function isOpen() {
    return preview.classList.contains("open");
  }

  function isProcessing() {
    return Boolean(state?.processing);
  }

  previewClose.addEventListener("click", requestClose);
  completeButton.addEventListener("click", makeAiComplete);
  cancelAiButton.addEventListener("click", cancelAiComplete);
  saveButton.addEventListener("click", async () => {
    if (await save()) finishClose();
  });
  unsavedCancelClose.addEventListener("click", hideUnsavedDialog);
  unsavedDiscard.addEventListener("click", finishClose);
  unsavedConfirmSave.addEventListener("click", async () => {
    if (await save()) finishClose();
  });
  toolButtons.forEach((button) => {
    button.addEventListener("click", () => setTool(button.dataset.sliceEditorTool));
  });
  sizeInput.addEventListener("input", () => {
    setBrushSize(Number(sizeInput.value));
  });
  maskCanvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !state || state.processing) return;
    event.preventDefault();
    state.drawing = true;
    state.pointerId = event.pointerId;
    state.lastPoint = null;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drawStroke(event);
  });
  maskCanvas.addEventListener("pointermove", (event) => {
    if (!state?.drawing || state.pointerId !== event.pointerId) return;
    event.preventDefault();
    drawStroke(event);
  });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((eventName) => {
    maskCanvas.addEventListener(eventName, (event) => {
      if (!state?.drawing || (event.pointerId != null && state.pointerId !== event.pointerId)) return;
      state.drawing = false;
      state.pointerId = null;
      state.lastPoint = null;
      state.hasMask = hasMask();
      updateUi();
    });
  });

  return {
    cancelAiComplete,
    handleEscapeKey,
    isOpen,
    isProcessing,
    open,
    requestClose,
    save
  };
}
