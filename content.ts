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

let toolsChangedCallbackRegistered = false

const listTools = () => {
  const modelContextTesting = requireModelContextTesting()
  const tools = modelContextTesting.listTools()

  console.debug(`[WebMCP] Got ${tools.length} tools`, tools)
  chrome.runtime.sendMessage({ tools, url: location.href })
}

chrome.runtime.onMessage.addListener(({ action, name, inputArgs }, _sender, reply) => {
  try {
    if (action === "LIST_TOOLS") {
      const modelContextTesting = requireModelContextTesting()
      listTools()

      if (
        !toolsChangedCallbackRegistered &&
        typeof modelContextTesting.registerToolsChangedCallback === "function"
      ) {
        modelContextTesting.registerToolsChangedCallback(listTools)
        toolsChangedCallbackRegistered = true
      }

      reply({ ok: true })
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
