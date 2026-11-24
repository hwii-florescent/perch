/**
 * SubSessionsSettings.tsx: the Sub-sessions settings section. The page is `stock:settings-sub-sessions`
 * (`stock-ui/settings-sub-sessions/main.tsx`) or the person's package chosen for it; this file binds it to the store:
 * the saved settings, the models each installed agent offers, and the one way a page writes a setting. The phone keeps
 * Perch's own page.
 */
import { useEffect } from "react";
import type { PerchSettings, SettingsChange, SubSessionsSettingsProps } from "@perch/sdk";
import type { SettingsPatch } from "@perch/shared";
import { usePerchStore } from "../store";
import { useIsMobileWidth } from "../responsive";
import SubSessionsPage from "../stock-ui/settings-sub-sessions/main";
import { StockRoute } from "./mod-root";

export function SubSessionsSettings() {
  const settings = usePerchStore((s) => s.settings) as PerchSettings | null;
  const save = usePerchStore((s) => s.updateSettings);
  const connected = usePerchStore((s) => s.connected);
  const fetchHarnessModels = usePerchStore((s) => s.fetchHarnessModels);
  const harnessModels = usePerchStore((s) => s.harnessModels);
  const isMobile = useIsMobileWidth();
  useEffect(() => { fetchHarnessModels(); }, [connected, fetchHarnessModels]);
  const props: SubSessionsSettingsProps = {
    settings,
    models: Object.fromEntries((harnessModels ?? []).map((harness) => [harness.id, harness.models])),
    actions: { updateSettings: (change: SettingsChange) => save(change as SettingsPatch) },
  };
  return <StockRoute name="settings-sub-sessions" props={props} stock={SubSessionsPage} exact={isMobile} />;
}
