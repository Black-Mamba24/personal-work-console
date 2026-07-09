import jsQR from "jsqr";
import QRCode from "qrcode";

export type QrGenerateResult =
  | { ok: true; dataUrl: string }
  | { ok: false; dataUrl: null; error: string };

export type QrDecodeResult =
  | { ok: true; text: string }
  | { ok: false; text: null; error: string };

export async function createQrDataUrl(input: string): Promise<QrGenerateResult> {
  if (!input) {
    return { ok: false, dataUrl: null, error: "请输入要生成二维码的内容" };
  }

  try {
    return { ok: true, dataUrl: await QRCode.toDataURL(input) };
  } catch (error) {
    return {
      ok: false,
      dataUrl: null,
      error: `二维码生成失败: ${(error as Error).message}`,
    };
  }
}

export function decodeQrFromImageData(imageData: ImageData): QrDecodeResult {
  const result = jsQR(imageData.data, imageData.width, imageData.height);
  if (!result) {
    return { ok: false, text: null, error: "未识别到二维码" };
  }

  return { ok: true, text: result.data };
}
