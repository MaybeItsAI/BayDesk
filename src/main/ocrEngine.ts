import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { OcrResult } from "../shared/types";

const execFileAsync = promisify(execFile);

function normalizeFullWidthAscii(text: string): string {
  return text.replace(/[\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
  );
}

export function cleanCjkOcrSpacing(raw: string): string {
  return raw
    .split(/\r?\n/)
    .map((line) =>
      normalizeFullWidthAscii(line)
        .trim()
        .replace(/([\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])\s+(?=[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])/g, "$1")
        .replace(/([\u4e00-\u9fff])\s+([：:，,。！？!?；;、）】》」])/g, "$1$2")
        .replace(/([（【《「])\s+([\u4e00-\u9fff])/g, "$1$2")
        .replace(/(\d)\s+([年月日号点分时])/g, "$1$2")
        .replace(/([年月])\s+(\d)/g, "$1$2")
        .replace(/(\d{4})\s*[．.]\s*(\d{1,2})\s*[．.]\s*(\d{1,2})/g, "$1.$2.$3")
        .replace(/(?<!\d)([0-2])\s+(\d)\s*[:：]\s*(\d)\s*(\d)/g, "$1$2:$3$4")
        .replace(/(\d{1,2})\s*[:：]\s*(\d)\s*(\d)/g, "$1:$2$3")
        .replace(/(\d{1,2}:\d{2})\s*[一—–~\-．·.]\s*(\d{1,2}:\d{2})/g, "$1-$2")
    )
    .filter(Boolean)
    .join("\n")
    .trim();
}

function decodeDataUrlToTempFile(dataUrl: string): { filePath: string; cleanup: () => void } {
  const match = dataUrl.match(/^data:image\/([a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error("无效的图片数据格式");
  }
  const rawExt = match[1].toLowerCase().replace("jpeg", "jpg");
  const safeExt = ["png", "jpg", "webp", "bmp", "gif"].includes(rawExt) ? rawExt : "png";
  const buffer = Buffer.from(match[2], "base64");
  const filePath = join(tmpdir(), `baydesk-ocr-${randomUUID()}.${safeExt}`);
  writeFileSync(filePath, buffer);
  return {
    filePath,
    cleanup: () => {
      try {
        rmSync(filePath, { force: true });
      } catch {
      }
    },
  };
}

async function runWindowsNativeOcr(imagePath: string): Promise<OcrResult> {
  const escapedPath = imagePath.replace(/'/g, "''");
  const script = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType=WindowsRuntime]
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Await($winRtTask, $resultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($resultType)
  $netTask = $asTask.Invoke($null, @($winRtTask))
  $netTask.Wait(-1) | Out-Null
  return $netTask.Result
}
$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync('${escapedPath}')) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$engine = $null
try {
  $zhLang = [Windows.Globalization.Language]::new('zh-Hans-CN')
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($zhLang)
} catch {}
if (-not $engine) {
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
}
if (-not $engine) {
  throw 'NO_OCR_ENGINE'
}
$result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
$result.Lines | ForEach-Object { $_.Text }
`;

  const encoded = Buffer.from(script, "utf16le").toString("base64");
  const { stdout } = await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded],
    {
      timeout: 20_000,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
    }
  );

  const text = cleanCjkOcrSpacing(stdout);
  if (!text) {
    return { ok: false, error: "未在图片中识别到可读文字" };
  }
  return { ok: true, text, engine: "windows-ocr" };
}

async function runMacVisionOcr(imagePath: string): Promise<OcrResult> {
  const swiftCode = `
import Foundation
import Vision
import AppKit

let path = CommandLine.arguments[1]
guard let img = NSImage(contentsOfFile: path),
      let cgImg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
  exit(1)
}
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.recognitionLanguages = ["zh-Hans", "en-US"]
request.usesLanguageCorrection = true
let handler = VNImageRequestHandler(cgImage: cgImg, options: [:])
try handler.perform([request])
let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
print(lines.joined(separator: "\\n"))
`;
  const { stdout } = await execFileAsync(
    "swift",
    ["-e", swiftCode, imagePath],
    { timeout: 20_000, maxBuffer: 4 * 1024 * 1024 }
  );
  const text = cleanCjkOcrSpacing(stdout);
  if (!text) return { ok: false, error: "未在图片中识别到可读文字" };
  return { ok: true, text, engine: "macos-vision" };
}

async function runTesseractCliOcr(imagePath: string): Promise<OcrResult> {
  const { stdout } = await execFileAsync(
    "tesseract",
    [imagePath, "stdout", "-l", "chi_sim+eng"],
    { timeout: 20_000, maxBuffer: 4 * 1024 * 1024 }
  );
  const text = cleanCjkOcrSpacing(stdout);
  if (!text) return { ok: false, error: "未在图片中识别到可读文字" };
  return { ok: true, text, engine: "tesseract" };
}

export async function extractTextFromImageDataUrl(dataUrl: string): Promise<OcrResult> {
  let tmp: { filePath: string; cleanup: () => void } | null = null;
  try {
    tmp = decodeDataUrlToTempFile(dataUrl);

    if (process.platform === "win32") {
      try {
        return await runWindowsNativeOcr(tmp.filePath);
      } catch (winErr) {
        try {
          return await runTesseractCliOcr(tmp.filePath);
        } catch {
          return {
            ok: false,
            error:
              winErr instanceof Error && winErr.message.includes("NO_OCR_ENGINE")
                ? "系统缺少中文 OCR 语言包，请在 Windows 设置中启用中文识别或切换支持视觉的模型。"
                : `本地 OCR 识别失败：${winErr instanceof Error ? winErr.message : String(winErr)}`,
          };
        }
      }
    }

    if (process.platform === "darwin") {
      try {
        return await runMacVisionOcr(tmp.filePath);
      } catch {
        return await runTesseractCliOcr(tmp.filePath);
      }
    }

    return await runTesseractCliOcr(tmp.filePath);
  } catch (err) {
    return {
      ok: false,
      error: `图片文字识别失败：${err instanceof Error ? err.message : String(err)}`,
    };
  } finally {
    tmp?.cleanup();
  }
}
