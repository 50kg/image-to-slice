const MAX_IMPORT_DIMENSION = 4096;
const MAX_SELECTION_COUNT = 50;
const SUPPORTED_IMAGE_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const SELECTION_STATE_TYPE = "figma-selection-import-state";
const SELECTION_REQUEST_TYPE = "import-figma-selection-images";
const SELECTION_IMAGES_TYPE = "figma-selection-images";
const SELECTION_ERROR_TYPE = "figma-selection-import-error";

function normalizeImportMaxCount(value, fallback = 1) {
  const count = Math.floor(Number(value));
  if (!Number.isFinite(count) || count < 1) {
    return fallback;
  }
  return Math.min(count, MAX_SELECTION_COUNT);
}

function readSelection(figmaApi) {
  return Array.from(figmaApi?.currentPage?.selection || []);
}

function describeSelection(selection, maxCount) {
  if (!selection.length) {
    return {
      eligible: false,
      reason: "请先在画布中选中一个图层或画板"
    };
  }
  if (selection.length > maxCount) {
    return {
      eligible: false,
      reason: maxCount === 1
        ? `当前一次只能导入 1 个图层，已选中 ${selection.length} 个`
        : `当前一次最多导入 ${maxCount} 个图层，已选中 ${selection.length} 个`
    };
  }
  return {
    eligible: true,
    reason: ""
  };
}

function createFigmaSelectionImportState(figmaApi, options = {}) {
  const maxCount = normalizeImportMaxCount(options.maxCount, 1);
  const selection = readSelection(figmaApi);
  const { eligible, reason } = describeSelection(selection, maxCount);
  return {
    type: SELECTION_STATE_TYPE,
    eligible,
    count: selection.length,
    maxCount,
    reason
  };
}

function bindFigmaSelectionImportState({ figmaApi, postMessage, maxCount = 1 }) {
  const publish = () => postMessage(createFigmaSelectionImportState(figmaApi, { maxCount }));
  figmaApi.on("selectionchange", publish);
  publish();
  return publish;
}

async function readFigmaSelectionImages(figmaApi, options = {}) {
  const maxCount = normalizeImportMaxCount(options.maxCount, 1);
  const selection = readSelection(figmaApi);
  const { eligible, reason } = describeSelection(selection, maxCount);
  if (!eligible) {
    throw new Error(reason);
  }
  const images = [];
  for (const node of selection) {
    images.push(await readSelectionNodeImage(figmaApi, node));
  }
  return images;
}

async function readSelectionNodeImage(figmaApi, node) {
  const name = normalizeSelectionNodeName(node?.name);
  const bounds = readNodeBounds(node);
  if (!bounds.width || !bounds.height) {
    throw new Error(`图层“${name}”没有可导出的内容`);
  }

  const imageFill = readLeafImageFill(node);
  if (imageFill) {
    const original = await readImageFillBytes(figmaApi, imageFill);
    if (original && isUsableImageFill(original, bounds)) {
      return {
        nodeId: String(node?.id || ""),
        name,
        mimeType: original.mimeType,
        bytes: original.bytes,
        width: original.width || Math.round(bounds.width),
        height: original.height || Math.round(bounds.height),
        sourceKind: "image-fill"
      };
    }
  }

  return exportSelectionNodePng(node, { name, bounds });
}

function readLeafImageFill(node) {
  if (Array.from(node?.children || []).length > 0) {
    return null;
  }
  const fills = Array.isArray(node?.fills)
    ? node.fills.filter((fill) => fill && fill.visible !== false && fill.type === "IMAGE" && fill.imageHash)
    : [];
  return fills.length === 1 ? fills[0] : null;
}

