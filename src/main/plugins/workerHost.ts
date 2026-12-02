import { fork } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { HostToWorkerMessage, WorkerToHostMessage } from "../../shared/pluginProtocol.ts";

export interface PluginWorkerProcess {
  readonly runtimeMode: "utilityProcess" | "childProcess";
  send(msg: HostToWorkerMessage): void;
  onMessage(listener: (msg: WorkerToHostMessage) => void): void;
  onExit(listener: (code: number | null, signal?: string | null) => void): void;
  kill(): void;
  getRecentStderr(): string;
}

export interface SpawnWorkerOptions {
  pluginId: string;
  cwd: string;
  bootstrapPath?: string;
}

function getModuleDir(): string {
  if (typeof __dirname === "string" && __dirname.length > 0) {
    return __dirname;
  }
  return dirname(fileURLToPath(import.meta.url));
}

export function resolveWorkerBootstrapPath(): string {
  const baseDir = getModuleDir();
  const candidates = [
    join(baseDir, "pluginWorkerBootstrap.js"),
    join(baseDir, "workerBootstrap.js"),
    join(baseDir, "workerBootstrap.ts"),
    join(baseDir, "plugins", "workerBootstrap.ts"),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return candidates[0];
}

interface ElectronUtilityProcessLike {
  stdout?: NodeJS.ReadableStream | null;
  stderr?: NodeJS.ReadableStream | null;
  postMessage(message: unknown): void;
  kill(): boolean;
  on(event: "message", listener: (msg: unknown) => void): void;
  on(event: "exit", listener: (code: number) => void): void;
}

interface ElectronUtilityProcessApi {
  fork(
    modulePath: string,
    args?: string[],
    options?: {
      cwd?: string;
      env?: NodeJS.ProcessEnv;
      serviceName?: string;
      stdio?: "pipe" | "inherit" | "ignore";
    }
  ): ElectronUtilityProcessLike;
}

function tryGetElectronUtilityProcess(): ElectronUtilityProcessApi | null {
  if (!process.versions.electron) return null;
  try {
    const req = createRequire(
      typeof __filename === "string" && __filename ? __filename : import.meta.url
    );
    const electron = req("electron") as { utilityProcess?: ElectronUtilityProcessApi };
    return electron.utilityProcess ?? null;
  } catch {
    // Non-Electron runtime falls back to Node child_process.fork
    return null;
  }
}

/**
 * Spawns an isolated plugin worker process.
 * - Inside Electron: uses Electron's native `utilityProcess.fork` for lifecycle management
 *   and crash isolation without requiring an external system Node binary.
 * - Inside pure Node tests: uses `child_process.fork` with the exact same IPC protocol.
 */
export function spawnPluginWorker(options: SpawnWorkerOptions): PluginWorkerProcess {
  const bootstrap = options.bootstrapPath ?? resolveWorkerBootstrapPath();
  const stderrChunks: string[] = [];
  const appendStderr = (chunk: Buffer | string) => {
    const text = typeof chunk === "string" ? chunk : chunk.toString("utf-8");
    if (!text) return;
    stderrChunks.push(text);
    while (stderrChunks.length > 20) stderrChunks.shift();
  };

  const electronUp = tryGetElectronUtilityProcess();
  if (electronUp) {
    const proc = electronUp.fork(bootstrap, [], {
      cwd: options.cwd,
      serviceName: `baydesk-plugin:${options.pluginId}`,
      stdio: "pipe",
      env: {
        ...process.env,
        BAYDESK_PLUGIN_ID: options.pluginId,
      },
    });

    proc.stderr?.on("data", appendStderr);

    return {
      runtimeMode: "utilityProcess",
      send: (msg) => {
        try {
          proc.postMessage(msg);
        } catch {
          // Process already exited; host exit handler handles cleanup
        }
      },
      onMessage: (listener) => {
        proc.on("message", (raw) => {
          if (raw && typeof raw === "object") {
            listener(raw as WorkerToHostMessage);
          }
        });
      },
      onExit: (listener) => {
        proc.on("exit", (code) => listener(code, null));
      },
      kill: () => {
        try {
          proc.kill();
        } catch {
          // Already terminated
        }
      },
      getRecentStderr: () => stderrChunks.join("").trim(),
    };
  }

  // Node.js child_process.fork adapter (used by node --test and headless verification)
  const child = fork(bootstrap, [], {
    cwd: options.cwd,
    stdio: ["ignore", "pipe", "pipe", "ipc"],
    env: {
      ...process.env,
      BAYDESK_PLUGIN_ID: options.pluginId,
    },
  });

  child.stderr?.on("data", appendStderr);

  return {
    runtimeMode: "childProcess",
    send: (msg) => {
      try {
        if (child.connected) child.send(msg);
      } catch {
        // Channel already closed
      }
    },
    onMessage: (listener) => {
      child.on("message", (raw) => {
        if (raw && typeof raw === "object") {
          listener(raw as WorkerToHostMessage);
        }
      });
    },
    onExit: (listener) => {
      child.on("exit", (code, signal) => listener(code, signal));
    },
    kill: () => {
      try {
        child.kill("SIGKILL");
      } catch {
        // Already terminated
      }
    },
    getRecentStderr: () => stderrChunks.join("").trim(),
  };
}
