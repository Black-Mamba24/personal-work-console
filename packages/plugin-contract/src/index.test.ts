import { describe, expect, it } from "vitest";
import { builtInPluginManifests, getBuiltInPluginManifest } from "./index";

describe("builtInPluginManifests", () => {
  it("注册五个内置插件并保留稳定顺序", () => {
    expect(builtInPluginManifests.map((item) => item.id)).toEqual([
      "health-reminder",
      "json-tools",
      "qr-code-generator",
      "ai-news",
      "github-trending",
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

  it("AI资讯声明名称、布局和空本地权限", () => {
    expect(getBuiltInPluginManifest("ai-news")).toMatchObject({
      id: "ai-news",
      name: "AI资讯",
      version: "0.1.0",
      kind: "builtin",
      layout: { defaultW: 6, defaultH: 5, minW: 4, minH: 3, maxW: 12, maxH: 8 },
      permissions: [],
    });
  });

  it("GitHub趋势声明名称、布局和空本地权限", () => {
    expect(getBuiltInPluginManifest("github-trending")).toMatchObject({
      id: "github-trending",
      name: "GitHub趋势",
      version: "0.1.0",
      kind: "builtin",
      layout: { defaultW: 6, defaultH: 5, minW: 4, minH: 3, maxW: 12, maxH: 8 },
      permissions: [],
    });
  });
});
