/**
 * StorageDialog.tsx: the Storage popup. The screen is `stock:storage` (`stock-ui/storage/main.tsx`) or the person's
 * package chosen for it (`perch mod use stock:storage <id>`); this binds it to the core (`storage.ts`: what counts,
 * the sizes, the locks and every delete are the core's).
 */
import { useEffect, useSyncExternalStore } from "react";
import { cancelStorageScan, cleanStorage, scanStorage, storageAvailable, storageState, subscribeStorage } from "../storage";
import { usePerchStore } from "../store";
import Storage from "../stock-ui/storage/main";
import { macPermissionsAvailable } from "./MacPermissions";
import { StockRoute } from "./mod-root";

/** What the desktop app's Storage… menu item dispatches on the window (`crates/perch-desktop/src/menu.rs`). */
export const OPEN_STORAGE_EVENT = "perch:open-storage";

export function StorageDialog() {
  const open = usePerchStore((s) => s.storageOpen);
  const setOpen = usePerchStore((s) => s.setStorageOpen);
  useEffect(() => {
    const show = () => { usePerchStore.getState().setSettingsOpen(false); setOpen(true); };
    window.addEventListener(OPEN_STORAGE_EVENT, show);
    return () => window.removeEventListener(OPEN_STORAGE_EVENT, show);
  }, [setOpen]);
  const openPermissions = usePerchStore((s) => s.openPermissions);
  const state = useSyncExternalStore(subscribeStorage, storageState);
  const available = useSyncExternalStore(subscribeStorage, storageAvailable);
  if (!open) return null;
  const props = {
    state, available,
    onClose: () => setOpen(false),
    scan: scanStorage, cancel: cancelStorageScan, clean: cleanStorage,
    openPermissions: macPermissionsAvailable ? () => { setOpen(false); openPermissions(); } : undefined,
  };
  return <StockRoute name="storage" props={props} stock={Storage} />;
}
