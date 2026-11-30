// sources/slack.tsx of Perch's stock screen "stock:settings-bots", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
//! The Slack source's setup in Settings > Bots: the app manifest to paste into Slack (one Slack app per bot, Socket
//! Mode, the scopes and events the core's connector reads, `crates/perch-core/src/bots/sources/slack.rs`) and where
//! each token comes from. Registered by one line in `main.tsx`.
import { buttonClass, cn, CopyButton, settingsClass } from "@perch/sdk";
/** The bot's Slack app, as Slack's "From a manifest" takes it. */
export function slackManifest(name) {
    const shown = name.trim().slice(0, 35) || "Perch bot";
    return JSON.stringify({
        display_information: { name: shown, description: "A Perch bot" },
        features: {
            bot_user: { display_name: shown, always_online: true },
            app_home: { messages_tab_enabled: true, messages_tab_read_only_enabled: false },
        },
        oauth_config: {
            scopes: {
                bot: ["app_mentions:read", "channels:history", "channels:read", "chat:write", "files:write", "groups:history", "groups:read",
                    "im:history", "im:read", "mpim:history", "mpim:read", "users:read"],
            },
        },
        settings: {
            event_subscriptions: { bot_events: ["app_mention", "message.im"] },
            socket_mode_enabled: true,
            org_deploy_enabled: false,
            token_rotation_enabled: false,
        },
    }, null, 2);
}
export function SlackSetup({ name }) {
    const { muted } = settingsClass;
    const manifest = slackManifest(name);
    return _jsxs("div", {
        "data-testid": "bot-slack-setup",
        className: "flex flex-col gap-2 py-2",
        children: [
            _jsxs("ol", {
                className: cn(muted, "list-decimal pl-5"),
                children: [
                    _jsx("li", { children: "At api.slack.com/apps, choose Create New App, then From a manifest, pick the workspace and paste the manifest below." }),
                    _jsx("li", { children: "Install the app to the workspace, then paste its Bot User OAuth Token (xoxb-\u2026) as the Slack bot token." }),
                    _jsx("li", { children: "Under Basic Information, App-Level Tokens, generate a token with the connections:write scope and paste it (xapp-\u2026) as the Slack app-level token." }),
                    _jsx("li", { children: "Invite the bot to a channel to mention it there; people can also message it directly. A member id is in a person's Slack profile, under Copy member ID." })
                ]
            }),
            _jsxs("div", {
                className: "flex items-center justify-between",
                children: [
                    _jsx("span", {
                        className: muted,
                        children: "App manifest"
                    }),
                    _jsx(CopyButton, {
                        text: manifest,
                        label: "Copy manifest",
                        testId: "bot-slack-manifest-copy",
                        className: buttonClass({ size: "sm" })
                    })
                ]
            }),
            _jsx("pre", {
                "data-testid": "bot-slack-manifest",
                className: "max-h-[16rem] overflow-auto rounded bg-surface-0 p-2 text-[0.72rem]",
                children: manifest
            })
        ]
    });
}
