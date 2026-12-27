import { signal, View, windowSize } from "nsh";
import { Calendar, TimeField, type CalendarEntry } from "nsh/base";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  Button,
  caption,
  colors,
  DropdownPopover,
  Glyph,
  Label,
  locale,
  points,
  row,
} from "./controls";
export type DateTimeRange = [string | null, string | null];

const defaultTimes = ["00:00:00", "23:59:59"];
const endpoints = ["开始日期", "结束日期"] as const;

const monthNames = new Intl.DateTimeFormat("en", { month: "short" });
const weekdayNames = ["日", "一", "二", "三", "四", "五", "六"];
const englishWeekdays = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export function calendarItem(item: CalendarEntry, day: () => string | null) {
  if (item.kind === "previous" || item.kind === "next")
    return (
      <Glyph
        name={item.kind === "previous" ? "chevron-left" : "chevron-right"}
        size={13}
      />
    );
  if (item.kind === "weekday")
    return (
      <Label size={11} color={colors().muted}>
        {(locale() === "en" ? englishWeekdays : weekdayNames)[item.value]}
      </Label>
    );
  const label =
    item.kind === "month" || item.kind === "monthToggle"
      ? locale() === "en"
        ? monthNames.format(new Date(2000, item.month - 1, 1))
        : `${item.month}月`
      : item.kind === "yearToggle" && locale() !== "en"
        ? `${item.year}年`
        : String(item.value);
  const selected = () => !!item.date && item.date === day();
  return (
    <View
      testID={item.date ? `date-time-day-${item.date}` : undefined}
      class="group-hover:bg-slate-100 dark:group-hover:bg-slate-800"
      style={{
        ...row,
        justifyContent: "center",
        width: item.kind === "day" ? 28 : undefined,
        paddingHorizontal: item.kind === "day" ? 0 : 4,
        height: 28,
        borderRadius: 5,
        backgroundColor: selected() ? colors().soft : undefined,
        pointerEvents: "none",
      }}
    >
      <Label
        size={12}
        bold={selected() || item.today}
        color={
          selected()
            ? colors().blue
            : item.outside
              ? colors().muted
              : colors().text
        }
      >
        {label}
      </Label>
    </View>
  );
}

