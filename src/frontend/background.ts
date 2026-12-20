// P1: service worker. Hotkeys, Side Panel open, message router.
import { COMMANDS } from "@shared/constants";
import { Actions, type BusMessage } from "@shared/messages";
import type { InsertResult, MessageResponse } from "@shared/types";
import { captureFromTab } from "./capture/captureFromTab";
import { writeLastCapture } from "./capture/captureState";
import { writeLastUndo } from "./capture/undoState";
import { friendlyError, isCreateDoc, isRoutable, route, routeCreateDoc } from "./router";

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

const MENU_ID = "splice-capture";

async function runCapture(tab: chrome.tabs.Tab | undefined, fallbackText?: string) {
  const state = await captureFromTab(tab, fallbackText);
  console.info("[splice] capture", state.ok ? `ok, ${state.snippet.text.length} chars` : `${state.code}: ${state.message}`);
  await writeLastCapture(state);
  return state;
}

/** Opens the panel. Must be called synchronously inside the user gesture, before any await. */
function openPanel(tab: chrome.tabs.Tab | undefined) {
  if (tab?.windowId === undefined) return;
  chrome.sidePanel.open({ windowId: tab.windowId }).catch((e) => console.error("[splice] couldn't open the side panel:", e));
}

// Right-click "Send to Splice": a second way in that doesn't depend on the keyboard shortcut.
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_ID, title: "Send to Splice", contexts: ["selection"] });
  });
  chrome.commands.getAll().then((cmds) => {
    const capture = cmds.find((c) => c.name === COMMANDS.CAPTURE);
    if (!capture?.shortcut) console.warn("[splice] the capture shortcut isn't assigned (another extension may use it). Set it at chrome://extensions/shortcuts");
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID) return;
  console.info("[splice] context menu capture");
  openPanel(tab);
  void runCapture(tab, info.selectionText);
});

/** Shows the undo outcome on the toolbar icon (and in the panel, if it's open). */
async function runUndoHotkey() {
  let result: InsertResult;
  try {
    result = await route(Actions.UNDO_LAST, {});
  } catch (e) {
    result = { status: "error", docId: "", planId: "", revisionBefore: "", message: friendlyError(e) };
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
  console.info("[splice] command", command);
  if (command === COMMANDS.CAPTURE) {
    openPanel(tab);
    void runCapture(tab);
  } else if (command === COMMANDS.UNDO) {
    void runUndoHotkey();
  }
});

chrome.runtime.onMessage.addListener((message: BusMessage, _sender, sendResponse) => {
  const reply = (r: MessageResponse) => sendResponse(r);
  const fail = (e: unknown) => reply({ requestId: message.requestId, ok: false, error: friendlyError(e) });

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

  if (isCreateDoc(message?.action)) {
    console.info("[splice] route CREATE_DOC");
    routeCreateDoc(message.payload as never)
      .then((data) => reply({ requestId: message.requestId, ok: true, data }))
      .catch((e) => { console.warn("[splice] CREATE_DOC failed:", e); fail(e); });
    return true;
  }

  if (isRoutable(message?.action)) {
    console.info("[splice] route", message.action);
    route(message.action, message.payload as never)
      .then((data) => reply({ requestId: message.requestId, ok: true, data }))
      .catch((e) => { console.warn("[splice]", message.action, "failed:", e); fail(e); });
    return true;
  }
  return false; // not a bus message
});
