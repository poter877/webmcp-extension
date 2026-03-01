import { useEffect, useMemo, useState } from "react"

import "./sidepanel.css"

type ToolItem = {
  name?: string
  description?: string
  inputSchema?: unknown
}

const formatInputSchema = (inputSchema: unknown) => {
  if (typeof inputSchema === "string") {
    try {
      return JSON.stringify(JSON.parse(inputSchema), null, 2)
    } catch {
      return inputSchema
    }
  }

  if (typeof inputSchema === "object" && inputSchema !== null) {
    try {
      return JSON.stringify(inputSchema, null, 2)
    } catch {
      return String(inputSchema)
    }
  }

  return ""
}

function IndexSidePanel() {
  const [tools, setTools] = useState<ToolItem[]>([])
  const [status, setStatus] = useState("")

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
        await chrome.tabs.sendMessage(tab.id, { action: "LIST_TOOLS" })
      } catch (error) {
        console.log(error, "获取tools失败")
        setStatus("Failed to get tools from current page")
      }
    }

    void requestTools()

    const onMessage = (
      { tools: nextTools, url }: { tools?: unknown; url?: string },
      sender: chrome.runtime.MessageSender
    ) => {
      if (!Array.isArray(nextTools)) {
        return
      }

      if (
        typeof activeTabId === "number" &&
        typeof sender.tab?.id === "number" &&
        sender.tab.id !== activeTabId
      ) {
        return
      }

      setTools(nextTools as ToolItem[])
      setStatus(`Loaded ${nextTools.length} tools${url ? ` from ${url}` : ""}`)
    }

    chrome.runtime.onMessage.addListener(onMessage)

    return () => {
      chrome.runtime.onMessage.removeListener(onMessage)
    }
  }, [])

  return (
    <div className="container">
      <h2 className="collapsible-header">WebMCP Tools</h2>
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
            <tbody className={tableRows.length > 0 ? "prettify" : ""} id="tableBody">
              {tableRows.length === 0 ? (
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
          <textarea id="userPromptText" />
        </div>

        <div className="form-group">
          <button disabled id="promptBtn">
            Send
          </button>
          <button className="secondary" disabled id="resetBtn">
            Reset
          </button>
          <button className="secondary" id="apiKeyBtn">
            Set Gemini API key
          </button>
          <button className="secondary" id="traceBtn">
            Copy trace
          </button>
        </div>

        <pre id="promptResults" />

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
