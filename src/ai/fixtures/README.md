Sample inputs for local AI tests. Keep them small and varied.

- `docSummaries.json`: 8 `DocSummary` items (docs and sheets, one pinned) for `ranker.ts`.
- `snippets.json`: 5 `CapturedSnippet` items on different topics, each with an obvious best doc.
- `rawDoc.json`: a `RawDocRead` whose `raw` is a Google Docs `documents.get` response (headings, bullet and numbered lists, a table) for `parser.ts`.
- `rawSheet.json`: a `RawDocRead` whose `raw` is a Sheets `values.batchGet` response for `parser.ts`.
- `placementCases.json`: 12 snippets with the section (or sheet) they should land in, for checking `placementEngine.ts` against the live model once an API key is set.
