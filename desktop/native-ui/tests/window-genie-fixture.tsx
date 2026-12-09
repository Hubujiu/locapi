import { View, mount, signal } from "nsh";
import { localImportFileModes } from "../../../src/shared/local-import-modes.js";
import { Button, Label, configureGlobalChrome } from "../controls";
import { ImportSources } from "../ImportSources";
import { WindowGenie, createWindowGenie } from "../WindowGenie";

mount(() => {
  configureGlobalChrome();
  const genie = createWindowGenie(true);
  const commits = signal(0);
  const lastTrayAnchor = signal(0);

  return (
    <WindowGenie controller={genie}>
      <View
        style={{
          flex: 1,
          padding: 16,
          gap: 12,
          backgroundColor: "#ffffff",
        }}
      >
        <Label
          id="clamped-swagger"
          size={13}
          style={{ lineHeight: 14 }}
        >
          Swagger
        </Label>
        <ImportSources
          items={localImportFileModes.slice(0, 2)}
          mode={localImportFileModes[0].value}
          choose={() => {}}
          busy={false}
          settings
        />
        <Label id="genie-phase" size={12}>
          {() => `phase:${genie.phase()}`}
        </Label>
        <Label id="genie-anchor" size={12}>
          {() => `anchor:${genie.anchorX().toFixed(2)}`}
        </Label>
        <Label id="genie-commits" size={12}>
          {() => `commits:${commits()}`}
        </Label>
        <Label id="genie-tray-anchor" size={12}>
          {() => `tray:${lastTrayAnchor().toFixed(2)}`}
        </Label>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button
            id="btn-collapse-taskbar"
            onPress={() =>
              genie.collapse("taskbar", () => commits.set(commits() + 1))
            }
          >
            Minimize
          </Button>
          <Button
            id="btn-collapse-tray"
            onPress={() => {
              const anchor = genie.rememberTrayAnchor(
                { origin: { x: 1120, y: 780 }, size: { width: 24, height: 24 } },
                { origin: { x: 100, y: 50 }, size: { width: 1100, height: 700 } },
              );
              lastTrayAnchor.set(anchor);
              genie.collapse("tray", () => commits.set(commits() + 1));
            }}
          >
            Tray
          </Button>
          <Button
            id="btn-expand-tray"
            onPress={() => genie.expand("tray")}
          >
            Restore Tray
          </Button>
          <Button
            id="btn-mark-collapsed"
            onPress={() => genie.markCollapsed("taskbar")}
          >
            Mark Collapsed
          </Button>
          <Button
            id="btn-expand-taskbar"
            onPress={() => genie.expand("taskbar")}
          >
            Restore Taskbar
          </Button>
        </View>
      </View>
    </WindowGenie>
  );
});
