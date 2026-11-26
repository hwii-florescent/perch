// The web app's stock Navigator (the command palette), unchanged (`navigator/` is the app's own export of
// `packages/web/src/stock-ui/navigator`), on the native React runtime: the window opens this mod as its `navigator`
// screen over the whole window, with the web's props (`perch.props()`), and acts on the result it closes with. Saving
// or forgetting a command is the one action that keeps it open, as on the web: the screen asks the core itself.
// Every element the parity table names (`e2e/native-parity/named-elements.json`) has that name as its id.
//
// The runtime files beside this one are `mods/react-runtime/`, which the mod host writes into this folder; `navigator/`
// is written by `mods-runtime/react/build.mjs`. To change the Navigator, copy this folder from
// `<native-mods>/.stock/navigator/` to `<native-mods>/navigator/` and edit the plain JS there; it reloads on save.
import { resultProps, screen } from "./screen.js";
import Navigator from "./navigator/main.js";

/** The web portals the palette into the page: the screen's own box is the whole window and draws nothing. */
const WINDOW = { width: "100%", height: "100%" };

/** `resultProps`, with `saveCommands` answered here: it settles as the web's does, and the palette stays. */
const props = (raw, host) => {
  const base = resultProps(raw);
  const saveCommands = async (commands) => {
    const answer = await host.ask("project.commands", { projectId: raw.workspace?.projectId, commands });
    if (!answer) throw new Error("The core did not confirm the saved commands.");
    // The core's refusal in its own words, as the web shows it.
    if (answer.error) throw new Error(answer.error.replace(/^`perch\.ask`: /, ""));
  };
  return { ...base, actions: new Proxy({}, { get: (_, action) => (action === "saveCommands" ? saveCommands : base.actions[action]) }) };
};

export default screen("navigator", Navigator, { container: WINDOW, keyboard: true, props });
