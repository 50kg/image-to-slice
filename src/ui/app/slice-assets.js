export function createSliceAssets({
  getCurrentManifest,
  getActiveResultIndex,
  getActiveResultImage,
  getActiveSliceAsset,
  getSelectedSliceAssets,
  getSliceEditor,
  getActiveSliceId,
  setActiveSliceId,
  getAiCompletePreview,
  setAiCompletePreview,
  getSliceSettingsId,
  setSliceSettingsId,
  getSliceSettingsPosition,
  storeSliceSettingsPosition,
  getSliceSelectionAnchorId,
  setSliceSelectionAnchorId,
  getCutReorderDrag,
  setCutReorderDrag,
  getSliceClipboard,
  selectedSliceIds,
  sliceCropVersions,
  sliceUndoStack,
  sliceRedoStack,
  cutGrid,
  cutSection,
  resultGrid,
  exportSlicesButton,
  transparentAllButton,
  toggleAllSlicesButton,
  repairPreviewButton,
  sliceSettingsDrawer,
  sliceSettingsBody,
  sliceSettingsTitle,
  refreshSliceVisibility,
  selectOnlySlice,
  isSliceSelected,
  scheduleWorkspaceDraftSave,
  renderSliceOverlay,
  setStatus,
  setBusy,
  triggerBlobDownload,
  restoreSliceTransparency,
  restoreSliceSvg,
  updateSelectedSliceGeometry,
  updateSelectedSliceCornerRadius,
  formatSliceRadiiLabel,
  positionCutActionMenu,
  selectSliceRange,
  toggleSliceSelection,
  cancelSliceAiRequest,
  makeSliceTransparent,
  makeSliceAiTransparent,
  convertSliceToSvg,
  redrawSliceToSvg,
  makeSliceAiComplete,
  getSliceOverlapRegions
}) {

      function renderCutModules(manifest, animateReorder = false) {
        if (!manifest?.resultImages?.length) {
          renderEmptyCutModules();
          return;
        }
        cutSection.classList.add("open");
        const activeImage = getActiveResultImage();
        const previousImageId = cutGrid.dataset.resultImageId;
        const scrollTop = previousImageId === activeImage.id ? cutGrid.scrollTop : 0;
        cutGrid.dataset.resultImageId = activeImage.id;
        ensureImageSliceState(activeImage);
        const assets = activeImage.sliceManifest.assets;
        exportSlicesButton.disabled = assets.length === 0;
        transparentAllButton.disabled = assets.length === 0 || assets.every((asset) => asset.transparent);
        toggleAllSlicesButton.disabled = assets.length === 0;
        repairPreviewButton.disabled = assets.length === 0;
        toggleAllSlicesButton.textContent = assets.length > 0 && assets.every((asset) => asset.hidden) ? "全部显示" : "全部隐藏";
        if (assets.length === 0) {
          closeSliceSettingsDrawer();
          cutGrid.innerHTML = `<div class="cut-empty">还没有切图区域</div>`;
          return;
        }
        const displayAssets = [...assets].reverse();
        cutGrid.innerHTML = displayAssets.map((asset, index) => `
          <div class="cut-item${isSliceSelected(asset.id) ? " active" : ""}${asset.aiProcessing ? " ai-processing" : ""}${asset.auditFailed ? " audit-failed" : ""}" data-slice-id="${asset.id}" draggable="${asset.aiProcessing ? "false" : "true"}">
            <img class="cut-thumb" src="${asset.dataUrl}" alt="${escapeHtml(asset.name)}" data-slice-id="${asset.id}" draggable="false" style="border-radius:${getSliceRadiiCssValue(asset, getCurrentManifest()?.screen)};" />
            <div class="cut-meta">
              <span class="cut-name">${assets.length - index}. ${escapeHtml(asset.name)}</span>
              <span class="cut-size">${asset.placement.width}px × ${asset.placement.height}px${formatSliceRadiiLabel(asset)}${asset.transparent ? " · 透明 PNG" : ""}${asset.auditFailed ? " · 审计失败 · 需手动调整" : ""}${asset.aiTransparent ? " · AI 透明" : ""}${getAiInpaintTypeLabel(asset) ? ` · ${getAiInpaintTypeLabel(asset)}` : ""}${asset.svgData ? " · SVG" : ""}${asset.aiRedrawn ? " · AI 重绘" : ""}</span>
            </div>
            <details class="cut-action-menu">
              <summary class="cut-action-trigger">透明</summary>
              <div class="cut-action-list">
                <button class="cut-transparent${asset.transparent && !asset.aiTransparent ? " done" : ""}" type="button" data-transparent-slice="${asset.id}"${asset.aiProcessing ? " disabled" : ""}>${asset.transparent && !asset.aiTransparent ? `已透明 ${renderRestoreIcon()}` : "透明"}</button>
                <button class="cut-ai-transparent${asset.aiTransparent ? " done" : ""}" type="button" data-ai-transparent-slice="${asset.id}"${asset.aiProcessing ? " disabled" : ""}>${asset.aiTransparent ? `AI已透明 ${renderRestoreIcon()}` : "AI透明"}</button>
              </div>
            </details>
            <details class="cut-action-menu">
              <summary class="cut-action-trigger">SVG</summary>
              <div class="cut-action-list">
                <button class="cut-svg${asset.svgData && !asset.aiRedrawn ? " done" : ""}" type="button" data-svg-slice="${asset.id}"${asset.aiProcessing ? " disabled" : ""}>${asset.svgData && !asset.aiRedrawn ? `SVG ${renderRestoreIcon()}` : "转 SVG"}</button>
                <button class="cut-redraw${asset.aiRedrawn && asset.svgData ? " done" : ""}" type="button" data-redraw-slice="${asset.id}"${asset.aiProcessing ? " disabled" : ""}>${asset.aiRedrawn && asset.svgData ? `AI SVG ${renderRestoreIcon()}` : "AI 重绘 SVG"}</button>
              </div>
            </details>
            <button class="cut-visibility" type="button" aria-label="${asset.hidden ? "显示" : "隐藏"} ${escapeHtml(asset.name)}" data-toggle-slice="${asset.id}" title="${asset.hidden ? "显示" : "隐藏"}"${asset.aiProcessing ? " disabled" : ""}>${renderVisibilityIcon(asset.hidden)}</button>
            <button class="cut-settings" type="button" data-open-slice-settings="${asset.id}"${asset.aiProcessing ? " disabled" : ""}>设置</button>
            <button class="cut-remove" type="button" aria-label="删除 ${escapeHtml(asset.name)}" data-remove-slice="${asset.id}"${asset.aiProcessing ? " disabled" : ""}>×</button>
            ${asset.aiProcessing ? `<span class="cut-ai-loading"><span class="cut-ai-loading-label">${escapeHtml(asset.aiProcessingLabel || "正在请求 AI 处理切图 · 0s")}</span><button class="cut-ai-cancel" type="button" data-cancel-slice-ai="${asset.id}" aria-label="取消 AI 生成" title="取消 AI 生成"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></span>` : ""}
          </div>
        `).join("");
        const dropIndicator = document.createElement("div");
        dropIndicator.className = "cut-drop-indicator";
        dropIndicator.hidden = true;
        cutGrid.appendChild(dropIndicator);
        requestAnimationFrame(() => {
          cutGrid.scrollTop = scrollTop;
        });
        if (animateReorder) {
          requestAnimationFrame(() => {
            cutGrid.querySelectorAll(".cut-item").forEach((item) => item.classList.add("reordered"));
          });
        }
        cutGrid.querySelectorAll(".cut-action-menu").forEach((menu) => {
          menu.addEventListener("click", (event) => {
            event.stopPropagation();
          });
          menu.addEventListener("toggle", () => {
            if (menu.open) {
              cutGrid.querySelectorAll(".cut-action-menu[open]").forEach((otherMenu) => {
                if (otherMenu !== menu) {
                  otherMenu.open = false;
                }
              });
              requestAnimationFrame(() => positionCutActionMenu(menu));
            }
            requestAnimationFrame(() => {
              if (cutGrid.querySelector(".cut-action-menu[open]")) {
                cutGrid.classList.add("menu-open");
              } else {
                cutGrid.classList.remove("menu-open");
              }
            });
          });
        });
        cutGrid.querySelectorAll("[data-slice-id]").forEach((item) => {
          item.addEventListener("pointerdown", (event) => {
            if (getActiveSliceAsset(item.dataset.sliceId)?.aiProcessing) return;
            if (event.button !== 0 || event.target.closest("button, input, textarea, select, details, .cut-thumb")) return;
            setCutReorderDrag({ pointerId: event.pointerId, sourceId: item.dataset.sliceId, targetId: item.dataset.sliceId, moved: false });
            item.setPointerCapture?.(event.pointerId);
          });
          item.addEventListener("dragstart", (event) => {
            if (getActiveSliceAsset(item.dataset.sliceId)?.aiProcessing) {
              event.preventDefault();
              return;
            }
            item.classList.add("dragging");
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/plain", item.dataset.sliceId);
          });
          item.addEventListener("dragend", () => {
            item.classList.remove("dragging");
            cutGrid.querySelectorAll(".drag-over").forEach((target) => target.classList.remove("drag-over"));
          });
          item.addEventListener("dragover", (event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            if (event.currentTarget !== item) return;
            item.classList.add("drag-over");
          });
          item.addEventListener("dragleave", () => item.classList.remove("drag-over"));
          item.addEventListener("drop", (event) => {
            event.preventDefault();
            item.classList.remove("drag-over");
            const sourceId = event.dataTransfer.getData("text/plain");
            reorderSliceAsset(sourceId, item.dataset.sliceId);
          });
          item.addEventListener("click", (event) => {
            if (event.target.closest("[data-remove-slice]")) {
              return;
            }
            const shouldSyncDrawer = sliceSettingsDrawer.classList.contains("open");
            if (event.shiftKey) {
              selectSliceRange(item.dataset.sliceId, displayAssets.map((asset) => asset.id), event.metaKey || event.ctrlKey);
            } else if (event.metaKey || event.ctrlKey) {
              toggleSliceSelection(item.dataset.sliceId);
            } else {
              selectOnlySlice(item.dataset.sliceId);
            }
            if (shouldSyncDrawer) {
              setSliceSettingsId(getActiveSliceId());
            }
            const card = resultGrid.querySelector(".result-card.slice-mode");
            const layer = card?.querySelector(".slice-layer");
            const image = card?.querySelector(".result-canvas img");
            if (card && layer && image) {
              renderSliceOverlay(card, layer, image);
            }
            renderCutModules(manifest);
            if (shouldSyncDrawer) {
              renderSliceSettingsDrawer();
            }
          });
          item.addEventListener("contextmenu", (event) => {
            if (getActiveSliceAsset(item.dataset.sliceId)?.aiProcessing) return;
            event.preventDefault();
            if (!isSliceSelected(item.dataset.sliceId)) {
              selectOnlySlice(item.dataset.sliceId);
            } else {
              setActiveSliceId(item.dataset.sliceId);
            }
            refreshSliceVisibility();
            renderCutModules(manifest);
            openSliceSettingsDrawer(getActiveSliceId());
          });
        });
        cutGrid.querySelectorAll(".cut-thumb").forEach((thumb) => {
          thumb.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            getSliceEditor().open(thumb.dataset.sliceId);
          });
        });
        cutGrid.querySelectorAll("[data-remove-slice]").forEach((button) => {
          button.addEventListener("click", () => {
            removeSliceAsset(button.dataset.removeSlice);
          });
        });
        cutGrid.querySelectorAll("[data-cancel-slice-ai]").forEach((button) => {
          button.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            cancelSliceAiRequest(button.dataset.cancelSliceAi);
          });
        });
        cutGrid.querySelectorAll("[data-toggle-slice]").forEach((button) => {
          button.addEventListener("click", (event) => {
            event.stopPropagation();
            const asset = getActiveSliceAsset(button.dataset.toggleSlice);
            if (!asset) return;
            recordSliceHistory();
            asset.hidden = !asset.hidden;
            scheduleWorkspaceDraftSave();
            refreshSliceVisibility();
            renderCutModules(getCurrentManifest());
          });
        });
        cutGrid.querySelectorAll("[data-open-slice-settings]").forEach((button) => {
          button.addEventListener("click", (event) => {
            event.stopPropagation();
            if (!isSliceSelected(button.dataset.openSliceSettings)) {
              selectOnlySlice(button.dataset.openSliceSettings);
            } else {
              setActiveSliceId(button.dataset.openSliceSettings);
            }
            refreshSliceVisibility();
            renderCutModules(getCurrentManifest());
            openSliceSettingsDrawer(getActiveSliceId());
          });
        });
        cutGrid.querySelectorAll("[data-transparent-slice]").forEach((button) => {
          button.addEventListener("click", async (event) => {
            event.stopPropagation();
            button.closest(".cut-action-menu")?.removeAttribute("open");
            const asset = getActiveSliceAsset(button.dataset.transparentSlice);
            if (asset?.transparent && !asset.aiTransparent) {
              restoreSliceTransparency(asset);
            } else {
              await makeSliceTransparent(button.dataset.transparentSlice);
            }
          });
        });
        cutGrid.querySelectorAll("[data-ai-transparent-slice]").forEach((button) => {
          button.addEventListener("click", async (event) => {
            event.stopPropagation();
            button.closest(".cut-action-menu")?.removeAttribute("open");
            const asset = getActiveSliceAsset(button.dataset.aiTransparentSlice);
            if (asset?.aiTransparent) {
              restoreSliceTransparency(asset);
            } else {
              await makeSliceAiTransparent(button.dataset.aiTransparentSlice);
            }
          });
        });
        cutGrid.querySelectorAll("[data-svg-slice]").forEach((button) => {
          button.addEventListener("click", async (event) => {
            event.stopPropagation();
            button.closest(".cut-action-menu")?.removeAttribute("open");
            const asset = getActiveSliceAsset(button.dataset.svgSlice);
            if (asset?.svgData && !asset.aiRedrawn) {
              restoreSliceSvg(asset);
            } else {
              await convertSliceToSvg(button.dataset.svgSlice);
            }
          });
        });
        cutGrid.querySelectorAll("[data-redraw-slice]").forEach((button) => {
          button.addEventListener("click", async (event) => {
            event.stopPropagation();
            button.closest(".cut-action-menu")?.removeAttribute("open");
            const asset = getActiveSliceAsset(button.dataset.redrawSlice);
            if (asset?.aiRedrawn && asset.svgData) {
              restoreSliceSvg(asset);
            } else {
              await redrawSliceToSvg(button.dataset.redrawSlice);
            }
          });
        });
      }

      function renderRestoreIcon() {
        return `<svg viewBox="0 0 24 24" aria-label="还原"><path d="M9 7H4v-5"/><path d="M4.5 7.5A9 9 0 1 1 3 15"/></svg>`;
      }

      function renderVisibilityIcon(hidden) {
        return hidden
          ? `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 3l18 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M10.6 5.2A9.8 9.8 0 0 1 12 5c5.4 0 9 7 9 7a16.7 16.7 0 0 1-2.3 3.2M6.2 6.2C4.1 7.7 3 10 3 12c0 0 3.6 7 9 7 1.4 0 2.7-.5 3.8-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`
          : `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 12s3.6-7 9-7 9 7 9 7-3.6 7-9 7-9-7-9-7Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.8"/></svg>`;
      }

      function renderSliceNumberControl(asset, field, label, value) {
        const min = field === "radius" ? 0 : (field === "x" || field === "y" ? 0 : 1);
        const max = getSliceFieldMax(asset, field, getCurrentManifest()?.screen);
        const hasSharedValue = value !== null && value !== undefined;
        return `
          <label class="slice-settings-field">
            <span>${label}</span>
            <input type="number" inputmode="numeric" min="${min}" max="${max}" step="1" value="${hasSharedValue ? Math.round(Number(value) || 0) : ""}"${hasSharedValue ? "" : ' placeholder="多个值"'} data-slice-id="${asset.id}" data-slice-field="${field}" />
          </label>
        `;
      }

      function renderSliceCornerControl(asset, corner, label, value) {
        const hasSharedValue = value !== null && value !== undefined;
        return `
          <label class="slice-settings-field">
            <span>${label}</span>
            <input type="number" inputmode="numeric" min="0" max="${getSliceFieldMax(asset, "radius", getCurrentManifest()?.screen)}" step="1" value="${hasSharedValue ? Math.round(Number(value) || 0) : ""}"${hasSharedValue ? "" : ' placeholder="多个值"'} data-slice-id="${asset.id}" data-slice-corner="${corner}" />
          </label>
        `;
      }

      function openSliceSettingsDrawer(id) {
        const asset = getActiveSliceAsset(id);
        if (!asset) {
          closeSliceSettingsDrawer();
          return;
        }
        if (!isSliceSelected(id)) {
          selectOnlySlice(id);
        } else {
          setActiveSliceId(id);
        }
        setSliceSettingsId(id);
        renderSliceSettingsDrawer();
        if (getSliceSettingsPosition()) {
          setSliceSettingsPosition(getSliceSettingsPosition());
        } else {
          sliceSettingsDrawer.style.left = "";
          sliceSettingsDrawer.style.top = "";
          sliceSettingsDrawer.style.right = "20px";
        }
        sliceSettingsDrawer.classList.add("open");
        sliceSettingsDrawer.setAttribute("aria-hidden", "false");
      }

      function closeSliceSettingsDrawer(preserveAiCompletePreview = false) {
        if (getAiCompletePreview() && !preserveAiCompletePreview) {
          setAiCompletePreview(null);
          refreshSliceVisibility();
        }
        setSliceSettingsId(null);
        sliceSettingsDrawer.classList.remove("open");
        sliceSettingsDrawer.setAttribute("aria-hidden", "true");
      }

      function clampSliceSettingsPosition(left, top, width, height) {
        const margin = 12;
        const maxLeft = Math.max(margin, window.innerWidth - width - margin);
        const maxTop = Math.max(margin, window.innerHeight - height - margin);
        return {
          left: Math.round(clampNumber(left, margin, maxLeft, margin)),
          top: Math.round(clampNumber(top, margin, maxTop, margin))
        };
      }

      function setSliceSettingsPosition(position) {
        const rect = sliceSettingsDrawer.getBoundingClientRect();
        const next = clampSliceSettingsPosition(position.left, position.top, rect.width || 340, rect.height || 360);
        storeSliceSettingsPosition(next);
        sliceSettingsDrawer.style.left = `${next.left}px`;
        sliceSettingsDrawer.style.top = `${next.top}px`;
        sliceSettingsDrawer.style.right = "auto";
      }

      function renderSliceSettingsDrawer() {
        const selectedAssets = getSelectedSliceAssets();
        const asset = selectedAssets.find((entry) => entry.id === (getSliceSettingsId() || getActiveSliceId())) || selectedAssets[0];
        if (!asset || selectedAssets.length === 0) {
          closeSliceSettingsDrawer();
          return;
        }
        const isMultiSelection = selectedAssets.length > 1;
        const isAnyProcessing = selectedAssets.some((entry) => entry.aiProcessing);
        const hasLockedGeometry = selectedAssets.some((entry) => isLockedAiCompleteAsset(entry));
        const getSharedValue = (field) => {
          const values = selectedAssets.map((entry) => field === "radius" ? getSliceRadius(entry, getCurrentManifest()?.screen) : entry.placement[field]);
          return values.every((value) => value === values[0]) ? values[0] : null;
        };
        const getSharedCornerValue = (corner) => {
          const values = selectedAssets.map((entry) => getSliceRadii(entry, getCurrentManifest()?.screen)[corner]);
          return values.every((value) => value === values[0]) ? values[0] : null;
        };
        sliceSettingsTitle.textContent = isMultiSelection ? `已选择 ${selectedAssets.length} 个切图` : asset.name;
        sliceSettingsBody.innerHTML = `
          <label class="slice-settings-field slice-settings-name-field">
            <span>标题</span>
            <input type="text" value="${isMultiSelection ? "" : escapeHtml(asset.name)}"${isMultiSelection ? ' placeholder="输入后应用到全部"' : ""} data-slice-name="${asset.id}" maxlength="80"${isAnyProcessing ? " disabled" : ""} />
          </label>
          <div class="slice-settings-grid">
            ${renderSliceNumberControl(asset, "x", "X 坐标", getSharedValue("x"))}
            ${renderSliceNumberControl(asset, "y", "Y 坐标", getSharedValue("y"))}
            ${renderSliceNumberControl(asset, "width", "宽度", getSharedValue("width"))}
            ${renderSliceNumberControl(asset, "height", "高度", getSharedValue("height"))}
            ${renderSliceCornerControl(asset, "topLeft", "左上", getSharedCornerValue("topLeft"))}
            ${renderSliceCornerControl(asset, "topRight", "右上", getSharedCornerValue("topRight"))}
            ${renderSliceCornerControl(asset, "bottomRight", "右下", getSharedCornerValue("bottomRight"))}
            ${renderSliceCornerControl(asset, "bottomLeft", "左下", getSharedCornerValue("bottomLeft"))}
            ${isMultiSelection ? "" : `<div class="slice-ai-complete-action">
              <span>遮挡补齐</span>
              <button class="${getAiCompletePreview()?.sliceId === asset.id ? "confirm" : ""}" type="button" data-preview-ai-complete="${asset.id}"${asset.aiProcessing ? " disabled" : ""}>${asset.aiProcessing ? escapeHtml(asset.aiProcessingLabel || "AI 处理中") : (getAiCompletePreview()?.sliceId === asset.id ? "确认补齐红色区域" : "AI补齐")}</button>
            </div>`}
          </div>
          <div class="slice-settings-note">${isMultiSelection ? `修改后的值会应用到全部 ${selectedAssets.length} 个已选切图。` : "AI补齐会先将与其他切图重叠的区域标红；确认后只替换红色区域，其他像素保持不变。"}</div>
          <button class="slice-settings-delete" type="button" data-delete-selected-slices${isAnyProcessing ? " disabled" : ""}>${isMultiSelection ? `删除选中的 ${selectedAssets.length} 个切图` : "删除切图"}</button>
        `;
        const nameInput = sliceSettingsBody.querySelector("[data-slice-name]");
        const updateName = () => {
          const normalizedName = normalizeSliceAssetName(nameInput.value);
          if (!normalizedName) {
            nameInput.value = isMultiSelection ? "" : asset.name;
            setStatus("切图名称只能使用英文、数字和下划线，且必须包含英文字母。", "warning");
            return;
          }
          const selectedIds = new Set(selectedAssets.map((entry) => entry.id));
          const usedNames = new Set(
            (getActiveResultImage()?.sliceManifest?.assets || [])
              .filter((entry) => !selectedIds.has(entry.id))
              .map((entry) => entry.name)
          );
          const nextNames = selectedAssets.map(() => reserveSliceAssetName(normalizedName, usedNames));
          if (selectedAssets.every((entry, index) => entry.name === nextNames[index])) {
            nameInput.value = isMultiSelection ? "" : nextNames[0];
            return;
          }
          recordSliceHistory();
          selectedAssets.forEach((entry, index) => {
            entry.name = nextNames[index];
          });
          scheduleWorkspaceDraftSave();
          if (!isMultiSelection) {
            nameInput.value = nextNames[0];
            sliceSettingsTitle.textContent = nextNames[0];
          } else {
            nameInput.value = "";
          }
          renderCutModules(getCurrentManifest());
        };
        nameInput.addEventListener("change", updateName);
        nameInput.addEventListener("keydown", (event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            nameInput.blur();
          }
        });
        sliceSettingsBody.querySelectorAll("[data-slice-field]").forEach((input) => {
          if (isAnyProcessing || (hasLockedGeometry && input.dataset.sliceField !== "radius")) input.disabled = true;
          input.addEventListener("focus", () => {
            if (!input.dataset.historyRecorded) {
              recordSliceHistory();
              input.dataset.historyRecorded = "true";
            }
          });
          input.addEventListener("input", () => {
            updateSelectedSliceGeometry(input.dataset.sliceField, input.value, false);
          });
          input.addEventListener("change", async () => {
            await updateSelectedSliceGeometry(input.dataset.sliceField, input.value, true);
          });
          input.addEventListener("keydown", async (event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              input.blur();
            }
          });
        });
        sliceSettingsBody.querySelectorAll("[data-slice-corner]").forEach((input) => {
          if (isAnyProcessing) input.disabled = true;
          input.addEventListener("focus", () => {
            if (!input.dataset.historyRecorded) {
              recordSliceHistory();
              input.dataset.historyRecorded = "true";
            }
          });
          input.addEventListener("input", () => {
            updateSelectedSliceCornerRadius(input.dataset.sliceCorner, input.value, false);
          });
          input.addEventListener("change", () => {
            updateSelectedSliceCornerRadius(input.dataset.sliceCorner, input.value, true);
          });
          input.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              input.blur();
            }
          });
        });
        sliceSettingsBody.querySelector("[data-preview-ai-complete]")?.addEventListener("click", async (event) => {
          const id = event.currentTarget.dataset.previewAiComplete;
          if (getActiveSliceAsset(id)?.aiProcessing) return;
          if (getAiCompletePreview()?.sliceId === id) {
            const regions = getAiCompletePreview().regions;
            setAiCompletePreview({ ...getAiCompletePreview(), processing: true });
            closeSliceSettingsDrawer(true);
            refreshSliceVisibility();
            await makeSliceAiComplete(id, regions);
            return;
          }
          const regions = getSliceOverlapRegions(id);
          if (regions.length === 0) {
            setStatus("这个切图没有与其他切图重叠，无法执行 AI 补齐。", "warning");
            return;
          }
          setAiCompletePreview({ sliceId: id, regions });
          setActiveSliceId(id);
          refreshSliceVisibility();
          renderSliceSettingsDrawer();
          setStatus(`已标红 ${regions.length} 个重叠区域；确认无误后再次点击 AI 补齐。`);
        });
        sliceSettingsBody.querySelector("[data-delete-selected-slices]")?.addEventListener(
          "click",
          () => removeSelectedSliceAssets(true)
        );
      }

      function renderEmptyCutModules() {
        cutSection.classList.remove("open");
        closeSliceSettingsDrawer();
        exportSlicesButton.disabled = true;
        transparentAllButton.disabled = true;
        cutGrid.innerHTML = "";
      }

      function ensureSliceState(manifest) {
        (manifest.resultImages || []).forEach(ensureImageSliceState);
      }

      function ensureImageSliceState(image) {
        if (!image) {
          return;
        }
        if (!image.sliceManifest) {
          image.sliceManifest = { assets: [] };
        }
        if (!Array.isArray(image.sliceManifest.assets)) {
          image.sliceManifest.assets = [];
        }
        normalizeSliceAssetNames(image.sliceManifest.assets);
      }

      function cloneSliceAssets(assets) {
        return assets.map((asset) => ({
          ...asset,
          placement: asset.placement ? { ...asset.placement } : asset.placement,
          aiProcessing: false,
          aiProcessingLabel: "",
          aiProgressLogs: []
        }));
      }

      function createSliceHistoryEntry(activeImage, metadata = {}) {
        return {
          imageId: activeImage.id,
          assets: cloneSliceAssets(activeImage.sliceManifest?.assets || []),
          ...metadata
        };
      }

      function getSliceHistoryMetadata(entry) {
        if (entry?.actionType !== "ai-bbox-batch") return {};
        return {
          actionType: entry.actionType,
          batchId: entry.batchId,
          addedCount: entry.addedCount
        };
      }

      function clearSliceHistory() {
        sliceUndoStack.length = 0;
        sliceRedoStack.length = 0;
        selectedSliceIds.clear();
        setSliceSelectionAnchorId(null);
      }

      function recordSliceHistory(metadata = {}) {
        const activeImage = getActiveResultImage();
        if (!activeImage) return;
        sliceUndoStack.push(createSliceHistoryEntry(activeImage, metadata));
        if (sliceUndoStack.length > 50) sliceUndoStack.shift();
        sliceRedoStack.length = 0;
      }

      function pasteCopiedSliceAsset(activeImage) {
        const source = getSliceClipboard()?.asset;
        const screen = getCurrentManifest()?.screen;
        if (!source || !screen) return;
        ensureImageSliceState(activeImage);
        recordSliceHistory();
        const assets = activeImage.sliceManifest.assets;
        const placement = normalizeSlicePlacement(source.placement, getCurrentManifest()?.screen);
        const offsetPlacement = {
          ...placement,
          x: clampNumber(placement.x + 10, 0, screen.width - placement.width, placement.x),
          y: clampNumber(placement.y + 10, 0, screen.height - placement.height, placement.y)
        };
        const name = reserveSliceAssetName(
          `${source.name || "slice"}_copy`,
          new Set(assets.map((asset) => asset.name))
        );
        const duplicate = {
          ...source,
          id: `slice_${getActiveResultIndex() + 1}_${Date.now().toString(36)}_${assets.length + 1}`,
          name,
          placement: offsetPlacement,
          aiCompleteSourceAssetId: null,
          aiProcessing: false,
          aiProcessingLabel: "",
          aiProgressLogs: []
        };
        assets.push(duplicate);
        selectOnlySlice(duplicate.id);
        if (sliceSettingsDrawer.classList.contains("open")) {
          setSliceSettingsId(duplicate.id);
          renderSliceSettingsDrawer();
        }
        refreshSliceVisibility();
        const card = resultGrid.querySelector(".result-card.slice-mode");
        const layer = card?.querySelector(".slice-layer");
        const image = card?.querySelector(".result-canvas img");
        if (card && layer && image) renderSliceOverlay(card, layer, image);
        renderCutModules(getCurrentManifest());
        scheduleWorkspaceDraftSave();
      }

      function restoreSliceHistory(entry) {
        const image = getCurrentManifest()?.resultImages?.find((item) => item.id === entry.imageId);
        if (!image) return;
        ensureImageSliceState(image);
        image.sliceManifest.assets = cloneSliceAssets(entry.assets);
        setActiveSliceId(image.sliceManifest.assets.at(-1)?.id || null);
        selectedSliceIds.clear();
        if (getActiveSliceId()) selectedSliceIds.add(getActiveSliceId());
        setSliceSelectionAnchorId(getActiveSliceId());
        const card = resultGrid.querySelector(".result-card.slice-mode");
        const layer = card?.querySelector(".slice-layer");
        const previewImage = card?.querySelector(".result-canvas img");
        refreshSliceVisibility();
        if (card && layer && previewImage) renderSliceOverlay(card, layer, previewImage);
        renderCutModules(getCurrentManifest());
        scheduleWorkspaceDraftSave();
      }

      function undoSliceChange() {
        const activeImage = getActiveResultImage();
        const previousIndex = activeImage ? sliceUndoStack.findLastIndex((entry) => entry.imageId === activeImage.id) : -1;
        const previous = previousIndex >= 0 ? sliceUndoStack[previousIndex] : null;
        if (!activeImage || !previous) return;
        if (previous.actionType === "ai-bbox-batch") {
          if (!window.confirm(`撤销后将移除本次 AI 自动识别新增的 ${previous.addedCount} 个切图区域，是否确认撤销？`)) {
            return;
          }
        }
        sliceUndoStack.splice(previousIndex, 1);
        sliceRedoStack.push(createSliceHistoryEntry(activeImage, getSliceHistoryMetadata(previous)));
        restoreSliceHistory(previous);
      }

      function redoSliceChange() {
        const activeImage = getActiveResultImage();
        const nextIndex = activeImage ? sliceRedoStack.findLastIndex((entry) => entry.imageId === activeImage.id) : -1;
        const next = nextIndex >= 0 ? sliceRedoStack.splice(nextIndex, 1)[0] : null;
        if (!activeImage || !next) return;
        sliceUndoStack.push(createSliceHistoryEntry(activeImage, getSliceHistoryMetadata(next)));
        restoreSliceHistory(next);
      }

  async function exportSlicePackage() {
    const activeImage = getActiveResultImage();
    ensureImageSliceState(activeImage);
    const assets = activeImage?.sliceManifest?.assets || [];
    if (assets.length === 0) {
      setStatus("还没有可导出的切图资产。", "warning");
      return;
    }

    setBusy(true, `正在打包 ${assets.length} 个切图资产…`);
    exportSlicesButton.disabled = true;
    try {
      const imageIndex = getActiveResultIndex() + 1;
      const manifest = buildSliceExportManifest({
        manifest: getCurrentManifest(),
        activeImage,
        imageIndex,
        getSliceRadius: (asset) => getSliceRadius(asset, getCurrentManifest()?.screen),
        getSliceRadii: (asset) => getSliceRadii(asset, getCurrentManifest()?.screen)
      });
      const files = [
        {
          name: "manifest.json",
          data: textToUint8Array(JSON.stringify(manifest, null, 2))
        }
      ];

      assets.forEach((asset, index) => {
        const exportedAsset = manifest.assets[index];
        files.push({
          name: exportedAsset.filename,
          data: dataUrlToUint8Array(asset.dataUrl)
        });
        if (asset.svgData) {
          files.push({
            name: exportedAsset.svgFilename,
            data: textToUint8Array(asset.svgData)
          });
        }
      });

      const zipBlob = createZipBlob(files);
      triggerBlobDownload(zipBlob, `ai-ui-slices-image-${imageIndex}.zip`);
      setStatus(`已导出 ${assets.length} 个切图资产和 manifest.json。`, "success");
    } catch (error) {
      setStatus(`导出切图包失败：${error.message || String(error)}`, "error");
    } finally {
      setBusy(false);
      renderCutModules(getCurrentManifest());
    }
  }

  function removeSliceAsset(id) {
    const activeImage = getActiveResultImage();
    if (!activeImage?.sliceManifest?.assets) {
      return;
    }
    const target = activeImage.sliceManifest.assets.find((asset) => asset.id === id);
    if (!target || target.aiProcessing) return;
    recordSliceHistory();
    sliceCropVersions.delete(id);
    activeImage.sliceManifest.assets = activeImage.sliceManifest.assets.filter((asset) => asset.id !== id);
    selectedSliceIds.delete(id);
    if (getActiveSliceId() === id) {
      setActiveSliceId([...selectedSliceIds].at(-1) || null);
    }
    if (getSliceSelectionAnchorId() === id) {
      setSliceSelectionAnchorId(getActiveSliceId());
    }
    if (getSliceSettingsId() === id) {
      closeSliceSettingsDrawer();
    }
    refreshSliceVisibility();
    renderCutModules(getCurrentManifest());
    scheduleWorkspaceDraftSave();
  }

  function removeSelectedSliceAssets(confirmRemoval = true) {
    const activeImage = getActiveResultImage();
    const selectedAssets = getSelectedSliceAssets();
    if (!activeImage?.sliceManifest?.assets || selectedAssets.length === 0) return;
    if (selectedAssets.some((asset) => asset.aiProcessing)) {
      setStatus("AI 处理中，暂时无法删除切图。", "warning");
      return;
    }
    const message = selectedAssets.length === 1
      ? `是否确认删除切图“${selectedAssets[0].name}”？`
      : `是否确认删除选中的 ${selectedAssets.length} 个切图？`;
    if (confirmRemoval && !window.confirm(message)) return;
    recordSliceHistory();
    const selectedIds = new Set(selectedAssets.map((asset) => asset.id));
    selectedIds.forEach((id) => sliceCropVersions.delete(id));
    activeImage.sliceManifest.assets = activeImage.sliceManifest.assets.filter((asset) => !selectedIds.has(asset.id));
    selectedSliceIds.clear();
    setActiveSliceId(null);
    setSliceSelectionAnchorId(null);
    closeSliceSettingsDrawer();
    refreshSliceVisibility();
    renderCutModules(getCurrentManifest());
    scheduleWorkspaceDraftSave();
  }

  function reorderSliceAsset(sourceId, targetId, before = true) {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const activeImage = getActiveResultImage();
    const assets = activeImage?.sliceManifest?.assets;
    if (!assets) return;
    const displayAssets = [...assets].reverse();
    const sourceIndex = displayAssets.findIndex((asset) => asset.id === sourceId);
    const targetIndex = displayAssets.findIndex((asset) => asset.id === targetId);
    if (sourceIndex < 0 || targetIndex < 0) return;
    if (displayAssets[sourceIndex].aiProcessing || displayAssets[targetIndex].aiProcessing) return;
    recordSliceHistory();
    const [moved] = displayAssets.splice(sourceIndex, 1);
    const targetIndexAfterMove = displayAssets.findIndex((asset) => asset.id === targetId);
    displayAssets.splice(Math.max(0, targetIndexAfterMove + (before ? 0 : 1)), 0, moved);
    assets.splice(0, assets.length, ...displayAssets.reverse());
    renderCutModules(getCurrentManifest(), true);
    scheduleWorkspaceDraftSave();
  }

  return {
    clampSliceSettingsPosition,
    clearSliceHistory,
    cloneSliceAssets,
    closeSliceSettingsDrawer,
    ensureImageSliceState,
    ensureSliceState,
    exportSlicePackage,
    openSliceSettingsDrawer,
    pasteCopiedSliceAsset,
    recordSliceHistory,
    redoSliceChange,
    removeSelectedSliceAssets,
    removeSliceAsset,
    renderCutModules,
    renderEmptyCutModules,
    renderSliceSettingsDrawer,
    reorderSliceAsset,
    setSliceSettingsPosition,
    undoSliceChange
  };
}
