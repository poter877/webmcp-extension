import { useEffect } from "react"

import "./sidepanel.css"

function IndexSidePanel() {
  useEffect(() => {
    ;(async () => {
      try {
        const [tab] = await chrome.tabs.query({
          active: true,
          currentWindow: true
        })
        await chrome.tabs.sendMessage(tab.id, { action: "LIST_TOOLS" })
      } catch (error) {
        console.log(error, "获取tools失败")
      }
    })()
    chrome.runtime.onMessage.addListener(
      async ({ message, tools, url }, sender) => {
        const [tab] = await chrome.tabs.query({
          active: true,
          currentWindow: true
        })
        if (sender.tab && sender.tab.id !== tab.id) return
        console.log(tools, "tools")
      }
    )
  }, [])
  return (
    <div className="container">
      <h2 className="collapsible-header">WebMCP Tools222</h2>
      <div className="section-content">
        <div id="status" />

        <div className="table-container">
          <table id="resultsTable">
            <thead>
              <tr id="tableHeaderRow" />
            </thead>
            <tbody id="tableBody" />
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
