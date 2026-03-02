# Gradual Tools Loading Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Deliver cached-first tool discovery so the side panel renders immediately while the content script refreshes in the background.

**Architecture:** Extend `content.ts` with in-memory cache + throttle, tag outbound messages (`cache` vs `fresh` vs `error`), teach `sidepanel.tsx` a lightweight loading state machine with skeleton UI, and ensure `background.ts` only updates badges for fresh payloads. Keep storage per-tab, avoid breaking existing message contracts.

**Tech Stack:** TypeScript, Plasmo MV3 (content/background/side panel), React 18, Chrome extension APIs.

---

### Task 1: Add cache + throttle primitives to `content.ts`

**Files:**
- Modify: `content.ts:24-161`

**Step 1: Define cache state + helpers**
```ts
let lastToolsPayload: { tools: unknown[]; url: string; updatedAt: number } | null = null
const CACHE_TTL_MS = 2000
const sendToolsMessage = (kind: "cache" | "fresh" | "error", payload: unknown) => {
  chrome.runtime.sendMessage({ ...payload, kind })
}
```
Explain `kind` contract in comments.

**Step 2: Implement `emitCachedTools()`**
```ts
const emitCachedTools = () => {
  if (!lastToolsPayload) return
  sendToolsMessage("cache", lastToolsPayload)
}
```

**Step 3: Implement `shouldRefresh()`**
```ts
const shouldRefresh = () => {
  if (!lastToolsPayload) return true
  return Date.now() - lastToolsPayload.updatedAt >= CACHE_TTL_MS
}
```

**Step 4: Run type check**
Run: `pnpm typecheck` (or `pnpm tsc --noEmit`).
Expected: PASS.

**Step 5: Commit cache scaffolding**
```bash
git add content.ts docs/plans/2026-03-02-gradual-tools-loading-design.md docs/plans/2026-03-02-gradual-tools-loading-plan.md
git commit -m "feat: scaffold content cache helpers"
```

---

### Task 2: Wire cache + refresh flow in `content.ts`

**Files:**
- Modify: `content.ts:88-161`

**Step 1: Update `listTools()` to store payload + send fresh tag**
```ts
const listTools = () => {
  const modelContextTesting = requireModelContextTesting()
  const tools = modelContextTesting.listTools()
  lastToolsPayload = { tools, url: location.href, updatedAt: Date.now() }
  sendToolsMessage("fresh", lastToolsPayload)
}
```

**Step 2: Update `onMessage` handler for `LIST_TOOLS`**
- Immediately call `emitCachedTools()`.
- Gate actual `listTools()` call behind `shouldRefresh()`; if false, set `reply({ ok: true, cached: true })`.
- Wrap refresh in try/catch; on failure `sendToolsMessage("error", { message })`.

**Step 3: Ensure tools-changed callback triggers fresh flow**
- Replace callback registration target with wrapper that calls `listTools()` (to update cache) rather than `chrome.runtime.sendMessage` directly.

**Step 4: Run type check**
Run: `pnpm typecheck`.
Expected: PASS.

**Step 5: Commit content refresh wiring**
```bash
git add content.ts
git commit -m "feat: emit cached and fresh tool payloads"
```

---

### Task 3: Enhance `sidepanel.tsx` state + rendering

**Files:**
- Modify: `sidepanel.tsx:149-405`

**Step 1: Introduce loading state + timestamp guard**
```ts
type LoadingState = "idle" | "warm-cache" | "refreshing"
const [loadingState, setLoadingState] = useState<LoadingState>("idle")
const [lastUpdatedAt, setLastUpdatedAt] = useState(0)
```

**Step 2: Update message listener**
- Read `kind` + `updatedAt` from payload.
- Ignore payloads older than `lastUpdatedAt`.
- For `cache`: set tools, status `Showing cached tools…`, `setLoadingState("warm-cache")`.
- For `fresh`: replace tools, status `Loaded X tools`, update timestamp, set state `"idle"`.
- For `error`: set status `Failed to refresh: ${message}`, keep previous data, `setLoadingState("warm-cache")` if cache exists.

**Step 3: Render skeleton rows while warm cache/refreshing**
```tsx
{loadingState !== "idle" && (
  <tbody className="skeleton">
    {[...Array(3)].map((_, idx) => (
      <tr key={`skeleton-${idx}`}>
        <td colSpan={3}>
          <div className="skeleton-line" />
        </td>
      </tr>
    ))}
  </tbody>
)}
```
Ensure actual table rows still render beneath.

**Step 4: Surface refresh indicator near header**
- Add `<span className="badge refreshing">Refreshing…</span>` when `loadingState === "refreshing"`.

**Step 5: Run lint/typecheck**
Run: `pnpm typecheck`.
Expected: PASS.

**Step 6: Commit side panel updates**
```bash
git add sidepanel.tsx
git commit -m "feat: show cached tools and skeleton state"
```

---

### Task 4: Add skeleton styles in `sidepanel.css`

**Files:**
- Modify: `sidepanel.css`

**Step 1: Define skeleton base styles**
```css
.skeleton-line {
  height: 16px;
  border-radius: 4px;
  background: linear-gradient(90deg,#e5e7eb 25%,#f3f4f6 50%,#e5e7eb 75%);
  background-size: 200% 100%;
  animation: shimmer 1.2s infinite;
}
```

**Step 2: Style `.skeleton` tbody**
```css
tbody.skeleton td {
  padding: 8px;
}
```
Add `.badge.refreshing` styling (small blue pill).

**Step 3: Declare keyframes**
```css
@keyframes shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
```

**Step 4: Run style lint (if any) / fall back to build**
Run: `pnpm build` (ensures CSS bundles).
Expected: PASS.

**Step 5: Commit styles**
```bash
git add sidepanel.css
git commit -m "feat: add skeleton loading styles"
```

---

### Task 5: Gate badge updates in `background.ts`

**Files:**
- Modify: `background.ts:1-33`

**Step 1: Track fresh counts per tab**
```ts
const freshCounts = new Map<number, number>()
```

**Step 2: Update message listener**
- Read `{ kind, tools }`.
- If `kind !== "fresh"`, return early.
- Otherwise set badge text.

**Step 3: Handle errors**
- Optionally clear badge if `kind === "error"`.

**Step 4: Run typecheck**
Run: `pnpm typecheck`.
Expected: PASS.

**Step 5: Commit background changes**
```bash
git add background.ts
git commit -m "feat: only update badge on fresh tool data"
```

---

### Task 6: Manual verification + polish

**Files:**
- N/A (runtime testing)

**Step 1: Start dev build**
Run: `pnpm dev`.

**Step 2: Scenario A — cached warm start**
- Load WebMCP page, open side panel (first load). Observe skeleton -> real data.
- Close panel, reopen quickly. Expect cached data instantly, status "Showing cached tools", then real data.

**Step 3: Scenario B — throttle**
- Spam open/close panel within 2 seconds. Confirm content script does not duplicate network/`LIST_TOOLS` logs.

**Step 4: Scenario C — background badge**
- Switch tabs with different tool counts. Confirm badge updates only after fresh refresh.

**Step 5: Scenario D — error fallback**
- Disable WebMCP flag or simulate failure; ensure status shows failure while cache remains.

**Step 6: Final commit**
```bash
git status
# review
```
Use summarized message: `feat: add cached-first tool loading experience`.

---
