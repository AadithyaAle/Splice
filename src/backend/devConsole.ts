// P3: dev-only test hook. Importing this file from the service worker exposes the backend API as
// `splice` in the service worker console, so the backend can be tested on a real Doc/Sheet before
// the message router is wired:
//   await splice.getToken(true)
//   await splice.listDocs()
//   await splice.readDoc("<docId>")
import * as backend from "./index";

(globalThis as unknown as { splice: typeof backend }).splice = backend;
console.info("[splice] backend test hook ready: try `await splice.listDocs()`");
