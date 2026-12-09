import { View, signal } from "nsh";
import { namedFormRows } from "../../src/shared/http-request-tab-model.js";
import { BodySelector } from "./BodySelector";
import { BinaryBody } from "./BodyFields";
import { RawRequestBody } from "./RawRequestBody";
import { Button, Glyph, Label, colors } from "./controls";
import { DesignHeading } from "./DesignMetadata";
import { RequestForm } from "./RequestForm";
import { DesignTabs } from "./DesignTabs";
import { RequestAuth } from "./RequestAuth";
import { RequestSchema } from "./RequestSchema";
import type { RecordData, Workspace } from "./workspace";

const rawBodyTabs = [
  { key: "schema", label: "数据结构", id: "design-body-schema" },
  { key: "example", label: "示例", id: "design-body-example" },
];

function DesignBody(p: {
  w: Workspace;
  rawView: string;
  selectRawView: (key: string) => void;
  expanded?: boolean;
  expand?: (expanded: boolean) => void;
  helperOpen: boolean;
  changeHelper: (open: boolean) => void;
}) {
  const w = p.w,
    r = () => w.current()!,
    family = () => (r().bodyType === "json" ? "raw" : r().bodyType);
  return (
    <If
      when={r().graphqlEditorVersion === 1}
      else={
        <View style={{ gap: 8 }}>
          <If when={!p.expanded}>{() => <BodySelector w={w} split={false} />}</If>
          <If when={family() === "binary"}>
            {() => (
              <View style={{ minHeight: 100 }}>
                <BinaryBody w={w} />
              </View>
            )}
          </If>
          <If when={family() === "none"}>
            {() => (
              <View
                style={{
                  height: 120,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                <Glyph name="body-empty" color={colors().muted} size={26} />
                <Label color={colors().muted}>当前请求未包含 Body</Label>
              </View>
            )}
          </If>
          <If when={["urlencoded", "form-data"].includes(family())}>
            {() => <RequestForm w={w} />}
          </If>
          <If when={r().bodyType === "json" && !p.expanded}>
            {() => (
              <RequestSchema
                w={w}
                tabs={rawBodyTabs}
                view={p.rawView}
                onSelect={p.selectRawView}
                example={(header) => <RawRequestBody w={w} design expand={p.expand} header={header}
                  helperOpen={p.helperOpen} onHelperChange={p.changeHelper} />}
              />
            )}
          </If>
          <If
            when={
              r().bodyType === "raw" ||
              r().bodyType === "msgpack" ||
              (r().bodyType === "json" && p.expanded)
            }
          >
            {() => (
              <RawRequestBody
                w={w}
                design
                expanded={p.expanded}
                expand={p.expand}
                helperOpen={r().bodyType === "json" ? p.helperOpen : undefined}
                onHelperChange={r().bodyType === "json" ? p.changeHelper : undefined}
              />
            )}
          </If>
        </View>
      }
    >
      {() => (
        <View style={{ gap: 8 }}>
          <Label wrap color={colors().muted}>
            此接口使用 GraphQL 请求编辑器。切到调试可编辑 Query / Variables。
          </Label>
          <Button
            label="打开 GraphQL 调试"
            outline
            style={{ alignSelf: "flex-start" }}
            onPress={() => {
              w.parameter.set("graphql");
              w.mode.set("调试");
            }}
          />
        </View>
      )}
    </If>
  );
}
export function DesignParameters(p: {
  w: Workspace;
  expanded?: boolean;
  expand?: (expanded: boolean) => void;
}) {
  const w = p.w,
    r = () => w.current()!,
    tab = w.designParameter;
  const rawView = signal("schema");
  const helperOpen = signal(true);
  const extraSchema = signal(false);
  const tabs = () => {
    const count = (r().path || []).filter((item: RecordData) =>
      String(item.key || "").trim(),
    ).length;
    const bodyType = r().bodyType || "none";
    const bodyCount = ["form-data", "urlencoded"].includes(bodyType)
      ? namedFormRows(r())
      : Number(bodyType !== "none");
    return [
      ["headers", "Header"],
      ["query", "Query"],
      ["path", count ? "Path(" + count + ")" : "Path"],
      ["body", bodyCount ? "Body (" + bodyCount + ")" : "Body"],
      ["auth", "认证"],
    ];
  };
  return (
    <View style={{ gap: 9 }}>
      <If when={!p.expanded}>
        {() => (
          <>
            <DesignHeading label="设计请求参数" icon="☷" />
            <DesignTabs
              id="design-tab"
              label="设计请求参数标签"
              tabs={tabs()}
              value={tab()}
              change={tab.set}
            />
          </>
        )}
      </If>
      <View style={{ paddingTop: p.expanded ? 0 : 3 }}>
        <If when={tab() === "headers"}>{() => <RequestForm w={w} group="headers" />}</If>
        <If when={tab() === "query"}>{() => <RequestForm w={w} group="query" />}</If>
        <If when={tab() === "path"}>{() => <RequestForm w={w} group="path" />}</If>
        <If when={tab() === "body"}>
          {() => (
            <View style={{ gap: 8 }}>
              <DesignBody
                w={w}
                rawView={rawView()}
                selectRawView={rawView.set}
                expanded={p.expanded}
                expand={p.expand}
                helperOpen={helperOpen()}
                changeHelper={helperOpen.set}
              />
              <If when={!p.expanded && (r().bodyType !== "json" || r().graphqlEditorVersion === 1)}>
                <Button id="design-extra-request-schema" label="请求数据结构"
                  expanded={extraSchema()}
                  icon={extraSchema() ? "chevron-down" : "chevron-right"}
                  style={{ alignSelf: "flex-start" }}
                  onPress={() => extraSchema.set(!extraSchema())} />
                <If when={extraSchema()}>{() => <RequestSchema w={w} />}</If>
              </If>
            </View>
          )}
        </If>
        <If when={tab() === "auth"}>{() => <RequestAuth w={w} />}</If>
      </View>
    </View>
  );
}
