export function createSliceGeometry({
  getCurrentManifest,
  getActiveSliceId,
  setActiveSliceId,
  getSliceSettingsId,
  getSelectedSliceAssets,
  getActiveSliceAsset,
  selectOnlySlice,
  ensureImageSliceState,
  renderSliceSettingsDrawer,
  renderCutModules,
  refreshSliceVisibility,
  renderSliceOverlay,
  scheduleWorkspaceDraftSave,
  confirmProcessedSliceReset,
  updateSliceAssetCrop,
  setStatus,
  fetchBackend,
  loadImageElement,
  selectedSliceIds,
  resultGrid,
  sliceSettingsDrawer
}) {
  async function updateSelectedSliceGeometry(field, rawValue, shouldCommit) {
    if (String(rawValue).trim() === "") return;
    const selectedAssets = getSelectedSliceAssets();
    const primaryId = getActiveSliceId();
    for (const asset of selectedAssets) {
      await updateSliceAssetGeometry(asset.id, field, rawValue, shouldCommit);
    }
    setActiveSliceId(primaryId && selectedSliceIds.has(primaryId) ? primaryId : selectedAssets.at(-1)?.id || null);
    if (shouldCommit && sliceSettingsDrawer.classList.contains("open")) {
      renderSliceSettingsDrawer();
    }
  }

  function updateSelectedSliceCornerRadius(corner, rawValue, shouldCommit) {
    if (String(rawValue).trim() === "") return;
    const value = Math.round(Number(rawValue));
    if (!Number.isFinite(value)) return;
    const selectedAssets = getSelectedSliceAssets();
    selectedAssets.forEach((asset) => {
      if (!asset.aiProcessing) {
        setSliceCornerRadius(asset, corner, value, getCurrentManifest()?.screen);
      }
    });
    const card = resultGrid.querySelector(".result-card");
    renderSliceOverlay(
      card,
      card?.querySelector(".slice-layer"),
      card?.querySelector(".result-canvas img")
    );
    if (shouldCommit) {
      scheduleWorkspaceDraftSave();
      refreshSliceVisibility();
      renderCutModules(getCurrentManifest());
      if (sliceSettingsDrawer.classList.contains("open")) renderSliceSettingsDrawer();
    }
  }

  async function updateSliceAssetGeometry(id, field, rawValue, shouldCommit) {
    const asset = getActiveSliceAsset(id);
    if (!asset || asset.aiProcessing || (isLockedAiCompleteAsset(asset) && ["x", "y", "width", "height"].includes(field))) {
      return;
    }
    const value = Math.round(Number(rawValue));
    if (!Number.isFinite(value)) {
      return;
    }
    const changesCrop = ["x", "y", "width", "height"].includes(field);
    if (changesCrop) {
      const nextPlacement = normalizeSlicePlacement({
        ...asset.placement,
        [field]: value
      }, getCurrentManifest()?.screen);
      if (
        hasSlicePlacementChanged(asset.placement, nextPlacement)
        && hasProcessedSliceResult(asset)
        && !asset.processedResetConfirmed
      ) {
        if (!confirmProcessedSliceReset(asset)) {
          renderSliceSettingsDrawer();
          return;
        }
        selectOnlySlice(id);
        asset.processedResetConfirmed = true;
        asset.isAiProcessedVariant = false;
      }
    }
    if (field === "radius") {
      const radius = Math.round(clampNumber(value, 0, getSliceFieldMax(asset, "radius", getCurrentManifest()?.screen), 0));
      asset.radius = radius;
      asset.radii = {
        topLeft: radius,
        topRight: radius,
        bottomRight: radius,
        bottomLeft: radius
      };
    } else if (["x", "y", "width", "height"].includes(field)) {
      asset.placement = normalizeSlicePlacement({
        ...asset.placement,
        [field]: value
      }, getCurrentManifest()?.screen);
      asset.radii = getSliceRadii(asset, getCurrentManifest()?.screen);
      asset.radius = Math.max(...Object.values(asset.radii));
    }
    setActiveSliceId(id);
    const card = resultGrid.querySelector(".result-card");
    const layer = card?.querySelector(".slice-layer");
    const image = card?.querySelector(".result-canvas img");
    renderSliceOverlay(card, layer, image);
    if (!shouldCommit) {
      return;
    }
    try {
      if (field !== "radius") {
        await updateSliceAssetCrop(id);
      } else {
        scheduleWorkspaceDraftSave();
      }
      refreshSliceVisibility();
      renderCutModules(getCurrentManifest());
    } catch (error) {
      renderCutModules(getCurrentManifest());
      if (getSliceSettingsId() === id) {
        renderSliceSettingsDrawer();
      }
      setStatus(`更新切图失败：${error.message || String(error)}`, "error");
    }
  }

  async function cropImageRegion(dataUrl, placement) {
    const source = await loadImageElement(dataUrl);
    const canvas = document.createElement("canvas");
    canvas.width = placement.width;
    canvas.height = placement.height;
    const context = canvas.getContext("2d");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(
      source,
      placement.x,
      placement.y,
      placement.width,
      placement.height,
      0,
      0,
      placement.width,
      placement.height
    );
    return canvas.toDataURL("image/png");
  }

  async function removeEdgeBackground(dataUrl) {
    const source = await loadImageElement(dataUrl);
    const canvas = document.createElement("canvas");
    canvas.width = source.naturalWidth || source.width;
    canvas.height = source.naturalHeight || source.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(source, 0, 0);
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = imageData.data;
    const background = sampleEdgeColor(pixels, canvas.width, canvas.height);
    const hardThreshold = 34;
    const softThreshold = 82;

    for (let index = 0; index < pixels.length; index += 4) {
      const distance = colorDistance(
        pixels[index],
        pixels[index + 1],
        pixels[index + 2],
        background.r,
        background.g,
        background.b
      );
      if (distance <= hardThreshold) {
        pixels[index + 3] = 0;
      } else if (distance < softThreshold) {
        const alphaRatio = (distance - hardThreshold) / (softThreshold - hardThreshold);
        pixels[index + 3] = Math.round(pixels[index + 3] * alphaRatio);
      }
    }

    context.putImageData(imageData, 0, 0);
    return canvas.toDataURL("image/png");
  }

  async function rasterAssetToEditableSvg(dataUrl, fallbackWidth, fallbackHeight) {
    const source = await loadImageElement(dataUrl);
    const sourceWidth = source.naturalWidth || source.width || fallbackWidth;
    const sourceHeight = source.naturalHeight || source.height || fallbackHeight;
    const width = Math.max(1, Math.round(fallbackWidth || sourceWidth));
    const height = Math.max(1, Math.round(fallbackHeight || sourceHeight));
    const backendSvg = await vectorizeAssetWithBackend(dataUrl, width, height);
    if (backendSvg) {
      return backendSvg;
    }

    const tracer = window.ImageTracer;
    if (!tracer || typeof tracer.imagedataToSVG !== "function") {
      throw new Error("SVG 转换引擎未加载");
    }

    const maxSampleSize = 420;
    const scale = Math.min(1, maxSampleSize / Math.max(sourceWidth, sourceHeight));
    const sampleWidth = Math.max(1, Math.round(sourceWidth * scale));
    const sampleHeight = Math.max(1, Math.round(sourceHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = sampleWidth;
    canvas.height = sampleHeight;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, sampleWidth, sampleHeight);
    const imageData = context.getImageData(0, 0, sampleWidth, sampleHeight);
    const traceScale = width / sampleWidth;
    const svg = tracer.imagedataToSVG(imageData, {
      ltres: 0.5,
      qtres: 0.5,
      pathomit: 8,
      rightangleenhance: false,
      colorsampling: 2,
      numberofcolors: 18,
      mincolorratio: 0.01,
      colorquantcycles: 3,
      layering: 0,
      strokewidth: 0,
      linefilter: true,
      scale: traceScale,
      roundcoords: 1,
      viewbox: false,
      desc: false,
      blurradius: 0,
      blurdelta: 20
    });

    const pathCount = (svg.match(/<path/g) || []).length;
    if (!pathCount) {
      throw new Error("没有检测到可转换的 SVG 路径");
    }
    if (pathCount > 700) {
      throw new Error("路径过多，这个素材更适合保留 PNG");
    }

    return normalizeVectorSvg(svg, width, height);
  }

  async function vectorizeAssetWithBackend(dataUrl, width, height) {
    try {
      const response = await fetchBackend("/api/assets/vectorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataUrl, width, height })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || `VTracer 转换失败：${response.status}`);
      }
      if (!result.svg) {
        throw new Error("VTracer 没有返回 SVG");
      }
      return normalizeVectorSvg(result.svg, width, height);
    } catch (error) {
      console.warn("VTracer SVG conversion failed, falling back to ImageTracerJS.", error);
      return null;
    }
  }

  return {
    cropImageRegion,
    rasterAssetToEditableSvg,
    removeEdgeBackground,
    updateSelectedSliceCornerRadius,
    updateSelectedSliceGeometry,
    updateSliceAssetGeometry,
    vectorizeAssetWithBackend
  };
}
