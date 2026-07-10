import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformBridge } from "../../app/platform";
import { QrCodePlugin } from "./QrCodePlugin";
import { createQrDataUrl, decodeQrFromImageData } from "./qrTools";

vi.mock("./qrTools", async () => {
  const actual = await vi.importActual<typeof import("./qrTools")>("./qrTools");

  return {
    ...actual,
    createQrDataUrl: vi.fn(),
    decodeQrFromImageData: vi.fn(),
  };
});

const createQrDataUrlMock = vi.mocked(createQrDataUrl);
const decodeQrFromImageDataMock = vi.mocked(decodeQrFromImageData);

function bridge(overrides: Partial<PlatformBridge> = {}): PlatformBridge {
  return {
    loadAppState: vi.fn(async () => null),
    saveAppState: vi.fn(async () => undefined),
    getDataFilePath: vi.fn(async () => "/tmp/personal-work-console/app-state.json"),
    getNotificationPermissionStatus: vi.fn(async () => "granted" as const),
    requestNotificationPermission: vi.fn(async () => "granted" as const),
    sendDesktopNotification: vi.fn(async () => undefined),
    writeClipboard: vi.fn(async () => undefined),
    ...overrides,
  };
}

class MockFileReader {
  result: string | ArrayBuffer | null = null;
  private listeners = new Map<string, Set<() => void>>();

  addEventListener(type: string, listener: () => void) {
    const current = this.listeners.get(type) ?? new Set<() => void>();
    current.add(listener);
    this.listeners.set(type, current);
  }

  readAsDataURL() {
    this.result = "data:image/png;base64,mock-qr";
    queueMicrotask(() => {
      this.listeners.get("load")?.forEach((listener) => listener());
    });
  }
}

class MockImage {
  naturalWidth = 120;
  naturalHeight = 120;
  private listeners = new Map<string, Set<() => void>>();

  addEventListener(type: string, listener: () => void) {
    const current = this.listeners.get(type) ?? new Set<() => void>();
    current.add(listener);
    this.listeners.set(type, current);
  }

  set src(_value: string) {
    queueMicrotask(() => {
      this.listeners.get("load")?.forEach((listener) => listener());
    });
  }
}

const imageData = {
  data: new Uint8ClampedArray(4),
  width: 120,
  height: 120,
} as ImageData;

const canvasContext = {
  drawImage: vi.fn(),
  getImageData: vi.fn(() => imageData),
};

describe("QrCodePlugin", () => {
  beforeEach(() => {
    createQrDataUrlMock.mockReset();
    decodeQrFromImageDataMock.mockReset();
    createQrDataUrlMock.mockResolvedValue({ ok: true, dataUrl: "data:image/png;base64,mock-generated" });
    vi.stubGlobal("FileReader", MockFileReader as unknown as typeof FileReader);
    vi.stubGlobal("Image", MockImage as unknown as typeof Image);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      canvasContext as unknown as CanvasRenderingContext2D,
    );
    canvasContext.drawImage.mockClear();
    canvasContext.getImageData.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("上传非 PNG/JPEG 文件时，仅在上传区域下方显示错误", async () => {
    render(<QrCodePlugin platform={bridge()} />);

    await userEvent.click(screen.getByRole("button", { name: "解码" }));

    const uploadPane = document.querySelector(".qr-plugin__upload-pane");
    const resultPane = document.querySelector(".qr-plugin__panel--decode");

    if (!(uploadPane instanceof HTMLElement) || !(resultPane instanceof HTMLElement)) {
      throw new Error("缺少二维码解码 pane 容器");
    }

    const fileInput = uploadPane.querySelector(".qr-plugin__file-input");
    if (!(fileInput instanceof HTMLInputElement)) {
      throw new Error("缺少二维码文件输入");
    }

    const file = new File(["hello"], "note.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(await within(uploadPane).findByText("请选择 PNG 或 JPEG 图片。")).toBeInTheDocument();
    expect(within(resultPane).queryByText("请选择 PNG 或 JPEG 图片。")).not.toBeInTheDocument();
    expect(decodeQrFromImageDataMock).not.toHaveBeenCalled();
  });

  it("选择 PNG 图片后走完整上传链路并显示解码结果 hello", async () => {
    decodeQrFromImageDataMock.mockReturnValue({ ok: true, text: "hello" });

    render(<QrCodePlugin platform={bridge()} />);

    await userEvent.click(screen.getByRole("button", { name: "解码" }));

    const uploadPane = document.querySelector(".qr-plugin__upload-pane");
    if (!(uploadPane instanceof HTMLElement)) {
      throw new Error("缺少二维码上传 pane");
    }

    const fileInput = uploadPane.querySelector(".qr-plugin__file-input");
    if (!(fileInput instanceof HTMLInputElement)) {
      throw new Error("缺少二维码文件输入");
    }

    const file = new File(["png"], "hello.png", { type: "image/png" });

    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(await screen.findByDisplayValue("hello")).toBeInTheDocument();
    expect(screen.getByAltText("hello.png 预览")).toBeInTheDocument();
    expect(decodeQrFromImageDataMock).toHaveBeenCalledWith(imageData);
    expect(canvasContext.drawImage).toHaveBeenCalledTimes(1);
    expect(canvasContext.getImageData).toHaveBeenCalledWith(0, 0, 120, 120);
  });

  it("仅在生成和解码成功时触发对应回调", async () => {
    const onGenerateSuccess = vi.fn();
    const onDecodeSuccess = vi.fn();
    decodeQrFromImageDataMock.mockReturnValue({ ok: false, text: null, error: "未识别到二维码" });

    render(
      <QrCodePlugin
        onDecodeSuccess={onDecodeSuccess}
        onGenerateSuccess={onGenerateSuccess}
        platform={bridge()}
      />,
    );

    fireEvent.change(screen.getByLabelText("二维码内容"), { target: { value: "https://example.com" } });
    expect(await screen.findByAltText("二维码预览")).toBeInTheDocument();
    expect(onGenerateSuccess).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: "解码" }));

    const uploadPane = document.querySelector(".qr-plugin__upload-pane");
    if (!(uploadPane instanceof HTMLElement)) {
      throw new Error("缺少二维码上传 pane");
    }

    const fileInput = uploadPane.querySelector(".qr-plugin__file-input");
    if (!(fileInput instanceof HTMLInputElement)) {
      throw new Error("缺少二维码文件输入");
    }

    const file = new File(["png"], "hello.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(await within(uploadPane).findByText("未识别到二维码")).toBeInTheDocument();
    expect(onDecodeSuccess).not.toHaveBeenCalled();
  });
});
