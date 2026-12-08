export function createResultView({
  getCurrentManifest,
  getActiveResultIndex,
  setActiveResultIndex,
  getActiveSliceId,
  setActiveSliceId,
  setSliceEdit,
  getRepairPreviewActive,
  setRepairPreviewActive,
  getRenderedResultImageId,
  setRenderedResultImageId,
  getPreviewCanvasViewport,
  setPreviewCanvasViewport,
  getSliceDraft,
  getAiCompletePreview,
  getSliceSettingsId,
  setSliceSettingsId,
  getSelectedSliceAssets,
  isSliceSelected,
  selectOnlySlice,
  selectSliceRange,
  toggleSliceSelection,
  openSliceSettingsDrawer,
  renderSliceSettingsDrawer,
  renderCutModules,
  ensureSliceState,
  ensureImageSliceState,
  scheduleWorkspaceDraftSave,
  bindSliceLayer,
  sidebar,
  previewZoomControls,
  resultGrid,
  resultCount,
  repairPreviewButton,
  cutGrid,
  sliceSettingsDrawer
}) {
  function getPlannedAssets(screen) {
    return [
      {
        id: "hero_illustration",
        name: "hero_illustration",
        type: "illustration",
        kind: "illustration",
        prompt: "Hero app illustration, transparent background",
        placement: scalePlacement({ x: 196, y: 122, width: 132, height: 132 }, screen),
        transparent: true,
        selected: true
      },
      {
        id: "tab_home_icon",
        name: "tab_home_icon",
        type: "icon",
        kind: "home",
        prompt: "Minimal home icon, rounded stroke, transparent background",
        placement: scalePlacement({ x: 44, y: 790, width: 26, height: 26 }, screen),
        transparent: true,
        selected: true
      },
      {
        id: "tab_workout_icon",
        name: "tab_workout_icon",
        type: "icon",
        kind: "bolt",
        prompt: "Minimal workout lightning icon, rounded stroke, transparent background",
        placement: scalePlacement({ x: 132, y: 790, width: 26, height: 26 }, screen),
        transparent: true,
        selected: true
      },
      {
        id: "tab_profile_icon",
        name: "tab_profile_icon",
        type: "icon",
        kind: "profile",
        prompt: "Minimal user profile icon, rounded stroke, transparent background",
        placement: scalePlacement({ x: 320, y: 790, width: 26, height: 26 }, screen),
        transparent: true,
        selected: true
      }
    ];
  }

  function renderResults(manifest, {
    resultIndex = 0,
    sliceId = null
  } = {}) {
    sidebar.classList.add("has-result");
    setActiveResultIndex(Math.max(0, Math.min(Number(resultIndex) || 0, manifest.resultImages.length - 1)));
    setActiveSliceId(sliceId);
    setSliceEdit(null);
    setRepairPreviewActive(false);
    repairPreviewButton.textContent = "预览补齐";
    ensureSliceState(manifest);
    renderActiveResult(manifest);
    scheduleWorkspaceDraftSave();
  }

  function renderLoadingResult(message) {
    sidebar.classList.remove("has-result");
    previewZoomControls.hidden = true;
    resultGrid.classList.remove("multi-result");
    resultGrid.innerHTML = `
          <div class="result-loading" role="status" aria-live="polite">
            <div class="loading-preview" aria-hidden="true"></div>
            <div class="loading-label">正在生成图片</div>
            <div class="loading-note">${message}</div>
          </div>
        `;
    resultCount.textContent = "生成中";
  }

  function updateMainAiProgress(progress) {
    const note = resultGrid.querySelector(".loading-note");
    const label = resultGrid.querySelector(".loading-label");
    if (!note || !label) return;
    label.textContent = progress.status === "running" ? "AI 正在生成图片" : progress.message;
    note.textContent = `${progress.message || "正在请求生图模型"} · ${progress.elapsedSeconds}s`;
    note.removeAttribute("title");
  }

  function renderErrorResult(message) {
    sidebar.classList.remove("has-result");
    previewZoomControls.hidden = true;
    resultGrid.classList.remove("multi-result");
    resultGrid.innerHTML = `
          <div class="result-error" role="alert">
            <strong>没有生成成功</strong>
            <span>${escapeHtml(message)}</span>
          </div>
        `;
    resultCount.textContent = "生成失败";
  }

  function createResultSwitcher(manifest) {
    const switcher = document.createElement("div");
    switcher.className = "result-switcher";
    switcher.setAttribute("role", "tablist");
    switcher.setAttribute("aria-label", "导入的图片列表");
    manifest.resultImages.forEach((entry, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `result-switcher-item${index === getActiveResultIndex() ? " active" : ""}`;
      button.setAttribute("role", "tab");
      button.setAttribute("aria-selected", String(index === getActiveResultIndex()));
      button.title = `切换到第 ${index + 1} 张`;
      const thumb = document.createElement("img");
      thumb.src = entry.dataUrl;
      thumb.alt = "";
      const badge = document.createElement("span");
      badge.textContent = String(index + 1);
      button.append(thumb, badge);
      button.addEventListener("click", () => switchActiveResult(index));
      switcher.appendChild(button);
    });
    return switcher;
  }

  function switchActiveResult(index) {
    const currentManifest = getCurrentManifest();
    if (!currentManifest || index === getActiveResultIndex()) return;
    if (index < 0 || index >= currentManifest.resultImages.length) return;
    renderResults(currentManifest, { resultIndex: index });
    renderCutModules(currentManifest);
  }

  function renderActiveResult(manifest) {
    getPreviewCanvasViewport()?.destroy();
    setPreviewCanvasViewport(null);
    previewZoomControls.hidden = true;
    const scrollState = getResultFrameScrollState();
    resultGrid.innerHTML = "";
    const hasMultipleResults = manifest.resultImages.length > 1;
    resultGrid.classList.toggle("multi-result", hasMultipleResults);
    if (hasMultipleResults) {
      resultGrid.appendChild(createResultSwitcher(manifest));
    }
    const activeImage = manifest.resultImages[getActiveResultIndex()] || manifest.resultImages[0];
    const imageWidth = Number(activeImage.width || manifest.screen?.width || 0);
    const imageHeight = Number(activeImage.height || manifest.screen?.height || 0);
    resultCount.textContent = imageWidth && imageHeight ? `${imageWidth}px × ${imageHeight}px` : "";
    const shouldRestoreScroll = scrollState && scrollState.resultId === activeImage.id;
    ensureImageSliceState(activeImage);
    manifest.previewImage = { dataUrl: activeImage.dataUrl };
    const card = document.createElement("div");
    card.className = "result-card slice-mode";
    card.innerHTML = `
          <div class="result-frame">
            <div class="result-sizer">
              <div class="result-canvas">
                <img src="${activeImage.dataUrl}" alt="当前生成结果" />
                <div class="slice-layer" aria-label="切图选择层"></div>
              </div>
            </div>
          </div>
          <button class="download" type="button" aria-label="下载单张">↓</button>
        `;
    card.querySelector(".download").addEventListener("click", () => {
      triggerImageDownload(activeImage.dataUrl, buildDownloadFilename(getActiveResultIndex()));
    });
    resultGrid.appendChild(card);
    setRenderedResultImageId(activeImage.id);
    const frame = card.querySelector(".result-frame");
    const sizer = card.querySelector(".result-sizer");
    const canvas = card.querySelector(".result-canvas");
    const image = card.querySelector("img");
    const layer = card.querySelector(".slice-layer");
    frame.tabIndex = 0;
    bindSliceLayer(card, layer, image);
    setPreviewCanvasViewport(createCanvasViewportController({
      viewport: frame,
      controls: previewZoomControls,
      getSourceSize: () => ({
        width: image.naturalWidth || imageWidth,
        height: image.naturalHeight || imageHeight
      }),
      fitPadding: 12,
      render: ({ contentWidth, contentHeight, left, top }) => {
        image.style.maxWidth = "none";
        image.style.maxHeight = "none";
        image.style.width = `${Math.max(1, Math.round(contentWidth))}px`;
        image.style.height = `${Math.max(1, Math.round(contentHeight))}px`;
        sizer.style.width = `${Math.max(contentWidth, frame.clientWidth)}px`;
        sizer.style.height = `${Math.max(contentHeight, frame.clientHeight)}px`;
        canvas.style.width = `${Math.max(1, contentWidth)}px`;
        canvas.style.height = `${Math.max(1, contentHeight)}px`;
        canvas.style.left = `${left}px`;
        canvas.style.top = `${top}px`;
        renderSliceOverlay(card, layer, image);
      }
    }));
    const finishPreviewLoad = () => {
      previewZoomControls.hidden = false;
      getPreviewCanvasViewport()?.fit();
      if (shouldRestoreScroll) {
        restoreResultFrameScroll(frame, scrollState);
      }
    };
    if (image.complete) {
      finishPreviewLoad();
    } else {
      image.addEventListener("load", finishPreviewLoad, { once: true });
    }
  }

  function getResultFrameScrollState() {
    const frame = resultGrid.querySelector(".result-frame");
    const renderedResultImageId = getRenderedResultImageId();
    if (!frame || !renderedResultImageId) {
      return null;
    }
    return {
      resultId: renderedResultImageId,
      left: frame.scrollLeft,
      top: frame.scrollTop
    };
  }

  function restoreResultFrameScroll(frame, scrollState) {
    if (!frame || !scrollState) {
      return;
    }
    const apply = () => {
      frame.scrollLeft = scrollState.left;
      frame.scrollTop = scrollState.top;
    };
    apply();
    requestAnimationFrame(() => {
      apply();
      requestAnimationFrame(apply);
    });
  }

  function positionCutActionMenu(menu) {
    if (!menu?.open) return;
    const trigger = menu.querySelector(".cut-action-trigger");
    const list = menu.querySelector(".cut-action-list");
    if (!trigger || !list) return;
    const triggerRect = trigger.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();
    const margin = 8;
    const listWidth = listRect.width || 96;
    const listHeight = listRect.height || 72;
    let left = triggerRect.right - listWidth;
    let top = triggerRect.bottom + 6;
    if (top + listHeight > window.innerHeight - margin) {
      top = triggerRect.top - listHeight - 6;
    }
    left = Math.max(margin, Math.min(left, window.innerWidth - listWidth - margin));
    top = Math.max(margin, Math.min(top, window.innerHeight - listHeight - margin));
    list.style.setProperty("--cut-action-list-left", `${Math.round(left)}px`);
    list.style.setProperty("--cut-action-list-top", `${Math.round(top)}px`);
  }

  function closeCutActionMenus() {
    cutGrid.querySelectorAll(".cut-action-menu[open]").forEach((menu) => {
      menu.open = false;
    });
    cutGrid.classList.remove("menu-open");
  }

  function formatSliceRadiiLabel(asset) {
    const radii = getSliceRadii(asset, getCurrentManifest()?.screen);
    const values = [radii.topLeft, radii.topRight, radii.bottomRight, radii.bottomLeft];
    if (values.every((value) => value === 0)) return "";
    return values.every((value) => value === values[0])
      ? ` · R${values[0]}`
      : ` · R${values.join("/")}`;
  }

  function getActiveResultImage() {
    const currentManifest = getCurrentManifest();
    if (!currentManifest?.resultImages?.length) {
      return null;
    }
    return currentManifest.resultImages[getActiveResultIndex()] || currentManifest.resultImages[0];
  }

  function renderSliceOverlay(card, layer, image) {
    const currentManifest = getCurrentManifest();
    if (!card || !layer || !image || !currentManifest?.screen) {
      return;
    }
    const activeImage = getActiveResultImage();
    ensureImageSliceState(activeImage);
    const imageRect = image.getBoundingClientRect();
    const scaleX = imageRect.width / currentManifest.screen.width;
    const scaleY = imageRect.height / currentManifest.screen.height;
    const assets = activeImage?.sliceManifest?.assets || [];

    const visibleAssets = getRepairPreviewActive() ? [] : assets.filter((asset) => !asset.hidden);
    const cutouts = visibleAssets.map((asset) => {
      const placement = asset.placement;
      return `
            <div class="slice-cutout" style="
              left:${placement.x * scaleX}px;
              top:${placement.y * scaleY}px;
              width:${placement.width * scaleX}px;
              height:${placement.height * scaleY}px;
              border-radius:${getSliceRadiiCssValue(asset, currentManifest?.screen)};
            "></div>
          `;
    });

    const activeSliceId = getActiveSliceId();
    const selectedAssetIds = new Set(getSelectedSliceAssets().map((asset) => asset.id));
    const boxes = visibleAssets.map((asset, index) => {
      const placement = asset.placement;
      const radii = getSliceRadii(asset, currentManifest?.screen);
      const selected = selectedAssetIds.has(asset.id);
      const renderedWidth = placement.width * scaleX;
      const renderedHeight = placement.height * scaleY;
      const radiusInsets = Object.fromEntries(Object.entries(radii).map(([corner, radius]) => [
        corner,
        calculateSliceRadiusHandleInset(
          radius * Math.min(scaleX, scaleY),
          renderedWidth,
          renderedHeight
        )
      ]));
      const activeHandles = asset.id === activeSliceId && !asset.aiProcessing && !isLockedAiCompleteAsset(asset) ? `
              <span class="slice-handle" data-slice-handle="nw"></span>
              <span class="slice-handle" data-slice-handle="n"></span>
              <span class="slice-handle" data-slice-handle="ne"></span>
              <span class="slice-handle" data-slice-handle="e"></span>
              <span class="slice-handle" data-slice-handle="se"></span>
              <span class="slice-handle" data-slice-handle="s"></span>
              <span class="slice-handle" data-slice-handle="sw"></span>
              <span class="slice-handle" data-slice-handle="w"></span>
          ` : "";
      const activeRadiusHandles = asset.id === activeSliceId && !asset.aiProcessing ? `
              <span class="slice-radius-handle" data-slice-radius-handle="nw"></span>
              <span class="slice-radius-handle" data-slice-radius-handle="ne"></span>
              <span class="slice-radius-handle" data-slice-radius-handle="se"></span>
              <span class="slice-radius-handle" data-slice-radius-handle="sw"></span>
          ` : "";
      return `
            <button class="slice-box${selected ? " active" : ""}${asset.aiProcessing ? " ai-processing" : ""}" type="button" data-slice-id="${asset.id}"${asset.aiProcessing ? " disabled" : ""} style="
              left:${placement.x * scaleX}px;
              top:${placement.y * scaleY}px;
              width:${placement.width * scaleX}px;
              height:${placement.height * scaleY}px;
              border-radius:${getSliceRadiiCssValue(asset, currentManifest?.screen)};
              --slice-radius-nw-x:${radiusInsets.topLeft}px;
              --slice-radius-nw-y:${radiusInsets.topLeft}px;
              --slice-radius-ne-x:${radiusInsets.topRight}px;
              --slice-radius-ne-y:${radiusInsets.topRight}px;
              --slice-radius-se-x:${radiusInsets.bottomRight}px;
              --slice-radius-se-y:${radiusInsets.bottomRight}px;
              --slice-radius-sw-x:${radiusInsets.bottomLeft}px;
              --slice-radius-sw-y:${radiusInsets.bottomLeft}px;
            ">
              ${selected ? `<span class="slice-label" data-slice-settings="${asset.id}" title="打开切图设置">${index + 1}. ${escapeHtml(asset.name)}</span>` : ""}
              ${activeHandles}
              ${activeRadiusHandles}
            </button>
          `;
    });

    const sliceDraft = getSliceDraft();
    if (sliceDraft) {
      const draft = normalizeDraftRect(sliceDraft, currentManifest.screen);
      boxes.push(`
            <div class="slice-draft" style="
              left:${draft.x * scaleX}px;
              top:${draft.y * scaleY}px;
              width:${draft.width * scaleX}px;
              height:${draft.height * scaleY}px;
            "></div>
          `);
    }

    const aiCompletePreview = getAiCompletePreview();
    const overlapPreviews = aiCompletePreview?.sliceId === activeSliceId
      ? aiCompletePreview.regions.map((region) => `
            <div class="slice-overlap-preview${aiCompletePreview?.processing ? " ai-processing" : ""}" style="
              left:${region.x * scaleX}px;
              top:${region.y * scaleY}px;
              width:${region.width * scaleX}px;
              height:${region.height * scaleY}px;
            "></div>
          `)
      : [];

    layer.innerHTML = [...cutouts, ...boxes, ...overlapPreviews].join("");
    layer.querySelectorAll("[data-slice-id]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        if (event.target.closest("[data-slice-settings]")) {
          if (!isSliceSelected(button.dataset.sliceId)) selectOnlySlice(button.dataset.sliceId);
          openSliceSettingsDrawer(button.dataset.sliceId);
          renderSliceOverlay(card, layer, image);
          renderCutModules(currentManifest);
          return;
        }
        if (event.shiftKey) {
          const orderedIds = (getActiveResultImage()?.sliceManifest?.assets || []).map((asset) => asset.id);
          selectSliceRange(button.dataset.sliceId, orderedIds, event.metaKey || event.ctrlKey);
        } else if (event.metaKey || event.ctrlKey) {
          toggleSliceSelection(button.dataset.sliceId);
        } else {
          selectOnlySlice(button.dataset.sliceId);
        }
        if (sliceSettingsDrawer.classList.contains("open")) {
          setSliceSettingsId(getActiveSliceId());
          renderSliceSettingsDrawer();
        }
        renderSliceOverlay(card, layer, image);
        renderCutModules(currentManifest);
      });
    });
  }

  function refreshSliceVisibility() {
    const card = resultGrid.querySelector(".result-card.slice-mode");
    const layer = card?.querySelector(".slice-layer");
    const image = card?.querySelector(".result-canvas img");
    if (card && layer && image) {
      renderSliceOverlay(card, layer, image);
    }
  }

  return {
    closeCutActionMenus,
    formatSliceRadiiLabel,
    getActiveResultImage,
    getPlannedAssets,
    getResultFrameScrollState,
    positionCutActionMenu,
    refreshSliceVisibility,
    renderActiveResult,
    renderErrorResult,
    renderLoadingResult,
    renderResults,
    renderSliceOverlay,
    restoreResultFrameScroll,
    switchActiveResult,
    updateMainAiProgress
  };
}
