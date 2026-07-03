// Make clicking the toolbar icon open the side panel (instead of a popup),
// so the form stays open while you copy things from the page.
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((err) => console.error("setPanelBehavior failed:", err));