function DateTimeField(p: {
  id: string;
  label: string;
  value: string | null;
  other: string | null;
  end: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
  change: (value: string | null) => void;
}) {
  const defaultTime = p.end ? defaultTimes[1] : defaultTimes[0];
  const day = signal<string | null>(null);
  const time = signal(defaultTime);
  const value = () => (day() ? `${day()}T${time()}` : null);
  const reversed = () => {
    const [start, end] = p.end ? [p.other, value()] : [value(), p.other];
    return Boolean(start && end && new Date(start) > new Date(end));
  };
  const width = () => Math.min(286, windowSize().width - 20);
  const reset = (value: string | null) => {
    day.set(value?.slice(0, 10) ?? null);
    time.set(value?.slice(11) ?? defaultTime);
  };

  return (
    <DropdownPopover
      align={p.end ? "end" : "start"}
      open={p.open}
      exitMotion={false}
      style={{ flex: 1, minWidth: 0 }}
      popupStyle={{ width: width() }}
      onOpenChange={(event) => {
        if (event.open) reset(p.value);
        p.setOpen(event.open);
      }}
      trigger={
        <Button
          id={p.id}
          title={p.label}
          expanded={p.open}
          description={p.value?.replace("T", " ")}
          tooltip={false}
          style={{
            width: "100%",
            height: 30,
            backgroundColor: p.open ? colors().soft : "transparent",
            justifyContent: "flex-start",
          }}
        >
          <Label
            size={12}
            color={p.value ? colors().text : colors().muted}
            style={{ flex: 1, minWidth: 0 }}
          >
            {p.value?.replace("T", " ") ?? p.label}
          </Label>
          <Glyph name="date-time" size={14} color={colors().muted} />
        </Button>
      }
    >
      <View testID={`${p.id}-popup`} style={{ gap: 8, padding: 8 }}>
        <View style={{ ...row, justifyContent: "space-between" }}>
          <Label size={13} bold>
            {p.label}
          </Label>
          <Label size={13} id={`${p.id}-time`}>
            {time()}
          </Label>
        </View>
        <View style={{ gap: 8 }}>
          <Calendar
            value={day()}
            firstDayOfWeek={1}
            previousAccessibilityLabel={caption("上个月")}
            nextAccessibilityLabel={caption("下个月")}
            renderItem={(item) => calendarItem(item, day)}
            headerStyle={{
              height: 32,
              borderBottomWidth: 1,
              borderColor: colors().line,
            }}
            itemClass="group focus-visible:ring-2 rounded-md"
            itemStyle={{
              minWidth: 30,
              height: 30,
              alignItems: "center",
              justifyContent: "center",
            }}
            onChange={({ value }) => {
              if (typeof value === "string") day.set(value);
            }}
          />
          <View
            style={{
              ...row,
              justifyContent: "space-between",
              gap: 8,
              paddingTop: 6,
              borderTopWidth: 1,
              borderColor: colors().line,
            }}
          >
            <Label size={12} color={colors().muted}>
              {caption("时间")}
            </Label>
            <TimeField
              testID={`${p.id}-time-field`}
              value={time()}
              precision="second"
              hourCycle="h23"
              accessibilityLabel={caption("时间")}
              onChange={({ value }) => time.set(value)}
              style={{
                ...row,
                height: 28,
                paddingHorizontal: 6,
                gap: 2,
                borderRadius: cornerRadius,
                borderWidth: 1,
                borderColor: colors().edge,
                backgroundColor: colors().bg,
              }}
              segmentClass="group rounded px-1 py-0.5 focus:bg-blue-500/15"
              segmentStyle={{
                fontSize: points(12),
                fontVariant: ["tabular-nums"],
                color: colors().text,
              }}
              separatorStyle={{
                fontSize: points(12),
                color: colors().muted,
              }}
              renderSegment={(entry) => (
                <View
                  testID={`${p.id}-${entry.segment}`}
                  style={{
                    paddingHorizontal: 3,
                    paddingVertical: 1,
                    borderRadius: 4,
                    pointerEvents: "none",
                  }}
                >
                  <Label size={12} tabular color={colors().text}>
                    {entry.label}
                  </Label>
                </View>
              )}
            />
          </View>
        </View>
        <If when={reversed()}>
          {() => (
            <Label size={12} color={colors().red}>
              {caption("结束时间不能早于开始时间")}
            </Label>
          )}
        </If>
        <View
          style={{
            ...row,
            gap: 6,
            paddingTop: 6,
            borderTopWidth: 1,
            borderColor: colors().line,
          }}
        >
          <Button
            id={`${p.id}-clear`}
            label={caption("清空")}
            onPress={() => reset(null)}
          />
          <View style={{ flex: 1 }} />
          <Button
            id={`${p.id}-cancel`}
            label={caption("取消")}
            onPress={() => p.setOpen(false)}
          />
          <Button
            id={`${p.id}-confirm`}
            label={caption("确定")}
            primary
            disabled={reversed()}
            onPress={() => {
              if (value() !== p.value) p.change(value());
              p.setOpen(false);
            }}
          />
        </View>
      </View>
    </DropdownPopover>
  );
}

export function DateTimeRangePicker(p: {
  id: string;
  label: string;
  value: DateTimeRange;
  width: number;
  change: (range: DateTimeRange) => void;
}) {
  const active = signal<number | null>(null);
  return (
    <View
      testID={p.id}
      role="group"
      accessibilityLabel={p.label}
      style={{
        ...row,
        width: p.width,
        height: 32,
        borderWidth: 1,
        borderRadius: 5,
        borderColor: colors().line,
        backgroundColor: colors().bg,
      }}
    >
      <DateTimeField
        id={`${p.id}-start`}
        label={caption(endpoints[0])}
        value={p.value[0]}
        other={p.value[1]}
        end={false}
        open={active() === 0}
        setOpen={(open) => {
          if (open || active() === 0) active.set(open ? 0 : null);
        }}
        change={(value) => p.change([value, p.value[1]])}
      />
      <Glyph name="arrow-right" size={12} color={colors().muted} />
      <DateTimeField
        id={`${p.id}-end`}
        label={caption(endpoints[1])}
        value={p.value[1]}
        other={p.value[0]}
        end
        open={active() === 1}
        setOpen={(open) => {
          if (open || active() === 1) active.set(open ? 1 : null);
        }}
        change={(value) => p.change([p.value[0], value])}
      />
    </View>
  );
}
