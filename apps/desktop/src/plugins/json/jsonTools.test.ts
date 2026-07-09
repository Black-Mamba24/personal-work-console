import { describe, expect, it } from "vitest";
import { compressJson, formatJson } from "./jsonTools";

describe("jsonTools", () => {
  it("格式化 JSON 对象", () => {
    expect(formatJson('{"name":"pwc","enabled":true}')).toEqual({
      ok: true,
      output: '{\n  "name": "pwc",\n  "enabled": true\n}',
    });
  });

  it("格式化 JSON 原始值", () => {
    expect(formatJson("true")).toEqual({ ok: true, output: "true" });
  });

  it("压缩合法 JSON", () => {
    expect(compressJson('{\n  "name": "pwc"\n}')).toEqual({ ok: true, output: '{"name":"pwc"}' });
  });

  it("非法 JSON 返回错误且不产生输出", () => {
    const result = formatJson("{bad");

    expect(result.ok).toBe(false);
    expect(result.output).toBeNull();
    if (result.ok) {
      throw new Error("预期返回解析错误");
    }
    expect(result.error).toContain("JSON");
  });
});
