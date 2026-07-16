import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PluginDrawer } from "./PluginDrawer";

describe("PluginDrawer", () => {
  it("隐藏插件在可添加中显示添加，不暴露恢复状态", async () => {
    const onAdd = vi.fn();
    const onClose = vi.fn();
    const onRestore = vi.fn();

    render(
      <PluginDrawer
        onAdd={onAdd}
        onClose={onClose}
        onRestore={onRestore}
        open
        statuses={{
          "health-reminder": "hidden",
          "json-tools": "visible",
          "qr-code-generator": "not-added",
          "ai-news": "not-added",
          "github-trending": "not-added",
        }}
      />,
    );

    expect(screen.queryByText("已隐藏")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /恢复/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "添加 GitHub趋势" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "添加 健康提醒" }));

    expect(onRestore).toHaveBeenCalledWith("health-reminder");
    expect(onAdd).not.toHaveBeenCalledWith("health-reminder");
  });
});
