import type { BayDeskStore } from "../store";
import type { WindowManager } from "../windows";

export interface IpcContext {
  store: BayDeskStore;
  windows: WindowManager;
  registerShortcut: (accelerator: string) => { ok: boolean; message?: string };
}
