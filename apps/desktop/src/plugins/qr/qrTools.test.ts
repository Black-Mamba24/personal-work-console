import { describe, expect, it } from "vitest";
import { createQrDataUrl, decodeQrFromImageData } from "./qrTools";

describe("qrTools", () => {
  it("空输入不生成二维码", async () => {
    await expect(createQrDataUrl("")).resolves.toEqual({
      ok: false,
      dataUrl: null,
      error: "请输入要生成二维码的内容",
    });
  });

  it("非空输入生成 data URL", async () => {
    const result = await createQrDataUrl("hello");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.dataUrl).toMatch(/^data:image\/png;base64,/);
    }
  });

  it("没有二维码的图片数据返回错误", () => {
    const imageData = {
      data: new Uint8ClampedArray(100 * 100 * 4),
      width: 100,
      height: 100,
    } as ImageData;

    expect(decodeQrFromImageData(imageData)).toEqual({
      ok: false,
      text: null,
      error: "未识别到二维码",
    });
  });
});
