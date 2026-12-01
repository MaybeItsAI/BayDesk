import type { IpcContext } from "./context";
import { registerFileIpcHandlers } from "./files";
import { registerProfileIpcHandlers } from "./profile";
import { registerSettingsIpcHandlers } from "./settings";
import { registerTaskIpcHandlers } from "./tasks";
import { registerWindowIpcHandlers } from "./window";

export function registerAllIpcHandlers(ctx: IpcContext): void {
  registerWindowIpcHandlers(ctx);
  registerTaskIpcHandlers(ctx);
  registerFileIpcHandlers(ctx);
  registerProfileIpcHandlers(ctx);
  registerSettingsIpcHandlers(ctx);
}
