import { WorkbenchPage } from "../workbench/WorkbenchPage";
import { createTauriPlatformBridge } from "./platform";
import type { PlatformBridge } from "./platform";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import "./app.css";

type AppProps = {
  platform?: PlatformBridge;
};

export function App({ platform = createTauriPlatformBridge() }: AppProps) {
  return <WorkbenchPage platform={platform} />;
}
