export function createWorkspaceDrafts({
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
  fetchBackend,
  fetchWithTimeout,
  setStatus,
  createSnapshot,
  getManifest,
  resetWorkspaceContent,
  restoreDraft,
  canLeaveDuringAiDecomposition,
  tryStartWorkspaceOperation,
  setWorkspaceOperationRunning,
  closeSettingsOverlays = () => {},
  doc = document
}) {
  const draftsTrigger = doc.getElementById("draftsTrigger");
  const draftsPanel = doc.getElementById("draftsPanel");
  const draftsList = doc.getElementById("draftsList");
  const draftsClose = doc.getElementById("draftsClose");
  const draftsCopy = doc.getElementById("draftsCopy");
  const newWorkTrigger = doc.getElementById("newWorkTrigger");
  const workspaceRestoreDialog = doc.getElementById("workspaceRestoreDialog");
  const workspaceRestoreButton = doc.getElementById("workspaceRestore");
  const workspaceDiscardButton = doc.getElementById("workspaceDiscard");
  const workspaceRestoreRemember = doc.getElementById("workspaceRestoreRemember");
  const recordNoteDialog = doc.getElementById("recordNoteDialog");
  const recordNoteForm = doc.getElementById("recordNoteForm");
  const recordNoteInput = doc.getElementById("recordNoteInput");
  const recordNoteClose = doc.getElementById("recordNoteClose");
  const recordNoteCancel = doc.getElementById("recordNoteCancel");

  let activeDraftId = null;
  let restorePreference = "ask";
  let saveTimer = null;
  let writePromise = Promise.resolve();
  let dirty = false;
  let revision = 0;
  let isRestoring = false;
  let pendingDraft = null;
  let editingNoteId = null;

  async function readActiveWorkspaceDraft() {
    const payload = await readWorkspaceDraftApi({ fetchWithTimeout });
    activeDraftId = payload.draftId;
    restorePreference = payload.restorePreference;
    draftsTrigger.hidden = !payload.hasDraftRecords;
    return payload.draft;
  }

  async function persistActiveWorkspaceDraft(draft) {
    const payload = await writeWorkspaceDraftApi({ draft, draftId: activeDraftId }, { fetchBackend });
    activeDraftId = payload.draftId || activeDraftId;
    draftsTrigger.hidden = false;
  }

  async function clearActiveWorkspaceDraft() {
    await deleteWorkspaceDraftApi({ fetchBackend });
  }

  function scheduleWorkspaceDraftSave() {
    if (isRestoring || !getManifest()) return;
    dirty = true;
    revision += 1;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveWorkspaceDraft, 350);
  }

  async function saveWorkspaceDraft() {
    if (!getManifest()) return false;
    let snapshot = null;
    try {
      snapshot = createSnapshot();
    } catch (error) {
      console.warn("创建切图记录快照失败：", error);
      return new Error(`创建切图记录快照失败：${error.message || String(error)}`);
    }
    try {
      const currentRevision = revision;
      writePromise = writePromise
        .catch(() => {})
        .then(() => persistActiveWorkspaceDraft(snapshot));
      await writePromise;
      if (currentRevision === revision) dirty = false;
      return true;
    } catch (error) {
      console.warn("写入切图记录失败：", error);
      return new Error(`写入切图记录失败：${error.message || String(error)}`);
    }
  }

  async function saveWorkspaceDraftAndRefreshList() {
    clearTimeout(saveTimer);
    dirty = true;
    revision += 1;
    const result = await saveWorkspaceDraft();
    if (result !== true) {
      const message = result?.message || "请确认本地服务已启动";
      setStatus(`切图记录保存失败：${message}`, "error");
      return;
    }
    await renderWorkspaceDraftList().catch((error) => {
      console.warn("刷新切图记录失败：", error);
    });
  }

  async function offerWorkspaceDraftRestore() {
    try {
      const draft = await readActiveWorkspaceDraft();
      if (!draft?.manifest?.resultImages?.length) return;
      pendingDraft = draft;
      const action = resolveWorkspaceRestoreAction(restorePreference);
      if (action === "restore") {
        if (!canLeaveDuringAiDecomposition() || !tryStartWorkspaceOperation()) return;
        try {
          await restoreDraft(draft);
          pendingDraft = null;
        } finally {
          setWorkspaceOperationRunning(false);
        }
        return;
      }
      if (action === "new") {
        pendingDraft = null;
        await startNewWorkspace();
        return;
      }
      workspaceRestoreRemember.checked = false;
      workspaceRestoreDialog.classList.add("open");
    } catch (error) {
      console.warn("检查未完成工作失败：", error);
    }
  }

  async function persistWorkspaceRestorePreference(choice) {
    if (!workspaceRestoreRemember.checked) return;
    const saved = await saveWorkspaceRestorePreferenceApi(choice, { fetchBackend });
    if (saved) restorePreference = choice;
  }

  async function startNewWorkspace() {
    if (!canLeaveDuringAiDecomposition()) return;
    if (!tryStartWorkspaceOperation()) return;
    try {
      if (getManifest()) await flushWorkspaceDraftChanges();
      activeDraftId = null;
      pendingDraft = null;
      await clearActiveWorkspaceDraft().catch((error) => console.warn("退出当前工作失败：", error));
      resetWorkspaceContent({ placeholder: '<div class="result-card"></div>' });
      draftsPanel.classList.remove("open");
    } catch (error) {
      if (error?.name === "WorkspaceDraftSaveError") {
        setStatus(`切图记录保存失败，无法开始新工作区：${error.message || String(error)}`, "error");
        return;
      }
      throw error;
    } finally {
      setWorkspaceOperationRunning(false);
    }
  }

  async function renderWorkspaceDraftList() {
    draftsList.innerHTML = '<div class="drafts-empty">正在读取切图记录…</div>';
    try {
      const response = await fetchBackend("/api/workspace-drafts");
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
      const normalized = normalizeWorkspaceDraftListPayload(payload);
      const drafts = normalized.drafts;
      activeDraftId = normalized.activeDraftId;
      draftsTrigger.hidden = drafts.length === 0;
      if (drafts.length === 0) draftsPanel.classList.remove("open");
      draftsCopy.disabled = !activeDraftId;
      draftsList.innerHTML = renderWorkspaceDraftListHtml(drafts, activeDraftId);
    } catch (error) {
      draftsList.innerHTML = renderWorkspaceDraftListErrorHtml(error);
    }
  }

  async function handleWorkspaceDraftListClick(event) {
    const noteButton = event.target.closest("[data-note-draft]");
    if (noteButton) {
      editWorkspaceDraftNote(noteButton.dataset.noteDraft, noteButton.dataset.currentNote || "");
      return;
    }
    const openButton = event.target.closest("[data-open-draft]");
    if (openButton) {
      await openWorkspaceDraft(openButton.dataset.openDraft);
      return;
    }
    const deleteButton = event.target.closest("[data-delete-draft]");
    if (!deleteButton || !canLeaveDuringAiDecomposition()) return;
    if (!tryStartWorkspaceOperation()) return;
    try {
      if (!window.confirm("确定删除这条切图记录吗？删除后无法恢复。")) return;
      const id = deleteButton.dataset.deleteDraft;
      const deleted = await deleteWorkspaceDraftByIdApi(id, { fetchBackend });
      if (!deleted) return;
      if (activeDraftId === id) {
        activeDraftId = null;
        resetWorkspaceContent();
      }
      await renderWorkspaceDraftList();
    } finally {
      setWorkspaceOperationRunning(false);
    }
  }

  function editWorkspaceDraftNote(id, currentNote) {
    editingNoteId = id;
    recordNoteInput.value = currentNote;
    recordNoteDialog.classList.add("open");
    requestAnimationFrame(() => {
      recordNoteInput.focus();
      recordNoteInput.select();
    });
  }

  function closeRecordNoteDialog() {
    recordNoteDialog.classList.remove("open");
    editingNoteId = null;
  }

  async function saveWorkspaceDraftNote(event) {
    event.preventDefault();
    const id = editingNoteId;
    if (!id) return;
    try {
      await updateWorkspaceDraftNoteApi(id, recordNoteInput.value, { fetchBackend });
      closeRecordNoteDialog();
      await renderWorkspaceDraftList();
    } catch (error) {
      setStatus(`切图记录备注保存失败：${error.message || String(error)}`, "error");
    }
  }

  async function openWorkspaceDraft(id) {
    if (!canLeaveDuringAiDecomposition()) return;
    if (!id || id === activeDraftId) {
      draftsPanel.classList.remove("open");
      return;
    }
    if (!tryStartWorkspaceOperation()) return;
    setDraftsLoading(true, "正在切换切图记录…");
    try {
      await flushWorkspaceDraftChanges();
      const item = await loadWorkspaceDraftItemApi(id, { fetchBackend });
      activeDraftId = item.id;
      await restoreDraft(item.draft);
      draftsPanel.classList.remove("open");
    } catch (error) {
      if (error?.name === "WorkspaceDraftSaveError") {
        setStatus(`切图记录保存失败，无法切换记录：${error.message || String(error)}`, "error");
        return;
      }
      setStatus(`切换切图记录失败：${error.message || String(error)}`, "error");
    } finally {
      setDraftsLoading(false);
      setWorkspaceOperationRunning(false);
    }
  }

  async function duplicateActiveWorkspaceDraft() {
    if (!canLeaveDuringAiDecomposition() || !activeDraftId) return;
    if (!tryStartWorkspaceOperation()) return;
    setDraftsLoading(true, "正在创建副本…");
    try {
      await flushWorkspaceDraftChanges();
      const item = await duplicateWorkspaceDraftApi(activeDraftId, { fetchBackend });
      activeDraftId = item.id;
      await restoreDraft(item.draft);
      await renderWorkspaceDraftList();
    } catch (error) {
      if (error?.name === "WorkspaceDraftSaveError") {
        setStatus(`切图记录保存失败，无法创建副本：${error.message || String(error)}`, "error");
        return;
      }
      setStatus(`创建切图记录副本失败：${error.message || String(error)}`, "error");
    } finally {
      setDraftsLoading(false);
      setWorkspaceOperationRunning(false);
    }
  }

  async function flushWorkspaceDraftChanges() {
    clearTimeout(saveTimer);
    if (dirty) {
      requireSuccessfulWorkspaceDraftSave(await saveWorkspaceDraft());
      return;
    }
    await writePromise;
  }

  function setDraftsLoading(loading, message = "正在处理切图记录…") {
    draftsPanel.classList.toggle("loading", loading);
    draftsPanel.style.setProperty("--draft-loading-message", `"${message}"`);
    draftsCopy.disabled = loading || !activeDraftId;
  }

  function resetActiveDraftId() {
    activeDraftId = null;
  }

  function beginRestore() {
    isRestoring = true;
  }

  function endRestore() {
    isRestoring = false;
    dirty = false;
  }

  function saveBeforePageExit() {
    if (!dirty) return;
    clearTimeout(saveTimer);
    saveWorkspaceDraft();
  }

  workspaceRestoreButton.addEventListener("click", async () => {
    await persistWorkspaceRestorePreference("restore").catch((error) => console.warn("保存恢复偏好失败：", error));
    if (pendingDraft) {
      await restoreDraft(pendingDraft);
    }
    pendingDraft = null;
    workspaceRestoreDialog.classList.remove("open");
  });

  workspaceDiscardButton.addEventListener("click", async () => {
    await persistWorkspaceRestorePreference("new").catch((error) => console.warn("保存恢复偏好失败：", error));
    pendingDraft = null;
    await startNewWorkspace();
    workspaceRestoreDialog.classList.remove("open");
  });

  draftsTrigger.addEventListener("click", async () => {
    closeSettingsOverlays();
    draftsPanel.classList.add("open");
    await renderWorkspaceDraftList();
  });
  newWorkTrigger.addEventListener("click", startNewWorkspace);
  draftsClose.addEventListener("click", () => draftsPanel.classList.remove("open"));
  draftsCopy.addEventListener("click", duplicateActiveWorkspaceDraft);
  draftsList.addEventListener("click", handleWorkspaceDraftListClick);

  doc.addEventListener("pointerdown", (event) => {
    if (!draftsPanel.classList.contains("open")) return;
    if (
      draftsPanel.contains(event.target)
      || draftsTrigger.contains(event.target)
      || recordNoteDialog.contains(event.target)
    ) return;
    draftsPanel.classList.remove("open");
  });

  recordNoteClose.addEventListener("click", closeRecordNoteDialog);
  recordNoteCancel.addEventListener("click", closeRecordNoteDialog);
  recordNoteDialog.addEventListener("click", (event) => {
    if (event.target === recordNoteDialog) closeRecordNoteDialog();
  });
  recordNoteForm.addEventListener("submit", saveWorkspaceDraftNote);

  doc.addEventListener("visibilitychange", () => {
    if (shouldFlushWorkspaceDraftOnVisibilityChange(doc.visibilityState)) {
      saveBeforePageExit();
    }
  });
  window.addEventListener("pagehide", saveBeforePageExit);

  return {
    beginRestore,
    clearActiveWorkspaceDraft,
    duplicateActiveWorkspaceDraft,
    editWorkspaceDraftNote,
    endRestore,
    flushWorkspaceDraftChanges,
    handleWorkspaceDraftListClick,
    offerWorkspaceDraftRestore,
    openWorkspaceDraft,
    persistActiveWorkspaceDraft,
    readActiveWorkspaceDraft,
    renderWorkspaceDraftList,
    resetActiveDraftId,
    saveWorkspaceDraft,
    saveWorkspaceDraftAndRefreshList,
    saveWorkspaceDraftNote,
    scheduleWorkspaceDraftSave,
    setDraftsLoading,
    startNewWorkspace
  };
}
