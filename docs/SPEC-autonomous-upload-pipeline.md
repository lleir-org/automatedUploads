# Spec: Autonomous Upload Pipeline

## Overview

An autonomous system that reads a queue of video clips from `clip_folder/`, uploads each one
sequentially to TikTok, Instagram, and YouTube, and then deletes the clip and all its related
files once all three platforms are done. If no clips are available, it does nothing.

---

## Confirmed answers

| # | Question | Answer |
|---|----------|--------|
| 1 | Estructura de clips | Subcarpetas con timestamp `YYYYMMDD_HHMMSS` (ej. `20260306_215836/`) |
| 2 | TikTok method | API (ver sección TikTok API abajo) |
| 3 | Failed platform retry | Sí, se reintenta automáticamente en la siguiente ejecución |
| 4 | Orden plataformas | TikTok → Instagram → YouTube (fijo) |

---

## Clip folder structure

```
clip_folder/
  20260306_215836/
    clip.mp4
    clip_caption.txt
    clip_social_title.txt
    clip_summary.txt
    clip_original_no_title.mp4
    clip.srt
    clip.vtt
    clip.txt
  20260307_100000/
    clip.mp4
    clip_caption.txt
    ...
  upload_state.json       ← auto-generado, no versionado
```

**Ordenación:** por nombre de carpeta (timestamp lexicográfico = orden cronológico).

### File roles per clip

| File | Used by |
|------|---------|
| `clip.mp4` | TikTok, Instagram, YouTube (main video) |
| `clip_caption.txt` | TikTok caption, Instagram caption, YouTube description |
| `clip_social_title.txt` | YouTube title (fallback: primera línea de caption) |
| `clip_summary.txt` | interno, no se sube |
| `clip_original_no_title.mp4` | interno, no se sube |
| `clip.srt` / `.vtt` / `.txt` | interno, no se sube |

---

## Upload state tracking

**File:** `clip_folder/upload_state.json` (gitignored, auto-creado en runtime)

### Schema

```json
{
  "20260306_215836": {
    "tiktok":    "done",
    "instagram": "done",
    "youtube":   "pending",
    "startedAt":   "2026-03-06T09:00:00Z",
    "completedAt": null
  },
  "20260307_100000": {
    "tiktok":    "pending",
    "instagram": "pending",
    "youtube":   "pending",
    "startedAt":   null,
    "completedAt": null
  }
}
```

**Platform states:** `pending` | `done` | `failed`

**Rules:**
- On each run: load state, initialize new folders as all `pending`.
- Pick the **lowest-timestamp** folder with at least one platform not `done`.
- Process that folder only. One folder per run.
- `failed` platforms are treated as `pending` on the next run (auto-retry).
- After all three `done` → trigger cleanup → remove folder entry from state.

---

## Feature 1 — Sequential upload script

**File:** `scripts/upload-next.js`
**Command:** `npm run upload-next`

### Flow

```
1. Scan clip_folder/ → find all timestamp subfolders (sorted asc)
2. Load upload_state.json (or create {})
3. Register any new folders as all-pending in state
4. Find first folder with platforms not all done
5. If none → log "Queue empty. Nothing to upload." → exit 0
6. For that folder:
   a. TikTok  → if pending: upload → mark done/failed
   b. Instagram → if pending: upload → mark done/failed
   c. YouTube → if pending: upload → mark done/failed
   d. Save state after each platform
7. If all three done → cleanup folder (Feature 3)
```

### Error handling

- Each platform upload is wrapped in try/catch.
- On failure: mark `failed`, log error, continue to next platform.
- Script always exits 0 (cron-friendly) unless there's an unrecoverable startup error.

---

## Feature 2 — Autonomous scheduler (every 3 hours)

### 2a. Local — cron (default for Mac)

**File:** `scripts/setup-cron.sh`
**Command:** `npm run setup-cron`

```bash
0 */3 * * * cd /absolute/path && node scripts/upload-next.js >> cron.log 2>&1
```

- Detects project path from script location.
- Idempotent: does not add duplicate entries.
- Run once to install. Verify with `crontab -l`.

### 2b. Remote — Node daemon (for VPS / Railway)

**File:** `scripts/daemon.js`
**Command:** `npm run daemon`

- Runs `upload-next` immediately on start.
- Repeats every 3 hours with `setInterval`.
- Catches and logs errors without crashing.
- Stdout suitable for piping to a log file.

---

## Feature 3 — Cleanup after full upload

**Triggered by:** `upload-next.js` after all three platforms `done`.

### Steps

1. Get all files inside `clip_folder/<timestamp>/`.
2. Delete all of them.
3. Remove the folder itself (`rmdir`).
4. Remove the folder's entry from `upload_state.json` and save.
5. Log: `"[CLEANUP] 20260306_215836 deleted after full upload."`.

### Safety

- Only operates on the specific timestamp folder — no wildcards outside it.
- Missing files at cleanup time → warn and continue, do not throw.
- `upload_state.json` is never deleted.

---

## Feature 4 — Empty queue behavior

- `upload-next.js` exits 0 with `"Queue empty. Nothing to upload."`.
- Cron and daemon treat it as a normal run — no alert, no crash.

---

## TikTok API analysis

### Verdict: viable but with a key restriction

TikTok has an official **Content Posting API** with `FILE_UPLOAD` mode (no browser needed).

### Steps to set up

1. Go to [developers.tiktok.com](https://developers.tiktok.com) → create an app.
2. Add product: **Content Posting API**.
3. Request scope: `video.upload`.
4. OAuth2 flow to get user `access_token` + `refresh_token` (similar to YouTube).
5. Upload flow:
   - `POST /v2/post/publish/inbox/video/init/` → get `upload_url`
   - `PUT <upload_url>` with chunked binary (chunks 5–64 MB)
   - Poll `/v2/post/publish/status/fetch/` until `PUBLISH_COMPLETE`

### Critical restriction — UNAUDITED APP

> All content uploaded via an unaudited app is **restricted to private** and limited to **5 users per 24h window**.

To post publicly your app must pass TikTok's audit (policy compliance review).

### Options

| Option | Pros | Cons |
|--------|------|------|
| **TikTok API** | No browser, fully autonomous | Needs app audit to post publicly |
| **Playwright (current)** | Posts publicly today | Needs browser open + CDP, not truly autonomous |

### Recommendation

**Keep Playwright for TikTok** until the API audit is approved, OR start the audit process in parallel. The `upload-next.js` script will call the existing `tiktok.js` Playwright script via a subprocess for now, with a clear TODO to swap for the API once audited.

---

## Files to create / modify

| File | Action |
|------|--------|
| `scripts/upload-next.js` | CREATE — main orchestrator |
| `scripts/tiktok-api-upload.js` | CREATE — TikTok API uploader (ready for when audit passes) |
| `scripts/tiktok-auth.js` | CREATE — TikTok OAuth2 token flow |
| `scripts/setup-cron.sh` | CREATE — local cron installer |
| `scripts/daemon.js` | CREATE — always-on daemon |
| `package.json` | MODIFY — add `upload-next`, `daemon`, `setup-cron` scripts |
| `.gitignore` | MODIFY — add `upload_state.json` |

---

## Open question (1 remaining)

**TikTok for upload-next.js:** dado que el API de TikTok requiere auditoría para publicar público,
¿usamos Playwright (browser) en el orquestador por ahora, o construimos el API aunque publique privado de momento?
