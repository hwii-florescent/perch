//! Notifications settings, the stock screen `stock:settings-notifications`: sound and how alerts are delivered, the
//! system notification permission, and the usage alerts. (The sub-session limits and summary models are
//! `stock:settings-sub-sessions`.) Settings > Notifications shows it (the phone keeps Perch's own); or the person's
//! package chosen for it (`perch mod use stock:settings-notifications <id>`) with the same props.
//!
//! The permission check and request (`permission`, `actions.notification`, which never run twice at once) and every
//! write are Perch's, and so is what choosing "System notifications" does (`actions.setToastDelivery` also asks for
//! permission). The rows are `SettingsGroup` and `SettingRow` from `@perch/sdk`.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:settings-notifications` copies. It may import only `react`, `react-dom`, `@perch/sdk` and
//! files beside it (docs/MOD-SDK.md).
import { useEffect, useState } from "react";
import { Select, SettingRow, SettingsGroup, settingsClass, Switch, type NotificationsSettingsProps } from "@perch/sdk";

type Props = NotificationsSettingsProps;
type DeliveryMode = "off" | "app" | "system";

function Delivery({ settings, native, permission: status, pending, error, testResult, actions }: Props) {
  // Local optimistic mirrors of the saved values: the control flips the instant the user acts, not after the
  // settings.update round-trip (and does not briefly "un-toggle" if a stale settings.current lands after the click).
  const [soundEnabled, setSoundEnabled] = useState(settings?.soundEnabled ?? false);
  const [toastDelivery, setToastDelivery] = useState<DeliveryMode>((settings?.toastDelivery as DeliveryMode | undefined) ?? "app");
  useEffect(() => {
    if (!settings) return;
    setSoundEnabled(settings.soundEnabled ?? false);
    setToastDelivery((settings.toastDelivery as DeliveryMode | undefined) ?? "app");
  }, [settings?.soundEnabled, settings?.toastDelivery]);

  const permission = status?.permission;
  const permissionText = permission === "granted"
    ? native && (!status?.alerts || status.alertStyle === "none")
      ? "Allowed, but macOS banners are off. In System Settings → Notifications → perch, choose Banners or Alerts."
      : "Allowed. System notifications can be sent from this app."
    : permission === "denied" ? native
      ? "Blocked by macOS. Enable Allow Notifications for perch in System Settings."
      : "Blocked by your browser. Change this site's notification permission in browser settings."
    : permission === "default" ? "Not requested. Allow notifications to receive system alerts."
    : permission === "provisional" ? "Quiet delivery only. Allow notifications to request banners and alerts."
    : permission === "unsupported" ? "System notifications are not supported in this browser. In-app alerts still work."
    : pending ? "Checking notification permission…" : "Notification permission could not be verified. Try Refresh.";

  return (
    <SettingsGroup title="Alerts">
      <SettingRow title="Sound" description="Play a sound when a session finishes or needs attention.">
        <Switch label="Play a sound when a session finishes or needs attention" testId="settings-sound-enabled" checked={soundEnabled} onChange={(checked) => { setSoundEnabled(checked); actions.updateSettings({ soundEnabled: checked }); }} />
      </SettingRow>
      <SettingRow
        title="Notification delivery"
        description="In-app alerts also try system notifications while Perch is unfocused. Off disables visual alerts, not sound."
      >
        <Select
          className={settingsClass.select}
          testId="settings-toast-delivery"
          ariaLabel="Notification delivery"
          value={toastDelivery}
          onChange={(value) => { setToastDelivery(value as DeliveryMode); actions.setToastDelivery(value as DeliveryMode); }}
          options={[{ value: "off", label: "Off" }, { value: "app", label: "In-app" }, { value: "system", label: "System notifications" }]}
        />
      </SettingRow>
      <SettingRow title="Notification permission" description={<span role="status" data-testid="notification-permission-status">{permissionText}</span>}>
        {(permission === "default" || permission === "provisional") ? (
          <button type="button" className={settingsClass.primary} disabled={pending} onClick={() => actions.notification("request")}>Allow notifications</button>
        ) : native && (
          <button type="button" className={settingsClass.secondary} disabled={pending} onClick={() => actions.notification("settings")}>Open macOS Settings</button>
        )}
        <button type="button" className={settingsClass.secondary} disabled={pending} onClick={() => actions.notification("refresh")}>Refresh</button>
      </SettingRow>
      <SettingRow title="Test notification" description={testResult ?? "Send a system notification without running an agent or changing delivery preferences."}>
        <button type="button" className={settingsClass.secondary} disabled={pending || (permission !== "granted" && permission !== "provisional")} onClick={() => actions.notification("test")}>Send test</button>
      </SettingRow>
      {native && <p className={`${settingsClass.muted} pb-4`}>Sound is independent of macOS notification permission. Focus and notification summaries can delay or hide banners even when permission is allowed.</p>}
      {error && <p className="m-0 pb-4 text-[0.8rem] text-red" role="alert">Notification action failed: {error}</p>}
    </SettingsGroup>
  );
}

function Usage({ settings, actions }: Props) {
  return (
    <SettingsGroup title="Usage">
      <SettingRow title="Plan limit alert" description="Notify when a plan window crosses this share.">
        <Select
          className={settingsClass.select}
          testId="settings-usage-limit-alert"
          ariaLabel="Plan limit alert"
          disabled={!settings}
          value={String(settings?.usageLimitAlert ?? 80)}
          onChange={(value) => actions.updateSettings({ usageLimitAlert: Number(value) })}
          options={[{ value: "0", label: "Off" }, ...[50, 75, 80, 90, 95].map((percent) => ({ value: String(percent), label: `${percent}%` }))]}
        />
      </SettingRow>
      <SettingRow title="Daily spend alert" description="Notify once a day when API-equivalent spend passes this.">
        <Select
          className={settingsClass.select}
          testId="settings-usage-daily-budget"
          ariaLabel="Daily spend alert"
          disabled={!settings}
          value={String(settings?.usageDailyBudgetUsd ?? 0)}
          onChange={(value) => actions.updateSettings({ usageDailyBudgetUsd: Number(value) })}
          options={[{ value: "0", label: "Off" }, ...[5, 10, 25, 50, 100, 250].map((dollars) => ({ value: String(dollars), label: `$${dollars}` }))]}
        />
      </SettingRow>
    </SettingsGroup>
  );
}

export default function NotificationsSettings(props: Props) {
  return <><Delivery {...props} /><Usage {...props} /></>;
}
