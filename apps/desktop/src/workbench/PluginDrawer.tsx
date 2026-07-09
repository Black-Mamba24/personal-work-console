import { builtInPluginManifests, type PluginId } from "@pwc/plugin-contract";
import { getBuiltInPluginManifest } from "@pwc/plugin-contract";
import { X } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { trapDialogTabKey } from "./dialogFocus";

type DrawerStatus = "not-added" | "visible" | "hidden";

type PluginDrawerProps = {
  onAdd: (pluginId: PluginId) => void;
  onClose: () => void;
  onRestore: (pluginId: PluginId) => void;
  open: boolean;
  statuses: Record<PluginId, DrawerStatus>;
};

type SectionProps = {
  children: ReactNode;
  title: string;
};

function Section({ children, title }: SectionProps) {
  return (
    <section className="drawer-section">
      <h3>{title}</h3>
      <div className="drawer-section__content">{children}</div>
    </section>
  );
}

export function PluginDrawer({
  onAdd,
  onClose,
  onRestore,
  open,
  statuses,
}: PluginDrawerProps) {
  const dialogRef = useRef<HTMLElement | null>(null);

  if (!open) {
    return null;
  }

  const available = builtInPluginManifests.filter((manifest) => statuses[manifest.id] === "not-added");
  const visible = builtInPluginManifests.filter((manifest) => statuses[manifest.id] === "visible");
  const hidden = builtInPluginManifests.filter((manifest) => statuses[manifest.id] === "hidden");

  return (
    <div
      className="drawer-backdrop"
      onClick={onClose}
      role="presentation"
    >
      <aside
        aria-modal="true"
        aria-labelledby="plugin-drawer-title"
        className="plugin-drawer"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => trapDialogTabKey(event, dialogRef.current)}
        ref={dialogRef}
        role="dialog"
      >
        <div className="dialog-header">
          <div>
            <p className="dialog-header__eyebrow">内置插件</p>
            <h2 id="plugin-drawer-title">插件库</h2>
          </div>
          <button
            aria-label="关闭插件库"
            autoFocus
            className="icon-button"
            onClick={onClose}
            title="关闭插件库"
            type="button"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>

        <Section title="可添加">
          {available.length > 0 ? (
            available.map((manifest) => (
              <PluginDrawerRow
                action={
                  <button
                    aria-label={`添加 ${manifest.name}`}
                    className="secondary-button"
                    onClick={() => onAdd(manifest.id)}
                    type="button"
                  >
                    添加
                  </button>
                }
                key={manifest.id}
                pluginId={manifest.id}
              />
            ))
          ) : (
            <p className="drawer-empty">当前没有可添加插件。</p>
          )}
        </Section>

        <Section title="已在工作台">
          {visible.length > 0 ? (
            visible.map((manifest) => (
              <PluginDrawerRow
                action={
                  <button
                    aria-label={`${manifest.name}已添加`}
                    className="secondary-button"
                    disabled
                    type="button"
                  >
                    已添加
                  </button>
                }
                key={manifest.id}
                pluginId={manifest.id}
              />
            ))
          ) : (
            <p className="drawer-empty">还没有插件放在工作台上。</p>
          )}
        </Section>

        <Section title="已隐藏">
          {hidden.length > 0 ? (
            hidden.map((manifest) => (
              <PluginDrawerRow
                action={
                  <button
                    aria-label={`恢复 ${manifest.name}`}
                    className="secondary-button"
                    onClick={() => onRestore(manifest.id)}
                    type="button"
                  >
                    恢复
                  </button>
                }
                key={manifest.id}
                pluginId={manifest.id}
              />
            ))
          ) : (
            <p className="drawer-empty">没有已隐藏插件。</p>
          )}
        </Section>
      </aside>
    </div>
  );
}

type PluginDrawerRowProps = {
  action: ReactNode;
  pluginId: PluginId;
};

function PluginDrawerRow({ action, pluginId }: PluginDrawerRowProps) {
  const manifest = getBuiltInPluginManifest(pluginId);

  return (
    <div className="drawer-plugin-row">
      <div>
        <p className="drawer-plugin-row__name">{manifest.name}</p>
        <p className="drawer-plugin-row__meta">{manifest.layout.defaultW}x{manifest.layout.defaultH} 工作台卡片</p>
      </div>
      {action}
    </div>
  );
}
