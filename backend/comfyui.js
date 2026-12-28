const DEFAULT_TIMEOUT_MS = 15000;

function normalizeBaseUrl(value) {
  return String(value || "http://127.0.0.1:8188").replace(/\/+$/, "");
}

async function request(baseUrl, route, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${normalizeBaseUrl(baseUrl)}${route}`, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {})
      }
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`ComfyUI returned HTTP ${response.status}${detail ? `: ${detail.slice(0, 500)}` : ""}`);
    }
    return response;
  } catch (error) {
    if (error.name === "AbortError") throw new Error("Timed out while contacting ComfyUI");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function checkStatus(baseUrl, timeoutMs) {
  const response = await request(baseUrl, "/system_stats", {}, timeoutMs);
  return response.json();
}

async function submitWorkflow(baseUrl, workflow, clientId, timeoutMs) {
  const response = await request(baseUrl, "/prompt", {
    method: "POST",
    body: JSON.stringify({
      prompt: workflow,
      ...(clientId ? { client_id: clientId } : {})
    })
  }, timeoutMs);
  return response.json();
}

async function getHistory(baseUrl, promptId, timeoutMs) {
  const response = await request(baseUrl, `/history/${encodeURIComponent(promptId)}`, {}, timeoutMs);
  return response.json();
}

async function getOutput(baseUrl, file, timeoutMs) {
  const params = new URLSearchParams({
    filename: file.filename,
    subfolder: file.subfolder || "",
    type: file.type || "output"
  });
  return request(baseUrl, `/view?${params.toString()}`, {}, timeoutMs);
}

module.exports = { checkStatus, submitWorkflow, getHistory, getOutput };
