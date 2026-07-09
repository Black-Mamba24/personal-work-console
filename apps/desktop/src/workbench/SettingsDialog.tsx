import { builtInPluginManifests } from "@pwc/plugin-contract";
import { X } from "lucide-react";
import { useRef } from "react";
import type { NotificationPermissionStatus } from "../app/platform";
import { trapDialogTabKey } from "./dialogFocus";

type SettingsDialogProps = {
  dataFilePath: string | null;
  notificationPermissionStatus: NotificationPermissionStatus | null;
  onClose: () => void;
  onResetLayout: () => void;
  open: boolean;
};

export function SettingsDialog({
  dataFilePath,
  notificationPermissionStatus,
  onClose,
  onResetLayout,
  open,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLElement | null>(null);

  if (!open) {
    return null;
  }

  return (
    <div
      className="dialog-backdrop"
      onClick={onClose}
      role="presentation"
    >
      <section
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
        className="settings-dialog"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => trapDialogTabKey(event, dialogRef.current)}
        ref={dialogRef}
        role="dialog"
      >
        <div className="dialog-header">
          <div>
            <p className="dialog-header__eyebrow">本地优先</p>
            <h2 id="settings-dialog-title">设置</h2>
          </div>
          <button
            aria-label="关闭设置"
            autoFocus
            className="icon-button"
            onClick={onClose}
            title="关闭设置"
            type="button"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>

        <div className="settings-section">
          <h3>本地数据</h3>
          <div className="settings-row">
            <span>数据路径</span>
            <code>{dataFilePath ?? "加载中"}</code>
          </div>
          <div className="settings-action-row">
            <button aria-label="在 Finder 中显示" className="secondary-button" disabled type="button">
              在 Finder 中显示
            </button>
          </div>
        </div>

        <div className="settings-section">
          <h3>通知</h3>
          <div className="settings-row">
            <span>权限状态</span>
            <code>{notificationPermissionStatus ?? "加载中"}</code>
          </div>
          <div className="settings-action-row">
            <button aria-label="打开系统通知设置" className="secondary-button" disabled type="button">
              打开系统通知设置
            </button>
          </div>
        </div>

        <div className="settings-section">
          <h3>工作台</h3>
          <button className="secondary-button" onClick={onResetLayout} type="button">
            重置布局
          </button>
        </div>

        <div className="settings-section">
          <h3>插件</h3>
          <div className="settings-plugin-list">
            {builtInPluginManifests.map((manifest) => (
              <button className="ghost-button" disabled key={manifest.id} type="button">
                {manifest.name}配置
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
