export function createBackgroundDecomposition({
  doc = document,
  getActiveResultImage,
  getCurrentManifest,
  canStartPlanning,
  hasConfiguredVisionAccess,
  createAiProgressId,
  startAiProgressPolling,
  appendDetectedSliceAssets,
  scheduleWorkspaceDraftSave,
  fetchBackend,
  setStatus,
  updateImageToCodeButtonState,
  syncGlobalLoadingState,
  ensureImageSliceState,
  recordSliceHistory,
  refreshSliceVisibility,
  renderCutModules,
  cropImageRegion,
  createAiCompleteRegionsMaskDataUrl,
  createInnerFeatherMaskDataUrl,
  requestAiInpaint,
  compositeAiInpaintResult,
  createAiInpaintResultPair,
  createAiInpaintResultId,
  addSelectedSliceId,
  setActiveSliceId
}) {
  const decomposeBackgroundButton = doc.getElementById("decomposeBackground");
  const backgroundDecompositionLoadingDialog = doc.getElementById("backgroundDecompositionLoadingDialog");
  const backgroundDecompositionLoadingDescription = doc.getElementById("backgroundDecompositionLoadingDescription");
  const backgroundDecompositionElapsed = doc.getElementById("backgroundDecompositionElapsed");
  const backgroundDecompositionLoadingCancel = doc.getElementById("backgroundDecompositionLoadingCancel");
  const backgroundDecompositionDialog = doc.getElementById("backgroundDecompositionDialog");
  const backgroundDecompositionClose = doc.getElementById("backgroundDecompositionClose");
  const backgroundDecompositionRegenerate = doc.getElementById("backgroundDecompositionRegenerate");
  const backgroundDecompositionZoomControls = doc.getElementById("backgroundDecompositionZoomControls");
  const backgroundDecompositionViewport = doc.getElementById("backgroundDecompositionViewport");
  const backgroundDecompositionSizer = doc.getElementById("backgroundDecompositionSizer");
  const backgroundDecompositionStage = doc.getElementById("backgroundDecompositionStage");
  const backgroundDecompositionImage = doc.getElementById("backgroundDecompositionImage");
  const backgroundDecompositionLayer = doc.getElementById("backgroundDecompositionLayer");
  const backgroundDecompositionList = doc.getElementById("backgroundDecompositionList");
  const backgroundDecompositionSummary = doc.getElementById("backgroundDecompositionSummary");
  const backgroundDecompositionCancel = doc.getElementById("backgroundDecompositionCancel");
  const backgroundDecompositionGenerate = doc.getElementById("backgroundDecompositionGenerate");

  let backgroundDecompositionRequest = null;
  let backgroundDecompositionReview = null;
  let backgroundDecompositionTimer = null;
  let backgroundDecompositionStartedAt = 0;
  let backgroundDecompositionDrag = null;
  let backgroundDecompositionCanvasViewport = null;
  const backgroundDecompositionUndoStack = [];
  const backgroundDecompositionRedoStack = [];

  function updateBackgroundDecompositionElapsed() {
    const seconds = Math.max(0, Math.floor((Date.now() - backgroundDecompositionStartedAt) / 1000));
    backgroundDecompositionElapsed.textContent = `已用时 ${seconds} 秒`;
  }

  function setBackgroundDecompositionPlanningRunning(running) {
    backgroundDecompositionLoadingDialog.classList.toggle("open", running);
    backgroundDecompositionLoadingDialog.setAttribute("aria-hidden", String(!running));
    backgroundDecompositionLoadingCancel.disabled = false;
    backgroundDecompositionLoadingCancel.textContent = "取消";
    if (running) {
      backgroundDecompositionStartedAt = Date.now();
      backgroundDecompositionLoadingDescription.textContent = "正在识别普通切图、完整背景和界面覆盖层…";
      updateBackgroundDecompositionElapsed();
      clearInterval(backgroundDecompositionTimer);
      backgroundDecompositionTimer = setInterval(updateBackgroundDecompositionElapsed, 1000);
    } else {
      clearInterval(backgroundDecompositionTimer);
      backgroundDecompositionTimer = null;
    }
    updateImageToCodeButtonState();
    syncGlobalLoadingState();
  }

  function cancelBackgroundDecompositionPlanning() {
    if (!backgroundDecompositionRequest) return;
    backgroundDecompositionLoadingCancel.disabled = true;
    backgroundDecompositionLoadingCancel.textContent = "正在取消...";
    fetchBackend(
      `/api/progress/${encodeURIComponent(backgroundDecompositionRequest.progressId)}/cancel`,
      { method: "POST" }
    ).catch(() => {});
    backgroundDecompositionRequest.controller.abort();
  }

  async function runBackgroundDecompositionPlanning(forceRecognition = false) {
    const activeImage = getActiveResultImage();
    const currentManifest = getCurrentManifest();
    if (
      !currentManifest
      || !activeImage?.dataUrl
      || !canStartPlanning()
      || backgroundDecompositionRequest
    ) return;
    const cachedReview = getCachedBackgroundDecomposition(
      activeImage.backgroundDecompositionCache,
      activeImage
    );
    if (!forceRecognition && cachedReview) {
      backgroundDecompositionReview = cachedReview;
      if (cachedReview.backgrounds.length === 0) {
        setStatus("已复用上次 AI拆图结果：没有发现需要还原的完整背景。", "info");
        return;
      }
      openBackgroundDecompositionReview(activeImage.dataUrl);
      return;
    }
    if (!hasConfiguredVisionAccess()) {
      setStatus("请在设置中配置图片理解模型", "warning");
      return;
    }
    const progressId = createAiProgressId("decompose_background");
    const controller = new AbortController();
    backgroundDecompositionRequest = { controller, progressId, mode: "planning" };
    setBackgroundDecompositionPlanningRunning(true);
    const stopProgress = startAiProgressPolling(progressId, (progress) => {
      updateBackgroundDecompositionElapsed();
      if (progress.status === "running" && progress.message) {
        backgroundDecompositionLoadingDescription.textContent = progress.message;
      }
    });
    try {
      const response = await fetchBackend("/api/design/plan-background-decomposition", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          imageDataUrl: activeImage.dataUrl,
          width: currentManifest.screen.width,
          height: currentManifest.screen.height,
          sourceImageName: currentManifest.screen.name || activeImage.id || "source-ui.png",
          progressId
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 404) {
          throw new Error("本地服务版本过旧，请关闭并重新运行“一键部署环境”");
        }
        throw new Error(result.error || `AI拆图分析失败：${response.status}`);
      }
      const detectedAssets = Array.isArray(result.assets) ? result.assets : [];
      const backgrounds = Array.isArray(result.backgrounds) ? result.backgrounds : [];
      const addedCount = await appendDetectedSliceAssets(
        activeImage,
        detectedAssets,
        progressId,
        controller.signal
      );
      backgroundDecompositionReview = createBackgroundDecompositionReview(
        { backgrounds },
        getCurrentManifest().screen
      );
      backgroundDecompositionReview.imageId = activeImage.id;
      persistBackgroundDecompositionReview();
      if (backgrounds.length === 0) {
        if (addedCount > 0) {
          setStatus(`已添加 ${addedCount} 个普通切图；没有发现需要还原的完整背景。`, "success");
        } else {
          setStatus("没有识别到普通切图或需要还原的完整背景。", "warning");
        }
        return;
      }
      openBackgroundDecompositionReview(activeImage.dataUrl);
    } catch (error) {
      if (error?.name !== "AbortError") {
        setStatus(error.message || String(error), "error");
      }
    } finally {
      stopProgress();
      if (backgroundDecompositionRequest?.controller === controller) {
        backgroundDecompositionRequest = null;
      }
      setBackgroundDecompositionPlanningRunning(false);
    }
  }

  function openBackgroundDecompositionReview(imageDataUrl) {
    backgroundDecompositionUndoStack.length = 0;
    backgroundDecompositionRedoStack.length = 0;
    backgroundDecompositionImage.src = imageDataUrl;
    backgroundDecompositionDialog.classList.add("open");
    backgroundDecompositionDialog.setAttribute("aria-hidden", "false");
    renderBackgroundDecompositionReview();
    initializeBackgroundDecompositionViewport();
  }

  function closeBackgroundDecompositionReview() {
    if (backgroundDecompositionRequest?.mode === "generation") return;
    backgroundDecompositionDialog.classList.remove("open");
    backgroundDecompositionDialog.setAttribute("aria-hidden", "true");
    backgroundDecompositionDrag = null;
  }

  function persistBackgroundDecompositionReview() {
    const activeImage = getActiveResultImage();
    if (!activeImage || !backgroundDecompositionReview || activeImage.id !== backgroundDecompositionReview.imageId) {
      return;
    }
    const cache = createBackgroundDecompositionCache(backgroundDecompositionReview, activeImage);
    if (!cache) return;
    activeImage.backgroundDecompositionCache = cache;
    scheduleWorkspaceDraftSave();
  }

  function cloneBackgroundDecompositionReview(review) {
    return review ? JSON.parse(JSON.stringify(review)) : null;
  }

  function recordBackgroundDecompositionHistory(review = backgroundDecompositionReview) {
    const snapshot = cloneBackgroundDecompositionReview(review);
    if (!snapshot) return;
    backgroundDecompositionUndoStack.push(snapshot);
    if (backgroundDecompositionUndoStack.length > 100) backgroundDecompositionUndoStack.shift();
    backgroundDecompositionRedoStack.length = 0;
  }

  function restoreBackgroundDecompositionHistory(review) {
    if (!review) return;
    backgroundDecompositionReview = cloneBackgroundDecompositionReview(review);
    persistBackgroundDecompositionReview();
    renderBackgroundDecompositionReview();
  }

  function undoBackgroundDecompositionChange() {
    const previous = backgroundDecompositionUndoStack.pop();
    if (!previous || !backgroundDecompositionReview) return;
    backgroundDecompositionRedoStack.push(cloneBackgroundDecompositionReview(backgroundDecompositionReview));
    restoreBackgroundDecompositionHistory(previous);
  }

  function redoBackgroundDecompositionChange() {
    const next = backgroundDecompositionRedoStack.pop();
    if (!next || !backgroundDecompositionReview) return;
    backgroundDecompositionUndoStack.push(cloneBackgroundDecompositionReview(backgroundDecompositionReview));
    restoreBackgroundDecompositionHistory(next);
  }

  function handleBackgroundDecompositionKeydown(event) {
    if (!backgroundDecompositionReview || backgroundDecompositionRequest?.mode === "generation") return;
    const isEditingText = Boolean(event.target.closest("input, textarea, select, [contenteditable='true']"));
    const modifierPressed = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    if (modifierPressed && !event.altKey && key === "z" && !isEditingText) {
      event.preventDefault();
      if (event.shiftKey) redoBackgroundDecompositionChange();
      else undoBackgroundDecompositionChange();
      return;
    }
    if (isEditingText) return;
    const background = backgroundDecompositionReview.backgrounds.find(
      (entry) => entry.id === backgroundDecompositionReview.activeBackgroundId
    );
    const overlay = background?.overlays.find(
      (entry) => entry.id === backgroundDecompositionReview.activeOverlayId && entry.remove
    );
    if (!background || !overlay) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
      event.preventDefault();
      const step = event.shiftKey ? 10 : 1;
      const deltaX = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
      const deltaY = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
      const updated = moveDecompositionOverlay(
        backgroundDecompositionReview,
        background.id,
        overlay.id,
        { bbox: overlay.bbox, dx: deltaX, dy: deltaY }
      );
      const nextOverlay = updated.backgrounds.find((entry) => entry.id === background.id)
        ?.overlays.find((entry) => entry.id === overlay.id);
      if (
        !nextOverlay
        || nextOverlay.bbox.x === overlay.bbox.x && nextOverlay.bbox.y === overlay.bbox.y
      ) return;
      if (!event.repeat) recordBackgroundDecompositionHistory();
      backgroundDecompositionReview = updated;
      persistBackgroundDecompositionReview();
      renderBackgroundDecompositionReview();
      return;
    }
    if (event.key !== "Delete" && event.key !== "Backspace") return;
    event.preventDefault();
    recordBackgroundDecompositionHistory();
    backgroundDecompositionReview = toggleDecompositionOverlay(
      backgroundDecompositionReview,
      background.id,
      overlay.id
    );
    persistBackgroundDecompositionReview();
    renderBackgroundDecompositionReview();
  }

  function initializeBackgroundDecompositionViewport() {
    if (!backgroundDecompositionCanvasViewport) {
      backgroundDecompositionViewport.tabIndex = 0;
      backgroundDecompositionCanvasViewport = createCanvasViewportController({
        viewport: backgroundDecompositionViewport,
        controls: backgroundDecompositionZoomControls,
        fitPadding: 22,
        getSourceSize: () => backgroundDecompositionReview?.screen || { width: 0, height: 0 },
        render: ({ contentWidth, contentHeight, left, top }) => {
          backgroundDecompositionSizer.style.width = `${Math.max(contentWidth, backgroundDecompositionViewport.clientWidth)}px`;
          backgroundDecompositionSizer.style.height = `${Math.max(contentHeight, backgroundDecompositionViewport.clientHeight)}px`;
          backgroundDecompositionStage.style.width = `${Math.max(1, contentWidth)}px`;
          backgroundDecompositionStage.style.height = `${Math.max(1, contentHeight)}px`;
          backgroundDecompositionStage.style.left = `${left}px`;
          backgroundDecompositionStage.style.top = `${top}px`;
        }
      });
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (backgroundDecompositionDialog.classList.contains("open")) {
          backgroundDecompositionCanvasViewport?.fit();
        }
      });
    });
  }

  function cancelBackgroundDecompositionGeneration() {
    if (backgroundDecompositionRequest?.mode !== "generation") {
      closeBackgroundDecompositionReview();
      return;
    }
    backgroundDecompositionCancel.disabled = true;
    backgroundDecompositionCancel.textContent = "正在取消...";
    fetchBackend(
      `/api/progress/${encodeURIComponent(backgroundDecompositionRequest.progressId)}/cancel`,
      { method: "POST" }
    ).catch(() => {});
    backgroundDecompositionRequest.controller.abort();
  }

  function toDecompositionPercent(value, total) {
    return `${(Number(value) / Math.max(1, Number(total))) * 100}%`;
  }

  const decompositionCornerByHandle = {
    nw: "topLeft",
    ne: "topRight",
    se: "bottomRight",
    sw: "bottomLeft"
  };

  function getDecompositionLabelAlignmentClass(bbox, screenWidth) {
    return Number(bbox?.x) + Number(bbox?.width) / 2 > Number(screenWidth) / 2
      ? " align-right"
      : "";
  }

  function renderBackgroundDecompositionStage() {
    if (!backgroundDecompositionReview) {
      backgroundDecompositionLayer.innerHTML = "";
      return;
    }
    const { width, height } = backgroundDecompositionReview.screen;
    const background = backgroundDecompositionReview.backgrounds.find(
      (entry) => entry.id === backgroundDecompositionReview.activeBackgroundId
    );
    if (!background) {
      backgroundDecompositionLayer.innerHTML = "";
      return;
    }
    const boxStyle = (bbox) => [
      `left:${toDecompositionPercent(bbox.x, width)}`,
      `top:${toDecompositionPercent(bbox.y, height)}`,
      `width:${toDecompositionPercent(bbox.width, width)}`,
      `height:${toDecompositionPercent(bbox.height, height)}`
    ].join(";");
    const resizeHandles = ["nw", "n", "ne", "e", "se", "s", "sw", "w"]
      .map((handle) => `<span class="background-decomposition-handle" data-handle="${handle}"></span>`)
      .join("");
    const radii = background.radii || {
      topLeft: background.radius,
      topRight: background.radius,
      bottomRight: background.radius,
      bottomLeft: background.radius
    };
    const radiusValues = ["topLeft", "topRight", "bottomRight", "bottomLeft"]
      .map((corner) => Math.max(0, Number(radii[corner]) || 0));
    const radiusXValues = radiusValues.map((radius) => radius * 100 / Math.max(1, background.bbox.width));
    const radiusYValues = radiusValues.map((radius) => radius * 100 / Math.max(1, background.bbox.height));
    const radiusStyle = [
      `border-radius:${radiusXValues.join("% ")}% / ${radiusYValues.join("% ")}%`,
      `--decomposition-radius-nw-x:clamp(8px, ${radiusXValues[0]}%, calc(50% - 2px))`,
      `--decomposition-radius-nw-y:clamp(8px, ${radiusYValues[0]}%, calc(50% - 2px))`,
      `--decomposition-radius-ne-x:clamp(8px, ${radiusXValues[1]}%, calc(50% - 2px))`,
      `--decomposition-radius-ne-y:clamp(8px, ${radiusYValues[1]}%, calc(50% - 2px))`,
      `--decomposition-radius-se-x:clamp(8px, ${radiusXValues[2]}%, calc(50% - 2px))`,
      `--decomposition-radius-se-y:clamp(8px, ${radiusYValues[2]}%, calc(50% - 2px))`,
      `--decomposition-radius-sw-x:clamp(8px, ${radiusXValues[3]}%, calc(50% - 2px))`,
      `--decomposition-radius-sw-y:clamp(8px, ${radiusYValues[3]}%, calc(50% - 2px))`
    ].join(";");
    const radiusHandles = ["nw", "ne", "se", "sw"]
      .map((handle) => `<span class="background-decomposition-radius-handle" data-decomposition-radius-handle="${handle}"></span>`)
      .join("");
    backgroundDecompositionLayer.innerHTML = `
      <div class="background-decomposition-background${background.enabled ? "" : " disabled"}" data-decomposition-background="${escapeHtml(background.id)}" style="${boxStyle(background.bbox)};${radiusStyle}">
        <span class="background-decomposition-background-label${getDecompositionLabelAlignmentClass(background.bbox, width)}" title="${escapeHtml(background.name)}">${escapeHtml(background.name)}</span>
        ${backgroundDecompositionReview.activeOverlayId ? "" : `${resizeHandles}${radiusHandles}`}
      </div>
      ${background.overlays.filter((overlay) => overlay.remove).map((overlay) => `
        <div class="background-decomposition-overlay remove${overlay.id === backgroundDecompositionReview.activeOverlayId ? " active" : ""}" data-decomposition-overlay="${escapeHtml(overlay.id)}" title="${escapeHtml(overlay.name)}" style="${boxStyle(overlay.bbox)}">
          <span class="background-decomposition-overlay-label${getDecompositionLabelAlignmentClass(overlay.bbox, width)}" title="${escapeHtml(overlay.name)}">${escapeHtml(overlay.name)}</span>
          ${overlay.id === backgroundDecompositionReview.activeOverlayId ? resizeHandles : ""}
        </div>
      `).join("")}
    `;
  }

  function renderBackgroundDecompositionReview() {
    if (!backgroundDecompositionReview) return;
    const jobs = buildBackgroundRepairJobs(backgroundDecompositionReview);
    const navigation = getBackgroundDecompositionNavigation(backgroundDecompositionReview);
    const regionCount = jobs.reduce((sum, job) => sum + job.regions.length, 0);
    if (navigation.activeBackgroundId !== backgroundDecompositionReview.activeBackgroundId) {
      backgroundDecompositionReview = {
        ...backgroundDecompositionReview,
        activeBackgroundId: navigation.activeBackgroundId,
        activeOverlayId: null
      };
    }
    const decompositionFieldLabels = {
      x: "X",
      y: "Y",
      width: "宽",
      height: "高"
    };
    const decompositionCornerLabels = {
      topLeft: "左上",
      topRight: "右上",
      bottomRight: "右下",
      bottomLeft: "左下"
    };
    backgroundDecompositionList.innerHTML = `
      <div class="background-decomposition-task-navigation">
        <strong>完整背景 ${navigation.activeIndex + 1} / ${navigation.total}</strong>
        <div>
          <button type="button" data-decomposition-previous${navigation.previousBackgroundId ? "" : " disabled"}>上一个</button>
          <button type="button" data-decomposition-next${navigation.nextBackgroundId ? "" : " disabled"}>下一个</button>
        </div>
      </div>
      ${backgroundDecompositionReview.backgrounds.map((background, index) => {
        const isActive = background.id === navigation.activeBackgroundId;
        const removalCount = background.overlays.filter((overlay) => overlay.remove).length;
        return `
          <section class="background-decomposition-candidate${isActive ? " active" : ""}${background.enabled ? "" : " disabled"}"
            data-decomposition-candidate="${escapeHtml(background.id)}">
            <div class="background-decomposition-candidate-head">
              <input type="checkbox" data-decomposition-enabled="${escapeHtml(background.id)}"${background.enabled ? " checked" : ""} />
              <button type="button" data-decomposition-active="${escapeHtml(background.id)}">
                <span class="background-decomposition-candidate-index">${index + 1}</span>
                <span class="background-decomposition-candidate-name">${escapeHtml(background.name)}</span>
                <span class="background-decomposition-candidate-count">移除 ${removalCount} 个区域</span>
              </button>
            </div>
            ${isActive ? `
              <div class="background-decomposition-candidate-details">
                <div class="background-decomposition-fields">
                  ${["x", "y", "width", "height"].map((field) => `
                    <label>${decompositionFieldLabels[field]}<input type="number" data-decomposition-field="${field}" data-background-id="${escapeHtml(background.id)}" value="${background.bbox[field]}" /></label>
                  `).join("")}
                  ${["topLeft", "topRight", "bottomRight", "bottomLeft"].map((corner) => `
                    <label>${decompositionCornerLabels[corner]}<input type="number" min="0" max="${Math.floor(Math.min(background.bbox.width, background.bbox.height) / 2)}" data-decomposition-corner-radius="${corner}" data-background-id="${escapeHtml(background.id)}" value="${background.radii?.[corner] ?? background.radius}" /></label>
                  `).join("")}
                </div>
                ${background.bakedVisuals.length ? `<p class="background-decomposition-baked">保留：${escapeHtml(background.bakedVisuals.join("、"))}</p>` : ""}
                <div class="background-decomposition-overlays">
                  ${background.overlays.map((overlay) => `
                    <div class="background-decomposition-overlay-row${overlay.id === backgroundDecompositionReview.activeOverlayId ? " active" : ""}"
                      data-decomposition-overlay-row="${escapeHtml(overlay.id)}" data-background-id="${escapeHtml(background.id)}">
                      <input type="checkbox" data-decomposition-toggle-overlay="${escapeHtml(overlay.id)}" data-background-id="${escapeHtml(background.id)}"${overlay.remove ? " checked" : ""} />
                      <button type="button" data-decomposition-active-overlay="${escapeHtml(overlay.id)}" data-background-id="${escapeHtml(background.id)}" title="${escapeHtml(overlay.name)}">${escapeHtml(overlay.name)}</button>
                      <span>${overlay.kind === "code-overlay" ? "代码层" : "位图层"}</span>
                    </div>
                  `).join("") || '<div class="background-decomposition-empty">这个背景没有可移除的覆盖层</div>'}
                </div>
              </div>
            ` : ""}
          </section>
        `;
      }).join("")}
    `;
    backgroundDecompositionSummary.textContent = jobs.length === 0
      ? "没有可生成的完整背景"
      : `将生成 ${jobs.length} 个完整背景，共移除 ${regionCount} 个区域`;
    backgroundDecompositionGenerate.textContent = jobs.length === 1
      ? "生成完整背景"
      : jobs.length > 1
        ? `生成 ${jobs.length} 个完整背景`
        : "生成完整背景";
    backgroundDecompositionGenerate.disabled = jobs.length === 0;
    const activateBackground = (backgroundId) => {
      if (!backgroundId || backgroundId === backgroundDecompositionReview.activeBackgroundId) return;
      backgroundDecompositionReview = {
        ...backgroundDecompositionReview,
        activeBackgroundId: backgroundId,
        activeOverlayId: null
      };
      persistBackgroundDecompositionReview();
      renderBackgroundDecompositionReview();
    };
    backgroundDecompositionList.querySelectorAll("[data-decomposition-active]").forEach((button) => {
      button.addEventListener("click", () => activateBackground(button.dataset.decompositionActive));
    });
    backgroundDecompositionList.querySelector("[data-decomposition-previous]")?.addEventListener(
      "click",
      () => activateBackground(navigation.previousBackgroundId)
    );
    backgroundDecompositionList.querySelector("[data-decomposition-next]")?.addEventListener(
      "click",
      () => activateBackground(navigation.nextBackgroundId)
    );
    backgroundDecompositionList.querySelectorAll("[data-decomposition-enabled]").forEach((checkbox) => {
      checkbox.addEventListener("change", () => {
        recordBackgroundDecompositionHistory();
        backgroundDecompositionReview = toggleDecompositionBackground(
          backgroundDecompositionReview,
          checkbox.dataset.decompositionEnabled
        );
        persistBackgroundDecompositionReview();
        renderBackgroundDecompositionReview();
      });
    });
    backgroundDecompositionList.querySelectorAll("[data-decomposition-field]").forEach((input) => {
      input.addEventListener("change", () => {
        const background = backgroundDecompositionReview.backgrounds.find(
          (entry) => entry.id === input.dataset.backgroundId
        );
        if (!background) return;
        recordBackgroundDecompositionHistory();
        backgroundDecompositionReview = updateDecompositionBackground(
          backgroundDecompositionReview,
          background.id,
          { ...background.bbox, [input.dataset.decompositionField]: Number(input.value) }
        );
        persistBackgroundDecompositionReview();
        renderBackgroundDecompositionReview();
      });
    });
    backgroundDecompositionList.querySelectorAll("[data-decomposition-corner-radius]").forEach((input) => {
      input.addEventListener("change", () => {
        recordBackgroundDecompositionHistory();
        backgroundDecompositionReview = updateDecompositionBackgroundCornerRadius(
          backgroundDecompositionReview,
          input.dataset.backgroundId,
          input.dataset.decompositionCornerRadius,
          Number(input.value)
        );
        persistBackgroundDecompositionReview();
        renderBackgroundDecompositionReview();
      });
    });
    backgroundDecompositionList.querySelectorAll("[data-decomposition-toggle-overlay]").forEach((checkbox) => {
      checkbox.addEventListener("click", (event) => event.stopPropagation());
      checkbox.addEventListener("change", () => {
        recordBackgroundDecompositionHistory();
        backgroundDecompositionReview = toggleDecompositionOverlay(
          backgroundDecompositionReview,
          checkbox.dataset.backgroundId,
          checkbox.dataset.decompositionToggleOverlay
        );
        persistBackgroundDecompositionReview();
        renderBackgroundDecompositionReview();
      });
    });
    backgroundDecompositionList.querySelectorAll("[data-decomposition-overlay-row]").forEach((row) => {
      row.addEventListener("click", (event) => {
        if (event.target.closest("input")) return;
        const background = backgroundDecompositionReview.backgrounds.find(
          (entry) => entry.id === row.dataset.backgroundId
        );
        const overlay = background?.overlays.find(
          (entry) => entry.id === row.dataset.decompositionOverlayRow
        );
        if (!background || !overlay) return;
        recordBackgroundDecompositionHistory();
        const updated = toggleDecompositionOverlay(
          backgroundDecompositionReview,
          background.id,
          overlay.id
        );
        const nextOverlay = updated.backgrounds.find((entry) => entry.id === background.id)
          ?.overlays.find((entry) => entry.id === overlay.id);
        backgroundDecompositionReview = nextOverlay?.remove
          ? { ...updated, activeBackgroundId: background.id, activeOverlayId: overlay.id }
          : updated;
        persistBackgroundDecompositionReview();
        renderBackgroundDecompositionReview();
      });
    });
    renderBackgroundDecompositionStage();
  }

  function beginBackgroundDecompositionDrag(event) {
    if (!backgroundDecompositionReview || event.button !== 0) return;
    const overlay = event.target.closest("[data-decomposition-overlay]");
    if (overlay) {
      const background = backgroundDecompositionReview.backgrounds.find(
        (entry) => entry.id === backgroundDecompositionReview.activeBackgroundId
      );
      const overlayState = background?.overlays.find(
        (entry) => entry.id === overlay.dataset.decompositionOverlay
      );
      if (!overlayState?.remove) return;
      event.preventDefault();
      backgroundDecompositionReview = {
        ...backgroundDecompositionReview,
        activeOverlayId: overlayState.id
      };
      renderBackgroundDecompositionReview();
      backgroundDecompositionDrag = {
        pointerId: event.pointerId,
        targetType: "overlay",
        backgroundId: background.id,
        overlayId: overlayState.id,
        handle: event.target.dataset.handle || "move",
        startX: event.clientX,
        startY: event.clientY,
        bbox: { ...overlayState.bbox },
        review: cloneBackgroundDecompositionReview(backgroundDecompositionReview)
      };
      backgroundDecompositionLayer.setPointerCapture(event.pointerId);
      return;
    }
    const backgroundElement = event.target.closest("[data-decomposition-background]");
    if (!backgroundElement) return;
    const background = backgroundDecompositionReview.backgrounds.find(
      (entry) => entry.id === backgroundElement.dataset.decompositionBackground
    );
    if (!background) return;
    const radiusHandle = event.target.closest("[data-decomposition-radius-handle]");
    const corner = radiusHandle?.dataset.decompositionRadiusHandle || null;
    const cornerKey = decompositionCornerByHandle[corner] || null;
    event.preventDefault();
    backgroundDecompositionReview = {
      ...backgroundDecompositionReview,
      activeBackgroundId: background.id,
      activeOverlayId: null
    };
    backgroundDecompositionDrag = {
      pointerId: event.pointerId,
      targetType: "background",
      backgroundId: background.id,
      handle: radiusHandle ? "radius" : (event.target.dataset.handle || "move"),
      corner,
      cornerKey,
      startX: event.clientX,
      startY: event.clientY,
      bbox: { ...background.bbox },
      startRadius: cornerKey ? background.radii[cornerKey] : background.radius,
      startRadii: { ...background.radii },
      review: cloneBackgroundDecompositionReview(backgroundDecompositionReview)
    };
    backgroundDecompositionLayer.setPointerCapture(event.pointerId);
  }

  function moveBackgroundDecompositionDrag(event) {
    const drag = backgroundDecompositionDrag;
    if (!drag || drag.pointerId !== event.pointerId || !backgroundDecompositionReview) return;
    const rect = backgroundDecompositionLayer.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dx = Math.round((event.clientX - drag.startX) * backgroundDecompositionReview.screen.width / rect.width);
    const dy = Math.round((event.clientY - drag.startY) * backgroundDecompositionReview.screen.height / rect.height);
    if (drag.targetType === "overlay" && drag.handle === "move") {
      backgroundDecompositionReview = moveDecompositionOverlay(
        backgroundDecompositionReview,
        drag.backgroundId,
        drag.overlayId,
        {
          bbox: drag.bbox,
          dx,
          dy
        }
      );
    } else if (drag.targetType === "overlay") {
      backgroundDecompositionReview = resizeDecompositionOverlay(
        backgroundDecompositionReview,
        drag.backgroundId,
        drag.overlayId,
        {
          handle: drag.handle,
          bbox: drag.bbox,
          dx,
          dy
        }
      );
    } else if (drag.handle === "radius") {
      const nextRadius = calculateDraggedSliceRadius(
        {
          corner: drag.corner,
          startX: 0,
          startY: 0,
          startRadius: drag.startRadius
        },
        { x: dx, y: dy },
        Math.floor(Math.min(drag.bbox.width, drag.bbox.height) / 2)
      );
      backgroundDecompositionReview = updateDecompositionBackgroundCornerRadius(
        backgroundDecompositionReview,
        drag.backgroundId,
        drag.cornerKey,
        nextRadius
      );
    } else if (drag.handle === "move") {
      backgroundDecompositionReview = moveDecompositionBackground(
        backgroundDecompositionReview,
        drag.backgroundId,
        {
          bbox: drag.bbox,
          dx,
          dy
        }
      );
    } else {
      backgroundDecompositionReview = resizeDecompositionBackground(
        backgroundDecompositionReview,
        drag.backgroundId,
        {
          handle: drag.handle,
          bbox: drag.bbox,
          dx,
          dy
        }
      );
    }
    renderBackgroundDecompositionStage();
  }

  function endBackgroundDecompositionDrag(event) {
    if (!backgroundDecompositionDrag || backgroundDecompositionDrag.pointerId !== event.pointerId) return;
    moveBackgroundDecompositionDrag(event);
    const drag = backgroundDecompositionDrag;
    backgroundDecompositionDrag = null;
    if (backgroundDecompositionLayer.hasPointerCapture(event.pointerId)) {
      backgroundDecompositionLayer.releasePointerCapture(event.pointerId);
    }
    const currentBackground = backgroundDecompositionReview?.backgrounds.find(
      (entry) => entry.id === drag.backgroundId
    );
    const currentBox = drag.targetType === "overlay"
      ? currentBackground?.overlays.find((entry) => entry.id === drag.overlayId)?.bbox
      : currentBackground?.bbox;
    const changed = drag.handle === "radius"
      ? currentBackground?.radii?.[drag.cornerKey] !== drag.startRadius
      : (
      currentBox
      && ["x", "y", "width", "height"].some((field) => currentBox[field] !== drag.bbox[field])
      );
    if (changed) {
      recordBackgroundDecompositionHistory(drag.review);
    }
    persistBackgroundDecompositionReview();
    renderBackgroundDecompositionReview();
  }

  async function generateBackgroundDecompositionAssets() {
    const review = backgroundDecompositionReview;
    const activeImage = getActiveResultImage();
    const jobs = review ? buildBackgroundRepairJobs(review) : [];
    if (!review || !activeImage || activeImage.id !== review.imageId || jobs.length === 0) {
      setStatus("拆图计划已失效，请重新执行 AI拆图。", "warning");
      return;
    }
    ensureImageSliceState(activeImage);
    backgroundDecompositionDialog.classList.add("generating");
    backgroundDecompositionGenerate.disabled = true;
    backgroundDecompositionGenerate.textContent = "正在生成...";
    backgroundDecompositionCancel.disabled = false;
    backgroundDecompositionCancel.textContent = "取消生成";
    let completedCount = 0;
    let historyRecorded = false;
    try {
      for (const [index, job] of jobs.entries()) {
        const progressId = createAiProgressId("restore_background");
        const controller = new AbortController();
        backgroundDecompositionRequest = { controller, progressId, mode: "generation" };
        updateImageToCodeButtonState();
        backgroundDecompositionSummary.textContent = `正在生成完整背景 ${index + 1} / ${jobs.length}：${job.name}`;
        const stopProgress = startAiProgressPolling(progressId, (progress) => {
          if (progress.status === "running" && progress.message) {
            backgroundDecompositionSummary.textContent = `${progress.message} · ${index + 1} / ${jobs.length}`;
          }
        });
        try {
          const originalDataUrl = await cropImageRegion(activeImage.dataUrl, job.bbox);
          const maskDataUrl = createAiCompleteRegionsMaskDataUrl(
            { x: 0, y: 0, width: job.bbox.width, height: job.bbox.height },
            job.regions
          );
          const blendMaskDataUrl = await createInnerFeatherMaskDataUrl(
            maskDataUrl,
            Math.round(clampNumber(Math.min(job.bbox.width, job.bbox.height) * 0.008, 3, 12, 6))
          );
          const image = await requestAiInpaint({
            fetchBackend,
            signal: controller.signal,
            sourceDataUrl: originalDataUrl,
            maskDataUrl,
            name: `${job.name || "background"}-source.png`,
            width: job.bbox.width,
            height: job.bbox.height,
            prompt: buildBackgroundRestorePrompt(job),
            completeRegions: job.regions,
            progressId
          });
          const completedDataUrl = await compositeAiInpaintResult(
            originalDataUrl,
            image.dataUrl,
            blendMaskDataUrl
          );
          if (!historyRecorded) {
            recordSliceHistory();
            historyRecorded = true;
          }
          const assetId = `background_decomposition_${Date.now().toString(36)}_${index}`;
          const backgroundName = reserveSliceAssetName(
            job.name,
            new Set(activeImage.sliceManifest.assets.map((asset) => asset.name))
          );
          const pair = createAiInpaintResultPair({
            compositeAsset: {
            id: assetId,
            name: backgroundName,
            kind: "complex-decoration",
            type: "manual_slice",
            source: "ai-background-decomposition",
            placement: { ...job.bbox },
            radius: job.radius,
            radii: { ...job.radii },
            transparent: false,
            aiTransparent: false,
            aiCompleted: true,
            aiRedrawn: false,
            selected: true,
            originalDataUrl,
            dataUrl: completedDataUrl,
            aiCompletedDataUrl: completedDataUrl,
            aiCompletedPlacement: { ...job.bbox },
            lastAiOperation: "backgroundRestore",
            transparentDataUrl: null,
            aiTransparentDataUrl: null,
            svgData: null
            },
            compositeDataUrl: completedDataUrl,
            rawFullDataUrl: image.dataUrl,
            groupId: createAiInpaintResultId("background_group"),
            rawFullId: createAiInpaintResultId(`${assetId}_raw_full`)
          });
          activeImage.sliceManifest.assets.push(
            pair.composite,
            pair.rawFull
          );
          normalizeSliceAssetNames(activeImage.sliceManifest.assets);
          addSelectedSliceId(pair.composite.id);
          setActiveSliceId(pair.composite.id);
          completedCount += 1;
          refreshSliceVisibility();
          renderCutModules(getCurrentManifest());
          scheduleWorkspaceDraftSave();
        } finally {
          stopProgress();
          if (backgroundDecompositionRequest?.controller === controller) {
            backgroundDecompositionRequest = null;
          }
        }
      }
      backgroundDecompositionDialog.classList.remove("open");
      backgroundDecompositionDialog.setAttribute("aria-hidden", "true");
      setStatus(`已生成 ${completedCount} 个完整背景切图。`, "success");
    } catch (error) {
      if (error?.name !== "AbortError") {
        setStatus(`AI拆图失败：${error.message || String(error)}`, "error");
      } else if (completedCount > 0) {
        setStatus(`已取消，保留已完成的 ${completedCount} 个完整背景。`, "warning");
      }
    } finally {
      backgroundDecompositionRequest = null;
      backgroundDecompositionDialog.classList.remove("generating");
      backgroundDecompositionGenerate.textContent = "生成完整背景";
      backgroundDecompositionCancel.disabled = false;
      backgroundDecompositionCancel.textContent = "取消";
      updateImageToCodeButtonState();
      if (backgroundDecompositionReview) renderBackgroundDecompositionReview();
    }
  }

  function hasRunningBackgroundDecomposition() {
    return Boolean(backgroundDecompositionRequest);
  }

  function bind() {
    decomposeBackgroundButton.addEventListener("click", () => {
      runBackgroundDecompositionPlanning(false);
    });
    backgroundDecompositionLoadingCancel.addEventListener("click", cancelBackgroundDecompositionPlanning);
    backgroundDecompositionClose.addEventListener("click", closeBackgroundDecompositionReview);
    backgroundDecompositionRegenerate.addEventListener("click", () => {
      closeBackgroundDecompositionReview();
      runBackgroundDecompositionPlanning(true);
    });
    backgroundDecompositionCancel.addEventListener("click", cancelBackgroundDecompositionGeneration);
    backgroundDecompositionGenerate.addEventListener("click", generateBackgroundDecompositionAssets);
    backgroundDecompositionLayer.addEventListener("pointerdown", beginBackgroundDecompositionDrag);
    backgroundDecompositionLayer.addEventListener("pointermove", moveBackgroundDecompositionDrag);
    backgroundDecompositionLayer.addEventListener("pointerup", endBackgroundDecompositionDrag);
    backgroundDecompositionLayer.addEventListener("pointercancel", endBackgroundDecompositionDrag);
    backgroundDecompositionLayer.addEventListener("lostpointercapture", endBackgroundDecompositionDrag);
  }

  return {
    bind,
    handleKeydown: handleBackgroundDecompositionKeydown,
    hasRunningBackgroundDecomposition,
    isLoadingOpen: () => backgroundDecompositionLoadingDialog.classList.contains("open"),
    isOpen: () => backgroundDecompositionDialog.classList.contains("open"),
    runPlanning: runBackgroundDecompositionPlanning,
    setLoadingDescription: (text) => {
      backgroundDecompositionLoadingDescription.textContent = text;
    }
  };
}
