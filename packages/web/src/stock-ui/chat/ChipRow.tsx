import { useRef, useState } from "react";
import { cn, useDismissOnOutsideClick, type NativeUiTask, type NativeUiTaskList } from "@perch/sdk";
import { CheckIcon } from "./icons";
import { CHAT_COLUMN } from "./look";

/** One chip of the row: a soft pill, a step lighter while its popover is open (DECISIONS 2026-11-21, chat redesign). */
export const CHIP = "inline-flex h-[26px] max-w-full cursor-pointer items-center gap-1.5 rounded-full bg-surface-0 px-2.5 text-[12.5px] whitespace-nowrap text-fg [border:0] [font:inherit] hover:bg-surface-1 aria-expanded:bg-surface-1 disabled:cursor-not-allowed disabled:opacity-60";

const STATUS_WORDS: Record<NativeUiTask["status"], string> = { completed: "Completed", in_progress: "In progress", pending: "Pending" };
/** An in-progress task reads in its present tense when the agent gave one. */
const taskLabel = (task: NativeUiTask) => task.status === "in_progress" && task.activeForm ? task.activeForm : task.content;

function Marker({ status }: { status: NativeUiTask["status"] }) {
  if (status === "completed") return <CheckIcon size={13} className="mt-[0.2rem] shrink-0 text-green" />;
  return <span aria-hidden className={cn("mt-[0.3rem] size-[0.6rem] shrink-0 rounded-full border border-solid", status === "in_progress" ? "border-accent bg-accent" : "border-subtext-0")} />;
}

/** What the Tasks chip says: the task in progress in its present tense, else "Tasks", then done of all. */
export function tasksChipLabel(list: NativeUiTaskList): { name: string; count: string; done: number } {
  const done = list.tasks.filter((task) => task.status === "completed").length;
  const active = list.tasks.find((task) => task.status === "in_progress");
  return { name: active ? taskLabel(active) : "Tasks", count: `${done}/${list.tasks.length}`, done };
}

/** The agent's own to-do list as one chip; its popover is the list. The core reads it from the agent's plan calls
 * (`native_ui/tasks.rs`); this only draws it. */
export function TasksChip({ list }: { list: NativeUiTaskList }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  useDismissOnOutsideClick(open, setOpen, anchor, popover);
  const { name, count, done } = tasksChipLabel(list);
  return <div ref={anchor} className="relative min-w-0" data-testid="native-cli-tasks">
    <button type="button" className={CHIP} aria-expanded={open} aria-label={`Tasks, ${done} of ${list.tasks.length} completed`} title={`${done} of ${list.tasks.length} completed`} data-testid="native-cli-tasks-chip" onClick={() => setOpen(!open)}>
      <span className="min-w-0 truncate">{name}</span><span className="text-subtext-0">{count}</span>
    </button>
    {open && <div ref={popover} className="absolute bottom-full left-0 z-10 mb-1 max-h-[50vh] w-[min(26rem,80vw)] overflow-y-auto rounded-soft bg-panel-bg p-2 text-[13px] shadow-[0_8px_32px_rgba(0,0,0,0.35)]" data-testid="native-cli-tasks-popover">
      <ul aria-label="Tasks" className="m-0 flex list-none flex-col gap-1 p-0">
        {list.tasks.map((task, index) => <li key={`${task.content}:${index}`} className={cn("flex items-start gap-1.5", task.status === "in_progress" && "font-medium")}>
          <Marker status={task.status} />
          <span className="sr-only">{STATUS_WORDS[task.status]}: </span>
          <span className={cn("min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]", task.status === "completed" && "text-subtext-0 line-through")}>{taskLabel(task)}</span>
        </li>)}
      </ul>
    </div>}
  </div>;
}

/** The chip row on the composer's top edge: the agent's tasks at the left, Pending decisions (the lead's suggested
 * tasks and the messages held for the person, counted together) at the right. Nothing at all when both are empty. */
export function ChipRow({ tasks, decisions, onDecisions }: { tasks?: NativeUiTaskList; decisions: number; onDecisions: () => void }) {
  if (!tasks?.tasks.length && !decisions) return null;
  return <div className={cn(CHAT_COLUMN, "mb-1.5 min-h-7 flex-row items-center gap-2")} data-testid="native-cli-chips">
    {tasks && tasks.tasks.length > 0 && <TasksChip list={tasks} />}
    {decisions > 0 && <button type="button" className={cn(CHIP, "ml-auto")} data-testid="native-cli-decisions-chip" onClick={onDecisions}><span>Pending decisions</span><span className="text-subtext-0">({decisions})</span></button>}
  </div>;
}