async function readImageFillBytes(figmaApi, fill) {
  const image = typeof figmaApi?.getImageByHash === "function"
    ? figmaApi.getImageByHash(String(fill.imageHash))
    : null;
  if (!image || typeof image.getBytesAsync !== "function") {
    return null;
  }
  const bytes = await image.getBytesAsync();
  const mimeType = detectImageMimeType(bytes);
  if (!SUPPORTED_IMAGE_MIME_TYPES.has(mimeType)) {
    return null;
  }
  const intrinsic = await readImageIntrinsicSize(image);
  return {
    bytes,
    mimeType,
    width: intrinsic.width,
    height: intrinsic.height
  };
}

function isUsableImageFill(image, bounds) {
  const width = image.width || bounds.width;
  const height = image.height || bounds.height;
  return width <= MAX_IMPORT_DIMENSION && height <= MAX_IMPORT_DIMENSION;
}

async function readImageIntrinsicSize(image) {
  if (typeof image?.getSizeAsync !== "function") {
    return { width: 0, height: 0 };
  }
  try {
    const size = await image.getSizeAsync();
    return {
      width: toPositiveNumber(size?.width),
      height: toPositiveNumber(size?.height)
    };
  } catch (_error) {
    return { width: 0, height: 0 };
  }
}

async function exportSelectionNodePng(node, { name, bounds }) {
  if (typeof node?.exportAsync !== "function") {
    throw new Error(`图层“${name}”暂不支持导出`);
  }
  const scale = Math.min(1, MAX_IMPORT_DIMENSION / Math.max(bounds.width, bounds.height));
  const bytes = await node.exportAsync({
    format: "PNG",
    constraint: { type: "SCALE", value: scale },
    contentsOnly: true,
    useAbsoluteBounds: true
  });
  return {
    nodeId: String(node?.id || ""),
    name,
    mimeType: "image/png",
    bytes,
    width: Math.max(1, Math.round(bounds.width * scale)),
    height: Math.max(1, Math.round(bounds.height * scale)),
    scale,
    sourceKind: "node-render"
  };
}

function readNodeBounds(node) {
  const bounds = node?.absoluteRenderBounds || node?.absoluteBoundingBox;
  return {
    width: toPositiveNumber(bounds?.width ?? node?.width),
    height: toPositiveNumber(bounds?.height ?? node?.height)
  };
}

function toPositiveNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function normalizeSelectionNodeName(value) {
  const name = String(value || "")
    .trim()
    .replace(/\.(?:png|jpe?g|webp|gif|avif)$/i, "");
  return name || "figma-selection";
}

function detectImageMimeType(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (data.length >= 8 && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47) {
    return "image/png";
  }
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    data.length >= 12
    && data[0] === 0x52 && data[1] === 0x49 && data[2] === 0x46 && data[3] === 0x46
    && data[8] === 0x57 && data[9] === 0x45 && data[10] === 0x42 && data[11] === 0x50
  ) {
    return "image/webp";
  }
  if (data.length >= 4 && data[0] === 0x47 && data[1] === 0x49 && data[2] === 0x46 && data[3] === 0x38) {
    return "image/gif";
  }
  return "image/png";
}

function createFigmaSelectionImportRuntime({ figmaApi, postMessage, maxCount = 1 }) {
  async function handle(message) {
    if (message?.type !== SELECTION_REQUEST_TYPE) {
      return false;
    }
    try {
      const images = await readFigmaSelectionImages(figmaApi, {
        maxCount: message.maxCount === undefined ? maxCount : message.maxCount
      });
      const posted = postMessage({
        type: SELECTION_IMAGES_TYPE,
        requestId: message.requestId,
        images
      });
      if (posted === false) {
        throw new Error("Figma 选区图片发送失败");
      }
    } catch (error) {
      postMessage({
        type: SELECTION_ERROR_TYPE,
        requestId: message.requestId,
        message: error?.message || String(error)
      });
    }
    return true;
  }

  return { handle };
}

module.exports = {
  MAX_IMPORT_DIMENSION,
  MAX_SELECTION_COUNT,
  bindFigmaSelectionImportState,
  createFigmaSelectionImportRuntime,
  createFigmaSelectionImportState,
  detectImageMimeType,
  readFigmaSelectionImages
};
