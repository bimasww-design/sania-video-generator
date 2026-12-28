# Sania Video Generator

Starter backend connector for Sania and a separately hosted ComfyUI server.

## Important limitations

- This repository contains integration code, not ComfyUI itself or AI model weights.
- Video generation requires a separate machine/server running ComfyUI with a compatible video workflow, model weights, and any required custom nodes.
- No paid video API or credit system is included.
- GitHub Actions in this project performs code checks only. It is not a GPU video-rendering service.
- The starter API accepts a ComfyUI API-format workflow JSON. It does not yet convert an ordinary text prompt into a Wan 2.1 workflow automatically.

## Requirements

- Node.js 18 or newer
- A reachable ComfyUI server
- A valid API-format workflow exported from your ComfyUI installation

## Setup

1. Copy `.env.example` to `.env`.
2. Set `COMFYUI_URL` to the address of your ComfyUI server.
3. Run `npm install` (there are no third-party runtime dependencies).
4. Run `npm start`.
5. Check `http://127.0.0.1:3000/api/health`.

## API

- `GET /api/health`
- `GET /api/comfyui/status`
- `POST /api/video/jobs` with `{ "workflow": { ... } }`
- `GET /api/video/jobs/:promptId`
- `GET /api/video/jobs/:promptId/output/:index`

See `workflows/README.md` for how to add a real workflow.

## Security

The server binds to `127.0.0.1` by default. Do not expose it to the public internet without authentication, HTTPS, and appropriate network restrictions. Never commit `.env`, passwords, or access tokens.
