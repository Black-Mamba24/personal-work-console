import { useState } from "react";
import type { PlatformBridge } from "../../app/platform";
import { compressJson, formatJson } from "./jsonTools";

type JsonToolsPluginProps = {
  platform: PlatformBridge;
  onFormatSuccess?: () => void;
  onCompressSuccess?: () => void;
};

export function JsonToolsPlugin({
  platform,
  onFormatSuccess,
  onCompressSuccess,
}: JsonToolsPluginProps) {
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleTransform(
    transform: (value: string) => ReturnType<typeof formatJson>,
    onSuccess?: () => void,
  ) {
    const result = transform(input);
    if (!result.ok) {
      setError(result.error);
      return;
    }

    setOutput(result.output);
    setError(null);
    onSuccess?.();
  }

  function handleCopyOutput() {
    if (!output) {
      return;
    }

    void platform.writeClipboard(output);
  }

  return (
    <div className="json-tools">
      <div className="plugin-card__actions json-tools__actions">
        <button
          className="ghost-button"
          data-card-primary-action="true"
          onClick={() => handleTransform(formatJson, onFormatSuccess)}
          type="button"
        >
          格式化
        </button>
        <button
          className="ghost-button"
          onClick={() => handleTransform(compressJson, onCompressSuccess)}
          type="button"
        >
          压缩
        </button>
        <button
          className="ghost-button"
          disabled={!output}
          onClick={handleCopyOutput}
          type="button"
        >
          复制输出
        </button>
      </div>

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
