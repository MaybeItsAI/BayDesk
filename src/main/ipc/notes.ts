import { randomUUID } from "node:crypto";
import { ipcMain } from "electron";
import type { ScratchpadNote, UpsertNotePayload } from "../../shared/types";
import type { IpcContext } from "./context";

export function registerNotesIpcHandlers(
  ctx: Pick<IpcContext, "store" | "windows">
): void {
  ipcMain.handle("notes:upsert", (_e, payload: UpsertNotePayload): ScratchpadNote => {
    const id = payload.id?.trim() || `note-${randomUUID()}`;
    const existing = ctx.store.getNotes().find((n) => n.id === id);
    const content = typeof payload.content === "string" ? payload.content : "";
    const rawTitle = typeof payload.title === "string" ? payload.title.trim() : "";
    const firstLine = content
      .split(/\r?\n/)
      .map((line) => line.replace(/^#+\s*/, "").trim())
      .find(Boolean);
    const title = rawTitle || firstLine?.slice(0, 32) || "未命名便签";

    const next: ScratchpadNote = {
      id,
      title,
      content,
      course:
        payload.course !== undefined
          ? payload.course?.trim() || null
          : (existing?.course ?? null),
      pinned:
        payload.pinned !== undefined ? Boolean(payload.pinned) : Boolean(existing?.pinned),
      updatedAt: new Date().toISOString(),
    };

    const saved = ctx.store.upsertNote(next);
    ctx.windows.broadcastState();
    return saved;
  });

  ipcMain.handle("notes:delete", (_e, id: string) => {
    const ok = ctx.store.deleteNote(id);
    if (ok) {
      ctx.windows.broadcastState();
    }
    return { ok };
  });
}
