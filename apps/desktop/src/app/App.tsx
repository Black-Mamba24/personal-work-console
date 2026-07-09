import { WorkbenchPage } from "../workbench/WorkbenchPage";
import { createTauriPlatformBridge } from "./platform";
import type { PlatformBridge } from "./platform";
import "./app.css";

type AppProps = {
  platform?: PlatformBridge;
};

export function App({ platform = createTauriPlatformBridge() }: AppProps) {
  return <WorkbenchPage platform={platform} />;
}
