import { globalShortcut } from "electron";
import type { BayDeskStore } from "./store";

export function registerAppShortcut(
  store: BayDeskStore,
  accelerator: string,
  onTrigger: () => void
): { ok: boolean; message?: string } {
  try {
    globalShortcut.unregisterAll();
    const ok = globalShortcut.register(accelerator, onTrigger);
    if (ok) {
      store.setShortcutStatus(true);
      return { ok: true };
    }
    const msg =
      process.platform === "linux"
        ? `全局快捷键 ${accelerator} 注册失败（Linux Wayland 下系统可能限制应用全局热键），可通过托盘图标或主窗口按钮一键唤出悬浮框。`
        : `全局快捷键 ${accelerator} 与系统或其他应用冲突，请在设置中更换组合键，或使用托盘图标唤出。`;
    store.setShortcutStatus(false, msg);
    return { ok: false, message: msg };
  } catch (err) {
    const msg = `快捷键格式无效或系统不支持：${err instanceof Error ? err.message : String(err)}`;
    store.setShortcutStatus(false, msg);
    return { ok: false, message: msg };
  }
}
