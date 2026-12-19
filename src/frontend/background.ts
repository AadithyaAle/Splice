// P1: service worker. Hotkeys, Side Panel open, message router.
import { COMMANDS } from "@shared/constants";
import { Actions, type BusMessage } from "@shared/messages";
import type { MessageResponse } from "@shared/types";
import { captureFromTab } from "./capture/captureFromTab";
import { writeLastCapture } from "./capture/captureState";

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

async function runCapture(tab: chrome.tabs.Tab | undefined) {
  const state = await captureFromTab(tab);
  await writeLastCapture(state);
  return state;
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === COMMANDS.CAPTURE) {
    // sidePanel.open must run synchronously inside the hotkey's user gesture, before any await.
    if (tab?.windowId !== undefined) chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.error);
    void runCapture(tab);
  } else if (command === COMMANDS.UNDO) {
    // TODO(P1, phase 4): send UNDO_LAST and show the result.
  }
});

chrome.runtime.onMessage.addListener((message: BusMessage, _sender, sendResponse) => {
  if (message?.action === Actions.CAPTURE_SNIPPET) {
    const reply = (r: MessageResponse) => sendResponse(r);
    (async () => {
      const { tabId } = (message.payload ?? {}) as { tabId?: number };
      const tab = tabId !== undefined
        ? await chrome.tabs.get(tabId)
        : (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
      const state = await runCapture(tab);
      reply(state.ok
        ? { requestId: message.requestId, ok: true, data: state.snippet }
        : { requestId: message.requestId, ok: false, error: state.message });
    })().catch((e) => reply({ requestId: message.requestId, ok: false, error: String(e) }));
    return true; // async response
  }
  // TODO(P1, phase 4): route other actions to src/ai/index.ts, src/backend/index.ts or mocks.
  return false;
});
