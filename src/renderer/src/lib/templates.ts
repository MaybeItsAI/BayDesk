import type { ProfileField } from "../../../shared/types";

export function renderLocalTemplate(body: string, fields: ProfileField[]): string {
  const map = new Map(fields.map((f) => [f.key.trim().toUpperCase(), f.value]));
  return body.replace(/\{\{\s*([A-Z0-9_]+)\s*\}\}/gi, (match, key: string) => {
    const found = map.get(key.toUpperCase());
    return found !== undefined ? found : match;
  });
}

export function cleanTemplateTitle(name: string): string {
  return name.replace(/[（(][^）)]*本地[^）)]*[）)]/g, "").trim() || name;
}
