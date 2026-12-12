import { DictionaryParameter } from "./DictionaryParameter";
import type { RecordData, Workspace } from "./workspace";

type PairGroup = "query" | "headers" | "path" | "form" | "cookies";
export type PairCommand = {
  mode: "choose" | "define";
  index: number;
  returnFocus?: () => void;
};

export function PairDialog(p: {
  w: Workspace;
  group: PairGroup;
  command: PairCommand;
  close: () => void;
  source?: { entry: RecordData; apply: (row: RecordData) => void };
}) {
  function close() {
    const restore = p.command.returnFocus;
    p.close();
    if (restore) setTimeout(restore, 35);
  }
  return (
    <DictionaryParameter
      w={p.w}
      group={p.group}
      index={p.command.index}
      mode={p.command.mode}
      close={close}
      source={p.source}
    />
  );
}
