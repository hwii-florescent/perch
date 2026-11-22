// sources/telegram.tsx of Perch's stock screen "stock:settings-bots", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx } from "react/jsx-runtime";
//! Settings > Bots, the Telegram source: how to make the bot and find who may ask it, and what its last read found
//! wrong (a webhook on the token, a refused token, another program reading it), in the core's words.
import { cn, SettingRow, settingsClass } from "@perch/sdk";
export default function TelegramSource({ bot }) {
    const { muted } = settingsClass;
    const problem = bot?.sourceProblems?.telegram;
    return _jsx(SettingRow, {
        testId: "bot-telegram-help",
        title: "Telegram setup",
        description: "Make a bot with @BotFather and give Perch its token, and let no other program read that token. People message it directly, or mention it or reply to it in a group it was added to. In a group, Telegram's Privacy Mode (on for a new bot) holds back messages that only mention the bot: for mentions to arrive, turn it off in @BotFather (/setprivacy, Disable), then remove the bot from the group and add it again. Replies to the bot arrive either way. To find someone's user id, have them message the bot: Perch turns them away and the bot's chat shows their id.",
        children: problem && _jsx("span", {
            className: cn(muted, "max-w-[18rem] text-[0.75rem] text-red"),
            role: "alert",
            "data-testid": "bot-problem-telegram",
            children: problem
        })
    });
}
