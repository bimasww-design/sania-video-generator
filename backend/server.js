const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { checkStatus, submitWorkflow, getHistory, getOutput } = require("./comfyui");

function loadEnvFile() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const item = line.trim();
    if (!item || item.startsWith("#")) continue;
    const splitAt = item.indexOf("=");
    if (splitAt < 1) continue;
    const key = item.slice(0, splitAt).trim();
    const value = item.slice(splitAt + 1).trim().replace(/^["']|["']$/g, "");
    if (process.env[key] === undefined) process.env[key] = value;
  }
}
loadEnvFile();

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "127.0.0.1";
const COMFYUI_URL = process.env.COMFYUI_URL || "http://127.0.0.1:8188";
const TIMEOUT = Number(process.env.COMFYUI_TIMEOUT_MS || 15000);
const MAX_BODY_BYTES = 5 * 1024 * 1024;

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    let size = 0;
    req.on("data", chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("Request body exceeds 5 MB"));
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on("end", () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch { reject(new Error("Request body must contain valid JSON")); }
    });
    req.on("error", reject);
  });
}

function collectFiles(entry) {
  const files = [];
  const outputs = entry && entry.outputs ? entry.outputs : {};
  for (const [nodeId, output] of Object.entries(outputs)) {
    for (const [kind, items] of Object.entries(output || {})) {
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (item && item.filename) files.push({
          nodeId, kind, filename: item.filename,
          subfolder: item.subfolder || "",
          type: item.type || "output",
          mimeType: item.mime_type || null
        });
      }
    }
  }
  return files;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (req.method === "GET" && url.pathname === "/api/health")
    return sendJson(res, 200, { ok: true, service: "sania-video-generator" });

  if (req.method === "GET" && url.pathname === "/api/comfyui/status") {
    try {
      const stats = await checkStatus(COMFYUI_URL, TIMEOUT);
      return sendJson(res, 200, { connected: true, comfyui: stats });
    } catch (error) {
      return sendJson(res, 502, { connected: false, error: error.message });
    }
  }

  if (req.method === "POST" && url.pathname === "/api/video/jobs") {
    try {
      const body = await readJson(req);
      if (!body.workflow || typeof body.workflow !== "object" || Array.isArray(body.workflow))
        return sendJson(res, 400, { error: "A ComfyUI API-format workflow object is required in body.workflow." });
      const result = await submitWorkflow(COMFYUI_URL, body.workflow, body.client_id, TIMEOUT);
      if (!result.prompt_id)
        return sendJson(res, 502, { error: "ComfyUI did not return a prompt_id.", details: result });
      return sendJson(res, 202, {
        promptId: result.prompt_id,
        nodeErrors: result.node_errors || {},
        statusUrl: `/api/video/jobs/${encodeURIComponent(result.prompt_id)}`
      });
    } catch (error) {
      return sendJson(res, 502, { error: error.message });
    }
  }

  const job = url.pathname.match(/^\/api\/video\/jobs\/([a-f0-9-]+)$/i);
  if (req.method === "GET" && job) {
    try {
      const promptId = job[1];
      const history = await getHistory(COMFYUI_URL, promptId, TIMEOUT);
      const entry = history[promptId];
      if (!entry) return sendJson(res, 200, { promptId, status: "queued_or_running", files: [] });
      const files = collectFiles(entry);
      return sendJson(res, 200, {
        promptId,
        status: entry.status || "completed",
        files: files.map((file, index) => ({
          ...file,
          url: `/api/video/jobs/${encodeURIComponent(promptId)}/output/${index}`
        }))
      });
    } catch (error) {
      return sendJson(res, 502, { error: error.message });
    }
  }

  const output = url.pathname.match(/^\/api\/video\/jobs\/([a-f0-9-]+)\/output\/(\d+)$/i);
  if (req.method === "GET" && output) {
    try {
      const promptId = output[1];
      const index = Number(output[2]);
      const history = await getHistory(COMFYUI_URL, promptId, TIMEOUT);
      const entry = history[promptId];
      if (!entry) return sendJson(res, 404, { error: "Job output not found." });
      const file = collectFiles(entry)[index];
      if (!file) return sendJson(res, 404, { error: "Output index not found." });
      const upstream = await getOutput(COMFYUI_URL, file, TIMEOUT);
      const buffer = Buffer.from(await upstream.arrayBuffer());
      res.writeHead(200, {
        "Content-Type": upstream.headers.get("content-type") || "application/octet-stream",
        "Content-Length": buffer.length,
        "Cache-Control": "no-store"
      });
      return res.end(buffer);
    } catch (error) {
      return sendJson(res, 502, { error: error.message });
    }
  }

  return sendJson(res, 404, { error: "Route not found." });
});

server.listen(PORT, HOST, () => {
  console.log(`Sania Video Generator API listening on http://${HOST}:${PORT}`);
  console.log(`ComfyUI server: ${COMFYUI_URL}`);
});
