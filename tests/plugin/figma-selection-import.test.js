const test = require("node:test");
const assert = require("node:assert/strict");

const {
  bindFigmaSelectionImportState,
  createFigmaSelectionImportRuntime,
  createFigmaSelectionImportState,
  readFigmaSelectionImages
} = require("../../src/plugin/figma-selection-import");

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);

function createNode(overrides = {}) {
  return {
    id: "1:1",
    name: "Card",
    type: "RECTANGLE",
    absoluteRenderBounds: { width: 390, height: 844 },
    children: [],
    ...overrides
  };
}

test("createFigmaSelectionImportState reports empty and single selections", () => {
  assert.deepEqual(createFigmaSelectionImportState({
    currentPage: { selection: [] }
  }), {
    type: "figma-selection-import-state",
    eligible: false,
    count: 0,
    maxCount: 1,
    reason: "请先在画布中选中一个图层或画板"
  });

  assert.deepEqual(createFigmaSelectionImportState({
    currentPage: { selection: [createNode()] }
  }), {
    type: "figma-selection-import-state",
    eligible: true,
    count: 1,
    maxCount: 1,
    reason: ""
  });
});

test("createFigmaSelectionImportState respects maxCount", () => {
  const figmaApi = {
    currentPage: { selection: [createNode(), createNode({ id: "1:2", name: "Title" })] }
  };

  const single = createFigmaSelectionImportState(figmaApi);
  assert.equal(single.eligible, false);
  assert.equal(single.count, 2);
  assert.match(single.reason, /只能导入 1 个图层/);

  const batch = createFigmaSelectionImportState(figmaApi, { maxCount: 3 });
  assert.equal(batch.eligible, true);
  assert.equal(batch.maxCount, 3);
});

test("bindFigmaSelectionImportState publishes initially and on selection changes", () => {
  const posted = [];
  let selectionChange = null;
  const figmaApi = {
    currentPage: { selection: [] },
    on(event, listener) {
      assert.equal(event, "selectionchange");
      selectionChange = listener;
    }
  };

  const publish = bindFigmaSelectionImportState({
    figmaApi,
    postMessage: (message) => posted.push(message)
  });

  assert.equal(posted[0].eligible, false);
  figmaApi.currentPage.selection = [createNode()];
  selectionChange();
  assert.equal(posted[1].eligible, true);

  publish();
  assert.equal(posted[2].eligible, true);
});

test("readFigmaSelectionImages reuses the original bytes of a leaf image fill", async () => {
  const node = createNode({
    fills: [{ type: "IMAGE", imageHash: "hash-1" }]
  });
  const figmaApi = {
    currentPage: { selection: [node] },
    getImageByHash(hash) {
      assert.equal(hash, "hash-1");
      return {
        async getBytesAsync() {
          return JPEG_BYTES;
        },
        async getSizeAsync() {
          return { width: 800, height: 600 };
        }
      };
    }
  };

  const images = await readFigmaSelectionImages(figmaApi);
  assert.equal(images.length, 1);
  assert.equal(images[0].mimeType, "image/jpeg");
  assert.equal(images[0].bytes, JPEG_BYTES);
  assert.equal(images[0].width, 800);
  assert.equal(images[0].height, 600);
  assert.equal(images[0].sourceKind, "image-fill");
  assert.equal(images[0].name, "Card");
});

test("readFigmaSelectionImages rasterizes frames with children", async () => {
  const exportCalls = [];
  const node = createNode({
    type: "FRAME",
    name: "Home.png",
    children: [{ id: "1:2" }],
    fills: [{ type: "IMAGE", imageHash: "hash-1" }],
    async exportAsync(options) {
      exportCalls.push(options);
      return PNG_BYTES;
    }
  });
  const figmaApi = {
    currentPage: { selection: [node] },
    getImageByHash() {
      throw new Error("图片填充不应被读取");
    }
  };

  const images = await readFigmaSelectionImages(figmaApi);
  assert.equal(exportCalls.length, 1);
  assert.equal(exportCalls[0].format, "PNG");
  assert.equal(exportCalls[0].constraint.value, 1);
  assert.equal(exportCalls[0].useAbsoluteBounds, true);
  assert.equal(images[0].sourceKind, "node-render");
  assert.equal(images[0].mimeType, "image/png");
  assert.equal(images[0].width, 390);
  assert.equal(images[0].height, 844);
  assert.equal(images[0].name, "Home");
});

test("readFigmaSelectionImages downscales selections larger than 4096px", async () => {
  const exportCalls = [];
  const node = createNode({
    type: "FRAME",
    absoluteRenderBounds: { width: 8192, height: 2048 },
    async exportAsync(options) {
      exportCalls.push(options);
      return PNG_BYTES;
    }
  });
  const figmaApi = { currentPage: { selection: [node] } };

  const images = await readFigmaSelectionImages(figmaApi);
  assert.equal(exportCalls[0].constraint.value, 0.5);
  assert.equal(images[0].width, 4096);
  assert.equal(images[0].height, 1024);
  assert.equal(images[0].scale, 0.5);
});

test("readFigmaSelectionImages falls back to rasterizing oversized image fills", async () => {
  const exportCalls = [];
  const node = createNode({
    fills: [{ type: "IMAGE", imageHash: "hash-1" }],
    async exportAsync(options) {
      exportCalls.push(options);
      return PNG_BYTES;
    }
  });
  const figmaApi = {
    currentPage: { selection: [node] },
    getImageByHash() {
      return {
        async getBytesAsync() {
          return PNG_BYTES;
        },
        async getSizeAsync() {
          return { width: 6000, height: 6000 };
        }
      };
    }
  };

  const images = await readFigmaSelectionImages(figmaApi);
  assert.equal(exportCalls.length, 1);
  assert.equal(images[0].sourceKind, "node-render");
});

test("readFigmaSelectionImages rejects empty and overflowing selections", async () => {
  await assert.rejects(
    () => readFigmaSelectionImages({ currentPage: { selection: [] } }),
    /请先在画布中选中一个图层或画板/
  );

  await assert.rejects(
    () => readFigmaSelectionImages({
      currentPage: { selection: [createNode(), createNode({ id: "1:2" })] }
    }),
    /只能导入 1 个图层/
  );
});

test("createFigmaSelectionImportRuntime posts images for the matching request", async () => {
  const posted = [];
  const runtime = createFigmaSelectionImportRuntime({
    figmaApi: {
      currentPage: { selection: [createNode({ type: "FRAME", async exportAsync() { return PNG_BYTES; } })] }
    },
    postMessage: (message) => {
      posted.push(message);
      return true;
    }
  });

  assert.equal(await runtime.handle({ type: "unknown" }), false);
  assert.equal(await runtime.handle({
    type: "import-figma-selection-images",
    requestId: "req-1"
  }), true);
  assert.equal(posted[0].type, "figma-selection-images");
  assert.equal(posted[0].requestId, "req-1");
  assert.equal(posted[0].images.length, 1);
});

test("createFigmaSelectionImportRuntime reports selection errors back to the UI", async () => {
  const posted = [];
  const runtime = createFigmaSelectionImportRuntime({
    figmaApi: { currentPage: { selection: [] } },
    postMessage: (message) => {
      posted.push(message);
      return true;
    }
  });

  await runtime.handle({ type: "import-figma-selection-images", requestId: "req-2" });
  assert.equal(posted[0].type, "figma-selection-import-error");
  assert.equal(posted[0].requestId, "req-2");
  assert.match(posted[0].message, /请先在画布中选中一个图层或画板/);
});
