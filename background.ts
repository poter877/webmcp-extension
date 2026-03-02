chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
const freshCounts = new Map<number, number>()
chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({})
  tabs.forEach(({ id: tabId }) => {
    chrome.scripting
      .executeScript({
        target: { tabId },
        files: ["content.js"]
      })
      .catch(() => {})
  })
})
// Update badge text with the number of tools per tab.
chrome.tabs.onActivated.addListener(({ tabId }) => updateBadge(tabId))
chrome.tabs.onUpdated.addListener((tabId) => updateBadge(tabId))

async function updateBadge(tabId) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (tab.id !== tabId) return
  const count = freshCounts.get(tabId) ?? 0
  const text = count ? `${count}` : ""
  chrome.action.setBadgeText({ text, tabId })
  chrome.action.setBadgeBackgroundColor({ color: "#2563eb" })
  chrome.tabs
    .sendMessage(tabId, { action: "LIST_TOOLS" })
    .catch(({ message }) => {
      chrome.runtime.sendMessage({ message })
    })
}

chrome.runtime.onMessage.addListener((message, sender) => {
  const { kind, tools } = message
  const tabId = sender?.tab?.id
  if (!tabId) return
  if (kind === "error") {
    freshCounts.delete(tabId)
    chrome.action.setBadgeText({ text: "", tabId })
    return
  }
  if (kind !== "fresh" || !Array.isArray(tools)) return
  const count = tools.length
  freshCounts.set(tabId, count)
  const text = count ? `${count}` : ""
  chrome.action.setBadgeText({ text, tabId })
})
