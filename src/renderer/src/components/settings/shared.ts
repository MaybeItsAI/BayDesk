export type SettingsTab =
  | "appearance"
  | "interface"
  | "files"
  | "tags"
  | "api"
  | "about";

export type ToastFn = (msg: string, tone?: "success" | "warn" | "error") => void;

export const TAB_TITLES: Record<SettingsTab, string> = {
  appearance: "外观",
  interface: "界面",
  files: "文件",
  tags: "标签",
  api: "接口",
  about: "关于",
};

export function formatShortcutLabel(acc: string, isMac: boolean): string {
  return isMac
    ? acc.replace(/CommandOrControl/gi, "Cmd")
    : acc.replace(/CommandOrControl/gi, "Ctrl");
}

export function getFolderDisplayName(fullPath: string): string {
  const parts = fullPath.replace(/\\/g, "/").split("/").filter(Boolean);
  if (parts.length <= 2) return fullPath;
  return `${parts[parts.length - 2]} / ${parts[parts.length - 1]}`;
}

export function getPlatformLabel(platform: string): string {
  if (platform === "darwin") return "macOS";
  if (platform === "win32") return "Windows";
  return "Linux";
}
