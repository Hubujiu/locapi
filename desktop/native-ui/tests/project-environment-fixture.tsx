import { keymap, mount, signal, View } from "nsh";
import { ConfirmDialogHost } from "../ConfirmDialog";
import { ProjectEnvironment } from "../ProjectEnvironment";
import type { RecordData, Workspace } from "../workspace";

mount(() => {
  const project = signal<RecordData>({
    id: "demo",
    configRevision: 1,
    globalVariables: Object.fromEntries(
      Array.from({ length: 31 }, (_, i) => ["key" + String(i).padStart(2, "0"), i]),
    ),
  });
  keymap.bind(
    { "mod+shift+y": () => project.set({ ...project(), configRevision: 2 }) },
    { scope: "app", when: "always", overFocused: true },
  );
  const workspace = {
    project,
    act: (action: () => void) => action(),
    updateProject: (patch: RecordData) => project.set({ ...project(), ...patch }),
  } as unknown as Workspace;
  return (
    <View style={{ flex: 1 }}>
      <ProjectEnvironment w={workspace} />
      <ConfirmDialogHost />
    </View>
  );
});
