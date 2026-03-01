console.debug("[WebMCP] Content script injected")
function listTools() {
  const tools = navigator.modelContextTesting.listTools()
  console.debug(`[WebMCP] Got ${tools.length} tools`, tools)
  chrome.runtime.sendMessage({ tools, url: location.href })
}

chrome.runtime.onMessage.addListener(
  ({ action, name, inputArgs }, _, reply) => {
    try {
      if (!navigator.modelContextTesting) {
        throw new Error(
          'Error: You must run Chrome with the "WebMCP for testing" flag enabled.'
        )
      }
      // 列出所有的工具
      if (action == "LIST_TOOLS") {
        listTools()
        navigator.modelContextTesting.registerToolsChangedCallback(listTools)
      }
    } catch (e) {}
  }
)
