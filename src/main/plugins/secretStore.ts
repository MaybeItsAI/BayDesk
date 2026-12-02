import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type {
  PluginSecretFieldStatus,
  PluginSecretStorageMode,
} from "../../shared/pluginTypes.ts";
import type { SecretCipher } from "../store.ts";

interface EncryptedSecretsFile {
  version: 1;
  encrypted: Record<string, string>;
}

/**
 * Host-managed secret store for plugins.
 * - Uses Electron safeStorage (via SecretCipher) to persist ciphertext on disk when available.
 * - When secure OS storage is unavailable, secrets are strictly kept in memory for the current
 *   session only and NEVER written in plaintext to disk.
 * - Tracks stored secret values in memory so host logs and error messages redact them.
 */
export class PluginSecretStore {
  private readonly dataRoot: string;
  private readonly cipher: SecretCipher;
  private readonly sessionSecrets = new Map<string, Map<string, string>>();
  private readonly knownSecretValues = new Set<string>();

  constructor(pluginsRootDir: string, cipher: SecretCipher) {
    this.dataRoot = join(pluginsRootDir, "data");
    this.cipher = cipher;
  }

  private secretFilePath(pluginId: string): string {
    return join(this.dataRoot, pluginId, "secrets.json");
  }

  isSecureStorageAvailable(): boolean {
    return this.cipher.isAvailable();
  }

  private readEncryptedFile(pluginId: string): EncryptedSecretsFile {
    const file = this.secretFilePath(pluginId);
    if (!existsSync(file)) {
      return { version: 1, encrypted: {} };
    }
    try {
      const parsed = JSON.parse(readFileSync(file, "utf-8")) as Partial<EncryptedSecretsFile>;
      if (parsed && typeof parsed.encrypted === "object" && parsed.encrypted !== null) {
        const clean: Record<string, string> = {};
        for (const [k, v] of Object.entries(parsed.encrypted)) {
          if (typeof k === "string" && typeof v === "string") {
            clean[k] = v;
          }
        }
        return { version: 1, encrypted: clean };
      }
    } catch {
      // Corrupted secret file safely treated as empty so startup is never blocked
    }
    return { version: 1, encrypted: {} };
  }

  private writeEncryptedFile(pluginId: string, payload: EncryptedSecretsFile): void {
    const file = this.secretFilePath(pluginId);
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(payload, null, 2), "utf-8");
    renameSync(tmp, file);
  }

  private trackRedactionValue(value: string): void {
    const clean = value.trim();
    if (clean.length >= 4) {
      this.knownSecretValues.add(clean);
    }
  }

  setSecret(
    pluginId: string,
    key: string,
    value: string
  ): { storageMode: PluginSecretStorageMode } {
    const cleanKey = key.trim();
    const cleanVal = value.trim();
    if (!cleanKey) {
      return { storageMode: "none" };
    }
    if (!cleanVal) {
      this.deleteSecret(pluginId, cleanKey);
      return { storageMode: "none" };
    }

    this.trackRedactionValue(cleanVal);

    if (this.cipher.isAvailable()) {
      try {
        const fileData = this.readEncryptedFile(pluginId);
        fileData.encrypted[cleanKey] = this.cipher.encrypt(cleanVal);
        this.writeEncryptedFile(pluginId, fileData);
        this.sessionSecrets.get(pluginId)?.delete(cleanKey);
        return { storageMode: "encrypted" };
      } catch {
        // Encryption error falls back strictly to session memory, never plaintext disk
      }
    }

    let bucket = this.sessionSecrets.get(pluginId);
    if (!bucket) {
      bucket = new Map<string, string>();
      this.sessionSecrets.set(pluginId, bucket);
    }
    bucket.set(cleanKey, cleanVal);
    return { storageMode: "session-only" };
  }

  getSecret(
    pluginId: string,
    key: string
  ): { value: string | null; storageMode: PluginSecretStorageMode } {
    const cleanKey = key.trim();
    if (!cleanKey) return { value: null, storageMode: "none" };

    const sessionVal = this.sessionSecrets.get(pluginId)?.get(cleanKey);
    if (sessionVal !== undefined) {
      this.trackRedactionValue(sessionVal);
      return { value: sessionVal, storageMode: "session-only" };
    }

    const fileData = this.readEncryptedFile(pluginId);
    const enc = fileData.encrypted[cleanKey];
    if (enc && this.cipher.isAvailable()) {
      try {
        const plain = this.cipher.decrypt(enc);
        this.trackRedactionValue(plain);
        return { value: plain, storageMode: "encrypted" };
      } catch {
        // Keychain changed or ciphertext invalid; avoid throwing raw crypto errors
        return { value: null, storageMode: "none" };
      }
    }

    return { value: null, storageMode: "none" };
  }

  hasSecret(pluginId: string, key: string): PluginSecretFieldStatus {
    const cleanKey = key.trim();
    if (!cleanKey) return { present: false, storageMode: "none" };
    if (this.sessionSecrets.get(pluginId)?.has(cleanKey)) {
      return { present: true, storageMode: "session-only" };
    }
    const fileData = this.readEncryptedFile(pluginId);
    if (fileData.encrypted[cleanKey] && this.cipher.isAvailable()) {
      return { present: true, storageMode: "encrypted" };
    }
    return { present: false, storageMode: "none" };
  }

  deleteSecret(pluginId: string, key: string): void {
    const cleanKey = key.trim();
    if (!cleanKey) return;
    this.sessionSecrets.get(pluginId)?.delete(cleanKey);
    const file = this.secretFilePath(pluginId);
    if (existsSync(file)) {
      const fileData = this.readEncryptedFile(pluginId);
      if (cleanKey in fileData.encrypted) {
        delete fileData.encrypted[cleanKey];
        if (Object.keys(fileData.encrypted).length === 0) {
          rmSync(file, { force: true });
        } else {
          this.writeEncryptedFile(pluginId, fileData);
        }
      }
    }
  }

  clearPluginSecrets(pluginId: string): void {
    this.sessionSecrets.delete(pluginId);
    const file = this.secretFilePath(pluginId);
    if (existsSync(file)) {
      rmSync(file, { force: true });
    }
  }

  redactSecrets(text: string): string {
    let out = text;
    for (const secret of this.knownSecretValues) {
      if (secret && out.includes(secret)) {
        out = out.split(secret).join("***REDACTED***");
      }
    }
    return out;
  }
}
