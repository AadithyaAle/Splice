// P1: service worker. Hotkeys, Side Panel open, message router.
import { COMMANDS } from "@shared/constants";

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === COMMANDS.CAPTURE) {
    // TODO(P1): open the Side Panel for tab, request the selection, emit CAPTURE_SNIPPET.
    if (tab?.id) chrome.sidePanel.open({ tabId: tab.id }).catch(console.error);
  } else if (command === COMMANDS.UNDO) {
    // TODO(P1): send UNDO_LAST and show the result.
  }
});

chrome.runtime.onMessage.addListener((_message, _sender, _sendResponse) => {
  // TODO(P1): route BusMessage to src/ai/index.ts or src/backend/index.ts (or mocks in mock mode).
  return false;
});
