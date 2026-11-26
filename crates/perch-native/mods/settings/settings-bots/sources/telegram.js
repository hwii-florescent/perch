// sources/telegram.tsx of Perch's stock screen "stock:settings-bots", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx } from "react/jsx-runtime";
//! Settings > Bots, the Telegram source: how to make the bot and find who may ask it. What its last read found wrong
//! (a webhook on the token, a refused token, another program reading it) is the source's status row (`main.tsx`).
import { SettingRow } from "@perch/sdk";
export default function TelegramSource() {
    return _jsx(SettingRow, {
        testId: "bot-telegram-help",
        title: "Telegram setup",
        description: "Make a bot with @BotFather and paste its token below; no other program may read that token. For mentions in a group, turn off Privacy Mode (/setprivacy, Disable), then add the bot to the group again. Someone not on the list who messages the bot is turned away, and the bot's chat shows their id."
    });
}
