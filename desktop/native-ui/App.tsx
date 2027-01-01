import { cleanup, mount, platform } from "nsh";
import { Application, Window } from "nsh/desktop";
import { desktopServices } from "./desktop-services.js";
import { reduceAppMotion } from "./Motion";
import { Workbench } from "./Workbench";
import config from "./nsh.json";

mount(() => {
  const host = desktopServices(globalThis.process?.env?.LOCAL_API_NATIVE_HOST);
  const offReopen = Application.on("reopen", host.show);
  const offQuit = Application.on("quitRequest", () => {
    host.show();
    void host.close(true);
  });
  cleanup(offReopen);
  cleanup(offQuit);
  const customWindowControls = platform.os === "windows";
  const closeWindow = () => host.close();
  return (
    <Window
      id="main"
      smoothWheel={!reduceAppMotion()}
      frame={customWindowControls ? "none" : "default"}
      titleBar={{ style: "hidden", height: 48 }}
      minSize={config.window.minSize}
      backdrop="popover"
      closeOnPress={false}
      onClosePress={closeWindow}
    >
      {() => (
        <Workbench
          desktop={host.desktop}
          onWindowClose={customWindowControls ? closeWindow : undefined}
        />
      )}
    </Window>
  );
});
