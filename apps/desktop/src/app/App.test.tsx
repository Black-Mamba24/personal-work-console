import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

describe("App", () => {
  it("启动后第一屏展示个人工作台", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "个人工作台" })).toBeInTheDocument();
    expect(screen.getByLabelText("工作台")).toHaveTextContent("工作台加载中");
  });
});

describe("应用入口", () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
  });

  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
    vi.resetModules();
  });

  it("通过主入口挂载个人工作台", async () => {
    await import("../main");

    expect(await screen.findByRole("heading", { name: "个人工作台" })).toBeInTheDocument();
    expect(await screen.findByLabelText("工作台")).toHaveTextContent("工作台加载中");
  });

  it("重复加载主入口时仍能挂载个人工作台", async () => {
    await import("../main");

    expect(await screen.findByRole("heading", { name: "个人工作台" })).toBeInTheDocument();
    expect(await screen.findByLabelText("工作台")).toHaveTextContent("工作台加载中");
  });
});
