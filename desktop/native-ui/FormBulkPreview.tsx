import { Scroll, View, signal, windowSize, type ScrollRef } from "nsh";
import { Scrollbar } from "nsh/base";
import { Label, colors, points, row } from "./controls";
import { bulkValue } from "./form-bulk-model";
import { formTypeColor } from "./form-presentation";
import { formFileRepresentation } from "../../src/shared/form-field-types.js";
import { modelType } from "./MockSchemaField";
import type { RecordData } from "./workspace";

const valueWidth = 168;
const descriptionWidth = 238;
const headerHeight = 34;

export function FormBulkPreview(p: { rows: RecordData[]; valid: boolean }) {
  const rowHeight = () => Math.max(42, points(12) * 2 + 18);
  const hovered = signal(-1);
  const offset = signal(0);
  const viewport = signal(0);
  const scroll = signal<ScrollRef>();
  const contentWidth = () =>
    Math.max(valueWidth + descriptionWidth, viewport());
  const maxOffset = () => contentWidth() - viewport();
  const indices = () => p.rows.map((_, index) => index);
  const pinnedWidth = () => (windowSize().width < 520 ? 118 : 150);
  const cellStyle = (header: boolean, active = false) => ({
    ...row,
    height: header ? headerHeight : rowHeight(),
    paddingHorizontal: 9,
    overflow: "hidden" as const,
    borderBottomWidth: 1,
    borderColor: colors().line,
    backgroundColor: header
      ? colors().subtle
      : active
        ? colors().hover
        : colors().bg,
  });
  const typeFor = (entry: RecordData) =>
    formFileRepresentation(entry)
      ? "file"
      : entry.schema === undefined
        ? "string"
        : modelType(entry.schema);
  function scrollKey(key: string) {
    const target = {
      Home: 0,
      End: maxOffset(),
      ArrowLeft: offset() - 64,
      ArrowRight: offset() + 64,
    }[key];
    if (target !== undefined)
      scroll()?.scrollTo({
        x: Math.max(0, Math.min(maxOffset(), target)),
        animated: false,
      });
  }
  return (
    <If
      when={p.rows.length > 0}
      else={
        p.valid && (
          <View style={{ padding: 10 }}>
            <Label color={colors().muted}>暂无参数</Label>
          </View>
        )
      }
    >
      <View
        role="table"
        accessibilityLabel="参数预览"
        style={{ flex: 1, minHeight: 0 }}
      >
        <Scroll style={{ flex: 1, minHeight: 0 }}>
          <View style={{ ...row, alignItems: "flex-start" }}>
            <View
              style={{
                width: pinnedWidth(),
                flexShrink: 0,
                borderRightWidth: 1,
                borderColor: colors().line,
              }}
            >
              <View role="columnheader" style={cellStyle(true)}>
                <Label size={12} color={colors().muted}>
                  参数名
                </Label>
              </View>
              <Each of={indices()} key={(index) => index}>
                {(index) => {
                  const entry = () => p.rows[index()] ?? {};
                  const type = () => typeFor(entry());
                  const tint = () => formTypeColor(type());
                  return (
                    <View
                      role="cell"
                      onMouseEnter={() => hovered.set(index())}
                      onMouseLeave={() => hovered.set(-1)}
                      style={{
                        ...cellStyle(false, hovered() === index()),
                        gap: 6,
                      }}
                    >
                      <Label
                        size={12}
                        style={{ flex: 1, minWidth: 0, numberOfLines: 2 }}
                      >
                        {entry().key}
                      </Label>
                      <View
                        style={{
                          paddingHorizontal: 6,
                          paddingVertical: 3,
                          borderRadius: 4,
                          flexShrink: 0,
                          backgroundColor:
                            tint() + (hovered() === index() ? "25" : "15"),
                        }}
                      >
                        <Label size={11} color={tint()}>
                          {type()}
                        </Label>
                      </View>
                    </View>
                  );
                }}
              </Each>
            </View>
            <View
              onLayout={(e) => viewport.set(e.bounds.size.width)}
              style={{ flex: 1, minWidth: 0, position: "relative" }}
            >
              <Scroll
                horizontal
                ref={(view) => scroll.set(view)}
                scrollbar={false}
                testID="form-bulk-preview-scroll"
                accessibilityLabel="参数值和描述，可横向滚动"
                focusable
                captureKeys={["ArrowLeft", "ArrowRight", "Home", "End"]}
                onKeyDown={(e) => scrollKey(e.key)}
                onScroll={(e) => offset.set(e.offset.x)}
                style={{ height: headerHeight + p.rows.length * rowHeight() }}
              >
                <View style={{ width: contentWidth() }}>
                  <View role="row" style={row}>
                    <View
                      role="columnheader"
                      style={{ ...cellStyle(true), width: valueWidth }}
                    >
                      <Label size={12} color={colors().muted}>
                        参数值
                      </Label>
                    </View>
                    <View
                      role="columnheader"
                      style={{ ...cellStyle(true), flex: 1 }}
                    >
                      <Label size={12} color={colors().muted}>
                        描述
                      </Label>
                    </View>
                  </View>
                  <Each of={indices()} key={(index) => index}>
                    {(index) => (
                      <View
                        role="row"
                        style={row}
                        onMouseEnter={() => hovered.set(index())}
                        onMouseLeave={() => hovered.set(-1)}
                      >
                        <View
                          role="cell"
                          style={{
                            ...cellStyle(false, hovered() === index()),
                            width: valueWidth,
                          }}
                        >
                          <Label size={12} style={{ flex: 1, minWidth: 0, numberOfLines: 2 }}>
                            {bulkValue(p.rows[index()] ?? {})}
                          </Label>
                        </View>
                        <View
                          role="cell"
                          style={{
                            ...cellStyle(false, hovered() === index()),
                            flex: 1,
                            minWidth: 0,
                          }}
                        >
                          <Label size={12} style={{ flex: 1, minWidth: 0, numberOfLines: 2 }}>
                            {p.rows[index()]?.description ?? ""}
                          </Label>
                        </View>
                      </View>
                    )}
                  </Each>
                </View>
              </Scroll>
              <Each of={["left", "right"] as const}>
                {(side) => (
                  <View
                    style={{
                      pointerEvents: "none",
                      position: "absolute",
                      top: 0,
                      bottom: 0,
                      [side()]: 0,
                      width: 16,
                      opacity: (
                        side() === "left"
                          ? offset() > 1
                          : offset() < maxOffset() - 1
                      )
                        ? 1
                        : 0,
                      backgroundImage: `linear-gradient(${side() === "left" ? 90 : 270}deg,${colors().bg} 0%,${colors().bg}00 100%)`,
                    }}
                  />
                )}
              </Each>
            </View>
          </View>
        </Scroll>
        <If when={scroll() && maxOffset() > 1}>
          <Scrollbar
            scroll={scroll()}
            axis="horizontal"
            mode="always"
            accessibilityLabel="横向拖动参数预览"
            style={{
              marginLeft: pinnedWidth(),
              height: 9,
              padding: 2,
              backgroundColor: colors().subtle,
            }}
            thumbStyle={{ borderRadius: 4, backgroundColor: colors().muted }}
          />
        </If>
      </View>
    </If>
  );
}
