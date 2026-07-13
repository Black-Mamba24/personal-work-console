import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent as ReactClipboardEvent,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import type { PlatformBridge } from "../../app/platform";
import {
  createQrDataUrl,
  decodeQrFromImageData,
  type QrDecodeResult,
  type QrGenerateResult,
} from "./qrTools";

type QrCodePluginProps = {
  platform: PlatformBridge;
  onGenerateSuccess?: () => void;
  onDecodeSuccess?: () => void;
};

type QrMode = "generate" | "decode";

type DecodedPreview = {
  fileName: string;
  imageUrl: string;
};

function isSupportedDecodeFile(file: File): boolean {
  return file.type === "image/png" || file.type === "image/jpeg";
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener("load", () => {
      if (typeof reader.result !== "string") {
        reject(new Error("图片无法读取"));
        return;
      }

      resolve(reader.result);
    });

    reader.addEventListener("error", () => {
      reject(new Error("图片无法读取"));
    });

    reader.readAsDataURL(file);
  });
}

function createImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();

    image.addEventListener("load", () => resolve(image));
    image.addEventListener("error", () => reject(new Error("图片无法读取")));
    image.src = dataUrl;
  });
}

async function readImageData(file: File): Promise<{ imageData: ImageData; imageUrl: string }> {
  const imageUrl = await readFileAsDataUrl(file);
  const image = await createImageElement(imageUrl);
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;

  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("图片无法读取");
  }

  context.drawImage(image, 0, 0);

  return {
    imageData: context.getImageData(0, 0, canvas.width, canvas.height),
    imageUrl,
  };
}

function createPreviewFromImageData(imageData: ImageData): string {
  const canvas = document.createElement("canvas");
  canvas.width = imageData.width;
  canvas.height = imageData.height;

  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("图片无法读取");
  }

  context.putImageData(imageData, 0, 0);
  return canvas.toDataURL("image/png");
}

