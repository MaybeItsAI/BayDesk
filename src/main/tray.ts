import { Menu, Tray } from "electron";

export interface TrayCallbacks {
  icon: Electron.NativeImage;
  onShowMain: () => void;
  onToggleLauncher: () => void;
  onQuit: () => void;
}

export function setupTray(params: TrayCallbacks): Tray | null {
  try {
    const tray = new Tray(params.icon);
    tray.setToolTip("BayDesk — 校园智能效率看板");
    const menu = Menu.buildFromTemplate([
      { label: "打开主看板", click: params.onShowMain },
      { label: "唤出快捷悬浮框", click: params.onToggleLauncher },
      { type: "separator" },
      { label: "退出 BayDesk", click: params.onQuit },
    ]);
    tray.setContextMenu(menu);
    tray.on("click", params.onShowMain);
    return tray;
  } catch {
    // 无系统托盘环境（部分精简 Linux 桌面）时平稳降级为直接关闭退出
    return null;
  }
}
