import { cleanup, mount, platform } from "nsh";
import { Application, Window } from "nsh/desktop";
import { desktopServices } from "./desktop-services.js";
import { WindowGenie, createWindowGenie } from "./WindowGenie";
import { Workbench } from "./Workbench";

mount(() => {
  const customWindowControls = platform.os === "windows";
  const genie = createWindowGenie(customWindowControls);
  const host = desktopServices(
    globalThis.process?.env?.LOCAL_API_NATIVE_HOST,
    genie,
  );
  const offReopen = Application.on("reopen", () => host.show());
  const offQuit = Application.on("quitRequest", () => {
    host.show();
    void host.close(true);
  });
  cleanup(offReopen);
  cleanup(offQuit);
  cleanup(() => genie.dispose());

  let wasMinimized = false;
  let launched = false;
  const closeWindow = () => host.close();
  const minimizeWindow = () => {
    const win = Window.get("main");
    if (!win) return;
    genie.collapse("taskbar", () => win.minimize());
  };

  return (
    <Window
      id="main"
      frame={customWindowControls ? "none" : "default"}
      transparent={customWindowControls}
      titleBar={{ style: "hidden", height: 48 }}
      minSize={{ width: 900, height: 600 }}
      backdrop={customWindowControls ? "none" : "popover"}
      closeOnPress={false}
      onClosePress={closeWindow}
      onModeChange={(event) => {
        if (event.minimized && !wasMinimized) {
          wasMinimized = true;
          genie.markCollapsed("taskbar");
        } else if (!event.minimized && wasMinimized) {
          wasMinimized = false;
          if (genie.phase() === "collapsed" || genie.phase() === "collapsing") {
            genie.expand("taskbar");
          }
        }
      }}
    >
      {() => {
        if (!launched) {
          launched = true;
          genie.expandOnLaunch();
        }
        return (
          <WindowGenie controller={genie}>
            <Workbench
              desktop={host.desktop}
              onWindowMinimize={
                customWindowControls ? minimizeWindow : undefined
              }
              onWindowClose={customWindowControls ? closeWindow : undefined}
            />
          </WindowGenie>
        );
      }}
    </Window>
  );
});
