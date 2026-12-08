export function createHtmlPreview({
  getCurrentManifest,
  getModelConfigState,
  getActiveResultIndex,
  getCurrentRatio,
  promptInput,
  figExportUiMode,
  getActiveResultImage,
  setStatus,
  setBusy,
  syncGlobalLoadingState,
  scheduleWorkspaceDraftSave,
  fetchBackend,
  startAiProgressPolling,
  hasConfiguredVisionAccess,
  collectEditableReferenceAssets,
  buildPlacementManifest,
  ensurePngOrJpegDataUrl,
  triggerBlobDownload,
  beginFigmaImportRequest,
  canStartFigmaImport
}) {
  const editablePreviewLoadingDialog = document.getElementById("editablePreviewLoadingDialog");
  const editablePreviewLoadingTitle = document.getElementById("editablePreviewLoadingTitle");
  const editablePreviewLoadingDescription = document.getElementById("editablePreviewLoadingDescription");
  const editablePreviewElapsed = document.getElementById("editablePreviewElapsed");
  const editablePreviewRetry = document.getElementById("editablePreviewRetry");
  const editablePreviewCancel = document.getElementById("editablePreviewCancel");
  const htmlPreviewDialog = document.getElementById("htmlPreviewDialog");
  const htmlPreviewClose = document.getElementById("htmlPreviewClose");
  const htmlPreviewRegenerate = document.getElementById("htmlPreviewRegenerate");
  const htmlPreviewDownload = document.getElementById("htmlPreviewDownload");
  const htmlPreviewImport = document.getElementById("htmlPreviewImport");
  const htmlPreviewImportSettingsGroup = document.getElementById("htmlPreviewImportSettingsGroup");
  const htmlPreviewImportSettings = document.getElementById("htmlPreviewImportSettings");
  const htmlPreviewImportSettingsPopover = document.getElementById("htmlPreviewImportSettingsPopover");
  const htmlPreviewHighFidelityCapture = document.getElementById("htmlPreviewHighFidelityCapture");
  const htmlPreviewZoomControls = document.getElementById("htmlPreviewZoomControls");
  const htmlPreviewBody = document.getElementById("htmlPreviewBody");
  const htmlPreviewViewport = document.getElementById("htmlPreviewViewport");
  const htmlPreviewStage = document.getElementById("htmlPreviewStage");
  const htmlPreviewSizer = document.getElementById("htmlPreviewSizer");
  const htmlPreviewFrame = document.getElementById("htmlPreviewFrame");
  const htmlPreviewInspectorHighlight = document.getElementById("htmlPreviewInspectorHighlight");
  const htmlPreviewInspectorHighlightLabel = document.getElementById("htmlPreviewInspectorHighlightLabel");
  const htmlPreviewInspectorResize = document.getElementById("htmlPreviewInspectorResize");
  const htmlPreviewInspector = document.getElementById("htmlPreviewInspector");
  const htmlPreviewInspectorDelete = document.getElementById("htmlPreviewInspectorDelete");
  const htmlPreviewInspectorTree = document.getElementById("htmlPreviewInspectorTree");
  const htmlPreviewInspectorDetails = document.getElementById("htmlPreviewInspectorDetails");

  let htmlPreviewCanvasViewport = null;
  let htmlPreviewInspectorWidth = 360;
  let htmlPreviewInspectorScreen = null;
  let htmlPreviewInspectorSelectedElement = null;
  let htmlPreviewInspectorSelectionLocked = false;
  let htmlPreviewInspectorHoveredElement = null;
  let cleanupHtmlPreviewInspectorPicker = null;
  let htmlPreviewInspectorResizeDrag = null;
  const htmlPreviewInspectorExpandedElements = new Set();
  let activeHtmlPreviewResult = null;
  let activeHtmlPreviewAssets = [];
  let htmlPreviewReadyPromise = Promise.resolve();
  let htmlPreviewLoadSequence = 0;
  let activeHtmlPreviewCalibrationCss = "";
  let activeHtmlPreviewExportGeometries = [];
  let htmlPreviewCache = createEmptyHtmlPreviewCache();
  let htmlPreviewHighFidelityCaptureEnabled = false;
  let editablePreviewController = null;
  let editablePreviewProgressId = "";
  let editablePreviewRequestSequence = 0;
  let activeEditablePreviewRequestId = 0;
  let editablePreviewTimer = null;
  let editablePreviewStartedAt = 0;

      async function previewEditableDesignHtml(forceRecognition = false) {
        if (!getCurrentManifest()) {
          return;
        }
        if (editablePreviewController) {
          setStatus("AI图层导入预览正在生成，请等待完成或先取消。", "warning");
          return;
        }
        if (!hasConfiguredVisionAccess()) {
          setStatus("请在设置中配置图片理解模型", "warning");
          return;
        }
        let previewContext;
        try {
          previewContext = await buildCurrentEditablePreviewContext();
        } catch (error) {
          openEditablePreviewLoadingDialog();
          showEditablePreviewLoadingError(error.message || String(error));
          return;
        }
        const cachedPreview = getCachedHtmlPreview(htmlPreviewCache);
        const cacheReuseState = getHtmlPreviewCacheReuseState(
          cachedPreview,
          previewContext.contextSignature,
          forceRecognition
        );
        if (cacheReuseState.shouldReuse) {
          try {
            openHtmlPreview(cacheReuseState.entry, previewContext.localAssets);
            if (cacheReuseState.warning) {
              setStatus(cacheReuseState.warning, "warning");
            }
            return;
          } catch (error) {
            const recovery = getHtmlPreviewCacheOpenRecovery(error);
            if (!recovery.regenerate) {
              openEditablePreviewLoadingDialog();
              showEditablePreviewLoadingError(recovery.message);
              return;
            }
            resetPreviewCache();
            scheduleWorkspaceDraftSave();
            setStatus(recovery.message, "warning");
          }
        }
        const controller = new AbortController();
        const requestId = ++editablePreviewRequestSequence;
        const progressId = createAiProgressId("editable_preview");
        editablePreviewController = controller;
        activeEditablePreviewRequestId = requestId;
        editablePreviewProgressId = progressId;
        openEditablePreviewLoadingDialog();
        const stopProgress = startAiProgressPolling(progressId, (progress) => {
          updateEditablePreviewElapsed();
          if (progress.status === "running" && progress.message) {
            editablePreviewLoadingDescription.textContent = progress.message;
          }
        });
        let keepLoadingDialogOpen = false;
        try {
          editablePreviewLoadingDescription.textContent = "正在请求图片理解模型分析文字、布局和切图资产…";
          const result = await requestEditableDesignHtmlPreview(
            controller.signal,
            progressId,
            previewContext.localAssets
          );
          if (!isActiveHtmlPreviewRequest(requestId, {
            activeRequestId: activeEditablePreviewRequestId,
            aborted: controller.signal.aborted
          })) {
            return;
          }
          if (!result.html) {
            throw new Error("后端没有返回 AI图层导入预览");
          }
          editablePreviewLoadingDescription.textContent = "正在整理 AI图层导入预览结果…";
          const cacheEntry = createHtmlPreviewCacheEntry(
            result,
            previewContext.contextSignature
          );
          if (!cacheEntry) {
            throw new Error("后端返回了无法缓存的 AI图层导入预览");
          }
          openHtmlPreview(cacheEntry, previewContext.localAssets);
          if (result.warning) {
            setStatus(result.warning, "warning");
          } else {
            const assetCount = Number(result.metadata?.referenceAssetCount || 0);
            setStatus(`已打开 AI图层导入预览，已带入 ${assetCount} 个切图资产。`, "success");
          }
        } catch (error) {
          if (error?.name === "AbortError") {
            return;
          }
          const message = error.message || String(error);
          keepLoadingDialogOpen = true;
          showEditablePreviewLoadingError(message);
        } finally {
          stopProgress();
          if (
            editablePreviewController === controller
            && activeEditablePreviewRequestId === requestId
          ) {
            editablePreviewController = null;
            activeEditablePreviewRequestId = 0;
            editablePreviewProgressId = "";
            if (!keepLoadingDialogOpen) closeEditablePreviewLoadingDialog();
          }
        }
      }

      async function buildCurrentEditablePreviewContext() {
        const activeImage = getActiveResultImage();
        if (!activeImage?.dataUrl) {
          throw new Error("没有可预览的当前设计稿");
        }
        const localAssets = await collectEditableReferenceAssets(activeImage);
        const context = {
          sourceImageDataUrl: activeImage.dataUrl,
          width: getCurrentManifest()?.screen?.width,
          height: getCurrentManifest()?.screen?.height,
          prompt: promptInput.value.trim() || getCurrentManifest()?.sourcePrompt || "",
          visionConfigId: getModelConfigState().taskRouting.vision || "",
          assets: localAssets
        };
        return {
          localAssets,
          contextSignature: createEditablePreviewContextSignature(context)
        };
      }

      async function refreshCurrentEditablePreviewAssets() {
        const context = await buildCurrentEditablePreviewContext();
        const localAssets = activeHtmlPreviewResult?.canonicalHtml
          ? selectCanonicalReferenceAssets(activeHtmlPreviewResult.canonicalHtml, context.localAssets)
          : context.localAssets;
        activeHtmlPreviewAssets = localAssets;
        return { ...context, localAssets };
      }

      function updateEditablePreviewElapsed() {
        const totalSeconds = Math.max(0, Math.floor((Date.now() - editablePreviewStartedAt) / 1000));
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        editablePreviewElapsed.textContent = minutes > 0
          ? `已用时 ${minutes} 分 ${String(seconds).padStart(2, "0")} 秒`
          : `已用时 ${seconds} 秒`;
      }

      function openEditablePreviewLoadingDialog() {
        editablePreviewStartedAt = Date.now();
        editablePreviewLoadingDialog.dataset.state = "running";
        editablePreviewLoadingTitle.textContent = "正在AI图层导入";
        editablePreviewCancel.disabled = false;
        editablePreviewCancel.textContent = "取消";
        editablePreviewRetry.hidden = true;
        editablePreviewLoadingDescription.textContent = "准备请求图片理解模型分析文字、布局和切图资产…";
        updateEditablePreviewElapsed();
        clearInterval(editablePreviewTimer);
        editablePreviewTimer = setInterval(updateEditablePreviewElapsed, 1000);
        editablePreviewLoadingDialog.classList.add("open");
        editablePreviewLoadingDialog.setAttribute("aria-hidden", "false");
        syncGlobalLoadingState();
      }

      function closeEditablePreviewLoadingDialog() {
        clearInterval(editablePreviewTimer);
        editablePreviewTimer = null;
        editablePreviewLoadingDialog.classList.remove("open");
        editablePreviewLoadingDialog.setAttribute("aria-hidden", "true");
        editablePreviewLoadingDialog.dataset.state = "idle";
        syncGlobalLoadingState();
      }

      function showEditablePreviewLoadingError(message) {
        clearInterval(editablePreviewTimer);
        editablePreviewTimer = null;
        editablePreviewLoadingDialog.dataset.state = "error";
        editablePreviewLoadingTitle.textContent = "AI图层导入失败";
        editablePreviewLoadingDescription.textContent = message;
        editablePreviewElapsed.textContent = `失败于 ${editablePreviewElapsed.textContent.replace(/^已用时\s*/, "")}`;
        editablePreviewRetry.hidden = false;
        editablePreviewRetry.disabled = false;
        editablePreviewCancel.disabled = false;
        editablePreviewCancel.textContent = "关闭";
        syncGlobalLoadingState();
      }

      function openHtmlPreview(cacheEntry, localAssets) {
        const previewAssets = selectCanonicalReferenceAssets(cacheEntry.canonicalHtml, localAssets);
        const html = sanitizeHtmlPreviewForDisplay(
          hydrateCanonicalAssetHtml(cacheEntry.canonicalHtml, previewAssets)
        );
        activeHtmlPreviewResult = cacheEntry;
        activeHtmlPreviewAssets = previewAssets;
        htmlPreviewCache = cacheEntry;
        scheduleWorkspaceDraftSave();
        htmlPreviewLoadSequence += 1;
        activeHtmlPreviewCalibrationCss = "";
        activeHtmlPreviewExportGeometries = [];
        htmlPreviewReadyPromise = Promise.resolve();
        htmlPreviewDownload.disabled = true;
        htmlPreviewImport.disabled = true;
        htmlPreviewImport.title = figExportUiMode.editableTitle;
        resetHtmlPreviewZoomView();
        resetHtmlPreviewInspector();
        htmlPreviewDialog.classList.add("open");
        htmlPreviewFrame.srcdoc = html;
      }

      function getHtmlPreviewSourceSize() {
        const width = Number(getCurrentManifest()?.screen?.width);
        const height = Number(getCurrentManifest()?.screen?.height);
        if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
          return null;
        }
        return { width, height };
      }

      function initializeHtmlPreviewZoom() {
        htmlPreviewCanvasViewport?.destroy();
        htmlPreviewStage.tabIndex = 0;
        htmlPreviewCanvasViewport = createCanvasViewportController({
          viewport: htmlPreviewStage,
          controls: htmlPreviewZoomControls,
          fitPadding: 12,
          getSourceSize: getHtmlPreviewSourceSize,
          render: ({ zoom, contentWidth, contentHeight, left, top }) => {
            const source = getHtmlPreviewSourceSize();
            if (!source) return;
            htmlPreviewFrame.style.width = `${source.width}px`;
            htmlPreviewFrame.style.height = `${source.height}px`;
            htmlPreviewFrame.style.transform = `scale(${zoom})`;
            htmlPreviewSizer.style.width = `${Math.max(contentWidth, htmlPreviewStage.clientWidth)}px`;
            htmlPreviewSizer.style.height = `${Math.max(contentHeight, htmlPreviewStage.clientHeight)}px`;
            htmlPreviewFrame.style.left = `${left}px`;
            htmlPreviewFrame.style.top = `${top}px`;
            updateHtmlPreviewInspectorHighlight();
          }
        });
        const frameWindow = htmlPreviewFrame.contentWindow;
        if (frameWindow) htmlPreviewCanvasViewport.bindWheelTarget(frameWindow);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (htmlPreviewDialog.classList.contains("open")) {
              htmlPreviewCanvasViewport?.fit();
            }
          });
        });
      }

      function resetHtmlPreviewZoomView() {
        htmlPreviewCanvasViewport?.destroy();
        htmlPreviewCanvasViewport = null;
        htmlPreviewStage.scrollLeft = 0;
        htmlPreviewStage.scrollTop = 0;
        htmlPreviewFrame.style.width = "";
        htmlPreviewFrame.style.height = "";
        htmlPreviewFrame.style.transform = "";
        htmlPreviewFrame.style.left = "";
        htmlPreviewFrame.style.top = "";
        htmlPreviewSizer.style.width = "1px";
        htmlPreviewSizer.style.height = "1px";
      }

      function bindHtmlPreviewInspectorControls() {
        htmlPreviewInspectorDelete.addEventListener("click", () => {
          void deleteSelectedHtmlPreviewInspectorElement();
        });
        window.addEventListener("keydown", handleHtmlPreviewInspectorDeleteKey);
        htmlPreviewStage.addEventListener("scroll", updateHtmlPreviewInspectorHighlight, { passive: true });
        htmlPreviewInspectorResize.addEventListener("pointerdown", (event) => {
          event.preventDefault();
          htmlPreviewInspectorResizeDrag = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startWidth: htmlPreviewInspector.getBoundingClientRect().width
          };
          htmlPreviewBody.classList.add("inspector-resizing");
          htmlPreviewInspectorResize.setPointerCapture?.(event.pointerId);
        });
        htmlPreviewInspectorResize.addEventListener("keydown", (event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          const delta = event.key === "ArrowLeft" ? 10 : -10;
          setHtmlPreviewInspectorWidth(htmlPreviewInspectorWidth + delta);
          htmlPreviewCanvasViewport?.refresh();
        });
        window.addEventListener("pointermove", (event) => {
          if (!htmlPreviewInspectorResizeDrag || event.pointerId !== htmlPreviewInspectorResizeDrag.pointerId) return;
          const width = htmlPreviewInspectorResizeDrag.startWidth
            + htmlPreviewInspectorResizeDrag.startX
            - event.clientX;
          setHtmlPreviewInspectorWidth(width);
        });
        window.addEventListener("pointerup", (event) => {
          if (!htmlPreviewInspectorResizeDrag || event.pointerId !== htmlPreviewInspectorResizeDrag.pointerId) return;
          htmlPreviewInspectorResizeDrag = null;
          htmlPreviewBody.classList.remove("inspector-resizing");
          htmlPreviewCanvasViewport?.refresh();
          updateHtmlPreviewInspectorHighlight();
        });
      }

      function setHtmlPreviewInspectorWidth(width) {
        htmlPreviewInspectorWidth = clampInspectorWidth(width);
        htmlPreviewInspector.style.width = `${htmlPreviewInspectorWidth}px`;
        htmlPreviewCanvasViewport?.refresh();
        updateHtmlPreviewInspectorHighlight();
      }

      function initializeHtmlPreviewInspector() {
        cleanupHtmlPreviewInspectorPicker?.();
        cleanupHtmlPreviewInspectorPicker = null;
        const doc = htmlPreviewFrame.contentDocument;
        htmlPreviewInspectorScreen = doc?.querySelector(".screen") || null;
        htmlPreviewInspectorSelectedElement = null;
        htmlPreviewInspectorSelectionLocked = false;
        htmlPreviewInspectorHoveredElement = null;
        updateHtmlPreviewInspectorDeleteState();
        htmlPreviewInspectorExpandedElements.clear();
        if (!htmlPreviewInspectorScreen) {
          renderHtmlPreviewInspectorEmpty(htmlPreviewInspectorTree, "当前预览中没有 .screen 根节点");
          renderHtmlPreviewInspectorDetails(null);
          return;
        }
        htmlPreviewInspectorExpandedElements.add(htmlPreviewInspectorScreen);
        renderHtmlPreviewInspectorTree();
        renderHtmlPreviewInspectorDetails(null);
        updateHtmlPreviewInspectorHighlight();

        const handlePickerClick = (event) => {
          const element = findInspectorReferenceAssetElement(event.target, htmlPreviewInspectorScreen)
            || findInspectorReferenceAssetAtPoint(htmlPreviewInspectorScreen, event.clientX, event.clientY);
          const target = element || findInspectorElement(event.target, htmlPreviewInspectorScreen);
          if (!target) return;
          event.preventDefault();
          event.stopPropagation();
          selectHtmlPreviewInspectorElement(target, "click");
        };
        const handlePreviewMouseMove = (event) => {
          const element = findInspectorReferenceAssetElement(event.target, htmlPreviewInspectorScreen)
            || findInspectorReferenceAssetAtPoint(htmlPreviewInspectorScreen, event.clientX, event.clientY);
          const target = element || findInspectorElement(event.target, htmlPreviewInspectorScreen);
          if (target) {
            selectHtmlPreviewInspectorElement(target, "hover");
          }
        };
        const handlePreviewKeyDown = (event) => {
          handleHtmlPreviewInspectorDeleteKey(event);
        };
        doc.addEventListener("click", handlePickerClick, true);
        doc.addEventListener("mousemove", handlePreviewMouseMove, true);
        doc.addEventListener("keydown", handlePreviewKeyDown, true);
        cleanupHtmlPreviewInspectorPicker = () => {
          doc.removeEventListener("click", handlePickerClick, true);
          doc.removeEventListener("mousemove", handlePreviewMouseMove, true);
          doc.removeEventListener("keydown", handlePreviewKeyDown, true);
        };
      }

      function getHtmlPreviewInspectorReferenceAssets() {
        const assets = new Map();
        for (const asset of getActiveResultImage()?.sliceManifest?.assets || []) {
          assets.set(String(asset?.id || ""), asset);
        }
        for (const asset of activeHtmlPreviewAssets) {
          const id = String(asset?.id || "");
          assets.set(id, { ...assets.get(id), ...asset });
        }
        return [...assets.values()];
      }

      function renderHtmlPreviewInspectorTree() {
        htmlPreviewInspectorTree.replaceChildren();
        const screen = htmlPreviewInspectorScreen;
        if (!screen?.isConnected) {
          renderHtmlPreviewInspectorEmpty(htmlPreviewInspectorTree, "当前预览中没有可检查的元素");
          return;
        }
        appendHtmlPreviewInspectorTreeNode(screen, 0);
        requestAnimationFrame(() => {
          htmlPreviewInspectorTree.querySelector(".selected")?.scrollIntoView({ block: "nearest" });
        });
      }

      function appendHtmlPreviewInspectorTreeNode(element, depth) {
        const children = [...element.children];
        const row = document.createElement("div");
        row.className = "html-preview-inspector-tree-row";
        row.style.paddingLeft = `${6 + depth * 14}px`;
        row.classList.toggle("selected", element === htmlPreviewInspectorSelectedElement);
        row.classList.toggle(
          "selection-locked",
          htmlPreviewInspectorSelectionLocked && element === htmlPreviewInspectorSelectedElement
        );

        const disclosure = document.createElement("button");
        disclosure.className = "html-preview-inspector-disclosure";
        disclosure.type = "button";
        disclosure.disabled = !children.length;
        disclosure.textContent = children.length
          ? (htmlPreviewInspectorExpandedElements.has(element) ? "−" : "+")
          : "";
        disclosure.setAttribute("aria-label", htmlPreviewInspectorExpandedElements.has(element) ? "折叠子元素" : "展开子元素");
        disclosure.addEventListener("click", (event) => {
          event.stopPropagation();
          if (htmlPreviewInspectorExpandedElements.has(element)) {
            htmlPreviewInspectorExpandedElements.delete(element);
          } else {
            htmlPreviewInspectorExpandedElements.add(element);
          }
          renderHtmlPreviewInspectorTree();
        });

        const label = formatInspectorElementLabel(element, getHtmlPreviewInspectorReferenceAssets());
        const labelButton = document.createElement("button");
        labelButton.className = "html-preview-inspector-node-label";
        labelButton.type = "button";
        appendHtmlPreviewInspectorLabelPart(labelButton, `<${label.tag}`, "tag");
        if (label.id) appendHtmlPreviewInspectorLabelPart(labelButton, `#${label.id}`, "id");
        if (label.classes.length) appendHtmlPreviewInspectorLabelPart(labelButton, `.${label.classes.join(".")}`, "class");
        appendHtmlPreviewInspectorLabelPart(labelButton, ">", "tag");
        if (label.assetName) appendHtmlPreviewInspectorLabelPart(labelButton, ` ${label.assetName}`, "asset");
        if (label.text) appendHtmlPreviewInspectorLabelPart(labelButton, ` “${label.text}”`, "text");
        labelButton.addEventListener("click", () => selectHtmlPreviewInspectorElement(element, "lock"));
        row.addEventListener("mouseenter", () => {
          htmlPreviewInspectorHoveredElement = element;
          updateHtmlPreviewInspectorHighlight();
        });
        row.addEventListener("mouseleave", () => {
          if (htmlPreviewInspectorHoveredElement === element) htmlPreviewInspectorHoveredElement = null;
          updateHtmlPreviewInspectorHighlight();
        });

        row.append(disclosure, labelButton);
        htmlPreviewInspectorTree.appendChild(row);
        if (children.length && htmlPreviewInspectorExpandedElements.has(element)) {
          children.forEach((child) => appendHtmlPreviewInspectorTreeNode(child, depth + 1));
        }
      }

      function appendHtmlPreviewInspectorLabelPart(parent, value, kind) {
        const part = document.createElement("span");
        part.className = `html-preview-inspector-token ${kind}`;
        part.textContent = value;
        parent.appendChild(part);
      }

      function selectHtmlPreviewInspectorElement(element, interactionType = "lock") {
        const screen = htmlPreviewInspectorScreen;
        if (!screen?.isConnected || !element?.isConnected || !screen.contains(element)) return;
        const nextSelection = reduceInspectorSelection(
          {
            selectedElement: htmlPreviewInspectorSelectedElement,
            locked: htmlPreviewInspectorSelectionLocked
          },
          {
            type: interactionType,
            targetElement: element
          }
        );
        if (
          nextSelection.selectedElement === htmlPreviewInspectorSelectedElement
          && nextSelection.locked === htmlPreviewInspectorSelectionLocked
        ) {
          return;
        }
        htmlPreviewInspectorSelectedElement = nextSelection.selectedElement;
        htmlPreviewInspectorSelectionLocked = nextSelection.locked;
        htmlPreviewInspectorHoveredElement = null;
        updateHtmlPreviewInspectorDeleteState();
        if (!htmlPreviewInspectorSelectedElement) {
          renderHtmlPreviewInspectorTree();
          renderHtmlPreviewInspectorDetails(null);
          updateHtmlPreviewInspectorHighlight();
          return;
        }
        let ancestor = htmlPreviewInspectorSelectedElement;
        while (ancestor && screen.contains(ancestor)) {
          htmlPreviewInspectorExpandedElements.add(ancestor);
          if (ancestor === screen) break;
          ancestor = ancestor.parentElement;
        }
        renderHtmlPreviewInspectorTree();
        renderHtmlPreviewInspectorDetails(htmlPreviewInspectorSelectedElement);
        updateHtmlPreviewInspectorHighlight();
      }

      function updateHtmlPreviewInspectorDeleteState() {
        htmlPreviewInspectorDelete.disabled = !(
          htmlPreviewInspectorSelectionLocked
          && canDeleteInspectorElement(htmlPreviewInspectorSelectedElement, htmlPreviewInspectorScreen)
        );
      }

      function handleHtmlPreviewInspectorDeleteKey(event) {
        if (
          !htmlPreviewDialog.classList.contains("open")
          || (event.key !== "Delete" && event.key !== "Backspace")
          || event.metaKey
          || event.ctrlKey
          || event.altKey
          || event.target?.matches?.("input,textarea,select,[contenteditable='true']")
          || htmlPreviewInspectorDelete.disabled
        ) {
          return;
        }
        event.preventDefault();
        void deleteSelectedHtmlPreviewInspectorElement();
      }

      async function deleteSelectedHtmlPreviewInspectorElement() {
        const element = htmlPreviewInspectorSelectedElement;
        if (
          !htmlPreviewInspectorSelectionLocked
          || !canDeleteInspectorElement(element, htmlPreviewInspectorScreen)
        ) {
          return false;
        }
        element.remove();
        htmlPreviewInspectorSelectedElement = null;
        htmlPreviewInspectorSelectionLocked = false;
        htmlPreviewInspectorHoveredElement = null;
        updateHtmlPreviewInspectorDeleteState();
        renderHtmlPreviewInspectorTree();
        renderHtmlPreviewInspectorDetails(null);
        updateHtmlPreviewInspectorHighlight();
        try {
          await calibrateHtmlPreviewReferenceAssets();
          persistCurrentHtmlPreviewDocument();
        } catch (error) {
          setStatus(`删除元素后切图校准失败：${error.message || String(error)}`, "error");
        }
        return true;
      }

      function updateHtmlPreviewInspectorHighlight() {
        const element = htmlPreviewInspectorHoveredElement || htmlPreviewInspectorSelectedElement;
        if (!element?.isConnected) {
          htmlPreviewInspectorHighlight.hidden = true;
          return;
        }
        const elementRect = element.getBoundingClientRect?.();
        if (!elementRect) {
          htmlPreviewInspectorHighlight.hidden = true;
          return;
        }
        const highlight = calculateInspectorHighlightRect({
          elementRect,
          iframeRect: htmlPreviewFrame.getBoundingClientRect(),
          viewportRect: htmlPreviewViewport.getBoundingClientRect(),
          zoom: htmlPreviewCanvasViewport?.getState().zoom || 1
        });
        const outside = highlight.left + highlight.width <= 0
          || highlight.top + highlight.height <= 0
          || highlight.left >= htmlPreviewViewport.clientWidth
          || highlight.top >= htmlPreviewViewport.clientHeight;
        if (outside) {
          htmlPreviewInspectorHighlight.hidden = true;
          return;
        }
        htmlPreviewInspectorHighlight.style.left = `${highlight.left}px`;
        htmlPreviewInspectorHighlight.style.top = `${highlight.top}px`;
        htmlPreviewInspectorHighlight.style.width = `${highlight.width}px`;
        htmlPreviewInspectorHighlight.style.height = `${highlight.height}px`;
        htmlPreviewInspectorHighlight.classList.toggle("label-inside", highlight.top < 24);
        htmlPreviewInspectorHighlight.classList.toggle(
          "selection-locked",
          htmlPreviewInspectorSelectionLocked && element === htmlPreviewInspectorSelectedElement
        );
        htmlPreviewInspectorHighlightLabel.textContent = `${formatHtmlPreviewInspectorMetric(elementRect.width)} × ${formatHtmlPreviewInspectorMetric(elementRect.height)}`;
        htmlPreviewInspectorHighlight.hidden = false;
      }

      function formatHtmlPreviewInspectorMetric(value) {
        const number = Number(value);
        if (!Number.isFinite(number)) return "0";
        return String(Math.round(number * 100) / 100);
      }

      function renderHtmlPreviewInspectorDetails(element) {
        htmlPreviewInspectorDetails.replaceChildren();
        const title = document.createElement("div");
        title.className = "html-preview-inspector-section-title";
        const imageAsset = readInspectorImageAsset(element, getHtmlPreviewInspectorReferenceAssets());
        title.textContent = imageAsset ? "切图资产" : "Layout";
        htmlPreviewInspectorDetails.appendChild(title);
        if (imageAsset) {
          const preview = document.createElement("figure");
          preview.className = "html-preview-inspector-asset-preview";
          const image = document.createElement("img");
          image.src = imageAsset.dataUrl;
          image.alt = imageAsset.name;
          const caption = document.createElement("figcaption");
          caption.textContent = imageAsset.name;
          preview.append(image, caption);
          htmlPreviewInspectorDetails.appendChild(preview);
          return;
        }
        const layout = readInspectorLayout(element, htmlPreviewInspectorScreen);
        if (!layout) {
          renderHtmlPreviewInspectorEmpty(htmlPreviewInspectorDetails, "选择元素以查看布局");
          return;
        }
        appendHtmlPreviewInspectorDetailGroup("Geometry", [
          ["x", `${layout.geometry.x}px`],
          ["y", `${layout.geometry.y}px`],
          ["width", `${layout.geometry.width}px`],
          ["height", `${layout.geometry.height}px`]
        ]);
        appendHtmlPreviewInspectorDetailGroup("Box model", [
          ["margin", formatHtmlPreviewInspectorSides(layout.margin)],
          ["border", formatHtmlPreviewInspectorSides(layout.border)],
          ["padding", formatHtmlPreviewInspectorSides(layout.padding)]
        ]);
        appendHtmlPreviewInspectorDetailGroup("Layout", Object.entries(layout.layout));
        appendHtmlPreviewInspectorDetailGroup("Typography", Object.entries(layout.typography));
        appendHtmlPreviewInspectorDetailGroup("Appearance", Object.entries(layout.appearance));
      }

      function appendHtmlPreviewInspectorDetailGroup(name, entries) {
        const group = document.createElement("section");
        group.className = "html-preview-inspector-detail-group";
        const heading = document.createElement("strong");
        heading.textContent = name;
        group.appendChild(heading);
        entries.forEach(([label, value]) => {
          const row = document.createElement("div");
          row.className = "html-preview-inspector-detail-row";
          const key = document.createElement("span");
          key.textContent = label;
          const output = document.createElement("code");
          output.textContent = value || "—";
          row.append(key, output);
          group.appendChild(row);
        });
        htmlPreviewInspectorDetails.appendChild(group);
      }

      function formatHtmlPreviewInspectorSides(sides) {
        return [sides.top, sides.right, sides.bottom, sides.left].map((value) => value || "0px").join(" ");
      }

      function renderHtmlPreviewInspectorEmpty(parent, message) {
        const empty = document.createElement("div");
        empty.className = "html-preview-inspector-empty";
        empty.textContent = message;
        parent.appendChild(empty);
      }

      function resetHtmlPreviewInspector() {
        cleanupHtmlPreviewInspectorPicker?.();
        cleanupHtmlPreviewInspectorPicker = null;
        htmlPreviewInspectorScreen = null;
        htmlPreviewInspectorSelectedElement = null;
        htmlPreviewInspectorSelectionLocked = false;
        htmlPreviewInspectorHoveredElement = null;
        updateHtmlPreviewInspectorDeleteState();
        htmlPreviewInspectorExpandedElements.clear();
        htmlPreviewInspectorResizeDrag = null;
        htmlPreviewBody.classList.remove("inspector-resizing");
        setHtmlPreviewInspectorWidth(360);
        htmlPreviewInspectorHighlight.hidden = true;
        htmlPreviewInspectorHighlightLabel.textContent = "";
        htmlPreviewInspectorTree.replaceChildren();
        renderHtmlPreviewInspectorEmpty(htmlPreviewInspectorTree, "等待预览内容");
        renderHtmlPreviewInspectorDetails(null);
      }

      function cleanupHtmlPreviewImages() {
        const doc = htmlPreviewFrame.contentDocument;
        if (!doc) {
          return;
        }
        for (const image of [...doc.querySelectorAll("img")]) {
          const src = image.currentSrc || image.getAttribute("src") || "";
          if (!isFigmaImageDataUrl(src)) {
            image.remove();
            continue;
          }
          image.addEventListener("error", () => image.remove(), { once: true });
        }
      }

      function persistCurrentHtmlPreviewDocument() {
        const doc = htmlPreviewFrame.contentDocument;
        if (!doc?.documentElement || !activeHtmlPreviewResult) return;
        const canonicalDoc = doc.cloneNode(true);
        canonicalDoc.querySelectorAll(
          "style[data-reference-asset-corrections],style[data-reference-owner-guard]"
        ).forEach((style) => style.remove());
        const canonicalHtml = dehydrateCanonicalAssetHtml(
          `<!doctype html>\n${canonicalDoc.documentElement.outerHTML}`
        );
        activeHtmlPreviewResult.canonicalHtml = canonicalHtml;
        if (htmlPreviewCache) {
          htmlPreviewCache.canonicalHtml = canonicalHtml;
        }
        scheduleWorkspaceDraftSave();
      }

      const REFERENCE_OWNER_SELECTOR = [
        "a",
        "button",
        "article",
        "li",
        '[role="button"]',
        '[class*="item"]',
        '[class*="card"]',
        '[class*="row"]',
        '[class*="tile"]',
        '[class*="entry"]'
      ].join(",");

      function getHtmlPreviewElementDepth(element, screen) {
        let depth = 0;
        let current = element;
        while (current && current !== screen) {
          depth += 1;
          current = current.parentElement;
        }
        return depth;
      }

      function isHtmlPreviewReferenceOwnerCandidate(element, screen) {
        return Boolean(
          element
          && element !== screen
          && !element.matches(".fit-shell,.fit-box,[data-reference-asset]")
          && element.matches(REFERENCE_OWNER_SELECTOR)
        );
      }

      function getHtmlPreviewReferenceOwnerName(element) {
        const readableClass = [...element.classList].find((name) =>
          !name.startsWith("plugin-")
          && !/^export-/.test(name)
        );
        return String(
          readableClass
          || element.getAttribute("aria-label")
          || element.tagName?.toLowerCase()
          || "component"
        ).slice(0, 80);
      }

      function markHtmlPreviewReferenceOwner(doc, owner, nextId) {
        let id = owner.getAttribute("data-reference-owner-id");
        if (!id) {
          id = `reference-owner-${nextId()}`;
          owner.setAttribute("data-reference-owner-id", id);
          owner.setAttribute("data-reference-owner-name", getHtmlPreviewReferenceOwnerName(owner));
        }
        const position = doc.defaultView?.getComputedStyle(owner)?.position;
        if (!position || position === "static") {
          owner.classList.add("plugin-reference-owner-positioned");
        }
        return id;
      }

      function normalizeHtmlPreviewReferenceAssetOwnership() {
        const doc = htmlPreviewFrame.contentDocument;
        const screen = doc?.querySelector(".fit-shell > .fit-box > .screen");
        if (!doc || !screen) return;
        let ownerSequence = 0;
        const nextOwnerId = () => {
          ownerSequence += 1;
          return ownerSequence;
        };
        let ownerStyle = doc.querySelector("style[data-reference-owner-guard]");
        if (!ownerStyle) {
          ownerStyle = doc.createElement("style");
          ownerStyle.setAttribute("data-reference-owner-guard", "");
          ownerStyle.textContent = ".plugin-reference-owner-positioned{position:relative!important;}";
          doc.head.appendChild(ownerStyle);
        }

        const screenRect = screen.getBoundingClientRect();
        const candidates = [...screen.querySelectorAll(REFERENCE_OWNER_SELECTOR)]
          .filter((element) => isHtmlPreviewReferenceOwnerCandidate(element, screen))
          .map((element) => {
            const rect = element.getBoundingClientRect();
            return {
              element,
              rect: {
                x: rect.left - screenRect.left,
                y: rect.top - screenRect.top,
                width: rect.width,
                height: rect.height
              },
              depth: getHtmlPreviewElementDepth(element, screen)
            };
          })
          .filter((candidate) => candidate.rect.width > 0 && candidate.rect.height > 0);
        const assetsById = new Map(activeHtmlPreviewAssets.map((asset) => [String(asset?.id || ""), asset]));

        for (const node of [...screen.querySelectorAll("[data-reference-asset]")]) {
          const id = String(node.getAttribute("data-reference-asset") || "");
          const existingOwner = node.parentElement?.closest(REFERENCE_OWNER_SELECTOR);
          if (existingOwner && screen.contains(existingOwner) && isHtmlPreviewReferenceOwnerCandidate(existingOwner, screen)) {
            markHtmlPreviewReferenceOwner(doc, existingOwner, nextOwnerId);
            continue;
          }
          const asset = assetsById.get(id);
          const placement = asset?.placement;
          const nodeRect = node.getBoundingClientRect();
          const assetRect = placement
            ? {
                x: Number(placement.x),
                y: Number(placement.y),
                width: Number(placement.width),
                height: Number(placement.height)
              }
            : {
                x: nodeRect.left - screenRect.left,
                y: nodeRect.top - screenRect.top,
                width: nodeRect.width,
              height: nodeRect.height
            };
          const isScreenSizedAsset = assetRect.x <= 0.5
            && assetRect.y <= 0.5
            && assetRect.width >= screenRect.width - 1
            && assetRect.height >= screenRect.height - 1;
          if (isScreenSizedAsset) {
            // A full-screen background belongs directly to the screen. If it
            // is reparented into an overlapping panel, it creates a new
            // stacking context and covers the panel's editable content.
            continue;
          }
          const selected = chooseReferenceAssetOwnerCandidate(assetRect, candidates);
          if (!selected?.element) continue;
          markHtmlPreviewReferenceOwner(doc, selected.element, nextOwnerId);
          selected.element.appendChild(node);
        }
      }

      function waitForHtmlPreviewPaint() {
        return new Promise((resolve) => {
          const requestFrame = htmlPreviewFrame.contentWindow?.requestAnimationFrame;
          if (typeof requestFrame === "function") {
            requestFrame.call(htmlPreviewFrame.contentWindow, () => resolve());
            return;
          }
          resolve();
        });
      }

      function measureHtmlPreviewReferenceAssets(screen, assets) {
        const screenRect = screen.getBoundingClientRect();
        const nodes = [...screen.querySelectorAll("[data-reference-asset]")];
        return assets.map((asset) => {
          const id = String(asset?.id || "");
          const node = nodes.find((element) => element.getAttribute("data-reference-asset") === id);
          if (!node) {
            throw new Error(`预览缺少切图节点：${id}`);
          }
          const rect = node.getBoundingClientRect();
          return {
            id,
            x: rect.left - screenRect.left,
            y: rect.top - screenRect.top,
            width: rect.width,
            height: rect.height
          };
        });
      }

      function writeHtmlPreviewReferenceAssetCorrections(doc, corrections) {
        let style = doc.querySelector("style[data-reference-asset-corrections]");
        if (!style) {
          style = doc.createElement("style");
          style.setAttribute("data-reference-asset-corrections", "");
          doc.head.appendChild(style);
        }
        style.textContent = buildReferenceAssetCorrectionCss(corrections);
        activeHtmlPreviewCalibrationCss = style.textContent;
      }

      function measureHtmlPreviewReferenceAssetExportGeometries(screen, assets) {
        const doc = screen.ownerDocument;
        const screenRect = screen.getBoundingClientRect();
        const nodes = [...screen.querySelectorAll("[data-reference-asset]")];
        return assets.map((asset) => {
          const id = String(asset?.id || "");
          const node = nodes.find((element) => element.getAttribute("data-reference-asset") === id);
          if (!node) {
            throw new Error(`预览缺少切图节点：${id}`);
          }
          const candidate = node.offsetParent;
          const containingBlock = candidate
            && candidate !== doc.body
            && screen.contains(candidate)
            && typeof candidate.getBoundingClientRect === "function"
            ? candidate
            : screen;
          const containingRect = containingBlock.getBoundingClientRect();
          const containingStyle = doc.defaultView?.getComputedStyle(containingBlock);
          return createReferenceAssetLocalGeometry(asset, {
            x: containingRect.left - screenRect.left + Number.parseFloat(containingStyle?.borderLeftWidth || "0"),
            y: containingRect.top - screenRect.top + Number.parseFloat(containingStyle?.borderTopWidth || "0")
          });
        });
      }

      async function calibrateHtmlPreviewReferenceAssets() {
        const doc = htmlPreviewFrame.contentDocument;
        if (!doc || doc.querySelectorAll(".screen").length !== 1) {
          throw new Error("AI 返回的 HTML 必须包含唯一的 .screen 画板");
        }
        const screen = doc.querySelector(".fit-shell > .fit-box > .screen");
        const assets = activeHtmlPreviewAssets;
        if (!screen) {
          throw new Error("AI 返回的 HTML 缺少 .fit-shell > .fit-box > .screen 外层结构");
        }
        if (!assets.length) {
          activeHtmlPreviewCalibrationCss = "";
          activeHtmlPreviewExportGeometries = [];
          return;
        }
        screen.style.setProperty("padding", "0", "important");
        screen.style.setProperty("border", "0", "important");
        screen.style.setProperty("transform", "none", "important");
        const tolerance = 0.5;
        let corrections = createReferenceAssetGeometryCorrections(
          assets,
          measureHtmlPreviewReferenceAssets(screen, assets),
          tolerance
        );
        writeHtmlPreviewReferenceAssetCorrections(doc, corrections);
        await waitForHtmlPreviewPaint();

        const secondMeasurements = measureHtmlPreviewReferenceAssets(screen, assets);
        const secondById = new Map(secondMeasurements.map((item) => [item.id, item]));
        corrections = corrections.map((current) => {
          const expected = assets.find((asset) => String(asset?.id || "") === current.id)?.placement;
          const measured = secondById.get(current.id);
          if (!expected || !measured) return current;
          return {
            ...current,
            translateX: current.translateX + Number(expected.x) - Number(measured.x),
            translateY: current.translateY + Number(expected.y) - Number(measured.y)
          };
        });
        writeHtmlPreviewReferenceAssetCorrections(doc, corrections);
        await waitForHtmlPreviewPaint();

        const finalMeasurements = measureHtmlPreviewReferenceAssets(screen, assets);
        const invalidIds = finalMeasurements.filter((measured) => {
          const expected = assets.find((asset) => String(asset?.id || "") === measured.id)?.placement;
          return !expected
            || Math.abs(Number(expected.x) - measured.x) > tolerance
            || Math.abs(Number(expected.y) - measured.y) > tolerance
            || Math.abs(Number(expected.width) - measured.width) > tolerance
            || Math.abs(Number(expected.height) - measured.height) > tolerance;
        }).map((item) => item.id);
        if (invalidIds.length) {
          throw new Error(`切图坐标校准失败：${invalidIds.join("、")}`);
        }
        activeHtmlPreviewExportGeometries = measureHtmlPreviewReferenceAssetExportGeometries(screen, assets);
      }

      function inspectLoadedEditableDocumentQuality() {
        const doc = htmlPreviewFrame.contentDocument;
        const screen = doc?.querySelector(".screen");
        if (!doc || !screen) return [];
        const warnings = [];
        const descendants = [...screen.querySelectorAll("*")];
        const directChildren = [...screen.children];
        const inlineStyleCount = descendants.filter((node) => node.hasAttribute("style")).length;
        const namedClassCount = descendants.filter((node) =>
          [...node.classList].some((name) =>
            /[A-Za-z]/.test(name) && !/^(box|text|item)-?\d+$/i.test(name)
          )
        ).length;
        if (!String(doc.title || "").trim()) {
          warnings.push("AI 返回的页面缺少标题，下载时将使用画板名称。");
        }
        if (descendants.length >= 20 && directChildren.length / descendants.length > 0.8) {
          warnings.push("AI 返回的页面结构仍较扁平，可重新识别获得更易开发的结构。");
        }
        if (inlineStyleCount > 0) {
          warnings.push(`AI 返回 ${inlineStyleCount} 处内联样式，下载时将机械迁移到 CSS。`);
        }
        if (descendants.length >= 12 && namedClassCount / descendants.length < 0.5) {
          warnings.push("AI 返回的可读 class 较少，后续开发可能需要补充命名。");
        }
        warnings.forEach((message) => setStatus(message, "warning"));
        return warnings;
      }

      async function initializeLoadedHtmlPreview(sequence) {
        htmlPreviewDownload.disabled = true;
        htmlPreviewImport.disabled = true;
        cleanupHtmlPreviewImages();
        normalizeHtmlPreviewReferenceAssetOwnership();
        await calibrateHtmlPreviewReferenceAssets();
        if (sequence !== htmlPreviewLoadSequence) return;
        inspectLoadedEditableDocumentQuality();
        initializeHtmlPreviewZoom();
        initializeHtmlPreviewInspector();
        htmlPreviewDownload.disabled = false;
        htmlPreviewImport.disabled = !activeHtmlPreviewResult?.canonicalHtml;
      }

      function waitForHtmlPreviewReady() {
        return htmlPreviewReadyPromise;
      }

      function closeHtmlPreview() {
        htmlPreviewLoadSequence += 1;
        closeHtmlPreviewImportSettings();
        htmlPreviewDialog.classList.remove("open");
        resetHtmlPreviewZoomView();
        resetHtmlPreviewInspector();
        htmlPreviewFrame.srcdoc = "";
        activeHtmlPreviewAssets = [];
        activeHtmlPreviewCalibrationCss = "";
        activeHtmlPreviewExportGeometries = [];
        htmlPreviewReadyPromise = Promise.resolve();
        htmlPreviewDownload.disabled = true;
        htmlPreviewImport.disabled = true;
      }

      function closeHtmlPreviewImportSettings() {
        htmlPreviewImportSettingsPopover.hidden = true;
        htmlPreviewImportSettings.setAttribute("aria-expanded", "false");
      }

      async function downloadEditableHtmlZip() {
        const screen = getCurrentManifest()?.screen;
        if (!activeHtmlPreviewResult?.canonicalHtml || !screen?.width || !screen?.height) return;
        htmlPreviewDownload.disabled = true;
        htmlPreviewDownload.textContent = "打包中...";
        let previewReady = false;
        try {
          await waitForHtmlPreviewReady();
          previewReady = true;
          const previewContext = await refreshCurrentEditablePreviewAssets();
          const referenceAssets = previewContext.localAssets;
          const doc = htmlPreviewFrame.contentDocument;
          if (!doc?.documentElement) {
            throw new Error("无法读取 AI图层导入预览");
          }
          const exportedDoc = doc.cloneNode(true);
          normalizeEditableExportHead(exportedDoc);
          const exportedScreen = exportedDoc.querySelector(".screen");
          if (!exportedScreen?.parentNode) {
            throw new Error("AI图层导入预览里没有可导出的画板");
          }
          const cssParts = [...exportedDoc.querySelectorAll("style")]
            .filter((style) =>
              !style.hasAttribute("data-reference-asset-corrections")
              && !style.hasAttribute("data-reference-owner-guard")
            )
            .map((style) => style.textContent || "");
          exportedDoc.querySelectorAll("style").forEach((style) => style.remove());
          const stylesheet = exportedDoc.createElement("link");
          stylesheet.rel = "stylesheet";
          stylesheet.href = "./styles.css";
          exportedDoc.head.appendChild(stylesheet);

          const fitScript = exportedDoc.createElement("script");
          fitScript.src = "./script.js";
          exportedDoc.body.appendChild(fitScript);

          const activeImage = getActiveResultImage();
          const currentAssets = new Map((activeImage?.sliceManifest?.assets || []).map((asset) => [String(asset.id || ""), asset]));
          const usedNames = new Set();
          const assetFiles = [];
          const assetExportCss = [];
          let exportedAssetIndex = 0;
          for (const referenceAsset of referenceAssets) {
            const id = String(referenceAsset.id || "");
            const nodes = [...exportedDoc.querySelectorAll("[data-reference-asset]")]
              .filter((node) => node.getAttribute("data-reference-asset") === id);
            if (!nodes.length) continue;
            const sourceAsset = currentAssets.get(id);
            const extension = sourceAsset?.svgData ? "svg" : "png";
            const basename = reserveSliceAssetName(sourceAsset?.name || referenceAsset.name, usedNames);
            const filename = `assets/${basename}.${extension}`;
            nodes.forEach((node) => {
              exportedAssetIndex += 1;
              const className = `export-reference-asset-${exportedAssetIndex}`;
              node.classList.add(className);
              node.setAttribute("src", `./${filename}`);
              node.removeAttribute("data-reference-asset");
              const geometry = activeHtmlPreviewExportGeometries.find((item) => item.id === id);
              if (!geometry) throw new Error(`缺少切图导出坐标：${id}`);
              assetExportCss.push(buildReferenceAssetExportCss(className, geometry));
            });
            assetFiles.push({
              name: filename,
              data: extension === "svg"
                ? textToUint8Array(sourceAsset.svgData)
                : dataUrlToUint8Array(referenceAsset.dataUrl)
            });
          }

          exportedDoc.querySelectorAll("[data-reference-asset]").forEach((node) => {
            node.removeAttribute("data-reference-asset");
          });
          const ownerPositionCss = [];
          [...exportedDoc.querySelectorAll(".plugin-reference-owner-positioned")].forEach((node, index) => {
            const className = `export-reference-owner-${index + 1}`;
            node.classList.remove("plugin-reference-owner-positioned");
            node.classList.add(className);
            ownerPositionCss.push(`.${className}{position:relative!important;}`);
          });
          exportedDoc.querySelectorAll("[data-reference-owner-id],[data-reference-owner-name]").forEach((node) => {
            node.removeAttribute("data-reference-owner-id");
            node.removeAttribute("data-reference-owner-name");
          });
          const inlineStyleCss = [];
          [...exportedDoc.querySelectorAll("[style]")].forEach((node, index) => {
            const cssText = String(node.getAttribute("style") || "").trim();
            node.removeAttribute("style");
            if (!cssText) return;
            const className = `export-inline-style-${index + 1}`;
            node.classList.add(className);
            inlineStyleCss.push(`.${className}{${cssText}}`);
          });
          if (!String(exportedDoc.title || "").trim()) {
            exportedDoc.title = screen.name || "editable-design";
          }

          const css = [
            ...cssParts,
            ...inlineStyleCss,
            ...ownerPositionCss,
            ...assetExportCss,
            buildFastEditableExportCss(screen)
          ].join("\n");
          const html = `<!doctype html>\n${exportedDoc.documentElement.outerHTML}`;
          const files = createFastEditableExportFiles({
            html,
            css,
            script: buildFastEditableExportScript(screen),
            assets: assetFiles,
            textToBytes: textToUint8Array
          });
          const zipBlob = createZipBlob(files);
          const screenName = sanitizeFilename(screen.name || "editable-design");
          triggerBlobDownload(zipBlob, `${screenName}-html.zip`);
        } catch (error) {
          console.error("下载编辑设计稿 HTML 失败。", error);
          setStatus(`下载 HTML 失败：${error.message || String(error)}`, "error");
        } finally {
          htmlPreviewDownload.disabled = !previewReady;
          htmlPreviewDownload.textContent = "下载 HTML";
        }
      }

      async function importHtmlPreviewToFigma() {
        if (!canStartFigmaImport()) return;
        if (!activeHtmlPreviewResult?.canonicalHtml) {
          setStatus("请先打开 AI图层导入预览。", "warning");
          return;
        }

        let importPosted = false;
        try {
          await refreshCurrentEditablePreviewAssets();
          setBusy(
            true,
            htmlPreviewHighFidelityCaptureEnabled
              ? "正在使用 Playwright/CDP 高保真捕获…"
              : "正在捕获 AI图层导入预览 DOM…"
          );
          const capturedManifest = await captureHtmlPreviewAsEditableManifest({
            highFidelity: htmlPreviewHighFidelityCaptureEnabled
          });
          const manifest = await prepareEditableManifestForFigma(
            capturedManifest,
            ensurePngOrJpegDataUrl
          );
          if (figExportUiMode.downloadsFig) {
            setBusy(true, "正在生成可导入 Figma 的 .fig 文件…");
            await downloadFigManifest("editable", manifest);
            setStatus("设计稿 .fig 已开始下载。", "success");
            return;
          }
          setBusy(true, "正在发送可编辑图层到 Figma…");
          const requestId = beginFigmaImportRequest();
          parent.postMessage(
            {
              pluginMessage: {
                type: "create-editable-design-screen",
                requestId,
                manifest
              }
            },
            "*"
          );
          importPosted = true;
        } catch (error) {
          console.error("导入 H5 到 Figma 失败。", error);
          setStatus(
            `${figExportUiMode.downloadsFig ? "下载设计稿 .fig" : "导入 Figma"}失败：${error.message || String(error)}`,
            "error"
          );
        } finally {
          if (!importPosted) setBusy(false);
        }
      }

      async function downloadSliceFig() {
        if (!getCurrentManifest()) return;
        setBusy(true, "正在构建切图 .fig…");
        try {
          const manifest = await buildPlacementManifest(getCurrentManifest());
          setBusy(true, "正在生成可导入 Figma 的切图 .fig…");
          await downloadFigManifest("slice", manifest);
          setStatus("切图 .fig 已开始下载。", "success");
        } catch (error) {
          console.error("下载切图 .fig 失败。", error);
          setStatus(`下载切图 .fig 失败：${error.message || String(error)}`, "error");
        } finally {
          setBusy(false);
        }
      }

      async function downloadFigManifest(kind, manifest) {
        const result = await requestFigExport({ kind, manifest }, { fetchBackend });
        triggerBlobDownload(result.blob, result.filename);
      }

      async function captureHtmlPreviewWithWebToFigma(doc = htmlPreviewFrame.contentDocument) {
        if (!doc) {
          throw new Error("无法读取 AI图层导入预览 iframe");
        }
        const screenElement = doc.querySelector(".screen") || doc.body;
        if (!screenElement) {
          throw new Error("AI图层导入预览里没有可捕获的画板");
        }
        await ensureWebToFigmaCaptureRuntime(doc);
        const rawCapture = await doc.defaultView.figma.captureRawForDesign(".screen");
        const capture = typeof rawCapture === "string" ? JSON.parse(rawCapture) : rawCapture;
        if (!capture?.root?.rect) {
          throw new Error("web-to-figma 没有返回有效 DOM 捕获数据");
        }
        return capture;
      }

      async function captureHtmlPreviewWithPlaywright(doc, screen) {
        if (!doc?.documentElement) {
          throw new Error("无法读取高保真捕获页面");
        }
        const response = await fetchBackend("/api/design/capture-figma", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            html: `<!doctype html>\n${doc.documentElement.outerHTML}`,
            width: screen.width,
            height: screen.height
          })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(
            result.error || `Playwright 高保真捕获失败：${response.status}`
          );
        }
        if (!result.capture?.root?.rect) {
          throw new Error("Playwright 高保真捕获没有返回有效 DOM 数据");
        }
        return result.capture;
      }

      async function ensureWebToFigmaCaptureRuntime(doc) {
        const win = doc.defaultView;
        if (win?.figma?.captureRawForDesign) {
          return;
        }
        const runtime = document.getElementById("webToFigmaCaptureRuntime")?.textContent;
        if (!runtime) {
          throw new Error("web-to-figma capture runtime 未加载");
        }
        const script = doc.createElement("script");
        script.textContent = runtime;
        doc.documentElement.appendChild(script);
        script.remove();
        await new Promise((resolve) => win.requestAnimationFrame(() => resolve()));
        if (!win.figma?.captureRawForDesign) {
          throw new Error("web-to-figma capture runtime 初始化失败");
        }
      }

      function mapWebToFigmaCaptureToEditableManifest(capture, { fixedSize = false } = {}) {
        const root = capture.root;
        const rootRect = root.rect;
        const targetWidth = getCurrentManifest().screen.width;
        const targetHeight = getCurrentManifest().screen.height;
        if (fixedSize) {
          assertFixedCaptureRootSize(rootRect, {
            width: targetWidth,
            height: targetHeight
          });
        }
        const scaleX = fixedSize ? 1 : targetWidth / rootRect.width;
        const scaleY = fixedSize ? 1 : targetHeight / rootRect.height;
        const nodes = [];
        const assets = capture.assets || {};
        const seenReferenceAssetIds = new Set();
        const activeReferenceAssets = getActiveResultImage()?.sliceManifest?.assets || [];
        const referenceAssetById = new Map(activeReferenceAssets.map((asset) => [String(asset?.id || ""), asset]));
        const rootFill = extractSolidCssColor(root.styles?.backgroundColor) || "#F7F8FA";
        const rootGradient = parseFigmaCompatibleCssGradient(root.styles);
        let activeCaptureZIndex = 0;
        let captureOrder = 0;

        const pushNode = (node) => {
          if (!node) {
            return;
          }
          if (node.width < 1 || node.height < 1) {
            return;
          }
          if (node.x > targetWidth || node.y > targetHeight || node.x + node.width < 0 || node.y + node.height < 0) {
            return;
          }
          const explicitCaptureOrder = Number(node.captureOrder);
          nodes.push({
            ...node,
            captureZIndex: Number.isFinite(Number(node.captureZIndex))
              ? Number(node.captureZIndex)
              : activeCaptureZIndex,
            captureOrder: Number.isFinite(explicitCaptureOrder)
              ? explicitCaptureOrder
              : captureOrder++
          });
        };

        const toBox = (rect) => {
          if (!rect || !rect.width || !rect.height) {
            return null;
          }
          return {
            x: Math.round((rect.x - rootRect.x) * scaleX),
            y: Math.round((rect.y - rootRect.y) * scaleY),
            width: Math.round(rect.width * scaleX),
            height: Math.round(rect.height * scaleY)
          };
        };

        const visit = (node, parent = null, inheritedZIndex = 0, inheritedSemanticGroup = null) => {
          if (!node) {
            return;
          }
          if (node.nodeType === 3) {
            const text = String(node.text || "").replace(/\s+/g, " ").trim();
            const style = parent?.styles || {};
            activeCaptureZIndex = readCapturedZIndex(style, inheritedZIndex);
            const box = toBox(node.rect);
            const pushCapturedNode = (definition) => pushNode(inheritedSemanticGroup
              ? {
                  ...definition,
                  semanticGroupId: inheritedSemanticGroup.id,
                  semanticGroupName: inheritedSemanticGroup.name
                }
              : definition);
            if (text && box) {
              const fontSize = Number.parseFloat(style.fontSize || "16");
              const lineHeight = parseCssLineHeight(style, fontSize);
              const textBox = sizeCapturedTextBox({
                width: node.rect.width,
                height: node.rect.height,
                fontSize,
                lineHeight,
                scaleX,
                scaleY
              });
              const textPosition = positionCapturedTextBox({
                x: node.rect.x,
                y: node.rect.y,
                height: node.rect.height,
                lineHeight,
                lineCount: node.lineCount,
                rootX: rootRect.x,
                rootY: rootRect.y,
                scaleX,
                scaleY
              });
              const arrowIconName = inferArrowIconFromText(text);
              if (arrowIconName) {
                const iconSize = Math.max(
                  8,
                  Math.round(Math.max(box.width, box.height, fontSize * Math.max(scaleX, scaleY)))
                );
                pushCapturedNode({
                  type: "icon",
                  name: safeLayerName(`web_${arrowIconName}`),
                  iconName: arrowIconName,
                  x: box.x,
                  y: box.y,
                  width: Math.max(box.width, iconSize),
                  height: Math.max(box.height, iconSize),
                  color: extractSolidCssColor(style.color) || "#111318",
                  opacity: clampNumber(Number(style.opacity), 0.05, 1, 1),
                  strokeWidth: Math.max(1.5, Math.min(3.5, iconSize * 0.09))
                });
              } else {
                pushCapturedNode({
                  type: "text",
                  name: safeLayerName(parent?.owningReactComponent || parent?.tag || "web_text"),
                  text: text.length > 160 ? `${text.slice(0, 157)}...` : text,
                  x: textPosition.x,
                  y: textPosition.y,
                  width: textBox.width,
                  height: textBox.height,
                  fontSize: Math.max(8, Math.round(fontSize * scaleY)),
                  fontWeight: normalizeCssFontWeight(style.fontWeight || "400"),
                  lineHeight: Math.max(10, Math.round(lineHeight * scaleY)),
                  color: extractSolidCssColor(style.color) || "#111318",
                  opacity: clampNumber(Number(style.opacity), 0.05, 1, 1)
                });
              }
            }
            return;
          }
          if (node.nodeType !== 1) {
            return;
          }
          const style = node.styles || {};
          const nodeZIndex = readCapturedZIndex(style, inheritedZIndex);
          const semanticGroup = resolveCapturedSemanticGroup(node, inheritedSemanticGroup);
          const pushCapturedNode = (definition) => pushNode(semanticGroup
            ? {
                ...definition,
                semanticGroupId: semanticGroup.id,
                semanticGroupName: semanticGroup.name
              }
            : definition);
          activeCaptureZIndex = nodeZIndex;
          if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity || 1) <= 0.01) {
            return;
          }
          const isRoot = node === root;
          const box = toBox(node.rect);
          if (!isRoot && box) {
            const tag = String(node.tag || "").toLowerCase();
            const cssChevronIconName = inferCssChevronIcon(node);
            if (cssChevronIconName) {
              const iconSize = Math.max(8, Math.round(Math.max(box.width, box.height)));
              pushCapturedNode({
                type: "icon",
                name: safeLayerName(`web_${cssChevronIconName}`),
                iconName: cssChevronIconName,
                x: box.x,
                y: box.y,
                width: iconSize,
                height: iconSize,
                color: extractSolidCssColor(style.borderTopColor) || "#111318",
                opacity: clampNumber(Number(style.opacity), 0.05, 1, 1),
                strokeWidth: Math.max(1.5, Math.min(3.5, Number.parseFloat(style.borderTopWidth || "2") * scaleX))
              });
              return;
            }
            const imageUrl = getWebToFigmaElementImageUrl(node, assets);
            const referenceAssetId = getWebToFigmaReferenceAssetId(node, imageUrl);
            if (referenceAssetId) {
              seenReferenceAssetIds.add(referenceAssetId);
            }
            if (fixedSize && tag === "img" && referenceAssetId) {
              const sourceAsset = referenceAssetById.get(referenceAssetId);
              const authoritativeNode = createFastAuthoritativeAssetNode(
                sourceAsset,
                getSliceRadius(sourceAsset, getCurrentManifest()?.screen),
                nodeZIndex
              );
              if (authoritativeNode) {
                authoritativeNode.name = safeLayerName(authoritativeNode.name);
                pushCapturedNode(authoritativeNode);
                return;
              }
            }
            if (isSvgDataUrl(imageUrl)) {
              pushCapturedNode({
                type: "svg",
                name: safeLayerName(node.attributes?.alt || node.attributes?.id || referenceAssetId || node.owningReactComponent || tag || "web_svg"),
                svgData: decodeSvgDataUrl(imageUrl),
                x: box.x,
                y: box.y,
                width: box.width,
                height: box.height,
                radius: scaleWebToFigmaRadius(style, scaleX, scaleY),
                radii: scaleWebToFigmaRadii(style, scaleX, scaleY),
                sourceAssetId: referenceAssetId || undefined
              });
            } else if (isFigmaImageDataUrl(imageUrl)) {
              pushCapturedNode({
                type: "image",
                name: safeLayerName(node.attributes?.alt || node.attributes?.id || referenceAssetId || node.owningReactComponent || tag || "web_image"),
                dataUrl: imageUrl,
                x: box.x,
                y: box.y,
                width: box.width,
                height: box.height,
                radius: scaleWebToFigmaRadius(style, scaleX, scaleY),
                radii: scaleWebToFigmaRadii(style, scaleX, scaleY),
                scaleMode: cssImageScaleMode(style, referenceAssetId),
                sourceAssetId: referenceAssetId || undefined
              });
            } else if (tag === "svg" && node.content) {
              pushCapturedNode({
                type: "svg",
                name: safeLayerName(node.attributes?.id || node.owningReactComponent || "web_svg"),
                svgData: node.content,
                x: box.x,
                y: box.y,
                width: box.width,
                height: box.height,
                radius: scaleWebToFigmaRadius(style, scaleX, scaleY),
                radii: scaleWebToFigmaRadii(style, scaleX, scaleY),
                sourceAssetId: referenceAssetId || undefined
              });
            } else {
              const backgroundPaint = extractSolidCssPaint(style.backgroundColor);
              const background = backgroundPaint?.color || "";
              const gradient = node.editableGradient || parseFigmaCompatibleCssGradient(style);
              const clipPath = style.clipPath || style["clip-path"] || "";
              const clipPathSvg = (background || gradient) && clipPath
                ? createCssClipPathSvg(
                  clipPath,
                  box.width,
                  box.height,
                  gradient || background,
                  clampNumber(Number(style.opacity), 0, 1, 1) * (gradient ? 1 : (backgroundPaint?.opacity ?? 1))
                )
                : "";
              const borderWidth = Math.max(0, Number.parseFloat(style.borderTopWidth || "0"));
              const borderColor = borderWidth > 0 ? extractSolidCssColor(style.borderTopColor) : "";
              const hasShadow = style.boxShadow && style.boxShadow !== "none";
              if (clipPathSvg) {
                pushCapturedNode({
                  type: "svg",
                  name: safeLayerName(node.attributes?.id || node.owningReactComponent || tag || "web_clip_path"),
                  svgData: clipPathSvg,
                  x: box.x,
                  y: box.y,
                  width: box.width,
                  height: box.height
                });
              } else if (background || gradient || borderColor || hasShadow) {
                pushCapturedNode({
                  type: "rect",
                  name: safeLayerName(node.attributes?.id || node.owningReactComponent || tag || "web_shape"),
                  x: box.x,
                  y: box.y,
                  width: box.width,
                  height: box.height,
                  radius: scaleWebToFigmaRadius(style, scaleX, scaleY),
                  radii: scaleWebToFigmaRadii(style, scaleX, scaleY),
                  fill: background || null,
                  gradient,
                  opacity: clampNumber(Number(style.opacity), 0, 1, 1) * (backgroundPaint?.opacity ?? 1),
                  stroke: borderColor || undefined,
                  strokeWidth: borderColor ? Math.max(1, Math.round(borderWidth * scaleX)) : undefined,
                  shadow: hasShadow ? parseCssBoxShadow(style.boxShadow, scaleY) : undefined
                });
              }
            }
          }
          for (const child of node.childNodes || []) {
            visit(child, node, nodeZIndex, semanticGroup);
          }
        };

        visit(root);
        appendMissingReferenceAssetNodes(pushNode, seenReferenceAssetIds, activeHtmlPreviewAssets.length);
        const dedupedNodes = dedupeReferenceAssetNodes(nodes);
        const stackedNodes = sortEditableNodesByStackingOrder(dedupedNodes);
        const sourceImage = getActiveResultImage()?.dataUrl
          ? {
              dataUrl: getActiveResultImage().dataUrl,
              name: "source_image_reference.png"
            }
          : null;

        return {
          version: "editable-design-experiment-0.4",
          metadata: {
            mode: "web-to-figma-capture-adapter",
            source: "h5-preview",
            nodeCount: stackedNodes.length,
            previewWidth: Math.round(rootRect.width),
            previewHeight: Math.round(rootRect.height),
            upstream: "Paidax01/web-to-figma capture.js"
          },
          screen: {
            name: "editable_design_web_to_figma_capture",
            width: targetWidth,
            height: targetHeight,
            fill: rootFill,
            gradient: rootGradient,
            clipsContent: true
          },
          sourceImage,
          nodes: stackedNodes
        };
      }

      function readCapturedZIndex(style, inheritedZIndex = 0) {
        return resolveCapturedZIndex(style, inheritedZIndex);
      }

      function getWebToFigmaElementImageUrl(node, assets) {
        const tag = String(node.tag || "").toLowerCase();
        const attrs = node.attributes || {};
        const baseHref = htmlPreviewFrame.contentWindow?.location?.href || window.location.href;
        if (tag === "img") {
          return resolveWebToFigmaAssetDataUrl(attrs.currentSrc || attrs.src || "", assets, baseHref);
        }
        const backgroundUrl = extractCssUrl(readCssBackground(node.styles));
        if (backgroundUrl) {
          return resolveWebToFigmaAssetDataUrl(backgroundUrl, assets, baseHref);
        }
        return "";
      }

      function getWebToFigmaReferenceAssetId(node, imageUrl = "") {
        const attrs = node?.attributes || {};
        const explicitId = String(
          attrs["data-reference-asset"] ||
          attrs.dataReferenceAsset ||
          attrs["data-asset-id"] ||
          attrs.dataAssetId ||
          ""
        ).trim();
        if (explicitId) {
          return explicitId;
        }
        if (!imageUrl) {
          return "";
        }
        const assetList = getActiveResultImage()?.sliceManifest?.assets || [];
        const matchedAsset = assetList.find((asset) => {
          if (!asset || asset.selected === false) {
            return false;
          }
          const assetImage = asset.svgData ? svgTextToDataUrl(asset.svgData) : asset.dataUrl;
          return assetImage && assetImage === imageUrl;
        });
        return String(matchedAsset?.id || "");
      }

      function appendMissingReferenceAssetNodes(pushNode, seenReferenceAssetIds, referenceAssetCount = 0) {
        const activeImage = getActiveResultImage();
        const assetList = activeImage?.sliceManifest?.assets || [];
        const activeIds = new Set(activeHtmlPreviewAssets.map((asset) => String(asset?.id || "")));
        for (const [assetIndex, asset] of assetList.entries()) {
          if (
            !asset?.placement
            || asset.selected === false
            || !activeIds.has(String(asset.id || ""))
            || seenReferenceAssetIds.has(String(asset.id || ""))
          ) {
            continue;
          }
          const node = createFastAuthoritativeAssetNode(
            asset,
            getSliceRadius(asset, getCurrentManifest()?.screen),
            0
          );
          if (!node) continue;
          node.name = safeLayerName(node.name);
          // A missing reference anchor has no DOM paint order. Keep it below
          // captured layers so a full-screen fallback background cannot cover them.
          if (referenceAssetCount > 0) {
            node.captureOrder = assetIndex - referenceAssetCount;
          }
          pushNode(node);
        }
      }

      async function captureHtmlPreviewAsEditableManifest({
        highFidelity = false
      } = {}) {
        const screen = getCurrentManifest()?.screen;
        if (!screen?.width || !screen?.height || !activeHtmlPreviewResult?.canonicalHtml) {
          throw new Error("导入缺少画板或 HTML 预览数据");
        }
        await waitForHtmlPreviewReady();
        const doc = await getFastPreviewCaptureDocument(htmlPreviewFrame, screen, 5000, 25);
        const resourceWaits = [...doc.images].map((image) => image.complete
          ? Promise.resolve()
          : new Promise((resolve) => {
              image.addEventListener("load", resolve, { once: true });
              image.addEventListener("error", resolve, { once: true });
            }));
        if (doc.fonts?.ready) resourceWaits.push(doc.fonts.ready);
        await waitForFastCaptureStep(Promise.all(resourceWaits), 1500);
        const nextPaint = new Promise((resolve) => {
          if (typeof htmlPreviewFrame.contentWindow?.requestAnimationFrame === "function") {
            htmlPreviewFrame.contentWindow.requestAnimationFrame(() => resolve());
            return;
          }
          resolve();
        });
        await waitForFastCaptureStep(nextPaint, 250);
        const cleanupCapturePseudos = highFidelity
          ? () => {}
          : materializeVisibleCapturePseudos(
            doc,
            doc.querySelector(".screen")
          );
        try {
          return await runFastVendorCapture({
            screen,
            captureRaw: () => highFidelity
              ? captureHtmlPreviewWithPlaywright(doc, screen)
              : captureHtmlPreviewWithWebToFigma(doc),
            mapCapture: (capture) => mapWebToFigmaCaptureToEditableManifest(capture, { fixedSize: true }),
            timeoutMs: highFidelity ? 15000 : 8000
          });
        } finally {
          cleanupCapturePseudos();
        }
      }

      async function requestEditableDesignHtmlPreview(signal, progressId = "", localAssets = null) {
        const activeImage = getActiveResultImage();
        if (!activeImage?.dataUrl) {
          throw new Error("没有可预览的当前设计稿");
        }
        const resolvedLocalAssets = localAssets
          || await collectEditableReferenceAssets(activeImage);
        const referenceAssets = createEditableAssetDescriptors(resolvedLocalAssets);

        const response = await fetchBackend("/api/design/reconstruct-h5", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal,
          body: JSON.stringify({
            imageDataUrl: activeImage.dataUrl,
            sourceImageName: activeImage.id || `design-${getActiveResultIndex() + 1}.png`,
            referenceAssets,
            prompt: promptInput.value.trim() || getCurrentManifest().sourcePrompt || "",
            width: getCurrentManifest().screen.width,
            height: getCurrentManifest().screen.height,
            ratio: getCurrentRatio(),
            progressId
          })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(result.error || `H5 preview request failed: ${response.status}`);
        }
        if (!isSupportedHtmlPreviewResult(result)) {
          throw new Error("本地服务仍在运行旧版 AI 图层导入，请重启 npm run api 后重试");
        }
        return result;
      }

  function resetPreviewCache() {
    if (editablePreviewController) {
      editablePreviewController.abort();
      editablePreviewController = null;
      editablePreviewProgressId = "";
      closeEditablePreviewLoadingDialog();
    }
    activeEditablePreviewRequestId = 0;
    htmlPreviewCache = createEmptyHtmlPreviewCache();
    activeHtmlPreviewResult = null;
    activeHtmlPreviewAssets = [];
  }

  function bind() {
    htmlPreviewImport.textContent = figExportUiMode.editableLabel;
    editablePreviewCancel.addEventListener("click", () => {
      if (!editablePreviewController) {
        closeEditablePreviewLoadingDialog();
        return;
      }
      editablePreviewCancel.disabled = true;
      editablePreviewCancel.textContent = "正在取消...";
      if (editablePreviewProgressId) {
        fetchBackend(`/api/progress/${encodeURIComponent(editablePreviewProgressId)}/cancel`, { method: "POST" }).catch(() => {});
      }
      editablePreviewController?.abort();
    });
    editablePreviewRetry.addEventListener("click", () => {
      if (editablePreviewController) return;
      previewEditableDesignHtml(true);
    });
    bindHtmlPreviewInspectorControls();
    htmlPreviewClose.addEventListener("click", closeHtmlPreview);
    htmlPreviewFrame.addEventListener("load", () => {
      if (!htmlPreviewDialog.classList.contains("open")) return;
      const sequence = htmlPreviewLoadSequence;
      htmlPreviewReadyPromise = initializeLoadedHtmlPreview(sequence);
      htmlPreviewReadyPromise.catch((error) => {
        if (sequence !== htmlPreviewLoadSequence) return;
        console.error("AI图层导入预览初始化失败。", error);
        setStatus(error.message || String(error), "error");
      });
    });
    htmlPreviewImport.addEventListener("click", async () => {
      await importHtmlPreviewToFigma();
    });
    htmlPreviewImportSettings.addEventListener("click", (event) => {
      event.stopPropagation();
      const willOpen = htmlPreviewImportSettingsPopover.hidden;
      htmlPreviewImportSettingsPopover.hidden = !willOpen;
      htmlPreviewImportSettings.setAttribute(
        "aria-expanded",
        String(willOpen)
      );
    });
    htmlPreviewHighFidelityCapture.addEventListener("change", () => {
      htmlPreviewHighFidelityCaptureEnabled = htmlPreviewHighFidelityCapture.checked;
    });
    document.addEventListener("click", (event) => {
      if (
        htmlPreviewImportSettingsPopover.hidden
        || htmlPreviewImportSettingsGroup.contains(event.target)
      ) {
        return;
      }
      closeHtmlPreviewImportSettings();
    });
    document.addEventListener("keydown", (event) => {
      if (
        event.key === "Escape"
        && !htmlPreviewImportSettingsPopover.hidden
      ) {
        closeHtmlPreviewImportSettings();
        htmlPreviewImportSettings.focus();
      }
    });
    htmlPreviewRegenerate.addEventListener("click", async () => {
      await previewEditableDesignHtml(true);
    });
    htmlPreviewDownload.addEventListener("click", async () => {
      await downloadEditableHtmlZip();
    });
    htmlPreviewDialog.addEventListener("click", (event) => {
      if (event.target === htmlPreviewDialog) {
        closeHtmlPreview();
      }
    });
  }

  return {
    bind,
    close: closeHtmlPreview,
    closeImportSettings: closeHtmlPreviewImportSettings,
    downloadEditableHtmlZip,
    downloadSliceFig,
    getCache: () => htmlPreviewCache,
    importToFigma: importHtmlPreviewToFigma,
    isPreviewLoadingBlocking: () => editablePreviewLoadingDialog.classList.contains("open")
      && editablePreviewLoadingDialog.dataset.state !== "error",
    isPreviewRunning: () => Boolean(editablePreviewController),
    previewEditableDesign: previewEditableDesignHtml,
    resetCache: resetPreviewCache,
    restoreCache: (source) => {
      htmlPreviewCache = normalizeHtmlPreviewCache(structuredClone(source));
      activeHtmlPreviewResult = null;
      activeHtmlPreviewAssets = [];
    }
  };
}
