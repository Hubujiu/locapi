import { View, signal } from "nsh";
import { designParameterTabs } from "../../src/shared/http-request-tab-model.js";
import { httpBodyFamily } from "../../src/shared/http-body-family.js";
import { BodySelector } from "./BodySelector";
import { BinaryBody } from "./BodyFields";
import { RawRequestBody } from "./RawRequestBody";
import { Button, colors } from "./controls";
import { EmptyState } from "./primitives";
import { DesignHeading } from "./DesignMetadata";
import { RequestForm } from "./requests/RequestForm";
import { DesignTabs } from "./DesignTabs";
import { RequestAuth } from "./requests/RequestAuth";
import { RequestSchema } from "./requests/RequestSchema";
import type { Workspace } from "./workspace";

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
    family = () => httpBodyFamily(r().bodyType);
  return (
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
          <EmptyState
            compact
            icon="body-empty"
            iconSize={28}
            title="当前请求未包含 Body"
            titleColor={colors().muted}
            style={{ height: 120, paddingVertical: 0 }}
          />
        )}
      </If>
      <If when={["urlencoded", "form-data"].includes(family())}>
        {() => <RequestForm w={w} />}
      </If>
      <If when={family() === "raw" && !p.expanded}>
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
          r().bodyType === "msgpack" ||
          (family() === "raw" && p.expanded)
        }
      >
        {() => (
          <RawRequestBody
            w={w}
            design
            expanded={p.expanded}
            expand={p.expand}
            helperOpen={family() === "raw" ? p.helperOpen : undefined}
            onHelperChange={family() === "raw" ? p.changeHelper : undefined}
          />
        )}
      </If>
    </View>
  );
}
export function DesignParameters(p: {
  w: Workspace;
  expanded?: boolean;
  expand?: (expanded: boolean) => void;
}) {
  const w = p.w,
    r = () => w.current()!,
    tab = () => tabs().some(([key]) => key === w.designParameter()) ? w.designParameter() : "headers";
  const rawView = signal("schema");
  const helperOpen = signal(true);
  const extraSchema = signal(false);
  const tabs = () => designParameterTabs(r(), w.project());
  return (
    <View style={{ gap: 9 }}>
      <If when={!p.expanded}>
        {() => (
          <>
            <DesignHeading label="设计请求参数" icon="design-params" />
            <DesignTabs
              id="design-tab"
              label="设计请求参数标签"
              tabs={tabs()}
              value={tab()}
              change={w.designParameter.set}
            />
          </>
        )}
      </If>
      <View style={{ paddingTop: p.expanded ? 0 : 3 }}>
        <If when={tab() === "headers"}>{() => <RequestForm w={w} group="headers" />}</If>
        <If when={tab() === "cookies"}>{() => <RequestForm w={w} group="cookies" />}</If>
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
              <If when={!p.expanded && httpBodyFamily(r().bodyType) !== "raw"}>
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
