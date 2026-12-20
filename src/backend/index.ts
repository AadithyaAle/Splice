// P3: public API of the backend folder.
export { getToken, isSignedIn, signOut, googleFetch, AuthError, GoogleApiError } from "./auth";
export { listDocs } from "./driveList";
export { createDoc } from "./createDoc";
export { readDoc } from "./docsReader";
export { readSheet } from "./sheetsReader";
export { writeDoc } from "./docsWriter";
export { writeSheet } from "./sheetsWriter";
export { undoLast, recordUndo } from "./undoManager";
export * as storage from "./storage";
