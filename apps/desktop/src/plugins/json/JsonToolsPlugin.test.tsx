import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { PlatformBridge } from "../../app/platform";
import { JsonToolsPlugin } from "./JsonToolsPlugin";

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

describe("JsonToolsPlugin", () => {
  it("格式化失败时把错误显示在输入区下方，并保留上一份合法输出", async () => {
    render(<JsonToolsPlugin platform={bridge()} />);

    const input = screen.getByLabelText("JSON 输入") as HTMLTextAreaElement;
    const output = screen.getByLabelText("JSON 输出") as HTMLTextAreaElement;

    fireEvent.change(input, { target: { value: '{"name":"pwc"}' } });
    await userEvent.click(screen.getByRole("button", { name: "格式化" }));
    expect(output).toHaveValue('{\n  "name": "pwc"\n}');

    fireEvent.change(input, { target: { value: "{bad" } });
    await userEvent.click(screen.getByRole("button", { name: "格式化" }));

    const inputPane = input.closest(".json-tools__pane");
    const outputPane = output.closest(".json-tools__pane");
    if (!(inputPane instanceof HTMLElement) || !(outputPane instanceof HTMLElement)) {
      throw new Error("缺少 JSON pane 容器");
    }

    const error = within(inputPane).getByRole("status");
    expect(error).toHaveTextContent("JSON 解析失败");
    expect(within(outputPane).queryByRole("status")).not.toBeInTheDocument();
    expect(input.nextElementSibling).toBe(error);
    expect(output).toHaveValue('{\n  "name": "pwc"\n}');
  });

  it("渲染输入在前输出在后的 panes 容器", () => {
    render(<JsonToolsPlugin platform={bridge()} />);

    const input = screen.getByLabelText("JSON 输入");
    const output = screen.getByLabelText("JSON 输出");
    const panes = input.closest(".json-tools__panes");
    const paneLabels = panes?.querySelectorAll(".json-tools__label");

    expect(panes).toBeInTheDocument();
    expect(output.closest(".json-tools__panes")).toBe(panes);
    expect(paneLabels?.[0]).toHaveTextContent("JSON 输入");
    expect(paneLabels?.[1]).toHaveTextContent("JSON 输出");
  });

  it("仅在转换成功时触发对应回调", async () => {
    const onFormatSuccess = vi.fn();
    const onCompressSuccess = vi.fn();

    render(
      <JsonToolsPlugin
        onCompressSuccess={onCompressSuccess}
        onFormatSuccess={onFormatSuccess}
        platform={bridge()}
      />,
    );

    const input = screen.getByLabelText("JSON 输入");

    fireEvent.change(input, { target: { value: '{"name":"pwc"}' } });
    await userEvent.click(screen.getByRole("button", { name: "格式化" }));
    expect(onFormatSuccess).toHaveBeenCalledTimes(1);
    expect(onCompressSuccess).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "{bad" } });
    await userEvent.click(screen.getByRole("button", { name: "压缩" }));
    expect(onFormatSuccess).toHaveBeenCalledTimes(1);
    expect(onCompressSuccess).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '{"name":"pwc"}' } });
    await userEvent.click(screen.getByRole("button", { name: "压缩" }));
    expect(onCompressSuccess).toHaveBeenCalledTimes(1);
  });
});