export function QrCodePlugin({
  platform,
  onGenerateSuccess,
  onDecodeSuccess,
}: QrCodePluginProps) {
  const [mode, setMode] = useState<QrMode>("generate");
  const [input, setInput] = useState("");
  const [generateResult, setGenerateResult] = useState<QrGenerateResult | null>(null);
  const [decodeResult, setDecodeResult] = useState<QrDecodeResult | null>(null);
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [decodedPreview, setDecodedPreview] = useState<DecodedPreview | null>(null);
  const [decodePending, setDecodePending] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const generateSequenceRef = useRef(0);
  const decodeSequenceRef = useRef(0);
  const onGenerateSuccessRef = useRef(onGenerateSuccess);
  const decodeInputRef = useRef<HTMLInputElement | null>(null);
  const decodeInputId = useId();

  useEffect(() => {
    onGenerateSuccessRef.current = onGenerateSuccess;
  }, [onGenerateSuccess]);

  useEffect(() => {
    const currentSequence = generateSequenceRef.current + 1;
    generateSequenceRef.current = currentSequence;

    if (!input) {
      setGenerateResult(null);
      return;
    }

    void (async () => {
      const result = await createQrDataUrl(input);
      if (generateSequenceRef.current !== currentSequence) {
        return;
      }

      setGenerateResult(result);
      if (result.ok) {
        onGenerateSuccessRef.current?.();
      }
    })();
  }, [input]);

  function handleCopyInput() {
    if (!input) {
      return;
    }

    void platform.writeClipboard(input);
  }

  function handleDecodeModeChange(nextMode: QrMode) {
    setMode(nextMode);
  }

  function processDecodeFile(file: File | null, sourceName?: string) {
    if (!file) {
      return;
    }

    const displayName = sourceName ?? file.name;
    const currentSequence = decodeSequenceRef.current + 1;
    decodeSequenceRef.current = currentSequence;

    if (!isSupportedDecodeFile(file)) {
      setDecodedPreview(null);
      setDecodeResult(null);
      setDecodeError("请选择 PNG 或 JPEG 图片。");
      setDecodePending(false);
      return;
    }

    startDecode();

    void (async () => {
      try {
        const { imageData, imageUrl } = await readImageData(file);
        if (decodeSequenceRef.current !== currentSequence) {
          return;
        }

        finishDecode(imageData, imageUrl, displayName);
      } catch {
        if (decodeSequenceRef.current !== currentSequence) {
          return;
        }

        setDecodedPreview(null);
        setDecodeResult(null);
        setDecodeError("图片无法读取");
      } finally {
        if (decodeSequenceRef.current === currentSequence) {
          setDecodePending(false);
        }
      }
    })();
  }

  function startDecode() {
    setDecodePending(true);
    setDecodedPreview(null);
    setDecodeResult(null);
    setDecodeError(null);
  }

  function finishDecode(imageData: ImageData, imageUrl: string, sourceName: string) {
    setDecodedPreview({ fileName: sourceName, imageUrl });
    const result = decodeQrFromImageData(imageData);
    if (!result.ok) {
      setDecodeResult(null);
      setDecodeError(result.error);
      return;
    }

    setDecodeResult(result);
    setDecodeError(null);
    onDecodeSuccess?.();
  }

  async function processClipboardImageFallback(): Promise<boolean> {
    const clipboardImage = await platform.readClipboardImage();
    if (!clipboardImage) {
      return false;
    }

    const currentSequence = decodeSequenceRef.current + 1;
    decodeSequenceRef.current = currentSequence;
    startDecode();

    try {
      const imageData = new ImageData(
        new Uint8ClampedArray(clipboardImage.rgba),
        clipboardImage.width,
        clipboardImage.height,
      );
      const imageUrl = createPreviewFromImageData(imageData);
      if (decodeSequenceRef.current === currentSequence) {
        finishDecode(imageData, imageUrl, "剪贴板图片");
      }
      return true;
    } catch {
      if (decodeSequenceRef.current === currentSequence) {
        setDecodedPreview(null);
        setDecodeResult(null);
        setDecodeError("图片无法读取");
      }
      return true;
    } finally {
      if (decodeSequenceRef.current === currentSequence) {
        setDecodePending(false);
      }
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    processDecodeFile(file, file?.name);
  }

  function handlePaste(event: ReactClipboardEvent<HTMLDivElement>) {
    if (mode !== "decode") {
      return;
    }

    const imageItem = Array.from(event.clipboardData.items).find(
      (item) =>
        item.kind === "file" &&
        (item.type === "image/png" || item.type === "image/jpeg"),
    );
    const file = imageItem?.getAsFile() ?? null;
    if (file) {
      event.preventDefault();
    }

    void (async () => {
      const processedSystemImage = await processClipboardImageFallback();
      if (!processedSystemImage && file) {
        processDecodeFile(file, "剪贴板图片");
      }
    })();
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (mode !== "decode" || !event.metaKey || event.key.toLowerCase() !== "v") {
      return;
    }

    event.preventDefault();
    void processClipboardImageFallback();
  }

  function handleDragEnter(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragActive(true);
  }

  function handleDragOver(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setDragActive(true);
  }

  function handleDragLeave(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragActive(false);
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragActive(false);
    processDecodeFile(event.dataTransfer.files?.[0] ?? null);
  }

  return (
    <div
      className="qr-plugin"
      data-testid="qr-plugin"
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
    >
      <div className="plugin-card__actions qr-plugin__actions">
        <div aria-label="二维码模式" className="qr-plugin__segmented">
          <button
            aria-pressed={mode === "generate"}
            className={`qr-plugin__segment ${mode === "generate" ? "qr-plugin__segment--active" : ""}`}
            onClick={() => handleDecodeModeChange("generate")}
            type="button"
          >
            生成
          </button>
          <button
            aria-pressed={mode === "decode"}
            className={`qr-plugin__segment ${mode === "decode" ? "qr-plugin__segment--active" : ""}`}
            onClick={() => handleDecodeModeChange("decode")}
            type="button"
          >
            解码
          </button>
        </div>
        {mode === "generate" ? (
          <button
            className="ghost-button"
            data-card-primary-action="true"
            disabled={!input}
            onClick={handleCopyInput}
            type="button"
          >
            复制源字符串
          </button>
        ) : null}
      </div>

      {mode === "generate" ? (
        <div className="qr-plugin__content qr-plugin__content--generate">
          <label className="qr-plugin__field">
            <span className="qr-plugin__label">二维码内容</span>
            <textarea
              className="qr-plugin__textarea"
              onChange={(event) => setInput(event.target.value)}
              placeholder="输入文本、链接或命令"
              spellCheck={false}
              value={input}
            />
          </label>

          <div className="qr-plugin__panel" aria-live="polite">
            {!input ? (
              <p className="qr-plugin__empty">输入内容后会在这里生成二维码。</p>
            ) : generateResult?.ok ? (
              <div className="qr-plugin__preview">
                <img alt="二维码预览" className="qr-plugin__image" src={generateResult.dataUrl} />
              </div>
            ) : (
              <p className="qr-plugin__error">{generateResult?.error ?? "二维码生成失败"}</p>
            )}
          </div>
        </div>
      ) : (
        <div className="qr-plugin__content qr-plugin__content--decode">
          <div className="qr-plugin__upload-pane">
            <div
              aria-label="二维码图片粘贴区域"
              className={`qr-plugin__upload ${dragActive ? "qr-plugin__upload--drag-active" : ""}`}
              onDragEnter={handleDragEnter}
              onDragLeave={handleDragLeave}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              tabIndex={0}
            >
              <span className="qr-plugin__label">二维码图片</span>
              <span className="qr-plugin__upload-copy">粘贴或选择 PNG/JPEG 图片</span>
              <button
                className="secondary-button"
                onClick={() => decodeInputRef.current?.click()}
                type="button"
              >
                选择图片
              </button>
              <input
                accept="image/png,image/jpeg"
                aria-label="选择二维码图片"
                className="qr-plugin__file-input-visually-hidden"
                id={decodeInputId}
                onChange={handleFileChange}
                ref={decodeInputRef}
                tabIndex={-1}
                type="file"
              />
              <span className="qr-plugin__source-name">
                {decodedPreview?.fileName ?? "尚未选择图片"}
              </span>
            </div>
            <p
              aria-live="polite"
              className={`qr-plugin__error qr-plugin__error-slot ${decodeError ? "" : "qr-plugin__error-slot--empty"}`}
              role="status"
            >
              {decodeError ?? "\u00a0"}
            </p>
          </div>

          <div className="qr-plugin__panel qr-plugin__panel--decode" aria-live="polite">
            {decodePending ? (
              <p className="qr-plugin__hint">正在读取图片…</p>
            ) : decodedPreview ? (
              <div className="qr-plugin__decode-result">
                <div className="qr-plugin__decode-preview">
                  <img
                    alt={`${decodedPreview.fileName} 预览`}
                    className="qr-plugin__decode-image"
                    src={decodedPreview.imageUrl}
                  />
                </div>
                <label className="qr-plugin__field">
                  <span className="qr-plugin__label">解码结果</span>
                  <textarea
                    className="qr-plugin__textarea qr-plugin__textarea--readonly"
                    placeholder="识别结果会显示在这里"
                    readOnly
                    spellCheck={false}
                    value={decodeResult?.ok ? decodeResult.text : ""}
                  />
                </label>
              </div>
            ) : (
              <p className="qr-plugin__empty">选择 PNG 或 JPEG 图片后，会在这里显示解码结果。</p>
            )}
          </div>
        </div>
      )}

      <p className="qr-plugin__hint">所有内容仅保存在当前界面内存中，不会写入工作台状态。</p>
    </div>
  );
}
