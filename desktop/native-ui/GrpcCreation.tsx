import { Picker, View, cleanup, signal } from "nsh";
import { Button, Field, Label, caption, colors, row } from "./controls";
import { ProjectDialog } from "./ProjectDialog";

type Source = { name: string; source: string };
type DirectoryPicker = () => Promise<{ name: string; files: Source[] } | null>;
type ProtoBundle = { proto: string; protoName?: string; files?: Record<string, string> };
export type GrpcDraft = ProtoBundle & { name: string; target: string };

async function pickSources(multiple: boolean) {
  const files = await Picker.pickFiles({
    filters: [{ name: "Proto", extensions: ["proto"] }],
    multiple,
    maxSize: 65536,
  });
  if (files.length > 32) throw Error(caption("最多添加 32 个依赖文件"));
  return Promise.all(files.map(async (item) => {
    if (!item.file || item.status === "tooLarge" || !/\.proto$/i.test(item.name))
      throw Error(caption("请选择不超过 64 KiB 的 .proto 文件"));
    const bytes = await item.file.arrayBuffer();
    const source = new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes));
    return { name: item.name, source };
  }));
}

function checkSource(item: Source) {
  if (item.name.length > 240 || !/^[-A-Za-z0-9_.]+(?:\/[-A-Za-z0-9_.]+)*\.proto$/.test(item.name) ||
      item.name.split("/").some((part) => part === "." || part === ".."))
    throw Error(caption("Proto 文件名仅支持英文字母、数字、点、短横线和下划线"));
  if (!item.source.trim() || item.source.includes("\0"))
    throw Error(caption("请选择非空的 UTF-8 文本文件"));
  const size = new TextEncoder().encode(item.source).length;
  if (size > 65536) throw Error(caption("请选择不超过 64 KiB 的 .proto 文件"));
  return size;
}

