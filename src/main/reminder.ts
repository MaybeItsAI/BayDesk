import { Notification } from "electron";
import { computeReminderPlan } from "./reminderCalc";
import type { BayDeskStore } from "./store";

export interface ReminderService {
  refresh: () => void;
  stop: () => void;
}

export function createReminderService(params: {
  store: BayDeskStore;
  onOpenTask: (taskId: string) => void;
  onUpdateTrayTooltip: (tooltip: string) => void;
}): ReminderService {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  function scheduleNext(delayMs: number | null): void {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (stopped) return;
    const waitMs = delayMs === null ? 15 * 60_000 : Math.min(delayMs, 15 * 60_000);
    timer = setTimeout(() => {
      timer = null;
      refresh();
    }, waitMs);
  }

  function refresh(): void {
    if (stopped) return;
    const plan = computeReminderPlan(
      params.store.getTasks(),
      params.store.getDefaultRemindMinutes()
    );
    params.onUpdateTrayTooltip(plan.trayTooltip);

    if (params.store.getRemindersEnabled() && Notification.isSupported()) {
      for (const item of plan.dueNow) {
        try {
          const notif = new Notification({
            title: item.title,
            body: item.body,
            silent: false,
          });
          notif.on("click", () => params.onOpenTask(item.task.id));
          notif.show();
          params.store.markTaskReminded(item.task.id, [item.reminderKey]);
        } catch {
        }
      }
    }

    scheduleNext(plan.nextTriggerDelayMs);
  }

  return {
    refresh,
    stop: () => {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}
