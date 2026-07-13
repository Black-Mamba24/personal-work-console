import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
    syncHealthReminderRules: vi.fn(async () => undefined),
    takeHealthReminderRuntimeSnapshot: vi.fn(async () => ({
      version: 0,
      rules: [],
      notificationsSentDelta: 0,
      notificationFailuresDelta: 0,
      foregroundAlerts: [],
      runtimeError: null,
    })),
    clearHealthReminderRuntimeError: vi.fn(async () => undefined),
    readClipboardImage: vi.fn(async () => null),
    syncHealthReminderWindowState: vi.fn(async () => undefined),
    writeClipboard: vi.fn(async () => undefined),
    ...overrides,
  };
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

describe("JsonToolsPlugin", () => {
  it("格式化成功后更新输出并自动复制", async () => {
    const writeClipboard = vi.fn(async () => undefined);
    render(<JsonToolsPlugin platform={bridge({ writeClipboard })} />);

    fireEvent.change(screen.getByLabelText("JSON 输入"), {
      target: { value: '{"name":"pwc"}' },
    });
    await userEvent.click(screen.getByRole("button", { name: "格式化" }));

    expect(screen.getByLabelText("JSON 输出")).toHaveValue('{\n  "name": "pwc"\n}');
    await waitFor(() =>
      expect(writeClipboard).toHaveBeenCalledWith('{\n  "name": "pwc"\n}'),
    );
    expect(screen.getByRole("status")).toHaveTextContent("已格式化并复制");
    expect(screen.queryByRole("button", { name: "复制输出" })).not.toBeInTheDocument();
  });

  it("复制失败仍保留新输出并提示失败", async () => {
    render(
      <JsonToolsPlugin
        platform={bridge({
          writeClipboard: vi.fn(async () => {
            throw new Error("denied");
          }),
        })}
      />,
    );

    fireEvent.change(screen.getByLabelText("JSON 输入"), { target: { value: "[1, 2]" } });
    await userEvent.click(screen.getByRole("button", { name: "压缩" }));

    expect(screen.getByLabelText("JSON 输出")).toHaveValue("[1,2]");
    expect(await screen.findByRole("status")).toHaveTextContent("已生成输出，但复制失败");
  });

  it("解析失败时保留上一份输出且不再次写入剪贴板", async () => {
    const writeClipboard = vi.fn(async () => undefined);
    render(<JsonToolsPlugin platform={bridge({ writeClipboard })} />);

    const input = screen.getByLabelText("JSON 输入");
    fireEvent.change(input, { target: { value: "{}" } });
    await userEvent.click(screen.getByRole("button", { name: "格式化" }));
    await waitFor(() => expect(writeClipboard).toHaveBeenCalledTimes(1));

    fireEvent.change(input, { target: { value: "{" } });
    await userEvent.click(screen.getByRole("button", { name: "压缩" }));

    expect(screen.getByLabelText("JSON 输出")).toHaveValue("{}");
    expect(writeClipboard).toHaveBeenCalledTimes(1);
  });

  it("较早复制后完成时不会覆盖较新的 Toast", async () => {
    const firstCopy = deferred();
    const secondCopy = deferred();
    const writeClipboard = vi
      .fn<PlatformBridge["writeClipboard"]>()
      .mockImplementationOnce(async () => firstCopy.promise)
      .mockImplementationOnce(async () => secondCopy.promise);
    render(<JsonToolsPlugin platform={bridge({ writeClipboard })} />);

    fireEvent.change(screen.getByLabelText("JSON 输入"), {
      target: { value: '{"name":"pwc"}' },
    });
    await userEvent.click(screen.getByRole("button", { name: "格式化" }));
    await userEvent.click(screen.getByRole("button", { name: "压缩" }));

    await act(async () => secondCopy.resolve());
    expect(await screen.findByRole("status")).toHaveTextContent("已压缩并复制");

    await act(async () => firstCopy.resolve());
    expect(screen.getByRole("status")).toHaveTextContent("已压缩并复制");
  });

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
