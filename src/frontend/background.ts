// P1: service worker. Hotkeys, Side Panel open, message router.
import { COMMANDS } from "@shared/constants";
import { Actions, type BusMessage } from "@shared/messages";
import type { InsertResult, MessageResponse } from "@shared/types";
import { captureFromTab } from "./capture/captureFromTab";
import { writeLastCapture } from "./capture/captureState";
import { writeLastUndo } from "./capture/undoState";
import { isRoutable, route } from "./router";

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

async function runCapture(tab: chrome.tabs.Tab | undefined) {
  const state = await captureFromTab(tab);
  await writeLastCapture(state);
  return state;
}

/** Shows the undo outcome on the toolbar icon (and in the panel, if it's open). */
async function runUndoHotkey() {
  let result: InsertResult;
  try {
    result = await route(Actions.UNDO_LAST, {});
  } catch (e) {
    result = { status: "error", docId: "", planId: "", revisionBefore: "", message: e instanceof Error ? e.message : String(e) };
  }
  await writeLastUndo(result);
  const ok = result.status === "reverted";
  await chrome.action.setBadgeBackgroundColor({ color: ok ? "#15803d" : "#b91c1c" });
  await chrome.action.setBadgeText({ text: ok ? "↶" : "!" });
  await chrome.action.setTitle({ title: ok ? "Splice: last insert undone" : `Splice: ${result.message ?? "undo failed"}` });
  setTimeout(() => {
    chrome.action.setBadgeText({ text: "" });
    chrome.action.setTitle({ title: "Open Splice" });
  }, 4000);
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === COMMANDS.CAPTURE) {
    // sidePanel.open must run synchronously inside the hotkey's user gesture, before any await.
    if (tab?.windowId !== undefined) chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.error);
    void runCapture(tab);
  } else if (command === COMMANDS.UNDO) {
    void runUndoHotkey();
  }
});

chrome.runtime.onMessage.addListener((message: BusMessage, _sender, sendResponse) => {
  const reply = (r: MessageResponse) => sendResponse(r);
  const fail = (e: unknown) => reply({ requestId: message.requestId, ok: false, error: e instanceof Error ? e.message : String(e) });

  if (message?.action === Actions.CAPTURE_SNIPPET) {
    (async () => {
      const { tabId } = (message.payload ?? {}) as { tabId?: number };
      const tab = tabId !== undefined
        ? await chrome.tabs.get(tabId)
        : (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
      const state = await runCapture(tab);
      reply(state.ok
        ? { requestId: message.requestId, ok: true, data: state.snippet }
        : { requestId: message.requestId, ok: false, error: state.message });
    })().catch(fail);
    return true; // async response
  }

  if (isRoutable(message?.action)) {
    route(message.action, message.payload as never)
      .then((data) => reply({ requestId: message.requestId, ok: true, data }))
      .catch(fail);
    return true;
  }
  return false; // not a bus message
});
