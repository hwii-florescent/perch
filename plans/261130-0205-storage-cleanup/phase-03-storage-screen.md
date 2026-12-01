---
phase: 3
title: "Storage popup screen"
status: completed
priority: P2
effort: "5h"
dependencies: [2]
---

# Phase 3: Storage popup screen

## Goal
A stock screen `storage`, opened as a popup: a total, categories with sizes, expandable items with tick boxes, and a confirmed clean.

## Files to Create / Modify
- Create: `packages/web/src/stock-ui/storage/{main.tsx,mod.json,main.test.tsx}`
- Create: `packages/web/src/components/StorageDialog.tsx` (like `MemoryDialog.tsx`: `StockRoute name="storage"`)
- Modify: `packages/web/src/perch-sdk.d.ts` (`StorageProps`), `packages/web/src/store/index.ts` (`storageOpen`, `setStorageOpen`)
- Reuse: `ConfirmDialog`, `SettingsGroup`, `SettingRow` and `components/ui/`. No new primitives.

## Layout
- Header: "Storage", a total, and the date of the last scan. The Scan button reads Rescan once a scan exists.
- One group per category: its size, then rows of label · path (shortened) · size · age.
  Each row has a tick box, or a lock reason in place of it.
- Footer: "Delete N items (X GB)". It opens `ConfirmDialog` listing each path and saying they can't be restored.
- While cleaning: a result per row, and "X GB freed". "Not scanned" notes go at the bottom, with a Full Disk Access link
  (the route the Mac permissions settings already use, `MacPermissions.tsx`).
- Keep it quiet: no colours beyond the existing tokens, and no auto-scan on open after the first one.

## Tasks & Steps
1. Build the screen against `storage.state`. Props stay small; memoise rows (native script budget: render within 50 ms).
2. Test: rows render, a locked row has no tick box, the confirm lists the paths, and clean sends ids only.
3. `npm run build` to re-export the screen for native.

## Verification
- `npm test -- stock-ui/storage`
- `npm run build`
