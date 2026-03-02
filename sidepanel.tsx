import { createOpenAI } from "@ai-sdk/openai"
import { dynamicTool, generateText, jsonSchema, stepCountIs } from "ai"
import { useEffect, useMemo, useRef, useState } from "react"

import "./sidepanel.css"

type ToolItem = {
  name?: string
  description?: string
  inputSchema?: unknown
}

type LoadingState = "idle" | "warm-cache" | "refreshing"

type PromptAIOptions = {
  prompt: string
  tabId: number
  tools: ToolItem[]
  apiKey: string
  modelId: string
  onLog: (line: string) => void
}

const FALLBACK_SCHEMA = {
  type: "object",
  properties: {},
  additionalProperties: true
}

const parseJson = (value: string) => {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

const normalizeInputSchema = (inputSchema: unknown) => {
  if (typeof inputSchema === "string") {
    const parsed = parseJson(inputSchema)
    if (parsed && typeof parsed === "object") {
      return parsed
    }
    return FALLBACK_SCHEMA
  }

  if (inputSchema && typeof inputSchema === "object") {
    return inputSchema
  }

  return FALLBACK_SCHEMA
}

const formatInputSchema = (inputSchema: unknown) => {
  try {
    return JSON.stringify(normalizeInputSchema(inputSchema), null, 2)
  } catch {
    return String(inputSchema ?? "")
  }
}

const formatLogValue = (value: unknown) => {
  if (typeof value === "string") {
    return value
  }

  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

const promptAI = async ({
  prompt,
  tabId,
  tools,
  apiKey,
  modelId,
  onLog
}: PromptAIOptions) => {
  const openai = createOpenAI({ apiKey })

  const runtimeTools = Object.fromEntries(
    tools
      .filter((tool): tool is ToolItem & { name: string } => Boolean(tool.name))
      .map((tool) => [
        tool.name,
        dynamicTool({
          description: tool.description ?? "",
          inputSchema: jsonSchema(normalizeInputSchema(tool.inputSchema)),
          execute: async (input) => {
            const inputArgs = JSON.stringify(input ?? {})
            onLog(`AI calling tool "${tool.name}" with ${inputArgs}`)

            try {
              const response = await chrome.tabs.sendMessage(tabId, {
                action: "EXECUTE_TOOL",
                name: tool.name,
                inputArgs
              })

              const error =
                response && typeof response === "object"
                  ? (response as { error?: string }).error
                  : undefined

              if (error) {
                throw new Error(error)
              }

              const rawResult =
                response && typeof response === "object" && "result" in response
                  ? (response as { result: unknown }).result
                  : response

              const parsedResult =
                typeof rawResult === "string" ? parseJson(rawResult) ?? rawResult : rawResult

              onLog(`Tool "${tool.name}" result: ${formatLogValue(parsedResult)}`)
              return parsedResult
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error)
              onLog(`Error executing tool "${tool.name}": ${message}`)
              return { error: message }
            }
          }
        })
      ])
  )

  const result = await generateText({
    model: openai(modelId),
    system:
      "You are an assistant that can call browser tools. Use tools when needed, then answer clearly.",
    prompt,
    tools: runtimeTools,
    stopWhen: stepCountIs(8)
  })

  const finalText = result.text?.trim() ?? ""
  if (finalText.length > 0) {
    onLog(`AI result: ${finalText}`)
  } else {
    onLog("AI response has no text.")
  }

  return result
}

function IndexSidePanel() {
  const [tools, setTools] = useState<ToolItem[]>([])
  const [status, setStatus] = useState("")
  const [userPrompt, setUserPrompt] = useState("")
  const [promptResults, setPromptResults] = useState("")
  const [isPrompting, setIsPrompting] = useState(false)
  const [loadingState, setLoadingState] = useState<LoadingState>("idle")
  const [lastUpdatedAt, setLastUpdatedAt] = useState(0)

  const toolsRef = useRef<ToolItem[]>([])
  const lastUpdatedAtRef = useRef(lastUpdatedAt)

  useEffect(() => {
    toolsRef.current = tools
  }, [tools])

  useEffect(() => {
    lastUpdatedAtRef.current = lastUpdatedAt
  }, [lastUpdatedAt])

  const updateTools = (nextTools: ToolItem[]) => {
    setTools(nextTools)
    toolsRef.current = nextTools
  }

  const updateLastUpdatedAt = (timestamp: number) => {
    lastUpdatedAtRef.current = timestamp
    setLastUpdatedAt(timestamp)
  }

  const tableRows = useMemo(
    () =>
      tools.map((tool, index) => ({
        id: `${tool.name ?? "tool"}-${index}`,
        name: tool.name ?? "-",
        description: tool.description ?? "-",
        schema: formatInputSchema(tool.inputSchema)
      })),
    [tools]
  )

  const shouldShowSkeleton = loadingState !== "idle" && tableRows.length === 0
  const shouldShowEmptyState = tableRows.length === 0 && !shouldShowSkeleton

  const appendPromptLog = (line: string) => {
    setPromptResults((prev) => `${prev}${line}\n`)
  }

  const handlePromptAI = async () => {
    if (isPrompting) {
      return
    }

    const message = userPrompt.trim()
    if (!message) {
      return
    }

    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true
    })

    if (!tab?.id) {
      setStatus("No active tab")
      return
    }

    const apiKey =
      localStorage.getItem("openai_api_key")?.trim() ??
      localStorage.getItem("OPENAI_API_KEY")?.trim() ??
      ""

    if (!apiKey) {
      setStatus("Missing OpenAI API key. Click 'Set OpenAI API key' first.")
      return
    }

    const modelId = localStorage.getItem("model")?.trim() || "gpt-4.1-mini"

    setUserPrompt("")
    appendPromptLog(`User prompt: "${message}"`)
    setIsPrompting(true)

    try {
      await promptAI({
        prompt: message,
        tabId: tab.id,
        tools,
        apiKey,
        modelId,
        onLog: appendPromptLog
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      appendPromptLog(`Error: ${message}`)
    } finally {
      setIsPrompting(false)
    }
  }

  const handleReset = () => {
    setPromptResults("")
  }

  const handleSetApiKey = () => {
    const current = localStorage.getItem("openai_api_key") ?? ""
    const value = window.prompt("Enter OpenAI API key", current)

    if (value === null) {
      return
    }

    const nextValue = value.trim()
    if (!nextValue) {
      localStorage.removeItem("openai_api_key")
      setStatus("OpenAI API key removed")
      return
    }

    localStorage.setItem("openai_api_key", nextValue)
    setStatus("OpenAI API key saved")
  }

  const handleCopyTrace = async () => {
    try {
      await navigator.clipboard.writeText(promptResults)
      setStatus("Trace copied to clipboard")
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setStatus(`Failed to copy trace: ${message}`)
    }
  }

  useEffect(() => {
    let activeTabId: number | undefined

    const requestTools = async () => {
      try {
        const [tab] = await chrome.tabs.query({
          active: true,
          currentWindow: true
        })

        if (!tab?.id) {
          setStatus("No active tab")
          return
        }

        activeTabId = tab.id
        setLoadingState("refreshing")
        await chrome.tabs.sendMessage(tab.id, { action: "LIST_TOOLS" })
      } catch (error) {
        console.log(error, "获取tools失败")
        const hasCachedTools = toolsRef.current.length > 0
        setStatus(
          hasCachedTools
            ? "Failed to refresh tools; showing cached results."
            : "Failed to get tools from current page"
        )
        setLoadingState(hasCachedTools ? "warm-cache" : "idle")
      }
    }

    void requestTools()

    const onMessage = (
      {
        tools: nextTools,
        url,
        message,
        kind,
        updatedAt
      }: {
        tools?: unknown
        url?: string
        message?: string
        kind?: "cache" | "fresh" | "error"
        updatedAt?: number
      },
      sender: chrome.runtime.MessageSender
    ) => {
      if (
        typeof activeTabId === "number" &&
        typeof sender.tab?.id === "number" &&
        sender.tab.id !== activeTabId
      ) {
        return
      }

      const nextTimestamp = typeof updatedAt === "number" ? updatedAt : 0
      if (nextTimestamp > 0 && nextTimestamp < lastUpdatedAtRef.current) {
        return
      }

      if (typeof message === "string" && message.length > 0) {
        setStatus(message)
      }

      if (!kind) {
        if (Array.isArray(nextTools)) {
          updateTools(nextTools as ToolItem[])
          setStatus(`Loaded ${nextTools.length} tools${url ? ` from ${url}` : ""}`)
          if (nextTimestamp > 0) {
            updateLastUpdatedAt(nextTimestamp)
          }
          setLoadingState("idle")
        }
        return
      }

      if (kind === "cache") {
        if (Array.isArray(nextTools)) {
          updateTools(nextTools as ToolItem[])
          setStatus("Showing cached tools…")
          setLoadingState("warm-cache")
        }
        return
      }

      if (kind === "fresh") {
        if (Array.isArray(nextTools)) {
          setLoadingState("refreshing")
          updateTools(nextTools as ToolItem[])
          setStatus(`Loaded ${nextTools.length} tools${url ? ` from ${url}` : ""}`)
          updateLastUpdatedAt(nextTimestamp)
          setLoadingState("idle")
        }
        return
      }

      if (kind === "error") {
        setStatus(`Failed to refresh: ${message ?? "Unknown error"}`)
        if (toolsRef.current.length > 0) {
          setLoadingState("warm-cache")
        } else {
          setLoadingState("idle")
        }
        return
      }

      setLoadingState("idle")
    }

    chrome.runtime.onMessage.addListener(onMessage)

    return () => {
      chrome.runtime.onMessage.removeListener(onMessage)
    }
  }, [])

  return (
    <div className="container">
      <h2 className="collapsible-header">
        WebMCP Tools
        {loadingState !== "idle" && <span className="badge refreshing">Updating…</span>}
      </h2>
      <div className="section-content">
        <div id="status">{status}</div>

        <div className="table-container">
          <table id="resultsTable">
            <thead>
              <tr id="tableHeaderRow">
                <th>Name</th>
                <th>Description</th>
                <th>Input Schema</th>
              </tr>
            </thead>
            {shouldShowSkeleton && (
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
            {!shouldShowSkeleton && (
              <tbody className={tableRows.length > 0 ? "prettify" : ""} id="tableBody">
                {shouldShowEmptyState ? (
                  <tr>
                    <td colSpan={3}>No tools found on current page</td>
                  </tr>
                ) : (
                  tableRows.map((tool) => (
                    <tr key={tool.id}>
                      <td>{tool.name}</td>
                      <td>{tool.description}</td>
                      <td>
                        <pre>{tool.schema}</pre>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            )}
          </table>

          <div id="copyToClipboard">
            <span id="copyAsScriptToolConfig">Copy as ScriptToolConfig</span>
            <span id="copyAsJSON">Copy as JSON</span>
          </div>
        </div>
      </div>

      <h2 className="collapsible-header">Interact with the Page</h2>
      <div className="section-content">
        <div className="form-group">
          <label htmlFor="userPromptText">User Prompt</label>
          <textarea
            id="userPromptText"
            onChange={(event) => setUserPrompt(event.target.value)}
            placeholder="Ask the agent to use tools on this page..."
            value={userPrompt}
          />
        </div>

        <div className="form-group">
          <button disabled={isPrompting || userPrompt.trim().length === 0} id="promptBtn" onClick={() => void handlePromptAI()}>
            {isPrompting ? "Running..." : "Send"}
          </button>
          <button className="secondary" disabled={promptResults.length === 0} id="resetBtn" onClick={handleReset}>
            Reset
          </button>
          <button className="secondary" id="apiKeyBtn" onClick={handleSetApiKey}>
            Set OpenAI API key
          </button>
          <button className="secondary" id="traceBtn" onClick={() => void handleCopyTrace()}>
            Copy trace
          </button>
        </div>

        <pre id="promptResults">{promptResults}</pre>

        <div className="form-group">
          <label htmlFor="toolNames">Tool</label>
          <select id="toolNames">
            <option value="">Select a tool</option>
            {tableRows.map((tool) => (
              <option key={tool.id} value={tool.name}>
                {tool.name}
              </option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label htmlFor="inputArgsText">Input Arguments</label>
          <textarea id="inputArgsText">{'{"text": "hello world"}'}</textarea>
        </div>

        <div className="form-group">
          <button id="executeBtn">Execute Tool</button>
        </div>

        <pre id="toolResults" />
      </div>
    </div>
  )
}

export default IndexSidePanel
