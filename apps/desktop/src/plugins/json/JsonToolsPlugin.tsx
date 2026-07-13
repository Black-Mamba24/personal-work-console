import { useEffect, useRef, useState } from "react";
import type { PlatformBridge } from "../../app/platform";
import { compressJson, formatJson } from "./jsonTools";

type JsonToolsPluginProps = {
  platform: PlatformBridge;
  onFormatSuccess?: () => void;
  onCompressSuccess?: () => void;
};

type JsonToast = {
  kind: "success" | "error";
  message: string;
  durationMs: number;
};

export function JsonToolsPlugin({
  platform,
  onFormatSuccess,
  onCompressSuccess,
}: JsonToolsPluginProps) {
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<JsonToast | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const actionSequenceRef = useRef(0);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  function showToast(nextToast: JsonToast) {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }

    setToast(nextToast);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, nextToast.durationMs);
  }

  async function handleTransform(
    transform: (value: string) => ReturnType<typeof formatJson>,
    successMessage: string,
    onSuccess?: () => void,
  ) {
    const result = transform(input);
    if (!result.ok) {
      setError(result.error);
      return;
    }

    const sequence = ++actionSequenceRef.current;
    setOutput(result.output);
    setError(null);
    onSuccess?.();

    try {
      await platform.writeClipboard(result.output);
      if (actionSequenceRef.current === sequence) {
        showToast({ kind: "success", message: successMessage, durationMs: 2000 });
      }
    } catch {
      if (actionSequenceRef.current === sequence) {
        showToast({
          kind: "error",
          message: "已生成输出，但复制失败",
          durationMs: 3000,
        });
      }
    }
  }

  return (
    <div className="json-tools">
      <div className="plugin-card__actions json-tools__actions">
        <button
          className="ghost-button"
          data-card-primary-action="true"
          onClick={() => void handleTransform(formatJson, "已格式化并复制", onFormatSuccess)}
          type="button"
        >
          格式化
        </button>
        <button
          className="ghost-button"
          onClick={() => void handleTransform(compressJson, "已压缩并复制", onCompressSuccess)}
          type="button"
        >
          压缩
        </button>
      </div>

      {toast ? (
        <div
          aria-live="polite"
          className={`json-tools__toast json-tools__toast--${toast.kind}`}
          role="status"
        >
          {toast.message}
        </div>
      ) : null}

      <div className="json-tools__panes">
        <label className="json-tools__pane">
          <span className="json-tools__label">JSON 输入</span>
          <textarea
            className="json-tools__textarea"
            onChange={(event) => setInput(event.target.value)}
            placeholder='例如：{"name":"pwc"}'
            spellCheck={false}
            value={input}
          />
          {error ? (
            <p aria-live="polite" className="json-tools__error" role="status">
              {error}
            </p>
          ) : null}
        </label>

        <label className="json-tools__pane">
          <span className="json-tools__label">JSON 输出</span>
          <textarea
            className="json-tools__textarea json-tools__textarea--output"
            placeholder="转换结果会显示在这里"
            readOnly
            spellCheck={false}
            value={output}
          />
        </label>
      </div>

      {!error ? <p className="json-tools__hint">所有处理仅在本地完成，不会写入工作台状态。</p> : null}
    </div>
  );
}
