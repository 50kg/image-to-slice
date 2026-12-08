export function createModelSettings({
  fetchBackend,
  fetchAppWithTimeout,
  toggleImportHelp
}) {
  const apiConfigStatus = document.getElementById("apiConfigStatus");
  const taskRoutingView = document.getElementById("taskRoutingView");
  const newModelConfigButton = document.getElementById("newModelConfig");
  const modelConfigDialog = document.getElementById("modelConfigDialog");
  const modelConfigDialogTitle = document.getElementById("modelConfigDialogTitle");
  const modelConfigDialogClose = document.getElementById("modelConfigDialogClose");
  const modelConfigForm = document.getElementById("modelConfigForm");
  const modelConfigIdInput = document.getElementById("modelConfigId");
  const modelConfigNameInput = document.getElementById("modelConfigName");
  const modelConfigBaseUrlInput = document.getElementById("modelConfigBaseUrl");
  const modelConfigModelInput = document.getElementById("modelConfigModel");
  const modelConfigTimeoutInput = document.getElementById("modelConfigTimeout");
  const modelConfigApiKeyInput = document.getElementById("modelConfigApiKey");
  const modelConfigRevealKeyButton = document.getElementById("modelConfigRevealKey");
  const modelConfigModelsButton = document.getElementById("modelConfigModels");
  const modelConfigModelMenu = document.getElementById("modelConfigModelMenu");
  const modelConfigDeleteButton = document.getElementById("modelConfigDelete");
  const modelConfigTestButton = document.getElementById("modelConfigTest");
  const modelConfigPurposeInputs = [...modelConfigForm.querySelectorAll('input[name="modelConfigPurpose"]')];
  const modelConfigList = document.getElementById("modelConfigList");

  let modelConfigState = normalizeModelConfigPayload();
  let modelConfigApiKeyChanged = false;
  let revealedModelConfigKey = false;
  let editingModelConfigPurpose = "vision";
  let editingModelConfigWasRouted = false;

      async function loadApiConfigFromBackend(throwOnError = false) {
        try {
          const response = await fetchAppWithTimeout(`${PROXY_BASE_URL}/api/model-configs`, {}, 5000);
          const data = await response.json().catch(() => ({}));
          if (!response.ok) {
            throw new Error(readErrorMessage(data, `加载配置失败：${response.status}`));
          }
          modelConfigState = normalizeModelConfigPayload(data);
          renderModelSettings();
        } catch (error) {
          console.warn("Failed to load API config from backend:", error);
          if (throwOnError) throw error;
        }
      }

      function renderModelSettings() {
        taskRoutingView.innerHTML = renderTaskRoutingView(modelConfigState);
        modelConfigList.innerHTML = renderModelConfigListView(modelConfigState);
      }

      function findModelConfig(configId) {
        return modelConfigState.modelConfigs.find((config) => config.id === configId) || null;
      }

      function openModelConfigEditor(config = null) {
        const defaults = getModelPurposeDefaults("vision");
        modelConfigIdInput.value = config?.id || "";
        modelConfigNameInput.value = config?.name || "";
        modelConfigBaseUrlInput.value = config?.baseUrl || "https://api.openai.com";
        modelConfigModelInput.value = config?.model || defaults.model;
        modelConfigTimeoutInput.value = config?.timeoutSeconds || defaults.timeoutSeconds;
        modelConfigApiKeyInput.value = "";
        modelConfigApiKeyInput.placeholder = config?.hasApiKey
          ? "*".repeat(config.apiKeyLength || 8)
          : "sk-...";
        const purpose = config?.tasks?.includes("vision") ? "vision" : (config ? "image" : defaults.purpose);
        editingModelConfigPurpose = purpose;
        editingModelConfigWasRouted = Boolean(config && isModelConfigRouted(config.id));
        modelConfigPurposeInputs.forEach((input) => {
          input.checked = input.value === purpose;
        });
        modelConfigDeleteButton.hidden = !config;
        applyModelConfigTestButtonState(modelConfigTestButton, config);
        closeEditedModelConfigOptions();
        modelConfigApiKeyChanged = false;
        revealedModelConfigKey = false;
        modelConfigApiKeyInput.type = "password";
        modelConfigRevealKeyButton.textContent = "显示";
        modelConfigDialogTitle.textContent = config ? "编辑模型 API" : "新建模型 API";
        updateModelConfigSubmitCopy();
        modelConfigDialog.classList.add("open");
        modelConfigDialog.setAttribute("aria-hidden", "false");
        modelConfigNameInput.focus();
      }

      function closeModelConfigEditor() {
        modelConfigDialog.classList.remove("open");
        modelConfigDialog.setAttribute("aria-hidden", "true");
        modelConfigIdInput.value = "";
        modelConfigApiKeyInput.value = "";
        modelConfigApiKeyChanged = false;
        revealedModelConfigKey = false;
        closeEditedModelConfigOptions();
      }

      function clearTransientModelConfigTestResults() {
        modelConfigState = {
          ...modelConfigState,
          modelConfigs: modelConfigState.modelConfigs.map((config) => ({
            ...config,
            testResults: {}
          }))
        };
      }

      function clearModelConfigStatus() {
        apiConfigStatus.classList.remove("error");
        apiConfigStatus.textContent = "";
      }

      function isModelConfigRouted(configId) {
        return Object.values(modelConfigState.taskRouting).includes(configId);
      }

      function updateModelConfigSubmitCopy() {
        const submit = modelConfigForm.querySelector('[type="submit"]');
        if (!modelConfigIdInput.value) {
          submit.textContent = "保存并设为当前";
        } else if (editingModelConfigWasRouted) {
          submit.textContent = "保存并立即生效";
        } else {
          submit.textContent = "保存";
        }
      }

      function closeModelRoutePickers(exceptTask = "") {
        taskRoutingView.querySelectorAll("[data-route-picker-menu]").forEach((menu) => {
          if (menu.dataset.routePickerMenu === exceptTask) return;
          menu.hidden = true;
          const trigger = taskRoutingView.querySelector(
            `[data-route-picker-trigger="${menu.dataset.routePickerMenu}"]`
          );
          if (trigger) trigger.setAttribute("aria-expanded", "false");
        });
      }

      function toggleModelRoutePicker(task, focusOption = false) {
        const menu = taskRoutingView.querySelector(`[data-route-picker-menu="${task}"]`);
        const trigger = taskRoutingView.querySelector(`[data-route-picker-trigger="${task}"]`);
        if (!menu || !trigger) return;
        const opening = menu.hidden;
        closeModelRoutePickers(opening ? task : "");
        menu.hidden = !opening;
        trigger.setAttribute("aria-expanded", String(opening));
        if (opening && focusOption) {
          (menu.querySelector('[aria-selected="true"]') || menu.querySelector("[data-route-picker-option]"))?.focus();
        }
      }

      function handleModelRoutePickerKeydown(event) {
        const trigger = event.target.closest("[data-route-picker-trigger]");
        if (trigger && ["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
          event.preventDefault();
          toggleModelRoutePicker(trigger.dataset.routePickerTrigger, true);
          return;
        }
        const option = event.target.closest("[data-route-picker-option]");
        if (!option) return;
        const menu = option.closest("[data-route-picker-menu]");
        const options = [...menu.querySelectorAll("[data-route-picker-option]")];
        if (event.key === "Escape") {
          event.preventDefault();
          const task = menu.dataset.routePickerMenu;
          closeModelRoutePickers();
          taskRoutingView.querySelector(`[data-route-picker-trigger="${task}"]`)?.focus();
          return;
        }
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          option.click();
          return;
        }
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        const offset = event.key === "ArrowDown" ? 1 : -1;
        options[(options.indexOf(option) + offset + options.length) % options.length]?.focus();
      }

      async function saveTaskRouteSelection({ task, configId, restore = true }) {
        const previousConfigId = getSavedTaskRouteValue(modelConfigState, task);
        if (configId === previousConfigId) return true;
        const trigger = taskRoutingView.querySelector(`[data-route-picker-trigger="${task}"]`);
        if (trigger) trigger.disabled = true;
        apiConfigStatus.classList.remove("error");
        apiConfigStatus.textContent = "正在保存…";
        try {
          const response = await fetchBackend(`/api/task-routing/${encodeURIComponent(task)}`, {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ configId })
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(readErrorMessage(data, `切换失败：${response.status}`));
          modelConfigState = applyTaskRouteSaveSuccess(modelConfigState, task, configId);
          renderModelSettings();
          apiConfigStatus.textContent = "已切换并立即生效";
          return true;
        } catch (error) {
          if (restore) renderModelSettings();
          apiConfigStatus.classList.add("error");
          apiConfigStatus.textContent = readNetworkErrorMessage(error);
          return false;
        } finally {
          const current = taskRoutingView.querySelector(`[data-route-picker-trigger="${task}"]`);
          if (current) current.disabled = false;
        }
      }

      async function saveModelConfigEditor(event) {
        event.preventDefault();
        const purpose = modelConfigPurposeInputs.find((input) => input.checked)?.value;
        if (!purpose) {
          apiConfigStatus.classList.add("error");
          apiConfigStatus.textContent = "请选择模型用途";
          return;
        }
        const configId = modelConfigIdInput.value;
        const requestBody = buildModelConfigSaveRequest({
          name: modelConfigNameInput.value,
          baseUrl: modelConfigBaseUrlInput.value,
          model: modelConfigModelInput.value,
          timeoutSeconds: modelConfigTimeoutInput.value,
          purpose,
          apiKey: modelConfigApiKeyInput.value,
          apiKeyChanged: modelConfigApiKeyChanged
        });
        const submit = modelConfigForm.querySelector('[type="submit"]');
        submit.disabled = true;
        apiConfigStatus.classList.remove("error");
        apiConfigStatus.textContent = "正在保存…";
        try {
          const response = await fetchBackend(
            configId ? `/api/model-configs/${encodeURIComponent(configId)}` : "/api/model-configs",
            {
              method: configId ? "PUT" : "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(requestBody)
            }
          );
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(readErrorMessage(data, `保存失败：${response.status}`));
          const savedConfigId = data.config?.id || configId;
          const purposeTask = purpose === "vision" ? "vision" : "generation";
          const purposeChanged = Boolean(
            configId && !findModelConfig(configId)?.tasks.includes(purposeTask)
          );
          const shouldRoute = !configId || (editingModelConfigWasRouted && purposeChanged);
          let routeSaved = true;
          if (shouldRoute) {
            routeSaved = await saveTaskRouteSelection({
              task: purpose,
              configId: savedConfigId,
              restore: false
            });
          }
          await loadApiConfigFromBackend(true);
          closeModelConfigEditor();
          if (routeSaved) {
            apiConfigStatus.textContent = shouldRoute || editingModelConfigWasRouted
              ? "已保存并立即生效"
              : "已保存";
          }
        } catch (error) {
          apiConfigStatus.classList.add("error");
          apiConfigStatus.textContent = readNetworkErrorMessage(error);
        } finally {
          submit.disabled = false;
        }
      }

      async function handleModelConfigListAction(event) {
        const testButton = event.target.closest("[data-model-config-test]");
        if (testButton) {
          await testModelConfigCard(testButton.dataset.modelConfigTest, testButton);
          return;
        }
        const editButton = event.target.closest("[data-model-config-edit]");
        if (editButton) openModelConfigEditor(findModelConfig(editButton.dataset.modelConfigEdit));
      }

      async function testModelConfigCard(configId, button) {
        button.disabled = true;
        button.textContent = "测试中";
        button.classList.remove("success", "failure");
        apiConfigStatus.classList.remove("error");
        apiConfigStatus.textContent = "正在测试配置…";
        try {
          const response = await fetchBackend(`/api/model-configs/${encodeURIComponent(configId)}/test`, {
            method: "POST"
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(readErrorMessage(data, `测试失败：${response.status}`));
          const index = modelConfigState.modelConfigs.findIndex((config) => config.id === configId);
          if (index >= 0 && data.config) modelConfigState.modelConfigs[index] = data.config;
          renderModelSettings();
          applyModelConfigTestButtonState(button, data.config);
          const failures = Object.values(data.config?.testResults || {})
            .filter((result) => result.status === "failed")
            .map((result) => result.error);
          apiConfigStatus.classList.toggle("error", failures.length > 0);
          apiConfigStatus.textContent = failures.length ? failures.join("；") : "测试完成";
        } catch (error) {
          apiConfigStatus.classList.add("error");
          apiConfigStatus.textContent = readNetworkErrorMessage(error);
          button.textContent = "测试失败";
          button.classList.add("failure");
        } finally {
          if (button.isConnected) {
            button.disabled = false;
          }
        }
      }

      function applyModelConfigTestButtonState(button, config) {
        const state = config ? getModelConfigTestButtonState(config) : { text: "测试", tone: "neutral" };
        button.textContent = state.text;
        button.classList.remove("success", "failure");
        if (state.tone !== "neutral") button.classList.add(state.tone);
      }

      function buildEditedModelConfigPreviewRequest() {
        const purpose = modelConfigPurposeInputs.find((input) => input.checked)?.value;
        return {
          configId: modelConfigIdInput.value,
          ...buildModelConfigSaveRequest({
            name: modelConfigNameInput.value,
            baseUrl: modelConfigBaseUrlInput.value,
            model: modelConfigModelInput.value,
            timeoutSeconds: modelConfigTimeoutInput.value,
            purpose,
            apiKey: modelConfigApiKeyInput.value,
            apiKeyChanged: modelConfigApiKeyChanged
          })
        };
      }

      async function testEditedModelConfig() {
        const button = modelConfigTestButton;
        button.disabled = true;
        button.textContent = "测试中";
        button.classList.remove("success", "failure");
        apiConfigStatus.classList.remove("error");
        apiConfigStatus.textContent = "正在测试配置…";
        try {
          const response = await fetchBackend("/api/model-configs/preview/test", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(buildEditedModelConfigPreviewRequest())
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(readErrorMessage(data, `测试失败：${response.status}`));
          applyModelConfigTestButtonState(button, data.config);
          const failures = Object.values(data.config?.testResults || {})
            .filter((result) => result.status === "failed")
            .map((result) => result.error);
          apiConfigStatus.classList.toggle("error", failures.length > 0);
          apiConfigStatus.textContent = failures.length ? failures.join("；") : "测试完成";
        } catch (error) {
          apiConfigStatus.classList.add("error");
          apiConfigStatus.textContent = readNetworkErrorMessage(error);
          button.textContent = "测试失败";
          button.classList.add("failure");
        } finally {
          button.disabled = false;
        }
      }

      async function deleteEditedModelConfig() {
        const configId = modelConfigIdInput.value;
        if (!configId) return;
        const taskLabels = {
          vision: "图片理解",
          generation: "图片生成",
          inpaint: "图片修补"
        };
        const affectedTasks = Object.entries(modelConfigState.taskRouting)
          .filter(([, selectedConfigId]) => selectedConfigId === configId)
          .map(([task]) => taskLabels[task])
          .filter(Boolean);
        const confirmation = affectedTasks.length
          ? `确定删除这个模型 API 吗？删除后将清空：${affectedTasks.join("、")}。`
          : "确定删除这个模型 API 吗？";
        if (!window.confirm(confirmation)) return;
        modelConfigDeleteButton.disabled = true;
        try {
          const response = await fetchBackend(`/api/model-configs/${encodeURIComponent(configId)}`, {
            method: "DELETE"
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(readErrorMessage(data, `删除失败：${response.status}`));
          modelConfigState = normalizeModelConfigPayload({
            modelConfigs: modelConfigState.modelConfigs.filter((config) => config.id !== configId),
            taskRouting: data.taskRouting || modelConfigState.taskRouting
          });
          renderModelSettings();
          closeModelConfigEditor();
          apiConfigStatus.classList.remove("error");
          apiConfigStatus.textContent = "配置已删除";
        } catch (error) {
          apiConfigStatus.classList.add("error");
          apiConfigStatus.textContent = readNetworkErrorMessage(error);
        } finally {
          modelConfigDeleteButton.disabled = false;
        }
      }

      async function toggleEditedModelConfigKey() {
        if (modelConfigApiKeyInput.type === "text") {
          modelConfigApiKeyInput.type = "password";
          if (revealedModelConfigKey) modelConfigApiKeyInput.value = "";
          revealedModelConfigKey = false;
          modelConfigRevealKeyButton.textContent = "显示";
          return;
        }
        const configId = modelConfigIdInput.value;
        try {
          if (!modelConfigApiKeyInput.value && configId && findModelConfig(configId)?.hasApiKey) {
            const response = await fetchBackend(`/api/model-configs/${encodeURIComponent(configId)}/reveal-key`, {
              method: "POST"
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(readErrorMessage(data, `读取失败：${response.status}`));
            modelConfigApiKeyInput.value = data.apiKey;
            revealedModelConfigKey = true;
          }
          modelConfigApiKeyInput.type = "text";
          modelConfigRevealKeyButton.textContent = "隐藏";
        } catch (error) {
          apiConfigStatus.classList.add("error");
          apiConfigStatus.textContent = readNetworkErrorMessage(error);
        }
      }

      async function downloadEditedModelConfigModels() {
        modelConfigModelsButton.disabled = true;
        try {
          const response = await fetchBackend("/api/model-configs/preview/models", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(buildEditedModelConfigPreviewRequest())
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(readErrorMessage(data, `获取模型失败：${response.status}`));
          renderEditedModelConfigOptions(data.models || []);
          apiConfigStatus.classList.remove("error");
          apiConfigStatus.textContent = data.models?.length
            ? `已获取 ${data.models.length} 个模型`
            : "接口未返回可用模型";
        } catch (error) {
          apiConfigStatus.classList.add("error");
          apiConfigStatus.textContent = readNetworkErrorMessage(error);
        } finally {
          modelConfigModelsButton.disabled = false;
        }
      }

      function renderEditedModelConfigOptions(models) {
        modelConfigModelMenu.innerHTML = models
          .map((model) => `<button type="button" role="option" data-model-option="${escapeHtml(model)}">${escapeHtml(model)}</button>`)
          .join("");
        modelConfigModelMenu.hidden = models.length === 0;
        modelConfigModelInput.setAttribute("aria-expanded", String(models.length > 0));
      }

      function closeEditedModelConfigOptions() {
        modelConfigModelMenu.hidden = true;
        modelConfigModelInput.setAttribute("aria-expanded", "false");
      }

  function bind() {
    taskRoutingView.addEventListener("click", async (event) => {
      const helpButton = event.target.closest("[data-import-help]");
      if (helpButton) {
        event.stopPropagation();
        toggleImportHelp(helpButton);
        return;
      }
      const option = event.target.closest("[data-route-picker-option]");
      if (option) {
        const task = option.dataset.routePickerOption;
        const configId = option.dataset.configId;
        closeModelRoutePickers();
        await saveTaskRouteSelection({ task, configId, restore: true });
        return;
      }
      const trigger = event.target.closest("[data-route-picker-trigger]");
      if (trigger) {
        event.stopPropagation();
        toggleModelRoutePicker(trigger.dataset.routePickerTrigger);
      }
    });
    taskRoutingView.addEventListener("keydown", handleModelRoutePickerKeydown);
    newModelConfigButton.addEventListener("click", () => openModelConfigEditor());
    modelConfigApiKeyInput.addEventListener("input", () => {
      modelConfigApiKeyChanged = true;
      revealedModelConfigKey = false;
    });
    modelConfigForm.addEventListener("submit", saveModelConfigEditor);
    modelConfigPurposeInputs.forEach((input) => {
      input.addEventListener("change", () => {
        if (!input.checked) return;
        modelConfigModelInput.value = getPurposeSwitchModelValue(
          modelConfigModelInput.value,
          editingModelConfigPurpose,
          input.value
        );
        editingModelConfigPurpose = input.value;
        updateModelConfigSubmitCopy();
      });
    });
    modelConfigDialogClose.addEventListener("click", closeModelConfigEditor);
    modelConfigDeleteButton.addEventListener("click", deleteEditedModelConfig);
    modelConfigTestButton.addEventListener("click", testEditedModelConfig);
    modelConfigRevealKeyButton.addEventListener("click", toggleEditedModelConfigKey);
    modelConfigModelsButton.addEventListener("click", downloadEditedModelConfigModels);
    modelConfigModelMenu.addEventListener("click", (event) => {
      const option = event.target.closest("[data-model-option]");
      if (!option) return;
      modelConfigModelInput.value = option.dataset.modelOption;
      closeEditedModelConfigOptions();
      modelConfigModelInput.focus();
    });
    modelConfigList.addEventListener("click", handleModelConfigListAction);
    document.addEventListener("click", (event) => {
      if (!event.target.closest("[data-route-picker]")) closeModelRoutePickers();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeModelRoutePickers();
    });
  }

  return {
    bind,
    clearStatus: clearModelConfigStatus,
    clearTransientTestResults: clearTransientModelConfigTestResults,
    closeEditor: closeModelConfigEditor,
    getState: () => modelConfigState,
    load: loadApiConfigFromBackend,
    openEditor: openModelConfigEditor,
    render: renderModelSettings
  };
}
