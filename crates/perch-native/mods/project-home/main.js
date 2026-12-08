// The web app's stock Project home, unchanged (`project-home/` is the app's own export of
// `packages/web/src/stock-ui/project-home`), on the native React runtime: the window draws this mod in the main area
// where the start page would be once `project.home` (the sidebar's project menu) asks for it, with `perch.props()`
// `{projectId, name}`. As the web's `ProjectHomeTab`, it asks the core for the groups (`project.overview.get`) on
// mount and again a moment after the sidebar's data moves, opens a thread's session (`session.open`), and opens the
// Project's Instructions and memory dialogs.
//
// The runtime files beside this one are `mods/react-runtime/`, which the mod host writes into this folder;
// `project-home/` is written by `mods-runtime/react/build.mjs`. To change it, copy this folder from
// `<native-mods>/.stock/project-home/` to `<native-mods>/project-home/` and edit the plain JS there; it reloads on save.
import { createElement as h, Fragment, useEffect, useState } from "react";
import { InstructionsDialog, MemoryDialog, useNavigation } from "@perch/sdk";
import { screen } from "./screen.js";
import { runningHost } from "./host.js";
import ProjectHome from "./project-home/main.js";

/** The main area's box: the page is a column that fills it. */
const AREA = { display: "flex", flexDirection: "column", width: "100%", height: "100%" };
/** The sidebar's updates arrive in bursts; one ask follows the last of them (the web's `SETTLE_MS`). */
const SETTLE_MS = 250;

function Home({ projectId, name }) {
  // ponytail: asks again on any change of the sidebar's data, not only this Project's sessions (the web's
  // `overviewSignature`); the answer is small and the ask settles first.
  const navigation = useNavigation();
  const [answer, setAnswer] = useState({ projectId, groups: [] });
  const [dialog, setDialog] = useState(null);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      runningHost().ask("project.overview.get", { projectId }).then((got) => {
        if (current && got && Array.isArray(got.groups)) setAnswer({ projectId, groups: got.groups, error: got.error });
      }, () => {});
    }, SETTLE_MS);
    return () => { current = false; clearTimeout(timer); };
  }, [projectId, navigation]);
  const shown = answer.projectId === projectId ? answer : { groups: [] };
  return h(Fragment, null,
    h(ProjectHome, {
      projectId, name, groups: shown.groups, ...(shown.error ? { error: shown.error } : {}),
      onOpen: (id) => { void runningHost().command("session.open", { id }); },
      onInstructions: () => setDialog("instructions"),
      onMemory: () => setDialog("memory"),
    }),
    dialog === "instructions" && h(InstructionsDialog, { scope: "project", id: projectId, name, onClose: () => setDialog(null) }),
    dialog === "memory" && h(MemoryDialog, { projectId, name, onClose: () => setDialog(null) }));
}

function props(raw) {
  return { projectId: String(raw.projectId ?? ""), name: String(raw.name ?? raw.projectId ?? "") };
}

export default screen("project-home", Home, { container: AREA, props, keyboard: "in-flow" });
