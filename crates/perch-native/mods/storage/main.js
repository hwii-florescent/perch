// The web app's stock Storage popup, unchanged (`storage/` is the app's own export of
// `packages/web/src/stock-ui/storage`), on the native React runtime: the window opens this mod as its `storage` screen
// over the whole window from the app menu's Storage… and Settings > General (`global.storage`). It shows this
// computer's latest scan as the core broadcast it (`storage.state`, read with `perch.storageScan()`), and asks the core
// to scan, stop or clean ticked items by id (`storage.scan`, `storage.cancel`, `storage.clean`), as the web does; what
// counts, the sizes, the locks and the check before each delete are the core's. A delete asks first with the stock
// confirmation, drawn in place over the dialog (`confirm/`, the app's own export of `stock-ui/confirm`). Full Disk
// Access… opens Settings on Permissions. Close, Escape and a press on the backdrop close it.
//
// The runtime files beside this one are `mods/react-runtime/`, which the mod host writes into this folder; `storage/`
// and `confirm/` are written by `mods-runtime/react/build.mjs`. To change it, copy this folder from
// `<native-mods>/.stock/storage/` to `<native-mods>/storage/` and edit the plain JS there; it reloads on save.
// `screen.js` first: it sets up the host the runtime reads when it loads.
import { closeWith, screen } from "./screen.js";
import { runningHost } from "./host.js";
import { createElement as h } from "react";
import { useHostSnapshot } from "@perch/sdk";
import { sdk } from "./runtime.mjs";
import Storage from "./storage/main.js";
import Confirm from "./confirm/main.js";

sdk.drawConfirmationsInPlace(Confirm);

/** The web portals the dialog into the page: the screen's own box is the whole window and draws nothing. */
const WINDOW = { width: "100%", height: "100%" };

/** The stock screen with the core's latest scan: it follows every `storage.state`. */
function Bound(props) {
  const state = useHostSnapshot((perch) => perch.storageScan());
  const available = useHostSnapshot((perch) => perch.coreCan("storage.v1"));
  return h(Storage, { ...props, state: state ?? null, available: !!available });
}

function props() {
  const send = (kind, args = {}) => { runningHost().send(kind, args); };
  return {
    onClose: () => closeWith(null),
    scan: () => send("storage.scan"),
    cancel: () => send("storage.cancel"),
    clean: (ids) => send("storage.clean", { ids: [...ids].map(String) }),
    openPermissions: () => { closeWith(null); runningHost().command("global.settings", { page: "permissions" }); },
  };
}

export default screen("storage", Bound, { container: WINDOW, keyboard: true, props });
