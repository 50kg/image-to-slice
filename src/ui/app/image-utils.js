export function createImageUtils() {
  function getSelectionImageFileExtension(mimeType) {
    if (mimeType === "image/jpeg") return "jpg";
    if (mimeType === "image/webp") return "webp";
    return "png";
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error("读取图片失败"));
      reader.readAsDataURL(file);
    });
  }

  async function ensurePngOrJpegDataUrl(dataUrl) {
    const value = String(dataUrl || "").trim();
    if (/^data:image\/(?:png|jpeg|jpg);base64,/i.test(value)) {
      return value;
    }
    const image = await loadImageElement(value);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth || image.width || 1));
    canvas.height = Math.max(1, Math.round(image.naturalHeight || image.height || 1));
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("无法创建图片转换画布");
    }
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  }

  function loadImageElement(dataUrl) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("结果图加载失败"));
      image.src = dataUrl;
    });
  }

  function isEmbeddedPluginHost() {
    return Boolean(window.parent && window.parent !== window);
  }

  async function triggerImageDownload(dataUrl, filename) {
    if (!dataUrl) {
      return;
    }
    try {
      const response = await fetch(dataUrl);
      const blob = await response.blob();
      triggerBlobDownload(blob, filename);
    } catch (error) {
      console.error("下载图片失败。", error);
    }
  }

  function triggerBlobDownload(blob, filename) {
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  }

  function toUint8Array(value) {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (ArrayBuffer.isView(value)) {
      return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    }
    if (Array.isArray(value)) return Uint8Array.from(value);
    if (value && typeof value === "object") {
      const numericKeys = Object.keys(value).filter((key) => /^\d+$/.test(key));
      if (numericKeys.length > 0) {
        const bytes = new Uint8Array(numericKeys.length);
        numericKeys.forEach((key) => {
          bytes[Number(key)] = value[key];
        });
        return bytes;
      }
    }
    return null;
  }

  function getImagesFromClipboard(clipboardData) {
    if (!clipboardData || !clipboardData.items) {
      return [];
    }
    const files = [];
    for (const item of clipboardData.items) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          files.push(file);
        }
      }
    }
    return files;
  }

  return {
    ensurePngOrJpegDataUrl,
    fileToDataUrl,
    getImagesFromClipboard,
    getSelectionImageFileExtension,
    isEmbeddedPluginHost,
    loadImageElement,
    toUint8Array,
    triggerBlobDownload,
    triggerImageDownload
  };
}
