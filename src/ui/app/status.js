export function createStatusUi({ getStatusPolicy, doc = document } = {}) {
  const status = doc.getElementById("status");
  const statusMessage = doc.getElementById("statusMessage");
  const statusClose = doc.getElementById("statusClose");
  let hideTimer = null;

  function hideStatus() {
    clearTimeout(hideTimer);
    hideTimer = null;
    status.classList.remove("show");
  }

  function setStatus(message, type = "info") {
    if (!message) {
      return;
    }
    const policy = getStatusPolicy(type);
    clearTimeout(hideTimer);
    hideTimer = null;
    statusMessage.textContent = message;
    status.classList.remove("success", "info", "warning", "error");
    status.classList.add(policy.type);
    status.setAttribute("role", policy.type === "error" ? "alert" : "status");
    statusClose.hidden = false;
    status.classList.add("show");
    if (!policy.persistent) {
      hideTimer = setTimeout(hideStatus, policy.duration);
    }
  }

  statusClose.addEventListener("click", hideStatus);

  return { hideStatus, setStatus };
}
