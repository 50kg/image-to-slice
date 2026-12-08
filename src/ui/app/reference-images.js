export function createReferenceImages({
  getReferenceImages,
  setReferenceImages,
  getCurrentMode,
  widthInput,
  heightInput,
  sidebar,
  promptBox,
  promptInput,
  referenceSection,
  referenceDrop,
  referenceChips,
  referencePopover,
  referencePopoverGrid,
  fileToDataUrl,
  scheduleWorkspaceDraftSave,
  setStatus
}) {
  function applyRatio(ratio) {
    const presets = {
      "1:1": [1024, 1024],
      "16:9": [1920, 1080],
      "4:3": [1600, 1200],
      "3:4": [1200, 1600],
      "9:16": [750, 1334]
    };
    if (presets[ratio]) {
      widthInput.value = presets[ratio][0];
      heightInput.value = presets[ratio][1];
    }
  }

  function updateModeVisibility() {
    const isImageToImage = getCurrentMode() === "image-to-image";
    sidebar.classList.toggle("image-mode", isImageToImage);
    referenceSection.classList.toggle("hidden", !isImageToImage);
    promptBox.classList.toggle("with-reference", isImageToImage);
    promptInput.placeholder = isImageToImage ? "粘贴参考图后，输入提示词..." : "描述你想生成的 UI App 界面";
  }

  async function addReferenceImages(files) {
    const selectedFiles = files.filter(Boolean).slice(0, 16);
    if (selectedFiles.length === 0) {
      setStatus("请粘贴或上传 PNG、JPG、WebP 图片。", "warning");
      return;
    }
    try {
      selectedFiles.forEach((file) => validateSupportedAiImageType(file.type));
    } catch {
      setStatus("请粘贴或上传 PNG、JPG、WebP 图片。", "warning");
      return;
    }
    const imageFiles = selectedFiles;
    const currentImages = getReferenceImages();
    const nextImages = await Promise.all(
      imageFiles.map(async (file, index) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${index}`,
        name: file.name || `reference-${currentImages.length + index + 1}.png`,
        type: file.type || "image/png",
        dataUrl: await fileToDataUrl(file)
      }))
    );
    setReferenceImages([...currentImages, ...nextImages].slice(0, 16));
    renderReferenceImages();
    scheduleWorkspaceDraftSave();
    setStatus(`已添加 ${getReferenceImages().length} 张参考图，可以继续输入描述词生成。`, "success");
  }

  function removeReferenceImage(index) {
    getReferenceImages().splice(index, 1);
    renderReferenceImages();
    scheduleWorkspaceDraftSave();
  }

  function renderReferenceImages() {
    const referenceImages = getReferenceImages();
    referenceSection.classList.toggle("hidden", getCurrentMode() !== "image-to-image");
    referenceDrop.classList.toggle("has-image", referenceImages.length > 0);
    referenceDrop.classList.toggle("empty", referenceImages.length === 0);
    const compactImages = referenceImages.slice(0, 4);
    const overflowCount = Math.max(referenceImages.length - compactImages.length, 0);
    referenceSection.classList.toggle("has-overflow", overflowCount > 0);
    referencePopover.hidden = overflowCount === 0;
    referenceChips.innerHTML = compactImages
      .map(
        (image, index) => `
              <span class="reference-chip">
                <img class="reference-preview" src="${image.dataUrl}" alt="${escapeHtml(image.name)}" />
                <span class="reference-info">
                  <strong>${escapeHtml(image.name)}</strong>
                </span>
                <button class="reference-clear" type="button" aria-label="移除 ${escapeHtml(image.name)}" data-remove-reference="${index}">×</button>
              </span>
            `
      )
      .join("");
    if (overflowCount > 0) {
      referenceChips.insertAdjacentHTML(
        "beforeend",
        `<span class="reference-chip more">+${overflowCount}</span>`
      );
    }
    referencePopoverGrid.innerHTML = referenceImages
      .map(
        (image, index) => `
              <span class="reference-chip">
                <img class="reference-preview" src="${image.dataUrl}" alt="${escapeHtml(image.name)}" />
                <span class="reference-info">
                  <strong>${escapeHtml(image.name)}</strong>
                </span>
                <button class="reference-clear" type="button" aria-label="移除 ${escapeHtml(image.name)}" data-remove-reference="${index}">×</button>
              </span>
            `
      )
      .join("");
  }

  return {
    addReferenceImages,
    applyRatio,
    removeReferenceImage,
    renderReferenceImages,
    updateModeVisibility
  };
}
