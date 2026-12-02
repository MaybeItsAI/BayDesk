import type { InboxWatcher } from "../inboxWatcher";
import type { PluginManager } from "../plugins/pluginManager";
import type { ReminderService } from "../reminder";
import type { BayDeskStore } from "../store";
import type { WindowManager } from "../windows";

export interface IpcContext {
  store: BayDeskStore;
  windows: WindowManager;
  reminders: ReminderService;
  inboxWatcher: InboxWatcher;
  plugins: PluginManager;
  registerShortcut: (accelerator: string) => { ok: boolean; message?: string };
}
