//! Settings > Bots, the Telegram source: how to make the bot and find who may ask it, and what its last read found
//! wrong (a webhook on the token, a refused token, another program reading it), in the core's words.
import { cn, SettingRow, settingsClass, type SettingsBot } from "@perch/sdk";

export default function TelegramSource({ bot }: { bot?: SettingsBot }) {
  const { muted } = settingsClass;
  const problem = bot?.sourceProblems?.telegram;
  return <SettingRow testId="bot-telegram-help" title="Telegram setup"
    description="Make a bot with @BotFather and give Perch its token. People message it directly, or mention it or reply to it in a group it was added to. To find someone's user id, have them message the bot: Perch turns them away and the bot's chat shows their id.">
    {problem && <span className={cn(muted, "max-w-[18rem] text-[0.75rem] text-red")} role="alert" data-testid="bot-problem-telegram">{problem}</span>}
  </SettingRow>;
}
