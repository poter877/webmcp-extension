# Gradual Tools Loading Design

## Background
- Current side panel waits for a full `LIST_TOOLS` roundtrip before rendering; when `navigator.modelContextTesting.listTools()` is slow, users see an empty table.
- Goal: improve tool discovery experience prioritized by the user and mitigate perceived load times.
- Scope: content script, side panel UI state, and background badge updates.

## Requirements
1. Show cached tool data immediately when entering the side panel.
2. Refresh in the background and keep UI informed about loading phases.
3. Avoid hammering `navigator.modelContextTesting` by adding debounce/threshold logic.
4. Ensure badge counts only reflect confirmed fresh data to avoid flicker.

## Architecture Plan
- **Content Script Cache**: Keep the last successful `{ tools, url, updatedAt }` in-memory. On `LIST_TOOLS`:
  - Immediately send cached payload with a `kind: "cache"` flag (if present) via `chrome.runtime.sendMessage`.
  - If last refresh is older than 2 seconds or missing, call `listTools()`; once done, send real payload with `kind: "fresh"`.
- **Side Panel State Machine**: Introduce `loadingState` with values `"idle" | "warm-cache" | "refreshing"`.
  - When `kind: "cache"` arrives: populate table from cache, set state to `"warm-cache"`, show skeleton rows (e.g., shimmering background) overlay.
  - When `kind: "fresh"` arrives: replace data, set state to `"idle"`, hide skeleton.
- **Background Badge Logic**: Track latest fresh count per tab. Ignore `kind: "cache"` messages. Update badge only when receiving fresh payloads to keep counts authoritative.
- **Error Handling**: If `listTools()` fails, keep cache unchanged, send `kind: "error"` message so UI can show "Failed to refresh" while still rendering cached view.

## Data Flow
1. Side panel mounts and sends `LIST_TOOLS` to the active tab.
2. Content script responds with cached tools (if any) immediately -> side panel renders them as warm cache.
3. Content script checks throttle window; if ready, pulls fresh tools and broadcasts `kind: "fresh"` to side panel and background.
4. Background updates badge count; side panel transitions to idle and removes placeholders.

## UI/UX Notes
- Skeleton rows should match table dimensions to avoid layout shift.
- Status text should differentiate states: e.g., `"Showing cached tools..."` vs `"Loaded 10 tools"`.
- Consider a subtle spinner or badge next to the header while refreshing.

## Testing Strategy
- **Unit-ish**: simulate cache presence vs absence in content script (mocking time) and verify throttle logic.
- **Manual**:
  - Open side panel on a slow WebMCP page; confirm cached list appears instantly on subsequent opens.
  - Toggle to pages with different tool counts to ensure badge updates only after fresh load.
  - Force errors (disable flag) to see cache fallback messaging.

## Risks & Mitigations
- *Cache Staleness*: mitigate with short TTL (2s) and manual refresh button (future work) if needed.
- *Message Order*: include timestamps so side panel can ignore older fresh messages.
- *Multiple tabs*: content script cache is per-tab instance, so no cross-tab leakage.
