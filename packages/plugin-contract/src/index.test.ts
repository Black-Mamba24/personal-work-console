import { describe, expect, it } from "vitest";
import { builtInPluginManifests, getBuiltInPluginManifest } from "./index";

describe("builtInPluginManifests", () => {
  it("只注册三个 MVP 内置插件", () => {
    expect(builtInPluginManifests.map((item) => item.id)).toEqual([
      "health-reminder",
      "json-tools",
      "qr-code-generator",
    ]);
  });

  it("JSON 工具声明 clipboard:write 权限", () => {
    expect(getBuiltInPluginManifest("json-tools").permissions).toEqual(["clipboard:write"]);
  });

  it("二维码生成器声明用户选择文件和剪贴板权限", () => {
    expect(getBuiltInPluginManifest("qr-code-generator").permissions).toEqual([
      "file:read:user-selected",
      "clipboard:write",
    ]);
  });
});
