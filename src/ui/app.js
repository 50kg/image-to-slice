import { createBackgroundDecomposition } from "./app/background-decomposition.js";
import { createBusyState } from "./app/busy-state.js";
import { createFigmaBridge } from "./app/figma-bridge.js";
import { createHtmlPreview } from "./app/html-preview.js";
import { createImageUtils } from "./app/image-utils.js";
import { createModelSettings } from "./app/model-settings.js";
import { createReferenceImages } from "./app/reference-images.js";
import { createResultView } from "./app/result-view.js";
import { createSliceAiProcessing } from "./app/slice-ai-processing.js";
import { createSliceAssets } from "./app/slice-assets.js";
import { createSliceEditor } from "./app/slice-editor.js";
import { createSliceGeometry } from "./app/slice-geometry.js";
import { createSliceSelection } from "./app/slice-selection.js";
import { createStatusUi } from "./app/status.js";
import { createWorkspaceDrafts } from "./app/workspace-drafts.js";

const {
  ensurePngOrJpegDataUrl,
  fileToDataUrl,
  getImagesFromClipboard,
  getSelectionImageFileExtension,
  isEmbeddedPluginHost,
  loadImageElement,
  toUint8Array,
  triggerBlobDownload,
  triggerImageDownload
} = createImageUtils();

      const promptInput = document.getElementById("prompt");
      const charCount = document.getElementById("charCount");
      const widthInput = document.getElementById("width");
      const heightInput = document.getElementById("height");
      const customSizeDialog = document.getElementById("customSizeDialog");
      const customSizeForm = document.getElementById("customSizeForm");
      const customSizeClose = document.getElementById("customSizeClose");
      const customSizeCancel = document.getElementById("customSizeCancel");
      const sidebar = document.querySelector(".sidebar");
      const promptBox = document.querySelector(".prompt-box");
      const referenceSection = document.getElementById("referenceSection");
      const referenceDrop = document.getElementById("referenceDrop");
      const referenceImageInput = document.getElementById("referenceImage");
      const uploadText = document.getElementById("uploadText");
      const referenceChips = document.getElementById("referenceChips");
      const referencePopover = document.getElementById("referencePopover");
      const referencePopoverGrid = document.getElementById("referencePopoverGrid");
      const generateButton = document.getElementById("generate");
      const uploadLocalButton = document.getElementById("uploadLocal");
      const localImageInput = document.getElementById("localImage");
      const importFigmaSelectionButton = document.getElementById("importFigmaSelection");
      const decomposeBackgroundButton = document.getElementById("decomposeBackground");
      const placeSourceButton = document.getElementById("placeSource");
      const placeAiLayersButton = document.getElementById("placeAiLayers");
      const exportFigmaFrameHtmlButton = document.getElementById("exportFigmaFrameHtml");
      const importHelpButtons = [...document.querySelectorAll("[data-import-help]")];
      const importHelpPopover = document.getElementById("importHelpPopover");
      const globalLoadingDialog = document.getElementById("globalLoadingDialog");
      const globalLoadingTitle = document.getElementById("globalLoadingTitle");
      const resultGrid = document.getElementById("resultGrid");
      const resultCount = document.getElementById("resultCount");
      const previewZoomControls = document.getElementById("previewZoomControls");
      const cutSection = document.getElementById("cutSection");
      const cutGrid = document.getElementById("cutGrid");
      const exportSlicesButton = document.getElementById("exportSlices");
      const transparentAllButton = document.getElementById("transparentAll");
      const toggleAllSlicesButton = document.getElementById("toggleAllSlices");
      const repairPreviewButton = document.getElementById("repairPreview");
      const sliceSettingsDrawer = document.getElementById("sliceSettingsDrawer");
      const sliceSettingsClose = document.getElementById("sliceSettingsClose");
      const sliceSettingsTitle = document.getElementById("sliceSettingsTitle");
      const sliceSettingsBody = document.getElementById("sliceSettingsBody");
      const settingsTrigger = document.getElementById("settingsTrigger");
      const settingsPanel = document.getElementById("settingsPanel");
      const settingsClose = document.getElementById("settingsClose");
      const startupGate = document.getElementById("startupGate");
      const startupMessage = document.getElementById("startupMessage");
      const startupRetry = document.getElementById("startupRetry");
      const startupManualMode = document.getElementById("startupManualMode");
      const windowToggle = document.getElementById("windowToggle");
      const windowResizer = document.getElementById("windowResizer");
      let previewCanvasViewport = null;

      function createWorkspaceDraftSnapshot() {
        return buildWorkspaceDraftSnapshot({
          manifest: currentManifest,
          activeResultIndex,
          activeSliceId,
          currentMode,
          currentRatio,
          currentStyle,
          width: widthInput.value,
          height: heightInput.value,
          prompt: promptInput.value,
          referenceImages,
          htmlPreview: htmlPreview.getCache()
        });
      }

      const { setStatus, hideStatus } = createStatusUi({ getStatusPolicy });

      const workspaceDrafts = createWorkspaceDrafts({
        readWorkspaceDraftApi,
        writeWorkspaceDraftApi,
        deleteWorkspaceDraftApi,
        saveWorkspaceRestorePreferenceApi,
        loadWorkspaceDraftItemApi,
        duplicateWorkspaceDraftApi,
        updateWorkspaceDraftNoteApi,
        deleteWorkspaceDraftByIdApi,
        resolveWorkspaceRestoreAction,
        requireSuccessfulWorkspaceDraftSave,
        renderWorkspaceDraftListHtml,
        renderWorkspaceDraftListErrorHtml,
        normalizeWorkspaceDraftListPayload,
        shouldFlushWorkspaceDraftOnVisibilityChange,
        fetchBackend: (...args) => fetchBackend(...args),
        fetchWithTimeout,
        setStatus,
        createSnapshot: createWorkspaceDraftSnapshot,
        getManifest: () => currentManifest,
        resetWorkspaceContent: (options) => resetWorkspaceContent(options),
        restoreDraft: (draft) => restoreWorkspaceDraft(draft),
        canLeaveDuringAiDecomposition,
        tryStartWorkspaceOperation: (...args) => tryStartWorkspaceOperation(...args),
        setWorkspaceOperationRunning: (...args) => setWorkspaceOperationRunning(...args),
        closeSettingsOverlays: () => {
          modelSettings.closeEditor();
          settingsPanel.classList.remove("open");
        }
      });

      const {
        scheduleWorkspaceDraftSave,
        saveWorkspaceDraftAndRefreshList,
        flushWorkspaceDraftChanges,
        renderWorkspaceDraftList,
        offerWorkspaceDraftRestore,
        resetActiveDraftId
      } = workspaceDrafts;

      const {
        addReferenceImages,
        applyRatio,
        removeReferenceImage,
        renderReferenceImages,
        updateModeVisibility
      } = createReferenceImages({
        getReferenceImages: () => referenceImages,
        setReferenceImages: (value) => {
          referenceImages = value;
        },
        getCurrentMode: () => currentMode,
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
      });

      const {
        releaseBusyIfIdle,
        setBusy,
        setImportActionsDisabled,
        setWorkspaceOperationRunning,
        syncCharacterCount,
        syncGlobalLoadingState,
        tryStartWorkspaceOperation,
        updateImageToCodeButtonState
      } = createBusyState({
        getUiBusy: () => uiBusy,
        storeUiBusy: (value) => {
          uiBusy = value;
        },
        getBusyStatusMessage: () => busyStatusMessage,
        storeBusyStatusMessage: (value) => {
          busyStatusMessage = value;
        },
        getImportActionsDisabled: () => importActionsDisabled,
        storeImportActionsDisabled: (value) => {
          importActionsDisabled = value;
        },
        getWorkspaceOperationRunning: () => workspaceOperationRunning,
        storeWorkspaceOperationRunning: (value) => {
          workspaceOperationRunning = value;
        },
        getFigmaImportPending: () => figmaImportPending,
        getFigmaFrameHtmlExportPending: () => figmaFrameHtmlExportPending,
        getHtmlPreview: () => htmlPreview,
        getBackgroundDecomposition: () => backgroundDecomposition,
        getActiveResultImage: (...args) => getActiveResultImage(...args),
        hasRunningSliceAiTasks: (...args) => hasRunningSliceAiTasks(...args),
        updateFigmaFrameHtmlExportButtonState: (...args) => updateFigmaFrameHtmlExportButtonState(...args),
        updateFigmaSelectionImportButtonState: (...args) => updateFigmaSelectionImportButtonState(...args),
        charCount,
        promptInput,
        generateButton,
        decomposeBackgroundButton,
        placeSourceButton,
        placeAiLayersButton,
        globalLoadingDialog,
        globalLoadingTitle
      });

      const backgroundDecomposition = createBackgroundDecomposition({
        getActiveResultImage: (...args) => getActiveResultImage(...args),
        getCurrentManifest: () => currentManifest,
        canStartPlanning: () => !uiBusy && !workspaceOperationRunning && !htmlPreview.isPreviewRunning(),
        hasConfiguredVisionAccess,
        createAiProgressId,
        startAiProgressPolling: (...args) => startAiProgressPolling(...args),
        appendDetectedSliceAssets: (...args) => sliceAiProcessing.appendDetectedSliceAssets(...args),
        scheduleWorkspaceDraftSave,
        fetchBackend: (...args) => fetchBackend(...args),
        setStatus,
        updateImageToCodeButtonState,
        syncGlobalLoadingState,
        ensureImageSliceState: (image) => sliceAssets.ensureImageSliceState(image),
        recordSliceHistory: (...args) => sliceAssets.recordSliceHistory(...args),
        refreshSliceVisibility: (...args) => refreshSliceVisibility(...args),
        renderCutModules: (...args) => sliceAssets.renderCutModules(...args),
        cropImageRegion: (...args) => sliceGeometry.cropImageRegion(...args),
        createAiCompleteRegionsMaskDataUrl: (...args) => sliceAiProcessing.createAiCompleteRegionsMaskDataUrl(...args),
        createInnerFeatherMaskDataUrl: (...args) => sliceAiProcessing.createInnerFeatherMaskDataUrl(...args),
        requestAiInpaint,
        compositeAiInpaintResult: (...args) => sliceAiProcessing.compositeAiInpaintResult(...args),
        createAiInpaintResultPair,
        createAiInpaintResultId: (...args) => sliceAiProcessing.createAiInpaintResultId(...args),
        addSelectedSliceId: (id) => selectedSliceIds.add(id),
        setActiveSliceId: (id) => {
          activeSliceId = id;
        }
      });

      let busyStatusMessage = "";
      let currentManifest = null;
      let currentMode = "text-to-image";
      let currentStyle = "";
      let currentRatio = "9:16";
      const currentCount = 1;
      let activeResultIndex = 0;
      let renderedResultImageId = null;
      let referenceImages = [];
      let repairPreviewActive = false;
      let activeSliceId = null;
      const selectedSliceIds = new Set();
      let sliceSelectionAnchorId = null;
      let sliceSettingsId = null;
      let sliceSettingsPosition = null;
      let sliceSettingsDrag = null;
      let sliceDraft = null;
      let pendingExternalSliceDrag = null;
      let sliceEdit = null;
      const sliceCropVersions = new Map();
      const sliceAiControllers = new Map();
      let cutReorderDrag = null;
      let aiCompletePreview = null;
      const sliceUndoStack = [];
      const sliceRedoStack = [];
      let sliceClipboard = null;
      let importActionsDisabled = true;
      let uiBusy = false;
      let figmaImportPending = false;
      let activeFigmaImportRequestId = "";
      let figmaImportRequestSequence = 0;
      let figmaFrameHtmlExportPending = false;
      let activeFigmaFrameHtmlExportRequestId = "";
      let figmaFrameHtmlExportRequestSequence = 0;
      let figmaFrameHtmlExportTimeoutId = null;
      let figmaFrameHtmlExportSelectionEligible = false;
      let figmaFrameHtmlExportSelectionReason = "请在 Figma 中选择一个完整画板";
      let figmaSelectionImportPending = false;
      let activeFigmaSelectionImportRequestId = "";
      let figmaSelectionImportRequestSequence = 0;
      let figmaSelectionImportTimeoutId = null;
      let figmaSelectionImportState = {
        eligible: false,
        reason: "请先在画布中选中一个图层或画板"
      };
      const FIGMA_SELECTION_IMPORT_TIMEOUT_MS = 30000;
      const FIGMA_FRAME_HTML_EXPORT_TIMEOUT_MS = 15000;
      const FIGMA_SOURCE_IMPORT_IDLE_TIMEOUT_MS = 5000;
      const FIGMA_EDITABLE_IMPORT_IDLE_TIMEOUT_MS = 15000;
      let activeFigmaImportIdleTimeoutMs = FIGMA_EDITABLE_IMPORT_IDLE_TIMEOUT_MS;
      const figmaImportIdleWatchdog = createFigmaImportIdleWatchdog({
        timeoutMs: FIGMA_EDITABLE_IMPORT_IDLE_TIMEOUT_MS,
        onTimeout: () => {
          if (!figmaImportPending || !activeFigmaImportRequestId) return;
          const timedOutRequestId = activeFigmaImportRequestId;
          finishFigmaImportRequest(timedOutRequestId);
          setStatus(
            `Figma 导入已连续 ${Math.round(activeFigmaImportIdleTimeoutMs / 1000)} 秒没有返回进度，已结束等待。请确认 Figma 状态后再重试。`,
            "error"
          );
        }
      });
      let workspaceOperationRunning = false;
      const UI_WINDOW_STORAGE_KEY = "ai-ui-window-state-v2";
      const DEFAULT_UI_WINDOW = { width: 1280, height: 860 };
      const COLLAPSED_UI_WINDOW = { width: 320, height: 72 };
      let isUiCollapsed = false;
      let lastExpandedWindow = { ...DEFAULT_UI_WINDOW };
      let saveWindowStateTimer = null;
      let resizeDrag = null;
      const figExportUiMode = getFigExportUiMode(isEmbeddedPluginHost());
      const manualModeController = initializeManualModeUi({
        setStatus,
        isEmbeddedHost: isEmbeddedPluginHost,
        readFileAsDataUrl: fileToDataUrl,
        toFigmaImageDataUrl: ensurePngOrJpegDataUrl,
        downloadBlob: triggerBlobDownload
      });
      let manualModeEnteredFromStartup = false;

      const modelSettings = createModelSettings({
        fetchBackend: (...args) => fetchBackend(...args),
        fetchAppWithTimeout,
        toggleImportHelp
      });

      const htmlPreview = createHtmlPreview({
        getCurrentManifest: () => currentManifest,
        getModelConfigState: () => modelSettings.getState(),
        getActiveResultIndex: () => activeResultIndex,
        getCurrentRatio: () => currentRatio,
        promptInput,
        figExportUiMode,
        getActiveResultImage: (...args) => getActiveResultImage(...args),
        setStatus,
        setBusy,
        syncGlobalLoadingState,
        scheduleWorkspaceDraftSave,
        fetchBackend: (...args) => fetchBackend(...args),
        startAiProgressPolling: (...args) => startAiProgressPolling(...args),
        hasConfiguredVisionAccess,
        collectEditableReferenceAssets,
        buildPlacementManifest,
        ensurePngOrJpegDataUrl,
        triggerBlobDownload,
        beginFigmaImportRequest: (...args) => beginFigmaImportRequest(...args),
        canStartFigmaImport
      });

      const {
        beginSliceAiRequest,
        cancelSliceAiRequest,
        clearSliceSelection,
        finishSliceAiRequest,
        getActiveSliceAsset,
        getSelectedSliceAssets,
        getSliceOverlapRegions,
        hasRunningSliceAiTasks,
        isSliceSelected,
        selectAllSliceAssets,
        selectOnlySlice,
        selectSliceRange,
        setSliceAiProcessing,
        startAiProgressPolling,
        toggleSliceSelection,
        updateSliceAiProgress
      } = createSliceSelection({
        getCurrentManifest: () => currentManifest,
        getActiveResultImage: (...args) => getActiveResultImage(...args),
        getActiveSliceId: () => activeSliceId,
        setActiveSliceId: (id) => {
          activeSliceId = id;
        },
        getSliceSelectionAnchorId: () => sliceSelectionAnchorId,
        setSliceSelectionAnchorId: (id) => {
          sliceSelectionAnchorId = id;
        },
        getAiCompletePreview: () => aiCompletePreview,
        setAiCompletePreview: (value) => {
          aiCompletePreview = value;
        },
        getSliceSettingsId: () => sliceSettingsId,
        setSliceSettingsId: (id) => {
          sliceSettingsId = id;
        },
        getSliceEditor: () => sliceEditor,
        getBackgroundDecomposition: () => backgroundDecomposition,
        selectedSliceIds,
        sliceAiControllers,
        refreshSliceVisibility: (...args) => refreshSliceVisibility(...args),
        ensureImageSliceState: (...args) => sliceAssets.ensureImageSliceState(...args),
        closeSliceSettingsDrawer: (...args) => sliceAssets.closeSliceSettingsDrawer(...args),
        renderCutModules: (...args) => sliceAssets.renderCutModules(...args),
        renderSliceSettingsDrawer: (...args) => sliceAssets.renderSliceSettingsDrawer(...args),
        releaseBusyIfIdle,
        fetchBackend: (...args) => fetchBackend(...args),
        sliceSettingsDrawer,
        sliceSettingsBody,
        cutGrid
      });

      const sliceAssets = createSliceAssets({
        getCurrentManifest: () => currentManifest,
        getActiveResultIndex: () => activeResultIndex,
        getActiveResultImage: (...args) => getActiveResultImage(...args),
        getActiveSliceAsset,
        getSelectedSliceAssets,
        getSliceEditor: () => sliceEditor,
        getActiveSliceId: () => activeSliceId,
        setActiveSliceId: (id) => {
          activeSliceId = id;
        },
        getAiCompletePreview: () => aiCompletePreview,
        setAiCompletePreview: (value) => {
          aiCompletePreview = value;
        },
        getSliceSettingsId: () => sliceSettingsId,
        setSliceSettingsId: (id) => {
          sliceSettingsId = id;
        },
        getSliceSettingsPosition: () => sliceSettingsPosition,
        storeSliceSettingsPosition: (position) => {
          sliceSettingsPosition = position;
        },
        getSliceSelectionAnchorId: () => sliceSelectionAnchorId,
        setSliceSelectionAnchorId: (id) => {
          sliceSelectionAnchorId = id;
        },
        getCutReorderDrag: () => cutReorderDrag,
        setCutReorderDrag: (drag) => {
          cutReorderDrag = drag;
        },
        getSliceClipboard: () => sliceClipboard,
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
        refreshSliceVisibility: (...args) => resultView.refreshSliceVisibility(...args),
        selectOnlySlice,
        isSliceSelected,
        scheduleWorkspaceDraftSave,
        renderSliceOverlay: (...args) => resultView.renderSliceOverlay(...args),
        setStatus,
        setBusy,
        triggerBlobDownload,
        restoreSliceTransparency: (...args) => sliceAiProcessing.restoreSliceTransparency(...args),
        restoreSliceSvg: (...args) => sliceAiProcessing.restoreSliceSvg(...args),
        updateSelectedSliceGeometry: (...args) => sliceGeometry.updateSelectedSliceGeometry(...args),
        updateSelectedSliceCornerRadius: (...args) => sliceGeometry.updateSelectedSliceCornerRadius(...args),
        formatSliceRadiiLabel: (...args) => resultView.formatSliceRadiiLabel(...args),
        positionCutActionMenu: (...args) => resultView.positionCutActionMenu(...args),
        selectSliceRange,
        toggleSliceSelection,
        cancelSliceAiRequest,
        makeSliceTransparent: (...args) => sliceAiProcessing.makeSliceTransparent(...args),
        makeSliceAiTransparent: (...args) => sliceAiProcessing.makeSliceAiTransparent(...args),
        convertSliceToSvg: (...args) => sliceAiProcessing.convertSliceToSvg(...args),
        redrawSliceToSvg: (...args) => sliceAiProcessing.redrawSliceToSvg(...args),
        makeSliceAiComplete: (...args) => sliceAiProcessing.makeSliceAiComplete(...args),
        getSliceOverlapRegions
      });

      const {
        renderCutModules,
        recordSliceHistory,
        renderSliceSettingsDrawer,
        ensureImageSliceState,
        clearSliceHistory,
        closeSliceSettingsDrawer,
        renderEmptyCutModules,
        openSliceSettingsDrawer,
        clampSliceSettingsPosition,
        cloneSliceAssets,
        ensureSliceState,
        exportSlicePackage,
        pasteCopiedSliceAsset,
        redoSliceChange,
        removeSelectedSliceAssets,
        removeSliceAsset,
        reorderSliceAsset,
        setSliceSettingsPosition,
        undoSliceChange
      } = sliceAssets;

      const sliceGeometry = createSliceGeometry({
        getCurrentManifest: () => currentManifest,
        getActiveSliceId: () => activeSliceId,
        setActiveSliceId: (id) => {
          activeSliceId = id;
        },
        getSliceSettingsId: () => sliceSettingsId,
        getSelectedSliceAssets,
        getActiveSliceAsset,
        selectOnlySlice,
        ensureImageSliceState,
        renderSliceSettingsDrawer,
        renderCutModules,
        refreshSliceVisibility: (...args) => refreshSliceVisibility(...args),
        renderSliceOverlay: (...args) => renderSliceOverlay(...args),
        scheduleWorkspaceDraftSave,
        confirmProcessedSliceReset: (...args) => confirmProcessedSliceReset(...args),
        updateSliceAssetCrop: (...args) => updateSliceAssetCrop(...args),
        setStatus,
        fetchBackend: (...args) => fetchBackend(...args),
        loadImageElement,
        selectedSliceIds,
        resultGrid,
        sliceSettingsDrawer
      });

      const {
        cropImageRegion,
        rasterAssetToEditableSvg,
        removeEdgeBackground,
        updateSelectedSliceCornerRadius,
        updateSelectedSliceGeometry,
        updateSliceAssetGeometry,
        vectorizeAssetWithBackend
      } = sliceGeometry;

      const sliceAiProcessing = createSliceAiProcessing({
        getCurrentManifest: () => currentManifest,
        getActiveResultImage: (...args) => getActiveResultImage(...args),
        getActiveResultIndex: () => activeResultIndex,
        getActiveSliceId: () => activeSliceId,
        setActiveSliceId: (id) => {
          activeSliceId = id;
        },
        getAiCompletePreview: () => aiCompletePreview,
        setAiCompletePreview: (value) => {
          aiCompletePreview = value;
        },
        getRepairPreviewActive: () => repairPreviewActive,
        sliceCropVersions,
        getActiveSliceAsset,
        getBackgroundDecomposition: () => backgroundDecomposition,
        ensureImageSliceState,
        renderCutModules,
        renderSliceOverlay: (...args) => renderSliceOverlay(...args),
        refreshSliceVisibility: (...args) => refreshSliceVisibility(...args),
        scheduleWorkspaceDraftSave,
        recordSliceHistory,
        setSliceAiProcessing,
        beginSliceAiRequest,
        finishSliceAiRequest,
        startAiProgressPolling,
        updateSliceAiProgress,
        setStatus,
        hideStatus,
        setBusy,
        releaseBusyIfIdle,
        cropImageRegion,
        removeEdgeBackground,
        rasterAssetToEditableSvg,
        createRepairedPreviewImage: (...args) => createRepairedPreviewImage(...args),
        requestAiInpaint,
        fetchBackend: (...args) => fetchBackend(...args),
        loadImageElement,
        resultGrid,
        transparentAllButton
      });

      const {
        addSliceAsset,
        appendDetectedSliceAssets,
        compositeAiInpaintResult,
        confirmProcessedSliceReset,
        convertSliceToSvg,
        createAiCompleteRegionsMaskDataUrl,
        createAiInpaintResultId,
        createInnerFeatherMaskDataUrl,
        getOrCreateAiCompleteEditableCopy,
        installAiInpaintResultPair,
        makeAllSlicesTransparent,
        makeSliceAiComplete,
        makeSliceAiTransparent,
        makeSliceTransparent,
        prepareDetectedSliceAsset,
        preserveAiProcessedSliceVariant,
        redrawSliceToSvg,
        restoreSliceSvg,
        restoreSliceTransparency,
        updateSliceAssetCrop
      } = sliceAiProcessing;

      const resultView = createResultView({
        getCurrentManifest: () => currentManifest,
        getActiveResultIndex: () => activeResultIndex,
        setActiveResultIndex: (index) => {
          activeResultIndex = index;
        },
        getActiveSliceId: () => activeSliceId,
        setActiveSliceId: (id) => {
          activeSliceId = id;
        },
        setSliceEdit: (value) => {
          sliceEdit = value;
        },
        getRepairPreviewActive: () => repairPreviewActive,
        setRepairPreviewActive: (value) => {
          repairPreviewActive = value;
        },
        getRenderedResultImageId: () => renderedResultImageId,
        setRenderedResultImageId: (id) => {
          renderedResultImageId = id;
        },
        getPreviewCanvasViewport: () => previewCanvasViewport,
        setPreviewCanvasViewport: (value) => {
          previewCanvasViewport = value;
        },
        getSliceDraft: () => sliceDraft,
        getAiCompletePreview: () => aiCompletePreview,
        getSliceSettingsId: () => sliceSettingsId,
        setSliceSettingsId: (id) => {
          sliceSettingsId = id;
        },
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
        bindSliceLayer: (...args) => bindSliceLayer(...args),
        sidebar,
        previewZoomControls,
        resultGrid,
        resultCount,
        repairPreviewButton,
        cutGrid,
        sliceSettingsDrawer
      });

      const {
        closeCutActionMenus,
        formatSliceRadiiLabel,
        getActiveResultImage,
        getPlannedAssets,
        positionCutActionMenu,
        refreshSliceVisibility,
        renderActiveResult,
        renderErrorResult,
        renderLoadingResult,
        renderResults,
        renderSliceOverlay,
        switchActiveResult,
        updateMainAiProgress
      } = resultView;

      const {
        applyHostWindowState,
        beginFigmaImportRequest,
        finishFigmaFrameHtmlExportRequest,
        finishFigmaImportRequest,
        finishFigmaSelectionImportRequest,
        handleViewportResize,
        initUiWindowState,
        isActiveFigmaSelectionImportRequest,
        postPluginMessage,
        readStoredWindowState,
        saveWindowState,
        setUiCollapsed,
        updateFigmaFrameHtmlExportButtonState,
        updateFigmaSelectionImportButtonState
      } = createFigmaBridge({
        getFigmaSelectionImportPending: () => figmaSelectionImportPending,
        setFigmaSelectionImportPending: (value) => {
          figmaSelectionImportPending = value;
        },
        getActiveFigmaSelectionImportRequestId: () => activeFigmaSelectionImportRequestId,
        setActiveFigmaSelectionImportRequestId: (value) => {
          activeFigmaSelectionImportRequestId = value;
        },
        getFigmaSelectionImportTimeoutId: () => figmaSelectionImportTimeoutId,
        setFigmaSelectionImportTimeoutId: (value) => {
          figmaSelectionImportTimeoutId = value;
        },
        getFigmaImportRequestSequence: () => figmaImportRequestSequence,
        setFigmaImportRequestSequence: (value) => {
          figmaImportRequestSequence = value;
        },
        getFigmaImportPending: () => figmaImportPending,
        setFigmaImportPending: (value) => {
          figmaImportPending = value;
        },
        getActiveFigmaImportRequestId: () => activeFigmaImportRequestId,
        setActiveFigmaImportRequestId: (value) => {
          activeFigmaImportRequestId = value;
        },
        setActiveFigmaImportIdleTimeoutMs: (value) => {
          activeFigmaImportIdleTimeoutMs = value;
        },
        getFigmaFrameHtmlExportPending: () => figmaFrameHtmlExportPending,
        setFigmaFrameHtmlExportPending: (value) => {
          figmaFrameHtmlExportPending = value;
        },
        getActiveFigmaFrameHtmlExportRequestId: () => activeFigmaFrameHtmlExportRequestId,
        setActiveFigmaFrameHtmlExportRequestId: (value) => {
          activeFigmaFrameHtmlExportRequestId = value;
        },
        getFigmaFrameHtmlExportTimeoutId: () => figmaFrameHtmlExportTimeoutId,
        setFigmaFrameHtmlExportTimeoutId: (value) => {
          figmaFrameHtmlExportTimeoutId = value;
        },
        getFigmaFrameHtmlExportSelectionEligible: () => figmaFrameHtmlExportSelectionEligible,
        getFigmaFrameHtmlExportSelectionReason: () => figmaFrameHtmlExportSelectionReason,
        getFigmaSelectionImportState: () => figmaSelectionImportState,
        getUiBusy: () => uiBusy,
        getIsUiCollapsed: () => isUiCollapsed,
        setIsUiCollapsed: (value) => {
          isUiCollapsed = value;
        },
        getLastExpandedWindow: () => lastExpandedWindow,
        setLastExpandedWindow: (value) => {
          lastExpandedWindow = value;
        },
        getSaveWindowStateTimer: () => saveWindowStateTimer,
        setSaveWindowStateTimer: (value) => {
          saveWindowStateTimer = value;
        },
        figmaImportIdleWatchdog,
        isEmbeddedPluginHost,
        setBusy,
        releaseBusyIfIdle,
        figmaEditableImportIdleTimeoutMs: FIGMA_EDITABLE_IMPORT_IDLE_TIMEOUT_MS,
        uiWindowStorageKey: UI_WINDOW_STORAGE_KEY,
        collapsedUiWindow: COLLAPSED_UI_WINDOW,
        windowToggle,
        exportFigmaFrameHtmlButton,
        importFigmaSelectionButton
      });

      initUiWindowState();
      placeSourceButton.textContent = figExportUiMode.sliceLabel;
      modelSettings.render();
      syncCharacterCount();
      renderEmptyCutModules();
      updateModeVisibility();
      initializeLocalService();

      startupRetry.addEventListener("click", initializeLocalService);
      startupManualMode.addEventListener("click", () => {
        manualModeEnteredFromStartup = true;
        startupGate.hidden = true;
        manualModeController.activateManualMode();
        setStatus("已进入零 API 手动模式；本地服务未启动不会影响 JSON 导入。", "info");
      });
      promptInput.addEventListener("input", syncCharacterCount);
      promptInput.addEventListener("input", scheduleWorkspaceDraftSave);

      settingsTrigger.addEventListener("click", () => {
        modelSettings.clearStatus();
        modelSettings.clearTransientTestResults();
        modelSettings.render();
        settingsPanel.classList.add("open");
      });

      settingsClose.addEventListener("click", () => {
        modelSettings.closeEditor();
        settingsPanel.classList.remove("open");
      });

      document.addEventListener("click", (event) => {
        if (event.target.closest(".cut-action-menu, .cut-action-list")) {
          return;
        }
        closeCutActionMenus();
      });

      cutGrid.addEventListener("scroll", closeCutActionMenus, { passive: true });
      window.addEventListener("resize", closeCutActionMenus);

      sliceSettingsClose.addEventListener("click", () => closeSliceSettingsDrawer());

      const sliceEditor = createSliceEditor({
        getActiveSliceAsset,
        getActiveResultImage: (...args) => getActiveResultImage(...args),
        getCurrentManifest: () => currentManifest,
        setActiveSliceId: (id) => {
          activeSliceId = id;
        },
        recordSliceHistory,
        refreshSliceVisibility: (...args) => refreshSliceVisibility(...args),
        renderCutModules,
        scheduleWorkspaceDraftSave,
        installAiInpaintResultPair,
        requestAiInpaint,
        fetchBackend: (...args) => fetchBackend(...args),
        setStatus,
        hideStatus,
        setBusy,
        releaseBusyIfIdle,
        startAiProgressPolling,
        createAiProgressId,
        compositeAiInpaintResult,
        loadImageElement,
        getSliceRadiusCssValue,
        clampNumber
      });
      document.addEventListener("keydown", (event) => {
        if (backgroundDecomposition.isOpen()) {
          backgroundDecomposition.handleKeydown(event);
          event.stopImmediatePropagation();
          return;
        }
        const modifierPressed = event.metaKey || event.ctrlKey;
        const key = event.key.toLowerCase();
        const isEditingText = Boolean(event.target.closest("input, textarea, select, [contenteditable='true']"));
        if (modifierPressed && !event.altKey && !event.shiftKey && !isEditingText && key === "a") {
          const activeImage = getActiveResultImage();
          const assets = activeImage?.sliceManifest?.assets || [];
          if (assets.length > 0) {
            event.preventDefault();
            selectAllSliceAssets();
            refreshSliceVisibility();
            renderCutModules(currentManifest);
            if (sliceSettingsDrawer.classList.contains("open")) renderSliceSettingsDrawer();
          }
          return;
        }
        if (modifierPressed && !event.altKey && !event.shiftKey && !isEditingText && key === "c") {
          const activeImage = getActiveResultImage();
          const asset = getActiveSliceAsset(activeSliceId);
          if (activeImage && asset && !asset.aiProcessing) {
            event.preventDefault();
            sliceClipboard = {
              imageId: activeImage.id,
              asset: cloneSliceAssets([asset])[0]
            };
          }
          return;
        }
        if (modifierPressed && !event.altKey && !event.shiftKey && !isEditingText && key === "v") {
          const activeImage = getActiveResultImage();
          if (activeImage && sliceClipboard?.imageId === activeImage.id) {
            event.preventDefault();
            pasteCopiedSliceAsset(activeImage);
          }
          return;
        }
        if (
          modifierPressed &&
          !event.altKey &&
          key === "z" &&
          !isEditingText
        ) {
          event.preventDefault();
          if (event.shiftKey) {
            redoSliceChange();
          } else {
            undoSliceChange();
          }
          return;
        }
        if (sliceEditor.handleEscapeKey(event)) {
          return;
        }
      });
      document.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || event.target.closest("button, input, textarea, select, details, #sliceSettingsDrawer")) {
          return;
        }
        const image = resultGrid.querySelector(".result-card.slice-mode .result-canvas img");
        if (!image) return;
        const frame = image.closest(".result-frame");
        if (!frame?.contains(event.target)) return;
        const rect = image.getBoundingClientRect();
        if (!isPointInsideRect(event.clientX, event.clientY, rect)) {
          clearSliceSelection();
          event.preventDefault();
          const edgeDistance = Math.min(
            Math.abs(event.clientX - rect.left),
            Math.abs(event.clientX - rect.right),
            Math.abs(event.clientY - rect.top),
            Math.abs(event.clientY - rect.bottom)
          );
          pendingExternalSliceDrag = {
            pointerId: event.pointerId,
            image,
            rect,
            startX: event.clientX,
            startY: event.clientY,
            startedNearEdge: edgeDistance <= 3
          };
          document.body.style.userSelect = "none";
        }
      });
      document.addEventListener("pointermove", (event) => {
        if (!pendingExternalSliceDrag || pendingExternalSliceDrag.pointerId !== event.pointerId || sliceDraft) {
          return;
        }
        const { image, rect } = pendingExternalSliceDrag;
        if (!isPointInsideRect(event.clientX, event.clientY, rect)) return;
        const card = image.closest(".result-card");
        const layer = card?.querySelector(".slice-layer");
        if (!card || !layer) return;
        const point = pointToScreenCoords(event.clientX, event.clientY, rect, currentManifest.screen);
        sliceDraft = {
          pointerId: event.pointerId,
          startX: point.x,
          startY: point.y,
          currentX: point.x,
          currentY: point.y
        };
        pendingExternalSliceDrag = null;
        layer.setPointerCapture?.(event.pointerId);
        event.preventDefault();
        renderSliceOverlay(card, layer, image);
      });
      document.addEventListener("pointerup", async (event) => {
        if (sliceEdit?.pointerId === event.pointerId) {
          const card = resultGrid.querySelector(".result-card.slice-mode");
          const layer = card?.querySelector(".slice-layer");
          const image = card?.querySelector(".result-canvas img");
          if (sliceEdit.aiCompleteSourceAssetId) {
            sliceEdit = null;
            if (card && layer && image) renderSliceOverlay(card, layer, image);
            return;
          }
          const asset = getActiveSliceAsset(sliceEdit.id);
          if (card && layer && image && asset) {
            const rect = image.getBoundingClientRect();
            const point = pointToScreenCoords(
              clampNumber(event.clientX, rect.left, rect.right, rect.right),
              clampNumber(event.clientY, rect.top, rect.bottom, rect.bottom),
              rect,
              currentManifest.screen
            );
            const nextPlacement = normalizeEditedPlacement(sliceEdit, point, currentManifest.screen);
            const changed = hasSlicePlacementChanged(sliceEdit.original, nextPlacement);
            asset.placement = nextPlacement;
            const editId = sliceEdit.id;
            sliceEdit = null;
            if (!changed) {
              renderSliceOverlay(card, layer, image);
              return;
            }
            await updateSliceAssetCrop(editId);
            refreshSliceVisibility();
            renderCutModules(currentManifest);
            renderSliceOverlay(card, layer, image);
          }
        }
        if (!sliceDraft && pendingExternalSliceDrag?.pointerId === event.pointerId) {
          const pending = pendingExternalSliceDrag;
          const moved = Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) >= 4;
          if (pending.startedNearEdge && moved && !isPointInsideRect(event.clientX, event.clientY, pending.rect)) {
            const screen = currentManifest?.screen;
            if (screen) {
              const card = pending.image.closest(".result-card");
              const layer = card?.querySelector(".slice-layer");
              sliceDraft = null;
              await addSliceAsset({ x: 0, y: 0, width: screen.width, height: screen.height });
              if (card && layer) renderSliceOverlay(card, layer, pending.image);
            }
          }
        }
        if (sliceDraft?.pointerId === event.pointerId) {
          const card = resultGrid.querySelector(".result-card.slice-mode");
          const layer = card?.querySelector(".slice-layer");
          const image = card?.querySelector(".result-canvas img");
          if (card && layer && image) {
            const rect = image.getBoundingClientRect();
            const point = pointToScreenCoords(
              clampNumber(event.clientX, rect.left, rect.right, rect.right),
              clampNumber(event.clientY, rect.top, rect.bottom, rect.bottom),
              rect,
              currentManifest.screen
            );
            sliceDraft.currentX = point.x;
            sliceDraft.currentY = point.y;
            const draft = normalizeDraftRect(sliceDraft, currentManifest.screen);
            sliceDraft = null;
            if (draft.width >= 8 && draft.height >= 8) {
              await addSliceAsset(draft);
            } else {
              renderSliceOverlay(card, layer, image);
            }
          }
        }
        pendingExternalSliceDrag = null;
        document.body.style.userSelect = "";
      });
      document.addEventListener("pointercancel", () => {
        pendingExternalSliceDrag = null;
        sliceDraft = null;
        document.body.style.userSelect = "";
        cutReorderDrag = null;
        cutGrid.querySelector(".cut-drop-indicator")?.remove();
      });
      document.addEventListener("pointermove", (event) => {
        if (!cutReorderDrag || cutReorderDrag.pointerId !== event.pointerId) return;
        const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("#cutGrid [data-slice-id]");
        if (!target) return;
        cutReorderDrag.moved = true;
        cutReorderDrag.targetId = target.dataset.sliceId;
        cutReorderDrag.before = event.clientY < target.getBoundingClientRect().top + target.getBoundingClientRect().height / 2;
        cutGrid.querySelectorAll(".drag-over").forEach((item) => item.classList.remove("drag-over"));
        const indicator = cutGrid.querySelector(".cut-drop-indicator");
        if (indicator) {
          indicator.hidden = false;
          const top = cutReorderDrag.before ? target.offsetTop - 5 : target.offsetTop + target.offsetHeight + 5;
          indicator.style.top = `${Math.max(0, top)}px`;
        }
        event.preventDefault();
      });
      document.addEventListener("pointerup", (event) => {
        if (!cutReorderDrag || cutReorderDrag.pointerId !== event.pointerId) return;
        const drag = cutReorderDrag;
        cutReorderDrag = null;
        cutGrid.querySelector(".cut-drop-indicator")?.remove();
        if (drag.moved) reorderSliceAsset(drag.sourceId, drag.targetId, drag.before);
      });
      document.addEventListener("pointerdown", async (event) => {
        if (
          sliceDraft &&
          !event.target.closest(".result-card.slice-mode")
        ) {
          const draft = normalizeDraftRect(sliceDraft, currentManifest.screen);
          sliceDraft = null;
          if (draft.width >= 8 && draft.height >= 8) {
            await addSliceAsset(draft);
          }
          document.body.style.userSelect = "";
        }
        if (
          sliceSettingsDrawer.classList.contains("open") &&
          !event.target.closest("#sliceSettingsDrawer") &&
          !event.target.closest("#cutGrid [data-slice-id]") &&
          !event.target.closest(".slice-layer [data-slice-id]")
        ) {
          closeSliceSettingsDrawer();
        }
      });
      document.addEventListener("keydown", (event) => {
        if (
          activeSliceId &&
          ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key) &&
          !event.target.closest("input, textarea, select, [contenteditable='true']")
        ) {
          event.preventDefault();
          let asset = getActiveSliceAsset(activeSliceId);
          const screen = currentManifest?.screen;
          if (!asset || !screen || asset.aiProcessing) return;
          if (!event.repeat) recordSliceHistory();
          if (isLockedAiCompleteAsset(asset)) {
            asset = getOrCreateAiCompleteEditableCopy(getActiveResultImage(), asset);
            activeSliceId = asset.id;
            setStatus("已保留 AI 完整图，并创建修复前的原始图副本供移动", "warning");
          }
          const step = event.shiftKey ? 10 : 1;
          const deltaX = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
          const deltaY = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
          asset.placement.x = clampNumber(asset.placement.x + deltaX, 0, screen.width - asset.placement.width, asset.placement.x);
          asset.placement.y = clampNumber(asset.placement.y + deltaY, 0, screen.height - asset.placement.height, asset.placement.y);
          const card = resultGrid.querySelector(".result-card.slice-mode");
          const layer = card?.querySelector(".slice-layer");
          const image = card?.querySelector(".result-canvas img");
          if (card && layer && image) renderSliceOverlay(card, layer, image);
          if (sliceSettingsDrawer.classList.contains("open") && sliceSettingsId === activeSliceId) {
            renderSliceSettingsDrawer();
          }
          updateSliceAssetCrop(activeSliceId)
            .then(() => renderCutModules(currentManifest))
            .catch((error) => setStatus(`更新切图裁剪失败：${error.message || String(error)}`, "error"));
          return;
        }
        if ((event.key !== "Delete" && event.key !== "Backspace") || event.target.closest("input, textarea, select, [contenteditable='true']")) {
          return;
        }
        event.preventDefault();
        if (sliceDraft || sliceEdit) {
          sliceDraft = null;
          sliceEdit = null;
          const card = resultGrid.querySelector(".result-card.slice-mode");
          const layer = card?.querySelector(".slice-layer");
          const image = card?.querySelector(".result-canvas img");
          if (card && layer && image) renderSliceOverlay(card, layer, image);
          return;
        }
        if (activeSliceId && !getActiveSliceAsset(activeSliceId)?.aiProcessing) {
          removeSelectedSliceAssets(false);
        }
      });
      sliceSettingsDrawer.querySelector(".slice-settings-head").addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || event.target.closest("button, input, select, textarea")) {
          return;
        }
        event.preventDefault();
        const rect = sliceSettingsDrawer.getBoundingClientRect();
        sliceSettingsPosition = { left: rect.left, top: rect.top };
        sliceSettingsDrag = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          startLeft: rect.left,
          startTop: rect.top
        };
        sliceSettingsDrawer.classList.add("dragging");
        sliceSettingsDrawer.setPointerCapture(event.pointerId);
      });

      sliceSettingsDrawer.addEventListener("pointermove", (event) => {
        if (!sliceSettingsDrag || event.pointerId !== sliceSettingsDrag.pointerId) {
          return;
        }
        const rect = sliceSettingsDrawer.getBoundingClientRect();
        const next = clampSliceSettingsPosition(
          sliceSettingsDrag.startLeft + event.clientX - sliceSettingsDrag.startX,
          sliceSettingsDrag.startTop + event.clientY - sliceSettingsDrag.startY,
          rect.width,
          rect.height
        );
        setSliceSettingsPosition(next);
      });

      sliceSettingsDrawer.addEventListener("pointerup", (event) => {
        if (!sliceSettingsDrag || event.pointerId !== sliceSettingsDrag.pointerId) {
          return;
        }
        sliceSettingsDrawer.releasePointerCapture(event.pointerId);
        sliceSettingsDrawer.classList.remove("dragging");
        sliceSettingsDrag = null;
      });

      sliceSettingsDrawer.addEventListener("pointercancel", () => {
        sliceSettingsDrawer.classList.remove("dragging");
        sliceSettingsDrag = null;
      });

      modelSettings.bind();

      windowToggle.addEventListener("click", () => {
        setUiCollapsed(!isUiCollapsed, true);
      });

      windowResizer.addEventListener("pointerdown", (event) => {
        if (isUiCollapsed) {
          return;
        }
        event.preventDefault();
        resizeDrag = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          startWidth: window.innerWidth,
          startHeight: window.innerHeight
        };
        windowResizer.setPointerCapture(event.pointerId);
      });

      windowResizer.addEventListener("pointermove", (event) => {
        if (!resizeDrag || event.pointerId !== resizeDrag.pointerId) {
          return;
        }
        const nextSize = normalizeWindowSize(
          resizeDrag.startWidth + event.clientX - resizeDrag.startX,
          resizeDrag.startHeight + event.clientY - resizeDrag.startY
        );
        lastExpandedWindow = nextSize;
        postPluginMessage({
          type: "resize-ui",
          width: nextSize.width,
          height: nextSize.height
        });
        saveWindowState({
          ...nextSize,
          collapsed: false
        });
      });

      windowResizer.addEventListener("pointerup", (event) => {
        if (!resizeDrag || event.pointerId !== resizeDrag.pointerId) {
          return;
        }
        windowResizer.releasePointerCapture(event.pointerId);
        resizeDrag = null;
      });

      windowResizer.addEventListener("pointercancel", () => {
        resizeDrag = null;
      });

      transparentAllButton.addEventListener("click", async () => {
        await makeAllSlicesTransparent();
      });

      toggleAllSlicesButton.addEventListener("click", () => {
        const activeImage = getActiveResultImage();
        const assets = activeImage?.sliceManifest?.assets || [];
        if (assets.length === 0) return;
        const shouldHide = assets.some((asset) => !asset.hidden);
        recordSliceHistory();
        assets.forEach((asset) => { asset.hidden = shouldHide; });
        scheduleWorkspaceDraftSave();
        refreshSliceVisibility();
        renderCutModules(currentManifest);
      });

      repairPreviewButton.addEventListener("click", async () => {
        const activeImage = getActiveResultImage();
        if (!activeImage) return;
        const card = resultGrid.querySelector(".result-card.slice-mode");
        const image = card?.querySelector(".result-canvas img");
        const layer = card?.querySelector(".slice-layer");
        if (!image || !layer) return;
        if (repairPreviewActive) {
          repairPreviewActive = false;
          image.src = activeImage.dataUrl;
          layer.hidden = false;
          renderSliceOverlay(card, layer, image);
          repairPreviewButton.textContent = "预览补齐";
          return;
        }
        repairPreviewButton.disabled = true;
        setStatus("正在生成补齐预览...");
        try {
          image.src = await createRepairedPreviewImage(activeImage);
          repairPreviewActive = true;
          layer.hidden = false;
          renderSliceOverlay(card, layer, image);
          repairPreviewButton.textContent = "退出补齐预览";
        } catch (error) {
          setStatus(`生成补齐预览失败：${error.message || String(error)}`, "error");
        } finally {
          repairPreviewButton.disabled = false;
        }
      });

      exportSlicesButton.addEventListener("click", async () => {
        await exportSlicePackage();
      });

      document.querySelectorAll(".tab").forEach((button) => {
        button.addEventListener("click", () => {
          document.querySelectorAll(".tab").forEach((item) => item.classList.remove("active"));
          button.classList.add("active");
          currentMode = button.dataset.mode || "text-to-image";
          updateModeVisibility();
          scheduleWorkspaceDraftSave();
        });
      });

      referenceDrop.addEventListener("click", (event) => {
        if (event.target.closest("[data-remove-reference]")) {
          return;
        }
        referenceImageInput.click();
      });

      referenceImageInput.addEventListener("change", async () => {
        const files = Array.from(referenceImageInput.files || []);
        if (files.length === 0) {
          return;
        }
        await addReferenceImages(files);
        referenceImageInput.value = "";
      });

      referenceChips.addEventListener("click", (event) => {
        const button = event.target.closest("[data-remove-reference]");
        if (!button) {
          return;
        }
        event.preventDefault();
        const index = Number(button.dataset.removeReference);
        removeReferenceImage(index);
      });

      referencePopoverGrid.addEventListener("click", (event) => {
        const button = event.target.closest("[data-remove-reference]");
        if (!button) {
          return;
        }
        event.preventDefault();
        const index = Number(button.dataset.removeReference);
        removeReferenceImage(index);
      });

      document.addEventListener("paste", async (event) => {
        if (currentMode !== "image-to-image") {
          return;
        }
        const files = getImagesFromClipboard(event.clipboardData);
        if (files.length === 0) {
          return;
        }
        event.preventDefault();
        await addReferenceImages(files);
      });

      promptBox.addEventListener("dragover", (event) => {
        if (currentMode !== "image-to-image") {
          return;
        }
        const hasImage = Array.from(event.dataTransfer?.items || []).some(
          (item) => item.kind === "file" && item.type.startsWith("image/")
        );
        if (!hasImage) {
          return;
        }
        event.preventDefault();
      });

      promptBox.addEventListener("drop", async (event) => {
        if (currentMode !== "image-to-image") {
          return;
        }
        const files = Array.from(event.dataTransfer?.files || []).filter(
          (file) => file && file.type && file.type.startsWith("image/")
        );
        if (files.length === 0) {
          return;
        }
        event.preventDefault();
        await addReferenceImages(files);
      });

      document.querySelectorAll("[data-ratio]").forEach((button) => {
        button.addEventListener("click", () => {
          if (button.dataset.ratio === "custom") {
            customSizeDialog.classList.add("open");
            requestAnimationFrame(() => widthInput.select());
            return;
          }
          document.querySelectorAll("[data-ratio]").forEach((item) => item.classList.remove("active"));
          button.classList.add("active");
          currentRatio = button.dataset.ratio;
          applyRatio(currentRatio);
          scheduleWorkspaceDraftSave();
        });
      });

      const closeCustomSizeDialog = () => customSizeDialog.classList.remove("open");
      customSizeClose.addEventListener("click", closeCustomSizeDialog);
      customSizeCancel.addEventListener("click", closeCustomSizeDialog);
      customSizeDialog.addEventListener("click", (event) => {
        if (event.target === customSizeDialog) closeCustomSizeDialog();
      });
      customSizeForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const width = Math.round(clampNumber(Number(widthInput.value), 256, 4096, 750));
        const height = Math.round(clampNumber(Number(heightInput.value), 256, 4096, 1334));
        widthInput.value = width;
        heightInput.value = height;
        currentRatio = "custom";
        document.querySelectorAll("[data-ratio]").forEach((item) => item.classList.toggle("active", item.dataset.ratio === "custom"));
        const sizeLabel = document.querySelector('[data-ratio="custom"] .choice-size');
        if (sizeLabel) sizeLabel.textContent = `${width}px × ${height}px`;
        scheduleWorkspaceDraftSave();
        closeCustomSizeDialog();
      });

      generateButton.addEventListener("click", async () => {
        if (!promptInput.value.trim()) {
          setStatus("请先填写描述词。", "warning");
          promptInput.focus();
          return;
        }
        setBusy(true, "正在请求生图模型生成主图…", true);
        const progressId = createAiProgressId("generate");
        let stopProgress = () => {};
        try {
          await flushWorkspaceDraftChanges();
          htmlPreview.resetCache();
          activeSliceId = null;
          sliceEdit = null;
          renderLoadingResult("正在请求生图模型生成主图…");
          stopProgress = startAiProgressPolling(progressId, updateMainAiProgress);
          const options = {
            prompt: promptInput.value.trim(),
            mode: currentMode,
            style: currentStyle,
            count: currentCount,
            width: clampNumber(Number(widthInput.value), 256, 4096, 390),
            height: clampNumber(Number(heightInput.value), 256, 4096, 844),
            progressId
          };
          currentManifest = await createBackendManifest(options);
          clearSliceHistory();
          resetActiveDraftId();
          renderResults(currentManifest);
          renderCutModules(currentManifest);
          setImportActionsDisabled(false);
          await saveWorkspaceDraftAndRefreshList();
          if (currentManifest.resultImages.length !== currentCount) {
            setStatus(
              `已请求 ${currentCount} 张图片，实际返回 ${currentManifest.resultImages.length} 张。`,
              currentManifest.resultImages.length < currentCount ? "warning" : "info"
            );
          } else {
            const returnedSize = `${currentManifest.screen.width}×${currentManifest.screen.height}`;
            const providerNote = currentManifest.provider ? `模型：${currentManifest.provider.model} · 请求尺寸：${currentManifest.provider.size} · 返回尺寸：${returnedSize}` : "";
            setStatus(
              currentManifest.mode === "api" ? `图片已生成。${providerNote}` : "未连接后端或未配置 Key，已使用 mock 资源。",
              currentManifest.mode === "api" ? "success" : "warning"
            );
          }
        } catch (error) {
          if (error?.name === "WorkspaceDraftSaveError") {
            setStatus(`切图记录保存失败，已保留当前工作区：${error.message || String(error)}`, "error");
            return;
          }
          currentManifest = null;
          clearSliceHistory();
          activeSliceId = null;
          sliceEdit = null;
          renderErrorResult(error.message || String(error));
          renderEmptyCutModules();
          setImportActionsDisabled(true);
          setStatus(`生成失败：${error.message || String(error)}`, "error");
        } finally {
          stopProgress();
          releaseBusyIfIdle();
        }
      });

      uploadLocalButton.addEventListener("click", () => {
        localImageInput.click();
      });

      importFigmaSelectionButton.addEventListener("click", () => {
        if (!isEmbeddedPluginHost()) {
          return;
        }
        if (uiBusy || figmaImportPending || figmaFrameHtmlExportPending || figmaSelectionImportPending) {
          return;
        }
        if (!figmaSelectionImportState.eligible) {
          setStatus(figmaSelectionImportState.reason || "请先在画布中选中一个图层或画板", "warning");
          return;
        }
        const requestId = `figma-selection-${Date.now()}-${++figmaSelectionImportRequestSequence}`;
        figmaSelectionImportPending = true;
        activeFigmaSelectionImportRequestId = requestId;
        updateFigmaSelectionImportButtonState();
        setBusy(true, "正在读取 Figma 选区…");
        try {
          parent.postMessage({
            pluginMessage: {
              type: "import-figma-selection-images",
              requestId
            }
          }, "*");
          figmaSelectionImportTimeoutId = setTimeout(() => {
            if (!isActiveFigmaSelectionImportRequest(requestId)) return;
            finishFigmaSelectionImportRequest(requestId);
            setStatus("读取 Figma 选区超时，请缩小选区后重试。", "error");
          }, FIGMA_SELECTION_IMPORT_TIMEOUT_MS);
        } catch (error) {
          finishFigmaSelectionImportRequest(requestId);
          setStatus(`读取 Figma 选区失败：${error.message || String(error)}`, "error");
        }
      });

      function handleLocalImageApplyError(error, prefix) {
        if (error?.name === "WorkspaceDraftSaveError") {
          setStatus(`切图记录保存失败，已保留当前工作区：${error.message || String(error)}`, "error");
          return;
        }
        currentManifest = null;
        clearSliceHistory();
        activeSliceId = null;
        sliceEdit = null;
        renderErrorResult(error.message || String(error));
        renderEmptyCutModules();
        setImportActionsDisabled(true);
        setStatus(`${prefix}：${error.message || String(error)}`, "error");
      }

      async function applyLocalImageFiles(files) {
        await flushWorkspaceDraftChanges();
        htmlPreview.resetCache();
        currentManifest = await createLocalImageManifest(files);
        clearSliceHistory();
        resetActiveDraftId();
        activeSliceId = null;
        sliceEdit = null;
        renderResults(currentManifest);
        renderCutModules(currentManifest);
        setImportActionsDisabled(false);
        await saveWorkspaceDraftAndRefreshList();
      }

      async function applyFigmaSelectionImages(images) {
        if (!images.length) {
          throw new Error("Figma 选区没有可导入的图片");
        }
        try {
          const files = images.map((image) => {
            const name = String(image.name || "figma-selection");
            const bytes = toUint8Array(image.bytes);
            if (!bytes || bytes.length === 0) {
              throw new Error(`选区图层“${name}”没有可读取的图片数据`);
            }
            const extension = getSelectionImageFileExtension(image.mimeType);
            const file = new File([bytes], `${name}.${extension}`, { type: image.mimeType });
            validateSupportedAiImageType(file.type);
            return file;
          });
          await applyLocalImageFiles(files);
          setStatus(
            files.length > 1
              ? `已从 Figma 选区导入 ${files.length} 张图片，可在预览上方切换。`
              : `已从 Figma 选区导入：${images[0].name}`,
            "success"
          );
        } catch (error) {
          handleLocalImageApplyError(error, "载入 Figma 选区失败");
          throw error;
        }
      }


      if (isEmbeddedPluginHost()) {
        importFigmaSelectionButton.hidden = false;
      }
      updateFigmaSelectionImportButtonState();

      localImageInput.addEventListener("change", async () => {
        const files = [...(localImageInput.files || [])];
        localImageInput.value = "";
        if (files.length === 0) {
          return;
        }
        try {
          files.forEach((file) => validateSupportedAiImageType(file.type));
        } catch {
          setStatus("请选择 PNG、JPG 或 WebP 图片。", "warning");
          return;
        }
        try {
          setBusy(true, files.length > 1 ? `正在读取 ${files.length} 张本地图片…` : "正在读取本地图片…");
          await applyLocalImageFiles(files);
        } catch (error) {
          handleLocalImageApplyError(error, "读取本地图片失败");
        } finally {
          setBusy(false);
        }
      });

      placeSourceButton.addEventListener("click", async () => {
        if (!canStartFigmaImport()) return;
        if (figExportUiMode.downloadsFig) {
          await htmlPreview.downloadSliceFig();
        } else {
          await placeSourceInFigma();
        }
      });

      placeAiLayersButton.addEventListener("click", async () => {
        if (!canStartFigmaImport()) return;
        if (!hasConfiguredVisionAccess()) {
          setStatus("请在设置中配置图片理解模型", "warning");
          return;
        }
        await htmlPreview.previewEditableDesign();
      });

      exportFigmaFrameHtmlButton.addEventListener("click", () => {
        if (!figmaFrameHtmlExportSelectionEligible) {
          if (isEmbeddedPluginHost()) {
            parent.postMessage({
              pluginMessage: createFigmaFrameHtmlExportSelectionNotice()
            }, "*");
          } else {
            setStatus("请先选中要导出的 Figma 画布", "warning");
          }
          return;
        }
        if (!canStartFigmaFrameHtmlExport({
          uiBusy,
          figmaImportPending,
          figmaFrameHtmlExportPending,
          selectionEligible: figmaFrameHtmlExportSelectionEligible
        })) {
          return;
        }
        if (!isEmbeddedPluginHost()) {
          setStatus("请在 Figma 插件中选择完整画板后再导出。", "warning");
          return;
        }
        const requestId = createFigmaFrameHtmlExportRequestId(
          Date.now(),
          ++figmaFrameHtmlExportRequestSequence
        );
        figmaFrameHtmlExportPending = true;
        activeFigmaFrameHtmlExportRequestId = requestId;
        updateFigmaFrameHtmlExportButtonState();
        setBusy(true, "正在读取 Figma 画板并生成 HTML…");
        try {
          parent.postMessage({
            pluginMessage: createFigmaFrameHtmlExportRequest(requestId)
          }, "*");
          figmaFrameHtmlExportTimeoutId = setTimeout(() => {
            if (!isActiveFigmaFrameHtmlExportRequest(requestId, {
              figmaFrameHtmlExportPending,
              activeFigmaFrameHtmlExportRequestId
            })) {
              return;
            }
            finishFigmaFrameHtmlExportRequest(requestId);
            setStatus("导出 Figma 画板 HTML 超时，请重试。", "error");
          }, FIGMA_FRAME_HTML_EXPORT_TIMEOUT_MS);
        } catch (error) {
          finishFigmaFrameHtmlExportRequest(requestId);
          setStatus(`导出 Figma 画板 HTML 失败：${error.message || String(error)}`, "error");
        }
      });

      importHelpButtons.forEach((button) => {
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          toggleImportHelp(button);
        });
      });

      document.addEventListener("click", (event) => {
        if (importHelpPopover.hidden || importHelpPopover.contains(event.target)) return;
        closeImportHelp();
      });

      decomposeBackgroundButton.addEventListener("click", () => {
        backgroundDecomposition.runPlanning(false);
      });
      backgroundDecomposition.bind();
      htmlPreview.bind();


      window.onmessage = (event) => {
        const message = event.data?.pluginMessage;
        if (manualModeController.handlePluginMessage(message)) return;
        const activeImportMessage = readActiveFigmaImportMessage(message, {
          figmaImportPending,
          activeFigmaImportRequestId
        });
        const exportSelectionState = readFigmaFrameHtmlExportSelectionState(message);
        if (exportSelectionState) {
          figmaFrameHtmlExportSelectionEligible = exportSelectionState.eligible;
          figmaFrameHtmlExportSelectionReason = exportSelectionState.reason;
          updateFigmaFrameHtmlExportButtonState();
        }
        if (message?.type === "figma-selection-import-state") {
          figmaSelectionImportState = {
            eligible: message.eligible === true,
            reason: message.eligible === true ? "" : String(message.reason || "请先在画布中选中一个图层或画板")
          };
          updateFigmaSelectionImportButtonState();
        }
        if (
          message?.type === "figma-selection-images"
          && isActiveFigmaSelectionImportRequest(message.requestId)
        ) {
          const images = Array.isArray(message.images) ? message.images : [];
          finishFigmaSelectionImportRequest(message.requestId);
          if (!images.length) {
            setStatus("Figma 选区没有可导入的图片。", "warning");
          } else {
            setBusy(true, "正在载入 Figma 选区…");
            applyFigmaSelectionImages(images)
              .catch((error) => console.error("载入 Figma 选区失败", error))
              .finally(() => setBusy(false));
          }
        }
        if (
          message?.type === "figma-selection-import-error"
          && isActiveFigmaSelectionImportRequest(message.requestId)
        ) {
          finishFigmaSelectionImportRequest(message.requestId);
          setStatus(`读取 Figma 选区失败：${message.message || "未知错误"}`, "error");
        }
        const pendingGenerationError = readPendingFigmaGenerationError(message, {
          figmaImportPending,
          activeFigmaImportRequestId,
          figmaFrameHtmlExportPending,
          activeFigmaFrameHtmlExportRequestId
        });
        if (pendingGenerationError) {
          if (pendingGenerationError.operation === "import") {
            finishFigmaImportRequest(pendingGenerationError.requestId);
          }
          if (pendingGenerationError.operation === "figma-frame-html-export") {
            finishFigmaFrameHtmlExportRequest(pendingGenerationError.requestId);
          }
          setStatus(pendingGenerationError.message, "error");
        }
        if (figmaFrameHtmlExportPending) {
          let payload = readFigmaFrameHtmlExportData(message, activeFigmaFrameHtmlExportRequestId);
          if (payload) {
            let exportResult = null;
            let zipBlob = null;
            try {
              exportResult = createFigmaFrameHtmlExport({
                manifest: payload.manifest,
                assets: payload.assets,
                textToBytes: textToUint8Array
              });
              zipBlob = createZipBlob(exportResult.files);
              triggerBlobDownload(zipBlob, exportResult.zipFilename);
              const warningCount = payload.warningCount + exportResult.warnings.length;
              setStatus(
                warningCount
                  ? `HTML 下载已开始，${warningCount} 个属性或资产已跳过。`
                  : "HTML 下载已开始。",
                warningCount ? "warning" : "success"
              );
            } catch (error) {
              console.error("导出 Figma 画板 HTML 失败。", error);
              setStatus(`导出 Figma 画板 HTML 失败：${error.message || String(error)}`, "error");
            } finally {
              payload = null;
              exportResult = null;
              zipBlob = null;
              finishFigmaFrameHtmlExportRequest(message.requestId);
            }
          }
        }
        if (
          activeImportMessage
          && activeImportMessage.type === "import-progress"
          && activeImportMessage.importType === "editable"
        ) {
          figmaImportIdleWatchdog.restart(activeFigmaImportIdleTimeoutMs);
          setBusy(
            true,
            `正在导入 ${activeImportMessage.processedCount} / ${activeImportMessage.totalCount} 个图层…`
          );
        }
        if (
          activeImportMessage
          && activeImportMessage.type === "import-success"
          && activeImportMessage.importType === "source"
        ) {
          finishFigmaImportRequest(activeImportMessage.requestId);
          setUiCollapsed(true, true);
          setStatus("源文件已导入 Figma。", "success");
        }
        if (
          activeImportMessage
          && activeImportMessage.type === "import-success"
          && activeImportMessage.importType === "editable"
        ) {
          const skipped = Array.isArray(activeImportMessage.skipped) ? activeImportMessage.skipped : [];
          const groupWarnings = Array.isArray(activeImportMessage.groupWarnings) ? activeImportMessage.groupWarnings : [];
          finishFigmaImportRequest(activeImportMessage.requestId);
          htmlPreview.close();
          setUiCollapsed(true, true);
          if (skipped.length || groupWarnings.length) {
            console.warn("Figma 导入跳过了不支持的图层：", skipped);
            if (groupWarnings.length) {
              console.warn("Figma 导入未能恢复的组件分组：", groupWarnings);
            }
            const warningParts = [];
            if (skipped.length) warningParts.push(`${skipped.length} 个不支持的图层未导入`);
            if (groupWarnings.length) warningParts.push(`${groupWarnings.length} 个组件未分组`);
            setStatus(
              `已导入 ${Number(activeImportMessage.createdCount) || 0} 个图层，${warningParts.join("，")}`,
              "warning"
            );
          } else {
            setStatus("编辑设计稿已导入 Figma。", "success");
          }
        }
        if (message && message.type === "ui-window-state") {
          applyHostWindowState(message.state);
        }
      };

      if (isEmbeddedPluginHost()) {
        parent.postMessage({
          pluginMessage: { type: "request-figma-frame-export-selection-state" }
        }, "*");
        parent.postMessage({
          pluginMessage: { type: "request-figma-selection-import-state" }
        }, "*");
      }

      window.addEventListener("resize", () => {
        handleViewportResize();
      });


      async function createBackendManifest(options) {
        if (options.mode === "image-to-image") {
          return createBackendImageEditManifest(options);
        }

        const response = await fetchBackend("/api/images/generate", {
          method: "POST",
          headers: {
            "content-type": "application/json"
          },
          body: JSON.stringify({
            prompt: options.prompt,
            width: options.width,
            height: options.height,
            count: options.count,
            quality: "high",
            outputFormat: "png",
            background: "opaque",
            progressId: options.progressId
          })
        });

        if (!response.ok) {
          const errorBody = await response.json().catch(() => ({}));
          throw new Error(errorBody.error || `API request failed: ${response.status}`);
        }

        const data = await response.json();
        if (!Array.isArray(data.images) || data.images.length === 0) {
          throw new Error("API did not return images");
        }

        const resultImages = await prepareResultImages(data.images);
        const screen = createScreenFromResultImage(resultImages[0], {
          name: "ai_app_home_api",
          width: options.width,
          height: options.height
        });
        const assets = getPlannedAssets(screen).map((asset) => ({
          ...asset,
          dataUrl: createTransparentAssetPng(asset.placement.width, asset.placement.height, asset.kind)
        }));
        return {
          version: "1.0.0",
          mode: "api",
          provider: data.provider || null,
          sourcePrompt: options.prompt,
          style: options.style,
          screen,
          previewImage: {
            dataUrl: resultImages[0].dataUrl
          },
          resultImages,
          assets
        };
      }

      async function createLocalImageManifest(input) {
        const files = Array.isArray(input) ? input : [input];
        const pendingImages = [];
        for (const [index, file] of files.entries()) {
          pendingImages.push({
            id: `local_${Date.now()}_${index}`,
            dataUrl: await fileToDataUrl(file),
            revisedPrompt: ""
          });
        }
        const resultImages = await prepareResultImages(pendingImages);
        const screen = createScreenFromResultImage(resultImages[0], {
          name: files[0].name || "local_image",
          width: 750,
          height: 1334
        });
        const assets = getPlannedAssets(screen).map((asset) => ({
          ...asset,
          dataUrl: createTransparentAssetPng(asset.placement.width, asset.placement.height, asset.kind)
        }));
        return {
          version: "1.0.0",
          mode: "local",
          provider: null,
          sourcePrompt: files.length > 1 ? `${files.length} 张本地图片` : (files[0].name || "本地图片"),
          style: "",
          screen,
          previewImage: { dataUrl: resultImages[0].dataUrl },
          resultImages,
          assets
        };
      }

      async function createBackendImageEditManifest(options) {
        if (referenceImages.length === 0) {
          throw new Error("请先上传至少 1 张参考图");
        }

        const response = await fetchBackend("/api/images/edit", {
          method: "POST",
          headers: {
            "content-type": "application/json"
          },
          body: JSON.stringify({
            prompt: options.prompt,
            width: options.width,
            height: options.height,
            count: options.count,
            quality: "high",
            outputFormat: "png",
            background: "opaque",
            images: referenceImages,
            progressId: options.progressId
          })
        });

        if (!response.ok) {
          const errorBody = await response.json().catch(() => ({}));
          throw new Error(errorBody.error || `API request failed: ${response.status}`);
        }

        const data = await response.json();
        if (!Array.isArray(data.images) || data.images.length === 0) {
          throw new Error("API did not return images");
        }

        const resultImages = await prepareResultImages(data.images);
        const screen = createScreenFromResultImage(resultImages[0], {
          name: "ai_app_home_edit_api",
          width: options.width,
          height: options.height
        });
        const assets = getPlannedAssets(screen).map((asset) => ({
          ...asset,
          dataUrl: createTransparentAssetPng(asset.placement.width, asset.placement.height, asset.kind)
        }));
        return {
          version: "1.0.0",
          mode: "api",
          provider: data.provider || null,
          sourcePrompt: options.prompt,
          style: options.style,
          screen,
          previewImage: {
            dataUrl: resultImages[0].dataUrl
          },
          resultImages,
          assets
        };
      }


      function bindSliceLayer(card, layer, image) {
        if (!card || !layer || !image) {
          return;
        }
        layer.addEventListener("pointerdown", (event) => {
          if (event.button !== 0 && event.button !== 2) {
            return;
          }
          if (event.button === 0) {
            layer.tabIndex = -1;
            layer.focus({ preventScroll: true });
          }
          const imageRect = image.getBoundingClientRect();
          if (event.button === 2) {
            const sliceBox = event.target.closest("[data-slice-id]");
            if (sliceBox) {
              event.preventDefault();
              event.stopPropagation();
              if (!isSliceSelected(sliceBox.dataset.sliceId)) {
                selectOnlySlice(sliceBox.dataset.sliceId);
              } else {
                activeSliceId = sliceBox.dataset.sliceId;
              }
              openSliceSettingsDrawer(activeSliceId);
              renderSliceOverlay(card, layer, image);
              renderCutModules(currentManifest);
            }
            return;
          }
          const settingsTarget = event.target.closest("[data-slice-settings]");
          if (settingsTarget) {
            event.preventDefault();
            event.stopPropagation();
            if (!isSliceSelected(settingsTarget.dataset.sliceSettings)) {
              selectOnlySlice(settingsTarget.dataset.sliceSettings);
            } else {
              activeSliceId = settingsTarget.dataset.sliceSettings;
            }
            openSliceSettingsDrawer(activeSliceId);
            renderSliceOverlay(card, layer, image);
            renderCutModules(currentManifest);
            return;
          }
          const radiusHandle = event.target.closest("[data-slice-radius-handle]");
          const handle = event.target.closest("[data-slice-handle]");
          const sliceBox = event.target.closest("[data-slice-id]");
          if (sliceBox) {
            let asset = getActiveSliceAsset(sliceBox.dataset.sliceId);
            if (!asset || asset.aiProcessing) {
              return;
            }
            if (
              !radiusHandle
              && !handle
              && (event.shiftKey || event.metaKey || event.ctrlKey)
            ) {
              event.preventDefault();
              event.stopPropagation();
              if (event.shiftKey) {
                const orderedIds = (getActiveResultImage()?.sliceManifest?.assets || [])
                  .map((item) => item.id);
                selectSliceRange(asset.id, orderedIds, event.metaKey || event.ctrlKey);
              } else {
                toggleSliceSelection(asset.id);
              }
              if (sliceSettingsDrawer.classList.contains("open")) {
                sliceSettingsId = activeSliceId;
                renderSliceSettingsDrawer();
              }
              renderSliceOverlay(card, layer, image);
              renderCutModules(currentManifest);
              return;
            }
            if (radiusHandle) {
              event.preventDefault();
              event.stopPropagation();
              recordSliceHistory();
              selectOnlySlice(asset.id);
              if (sliceSettingsDrawer.classList.contains("open")) {
                sliceSettingsId = activeSliceId;
                renderSliceSettingsDrawer();
              }
              layer.setPointerCapture(event.pointerId);
              const point = pointToScreenCoords(event.clientX, event.clientY, imageRect, currentManifest.screen);
              const corner = radiusHandle.dataset.sliceRadiusHandle;
              const cornerKey = {
                nw: "topLeft",
                ne: "topRight",
                se: "bottomRight",
                sw: "bottomLeft"
              }[corner];
              const startRadii = getSliceRadii(asset, currentManifest.screen);
              sliceEdit = {
                id: asset.id,
                pointerId: event.pointerId,
                mode: "radius",
                corner,
                cornerKey,
                startX: point.x,
                startY: point.y,
                startRadius: startRadii[cornerKey],
                startRadii,
                changed: false
              };
              renderSliceOverlay(card, layer, image);
              renderCutModules(currentManifest);
              return;
            }
            const lockedAiComplete = isLockedAiCompleteAsset(asset);
            if (!lockedAiComplete && hasProcessedSliceResult(asset) && !asset.processedResetConfirmed) {
              if (!confirmProcessedSliceReset(asset)) {
                return;
              }
              asset.processedResetConfirmed = true;
              asset.isAiProcessedVariant = false;
              sliceEdit = null;
              selectOnlySlice(asset.id);
              event.preventDefault();
              event.stopPropagation();
              if (sliceSettingsDrawer.classList.contains("open")) {
                sliceSettingsId = activeSliceId;
                renderSliceSettingsDrawer();
              }
              renderSliceOverlay(card, layer, image);
              renderCutModules(currentManifest);
              return;
            }
            event.preventDefault();
            event.stopPropagation();
            if (!lockedAiComplete) recordSliceHistory();
            selectOnlySlice(asset.id);
            if (sliceSettingsDrawer.classList.contains("open")) {
              sliceSettingsId = activeSliceId;
              renderSliceSettingsDrawer();
            }
            layer.setPointerCapture(event.pointerId);
            const point = pointToScreenCoords(event.clientX, event.clientY, imageRect, currentManifest.screen);
            sliceEdit = {
              id: asset.id,
              pointerId: event.pointerId,
              mode: handle?.dataset.sliceHandle || "move",
              startX: point.x,
              startY: point.y,
              original: { ...asset.placement },
              aiCompleteSourceAssetId: lockedAiComplete ? asset.id : null,
              changed: false
            };
            renderSliceOverlay(card, layer, image);
            renderCutModules(currentManifest);
            return;
          }
          if (!isPointInsideRect(event.clientX, event.clientY, imageRect)) {
            return;
          }
          event.preventDefault();
          clearSliceSelection(false);
          layer.setPointerCapture(event.pointerId);
          const startPoint = pointToScreenCoords(event.clientX, event.clientY, imageRect, currentManifest.screen);
          sliceDraft = {
            pointerId: event.pointerId,
            startX: startPoint.x,
            startY: startPoint.y,
            currentX: startPoint.x,
            currentY: startPoint.y
          };
          renderSliceOverlay(card, layer, image);
        });

        function applySlicePointerEdit(event) {
          if (!sliceEdit) return;
          const imageRect = image.getBoundingClientRect();
          const point = pointToScreenCoords(event.clientX, event.clientY, imageRect, currentManifest.screen);
          let asset = getActiveSliceAsset(sliceEdit.id);
          if (!asset) return;
          if (sliceEdit.mode === "radius") {
            const nextRadius = calculateDraggedSliceRadius(
              sliceEdit,
              point,
              getSliceFieldMax(asset, "radius", currentManifest.screen)
            );
            if (nextRadius === getSliceRadii(asset, currentManifest.screen)[sliceEdit.cornerKey]) {
              return;
            }
            sliceEdit.changed = true;
            setSliceCornerRadius(asset, sliceEdit.cornerKey, nextRadius, currentManifest.screen);
            renderSliceOverlay(card, layer, image);
            if (sliceSettingsDrawer.classList.contains("open") && sliceSettingsId === asset.id) {
              renderSliceSettingsDrawer();
            }
            return;
          }
          let nextPlacement = normalizeEditedPlacement(sliceEdit, point, currentManifest.screen);
          let changed = hasSlicePlacementChanged(sliceEdit.original, nextPlacement);
          if (!changed) return;
          if (sliceEdit.aiCompleteSourceAssetId) {
            recordSliceHistory();
            asset = getOrCreateAiCompleteEditableCopy(getActiveResultImage(), asset);
            activeSliceId = asset.id;
            setStatus("已保留 AI 完整图，并创建修复前的原始图副本供移动", "warning");
            sliceEdit.id = asset.id;
            sliceEdit.original = { ...asset.placement };
            sliceEdit.aiCompleteSourceAssetId = null;
            nextPlacement = normalizeEditedPlacement(sliceEdit, point, currentManifest.screen);
            changed = hasSlicePlacementChanged(sliceEdit.original, nextPlacement);
            if (sliceSettingsDrawer.classList.contains("open")) {
              sliceSettingsId = asset.id;
              renderSliceSettingsDrawer();
            }
            renderCutModules(currentManifest);
          }
          sliceEdit.changed = true;
          asset.placement = nextPlacement;
          renderSliceOverlay(card, layer, image);
          if (sliceSettingsDrawer.classList.contains("open") && sliceSettingsId === asset.id) {
            renderSliceSettingsDrawer();
          }
        }

        layer.addEventListener("pointermove", (event) => {
          if (sliceEdit) {
            applySlicePointerEdit(event);
            return;
          }
          if (!sliceDraft) {
            return;
          }
          const imageRect = image.getBoundingClientRect();
          const point = pointToScreenCoords(event.clientX, event.clientY, imageRect, currentManifest.screen);
          sliceDraft.currentX = point.x;
          sliceDraft.currentY = point.y;
          renderSliceOverlay(card, layer, image);
        });

        layer.addEventListener("pointerup", async (event) => {
          if (sliceEdit) {
            applySlicePointerEdit(event);
            layer.releasePointerCapture(event.pointerId);
            const editId = sliceEdit.id;
            const changed = sliceEdit.changed;
            const editMode = sliceEdit.mode;
            sliceEdit = null;
            if (!changed) {
              return;
            }
            if (editMode === "radius") {
              scheduleWorkspaceDraftSave();
            } else {
              await updateSliceAssetCrop(editId);
            }
            refreshSliceVisibility();
            renderCutModules(currentManifest);
            return;
          }
          if (!sliceDraft) {
            return;
          }
          layer.releasePointerCapture(event.pointerId);
          const imageRect = image.getBoundingClientRect();
          const endPoint = pointToScreenCoords(
            clampNumber(event.clientX, imageRect.left, imageRect.right, imageRect.right),
            clampNumber(event.clientY, imageRect.top, imageRect.bottom, imageRect.bottom),
            imageRect,
            currentManifest.screen
          );
          sliceDraft.currentX = endPoint.x;
          sliceDraft.currentY = endPoint.y;
          const draft = normalizeDraftRect(sliceDraft, currentManifest.screen);
          sliceDraft = null;
          if (draft.width < 8 || draft.height < 8) {
            renderSliceOverlay(card, layer, image);
            return;
          }
          await addSliceAsset(draft);
        });

        layer.addEventListener("pointercancel", () => {
          if (sliceEdit) {
            const asset = getActiveSliceAsset(sliceEdit.id);
            if (asset && sliceEdit.mode === "radius") {
              asset.radii = { ...sliceEdit.startRadii };
              asset.radius = Math.max(...Object.values(asset.radii));
            } else if (asset) {
              asset.placement = { ...sliceEdit.original };
            }
          }
          sliceDraft = null;
          sliceEdit = null;
          renderSliceOverlay(card, layer, image);
        });
      }



      async function buildPlacementManifest(manifest) {
        const activeImage = getActiveResultImage();
        ensureImageSliceState(activeImage);
        const assets = await Promise.all((activeImage?.sliceManifest?.assets || []).map(async (asset) => ({
          ...asset,
          ...(!asset.svgData && asset.dataUrl ? {
            dataUrl: await ensurePngOrJpegDataUrl(asset.dataUrl)
          } : {}),
          selected: isSliceAssetIncludedForImport(asset)
        })));
        const previewDataUrl = await createRepairedPreviewImage(activeImage);
        return {
          ...manifest,
          previewImage: { dataUrl: previewDataUrl || activeImage?.dataUrl || manifest.previewImage.dataUrl },
          assets
        };
      }

      function isSliceAssetIncludedForImport(asset) {
        return asset?.selected !== false || Boolean(asset?.aiCompleteSourceAssetId);
      }

      function canLeaveDuringAiDecomposition() {
        if (!backgroundDecomposition.hasRunningBackgroundDecomposition()) return true;
        setStatus("正在进行 AI拆图，请先等待完成或取消。", "warning");
        return false;
      }

      function canStartFigmaImport() {
        if (!currentManifest) return false;
        if (!canStartFigmaImportOperation({
          uiBusy,
          figmaImportPending,
          figmaFrameHtmlExportPending
        })) {
          setStatus("已有操作正在进行，请等待完成后再导入 Figma。", "warning");
          return false;
        }
        if (hasRunningSliceAiTasks()) {
          setStatus("仍有 AI 生成任务正在进行，请等待任务结束或取消任务后再导入 Figma。", "warning");
          return false;
        }
        return true;
      }

      function hasConfiguredVisionAccess() {
        const state = modelSettings.getState();
        const configId = state.taskRouting.vision;
        return Boolean(state.modelConfigs.some((config) => (
          config.id === configId
          && config.tasks.includes("vision")
          && String(config.model || "").trim()
          && config.hasApiKey
        )));
      }

      function toggleImportHelp(button) {
        if (!importHelpPopover.hidden && importHelpPopover.dataset.owner === button.getAttribute("aria-label")) {
          closeImportHelp();
          return;
        }
        importHelpPopover.textContent = button.dataset.importHelp || "";
        importHelpPopover.dataset.owner = button.getAttribute("aria-label") || "";
        importHelpPopover.hidden = false;
        const buttonRect = button.getBoundingClientRect();
        const popoverRect = importHelpPopover.getBoundingClientRect();
        const preferRight = button.dataset.importHelpPlacement === "right";
        const rightSideLeft = buttonRect.right + 8;
        const leftSideLeft = buttonRect.left - popoverRect.width - 8;
        const left = preferRight
          ? (
            rightSideLeft + popoverRect.width <= window.innerWidth - 12
              ? rightSideLeft
              : Math.max(12, leftSideLeft)
          )
          : Math.min(window.innerWidth - popoverRect.width - 12, Math.max(12, buttonRect.right - popoverRect.width));
        const below = buttonRect.bottom + 8;
        const top = below + popoverRect.height <= window.innerHeight - 12
          ? below
          : Math.max(12, buttonRect.top - popoverRect.height - 8);
        importHelpPopover.style.left = `${left}px`;
        importHelpPopover.style.top = `${top}px`;
      }

      function closeImportHelp() {
        importHelpPopover.hidden = true;
        importHelpPopover.dataset.owner = "";
      }

      async function placeSourceInFigma() {
        if (!canStartFigmaImport()) return;
        if (!isEmbeddedPluginHost()) {
          return;
        }

        setBusy(true, "正在构建切图导入数据…");
        let placementManifest;
        try {
          placementManifest = await buildPlacementManifest(currentManifest);
          setBusy(true, "正在发送切图到 Figma…");
        } catch (error) {
          console.error("导入源文件到 Figma 失败。", error);
          setBusy(false);
          return;
        }

        const requestId = beginFigmaImportRequest(FIGMA_SOURCE_IMPORT_IDLE_TIMEOUT_MS);
        parent.postMessage(
          {
            pluginMessage: {
              type: "create-ui-asset-screen",
              requestId,
              manifest: placementManifest
            }
          },
          "*"
        );
      }

      async function createRepairedPreviewImage(activeImage) {
        const assets = activeImage?.sliceManifest?.assets || [];
        if (!activeImage?.dataUrl) return "";
        const displayedPreview = repairPreviewActive
          ? resultGrid.querySelector(".result-card.slice-mode .result-canvas img")?.src
          : "";
        const source = await loadImageElement(displayedPreview || activeImage.dataUrl);
        const width = source.naturalWidth || source.width;
        const height = source.naturalHeight || source.height;
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        context.drawImage(source, 0, 0);

        if (assets.length === 0) return canvas.toDataURL("image/png");

        for (const asset of assets) {
          if (!asset.repairDataUrl) {
            Object.assign(asset, await createSliceRepairPatch(activeImage.dataUrl, asset.placement));
          }
          const repair = await loadImageElement(asset.repairDataUrl);
          context.drawImage(
            repair,
            0,
            0,
            repair.naturalWidth || repair.width,
            repair.naturalHeight || repair.height,
            asset.placement.x,
            asset.placement.y,
            asset.placement.width,
            asset.placement.height
          );
        }

        return canvas.toDataURL("image/png");
      }

      async function prepareResultImages(images) {
        return Promise.all((images || []).map((image) => readResultImageMetadata(image)));
      }

      async function readResultImageMetadata(image) {
        if (!image?.dataUrl) {
          return image;
        }
        const source = await loadImageElement(image.dataUrl);
        const dimensions = validateAiImageDimensions(
          source.naturalWidth || source.width,
          source.naturalHeight || source.height
        );
        return {
          ...image,
          naturalWidth: dimensions.width,
          naturalHeight: dimensions.height
        };
      }

      async function collectEditableReferenceAssets(activeImage) {
        const assets = (activeImage?.sliceManifest?.assets || [])
          .filter((asset) => isSliceAssetIncludedForImport(asset) && asset.dataUrl && asset.placement);
        const normalized = [];
        const failures = [];
        for (const asset of assets) {
          let dataUrl = getSliceActiveImageDataUrl(asset);
          try {
            dataUrl = await ensurePngOrJpegDataUrl(dataUrl);
          } catch (error) {
            failures.push(asset.name || asset.id || "未命名切图");
            continue;
          }
          if (!/^data:image\/(?:png|jpeg|jpg);base64,/i.test(dataUrl)) {
            failures.push(asset.name || asset.id || "未命名切图");
            continue;
          }
          normalized.push({
            id: asset.id,
            name: asset.name,
            kind: asset.kind,
            type: asset.type,
            dataUrl,
            radius: getSliceRadius(asset, currentManifest?.screen),
            radii: getSliceRadii(asset, currentManifest?.screen),
            placement: asset.placement
          });
        }
        if (failures.length) {
          throw new Error(`AI图层导入失败：以下切图无法读取：${failures.join("、")}`);
        }
        return normalized;
      }

      async function initializeLocalService() {
        startupGate.hidden = false;
        startupGate.classList.remove("failed");
        startupRetry.hidden = true;
        startupMessage.textContent = "正在检查 127.0.0.1:18787，并加载模型配置…";
        try {
          const healthResponse = await fetchAppWithTimeout(`${PROXY_BASE_URL}/health`, {}, 5000);
          if (!healthResponse.ok) throw new Error(`本地服务异常：${healthResponse.status}`);
          await modelSettings.load(true);
          startupGate.hidden = true;
          void renderWorkspaceDraftList().catch((error) => {
            console.warn("后台加载切图记录失败：", error);
          });
          // The main UI should not be blocked by optional history restoration.
          // Restore prompts and draft loading continue in the background.
          void offerWorkspaceDraftRestore();
        } catch (error) {
          startupGate.classList.add("failed");
          startupRetry.hidden = false;
          startupMessage.textContent = `${readNetworkErrorMessage(error)}。启动服务后点击“重新连接”。`;
          // Manual mode works without the local service; a late health-check failure must not cover it again.
          if (!manualModeEnteredFromStartup) startupGate.hidden = false;
        }
      }

      function resetWorkspaceContent({ placeholder = "" } = {}) {
        currentManifest = null;
        clearSliceHistory();
        activeSliceId = null;
        htmlPreview.resetCache();
        promptInput.value = "";
        syncCharacterCount();
        sidebar.classList.remove("has-result");
        previewZoomControls.hidden = true;
        resultGrid.classList.remove("multi-result");
        resultGrid.innerHTML = placeholder;
        resultCount.textContent = "";
        setImportActionsDisabled(true);
        renderEmptyCutModules();
      }

      async function restoreWorkspaceDraft(draft) {
        workspaceDrafts.beginRestore();
        try {
          validateAiImageDimensions(
            draft.manifest?.screen?.width,
            draft.manifest?.screen?.height
          );
          currentManifest = structuredClone(draft.manifest);
          currentMode = draft.currentMode || "text-to-image";
          currentRatio = draft.currentRatio || "9:16";
          currentStyle = draft.currentStyle || "";
          widthInput.value = Math.round(clampNumber(Number(draft.width), 256, 4096, currentManifest.screen?.width || 750));
          heightInput.value = Math.round(clampNumber(Number(draft.height), 256, 4096, currentManifest.screen?.height || 1334));
          promptInput.value = String(draft.prompt || currentManifest.sourcePrompt || "");
          referenceImages = Array.isArray(draft.referenceImages) ? structuredClone(draft.referenceImages) : [];
          htmlPreview.restoreCache(draft);
          document.querySelectorAll("[data-mode]").forEach((button) => {
            button.classList.toggle("active", button.dataset.mode === currentMode);
          });
          document.querySelectorAll("[data-ratio]").forEach((button) => {
            button.classList.toggle("active", button.dataset.ratio === currentRatio);
          });
          const customSizeLabel = document.querySelector('[data-ratio="custom"] .choice-size');
          if (customSizeLabel && currentRatio === "custom") {
            customSizeLabel.textContent = `${widthInput.value}px × ${heightInput.value}px`;
          }
          syncCharacterCount();
          updateModeVisibility();
          renderReferenceImages();
          renderResults(currentManifest, {
            resultIndex: draft.activeResultIndex,
            sliceId: draft.activeSliceId || null
          });
          renderCutModules(currentManifest);
          clearSliceHistory();
          setImportActionsDisabled(false);
        } finally {
          workspaceDrafts.endRestore();
        }
      }

      async function fetchAppWithTimeout(url, options = {}, timeoutMs = 5000) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);
        try {
          return await fetch(url, { ...options, signal: controller.signal });
        } finally {
          clearTimeout(timeout);
        }
      }

      function showLocalServiceDisconnected(error) {
        startupGate.hidden = false;
        startupGate.classList.add("failed");
        startupRetry.hidden = false;
        startupMessage.textContent = "本地服务已断开。请启动 npm run api，恢复后点击“重新连接”。";
        console.warn("Local service disconnected:", error);
      }

      const backendClient = createBackendClient({ onDisconnected: showLocalServiceDisconnected });
      const ensureLocalServiceConnected = backendClient.ensureLocalServiceConnected;
      const fetchBackend = backendClient.fetchBackend;

