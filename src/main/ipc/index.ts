import type { IpcContext } from "./context";
import { registerDataTransferIpcHandlers } from "./dataTransfer";
import { registerFileIpcHandlers } from "./files";
import { registerNotesIpcHandlers } from "./notes";
import { registerPluginIpcHandlers } from "./plugins";
import { registerProfileIpcHandlers } from "./profile";
import { registerScheduleIpcHandlers } from "./schedule";
import { registerSettingsIpcHandlers } from "./settings";
import { registerTaskIpcHandlers } from "./tasks";
import { registerWindowIpcHandlers } from "./window";

export function registerAllIpcHandlers(ctx: IpcContext): void {
  registerWindowIpcHandlers(ctx);
  registerTaskIpcHandlers(ctx);
  registerFileIpcHandlers(ctx);
  registerNotesIpcHandlers(ctx);
  registerProfileIpcHandlers(ctx);
  registerScheduleIpcHandlers(ctx);
  registerDataTransferIpcHandlers(ctx);
  registerSettingsIpcHandlers(ctx);
  registerPluginIpcHandlers(ctx);
}