export function ProtoImport(p: {
  close: () => void;
  apply: (source: ProtoBundle) => void;
  chooseDirectory?: DirectoryPicker;
  manual?: () => void;
  replacing?: boolean;
}) {
  const file = signal<Source | null>(null);
  const groups = signal<{ name: string; files: Source[] }[]>([]);
  const picking = signal(false), error = signal("");
  let active = true;
  cleanup(() => { active = false; });

  async function choose(kind: "entry" | "files" | "folder") {
    if (picking()) return;
    picking.set(true);
    error.set("");
    try {
      if (kind === "entry") {
        const [item] = await pickSources(false);
        if (!active || !item) return;
        checkSource(item);
        file.set(item);
        groups.set([]);
        return;
      }
      const entry = file();
      if (!entry) return;
      const picked = kind === "folder" && p.chooseDirectory
        ? await p.chooseDirectory()
        : { name: "", files: await pickSources(true) };
      if (!active || !picked || (!picked.files.length && !picked.name)) return;
      const current = groups().flatMap((group) => group.files);
      const seen = new Map([entry, ...current].map((item) => [item.name, item.source]));
      let bytes = [entry, ...current].reduce((total, item) => total + checkSource(item), 0);
      const files: Source[] = [];
      for (const item of picked.files) {
        if (seen.get(item.name) === item.source) continue;
        if (seen.has(item.name)) throw Error(caption("存在同名的不同 Proto 文件") + " " + item.name);
        if (seen.size >= 33) throw Error(caption("最多添加 32 个依赖文件"));
        bytes += checkSource(item);
        if (bytes > 262144) throw Error(caption("Proto 文件合计不能超过 256 KiB"));
        files.push(item);
        seen.set(item.name, item.source);
      }
      if (!files.length) throw Error(caption("没有可添加的 Proto 依赖文件"));
      groups.set([...groups(), { name: picked.name || files[0].name, files }]);
    } catch (e) {
      if (active) error.set((e as Error).message);
    } finally {
      if (active) picking.set(false);
    }
  }
  return (
    <ProjectDialog
      title={caption("导入 Proto 文件")}
      width={600}
      height={226 + (file() ? 105 + Math.min(groups().length, 4) * 38 : 0) + (p.replacing || error() ? 52 : 0)}
      close={p.close}
      canSave={!!file() && !picking()}
      save={async () => {
        const selected = file();
        if (!selected || picking()) return false;
        const sources = groups().flatMap((group) => group.files);
        p.apply({
          proto: selected.source,
          protoName: selected.name,
          ...(sources.length && { files: Object.fromEntries(sources.map(({ name, source }) => [name, source])) }),
        });
      }}
    >
      <Label>.proto</Label>
      <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
        <Button id="grpc-pick-proto" icon="folder" label={caption("选择文件")} outline
          disabled={picking()} onPress={() => void choose("entry")} />
        <Label color={colors().muted} style={{ flex: 1, minWidth: 0 }}>
          {file()?.name || "UTF-8 · 64 KiB"}
        </Label>
        <If when={!!file()}>
          {() => <Button id="grpc-remove-entry" icon="delete" title={caption("移除") + " " + file()?.name}
            disabled={picking()} onPress={() => { file.set(null); groups.set([]); error.set(""); }} />}
        </If>
        <If when={!!p.manual}>
          {() => <Button id="grpc-manual" label={caption("手动编辑")} disabled={picking()} onPress={() => p.manual?.()} />}
        </If>
      </View>
      <If when={!!file()}>
        {() => (
          <View style={{ gap: 8 }}>
            <Label>{caption("依赖关系目录")}</Label>
            <Each of={groups()} key={(v) => v.files[0].name}>
              {(group, index) => (
                <View style={{ ...row, gap: 8 }}>
                  <Label style={{ flex: 1, minWidth: 0 }}>{group().name} ({group().files.length})</Label>
                  <Button icon="delete" title={caption("移除") + " " + group().name}
                    disabled={picking()} onPress={() => { groups.set(groups().filter((_, i) => i !== index())); error.set(""); }} />
                </View>
              )}
            </Each>
            <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
              <Button id="grpc-add-folder" icon="folder-add" label={caption("添加目录")} outline
                disabled={picking() || !p.chooseDirectory} onPress={() => void choose("folder")} />
              <Button id="grpc-add-files" label={caption("添加依赖文件")} disabled={picking()}
                onPress={() => void choose("files")} />
            </View>
          </View>
        )}
      </If>
      <If when={!!error() || p.replacing}>
        {() => (
          <Label wrap color={error() ? colors().red : colors().secondary}>
            {error() || caption("确定后将替换当前 Proto 定义并清空服务和方法选择。")}
          </Label>
        )}
      </If>
    </ProjectDialog>
  );
}

export function GrpcCreation(p: { create: (draft: GrpcDraft) => void; close: () => void; chooseDirectory?: DirectoryPicker }) {
  const name = signal(caption("新建gRPC")), target = signal(""), importing = signal(false);
  let field: any;
  function finish(source: ProtoBundle) {
    const address = target().trim();
    p.create({
      name: name().trim() || caption("新建gRPC"),
      target: address && !address.includes("://") ? "grpc://" + address : address,
      ...source,
    });
    p.close();
  }
  return (
    <If when={importing()} else={
      <ProjectDialog
        title={caption("新建gRPC")}
        width={600}
        height={290}
        close={p.close}
        focus={() => field?.focus()}
        save={async () => {
          importing.set(true);
          return false;
        }}
      >
        <Label>{caption("gRPC 名称")}</Label>
        <Field id="grpc-create-name" label={caption("gRPC 名称")}
          bind={(v) => (field = v)} maxLength={200} value={name()} change={name.set} />
        <Label>{caption("服务器地址")}</Label>
        <Field id="grpc-create-target" label={caption("服务器地址")}
          placeholder={caption("输入服务器地址，留空可导入 Proto 文件")}
          value={target()} change={target.set} />
      </ProjectDialog>
    }>
      {() => <ProtoImport close={() => importing.set(false)} chooseDirectory={p.chooseDirectory} manual={() => finish({ proto: "" })} apply={finish} />}
    </If>
  );
}
