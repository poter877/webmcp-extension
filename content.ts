type ModelContextTestingApi = {
  listTools: () => unknown[]
  registerToolsChangedCallback?: (callback: () => void) => void
  executeTool?: (name: string, inputArguments: string) => Promise<unknown> | unknown
  getCrossDocumentScriptToolResult?: () => Promise<unknown> | unknown
}

const getModelContextTesting = (): ModelContextTestingApi | undefined => {
  return (navigator as any).modelContextTesting as ModelContextTestingApi | undefined
}

const requireModelContextTesting = () => {
  const modelContextTesting = getModelContextTesting()

  if (!modelContextTesting) {
    throw new Error(
      'Error: You must run Chrome with the "WebMCP for testing" flag enabled.'
    )
  }

  return modelContextTesting
}

const toInputArguments = (inputArgs: unknown) => {
  if (typeof inputArgs === "string") {
    return inputArgs
  }

  return JSON.stringify(inputArgs ?? {})
}

const toQuotedAttributeSelectorValue = (value: string) => {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
}

const getToolTargetFrame = (toolName: string) => {
  const safeToolName = toQuotedAttributeSelectorValue(toolName)
  const form = document.querySelector(
    `form[toolname="${safeToolName}"]`
  ) as HTMLFormElement | null
  const formTarget = form?.target?.trim()

  if (!formTarget) {
    return { targetFrame: null, loadPromise: null as Promise<void> | null }
  }

  const safeTargetName = toQuotedAttributeSelectorValue(formTarget)
  const targetFrame = document.querySelector(
    `iframe[name="${safeTargetName}"],frame[name="${safeTargetName}"]`
  ) as HTMLIFrameElement | null

  if (!targetFrame) {
    return { targetFrame: null, loadPromise: null as Promise<void> | null }
  }

  const loadPromise = new Promise<void>((resolve) => {
    let resolved = false
    const done = () => {
      if (!resolved) {
        resolved = true
        resolve()
      }
    }

    targetFrame.addEventListener("load", done, { once: true })
    window.setTimeout(done, 3000)
  })

  return { targetFrame, loadPromise }
}

const getCrossDocumentToolResult = async (targetFrame: HTMLIFrameElement) => {
  const frameNavigator = targetFrame.contentWindow?.navigator as
    | (Navigator & { modelContextTesting?: ModelContextTestingApi })
    | undefined
  const frameModelContextTesting = frameNavigator?.modelContextTesting

  if (
    !frameModelContextTesting ||
    typeof frameModelContextTesting.getCrossDocumentScriptToolResult !== "function"
  ) {
    throw new Error("Cross-document script tool result API is not available")
  }

  return frameModelContextTesting.getCrossDocumentScriptToolResult()
}

console.debug("[WebMCP] Content script injected")

type ToolsPayload = { tools: unknown[]; url: string; updatedAt: number }

type ToolsMessagePayload = ToolsPayload | { message: string }

let lastToolsPayload: ToolsPayload | null = null
const CACHE_TTL_MS = 2000

/**
 * Every message emitted from the content script declares a `kind` so
 * consumers can distinguish cached snapshots from freshly fetched data
 * or failures:
 * - "cache": warm payload pulled from `lastToolsPayload`.
 * - "fresh": newly listed tools that should update cache + badge counts.
 * - "error": refresh failure details; UI may continue showing cached data.
 */
const sendToolsMessage = (
  kind: "cache" | "fresh" | "error",
  payload: ToolsMessagePayload
) => {
  chrome.runtime.sendMessage({ ...payload, kind })
}

const cacheMatchesCurrentPage = () => {
  return !!lastToolsPayload && lastToolsPayload.url === location.href
}

const emitCachedTools = () => {
  if (!cacheMatchesCurrentPage()) {
    if (lastToolsPayload) {
      console.debug(
        "[WebMCP] Skipping cache emit; page changed",
        {
          cachedUrl: lastToolsPayload.url,
          currentUrl: location.href,
        }
      )
    }
    return
  }

  sendToolsMessage("cache", lastToolsPayload)
}

const shouldRefresh = () => {
  if (!lastToolsPayload) return true

  if (lastToolsPayload.url !== location.href) {
    console.debug("[WebMCP] Forcing refresh; page changed", {
      cachedUrl: lastToolsPayload.url,
      currentUrl: location.href,
    })
    return true
  }

  return Date.now() - lastToolsPayload.updatedAt >= CACHE_TTL_MS
}

let toolsChangedCallbackRegistered = false

const listTools = () => {
  const modelContextTesting = requireModelContextTesting()
  const tools = modelContextTesting.listTools()
  lastToolsPayload = { tools, url: location.href, updatedAt: Date.now() }
  console.debug(`[WebMCP] Got ${tools.length} tools`, lastToolsPayload)
  sendToolsMessage("fresh", lastToolsPayload)
}

chrome.runtime.onMessage.addListener(({ action, name, inputArgs }, _sender, reply) => {
  try {
    if (action === "LIST_TOOLS") {
      emitCachedTools()

      const modelContextTesting = requireModelContextTesting()

      if (
        !toolsChangedCallbackRegistered &&
        typeof modelContextTesting.registerToolsChangedCallback === "function"
      ) {
        modelContextTesting.registerToolsChangedCallback(() => {
          lastToolsPayload = null

          try {
            listTools()
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            sendToolsMessage("error", { message })
          }
        })
        toolsChangedCallbackRegistered = true
      }

      if (!shouldRefresh()) {
        console.debug("[WebMCP] Skipping refresh; cache is fresh")
        reply({ ok: true, cached: true })
        return
      }

      try {
        listTools()
        reply({ ok: true })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        sendToolsMessage("error", { message })
        reply({ error: message })
      }

      return
    }

    if (action === "EXECUTE_TOOL") {
      if (typeof name !== "string" || name.length === 0) {
        reply({ error: "Invalid tool name" })
        return
      }

      const modelContextTesting = requireModelContextTesting()
      if (typeof modelContextTesting.executeTool !== "function") {
        reply({ error: "navigator.modelContextTesting.executeTool is not available" })
        return
      }

      ;(async () => {
        try {
          console.debug(`[WebMCP] Execute tool "${name}" with`, inputArgs)

          const { targetFrame, loadPromise } = getToolTargetFrame(name)

          let result = await modelContextTesting.executeTool(
            name,
            toInputArguments(inputArgs)
          )

          if (result === null && targetFrame && loadPromise) {
            console.debug("[WebMCP] Waiting for form target frame to load")
            await loadPromise
            console.debug("[WebMCP] Getting cross-document script tool result")
            result = await getCrossDocumentToolResult(targetFrame)
          }

          reply({ result })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          reply({ error: message })
        }
      })()

      return true
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    reply({ error: message })
  }
})
