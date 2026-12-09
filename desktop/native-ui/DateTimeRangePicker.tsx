import { Scroll, signal, View, windowSize, type ScrollRef } from "nsh";
import { Calendar, type CalendarEntry } from "nsh/base";
import {
  Button,
  caption,
  colors,
  DropdownPopover,
  Glyph,
  Label,
  locale,
  row,
} from "./controls";
export type DateTimeRange = [string | null, string | null];

const defaultTimes = ["00:00:00", "23:59:59"];
const endpoints = ["开始日期", "结束日期"] as const;
const timeParts = [
  { key: "hour", label: "小时", limit: 24 },
  { key: "minute", label: "分钟", limit: 60 },
  { key: "second", label: "秒", limit: 60 },
];
const timeRowHeight = 26;
const twoDigits = (value: number) => String(value).padStart(2, "0");

const monthNames = new Intl.DateTimeFormat("en", { month: "short" });
const weekdayNames = ["日", "一", "二", "三", "四", "五", "六"];
const englishWeekdays = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function calendarItem(item: CalendarEntry, day: () => string | null) {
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

function TimeColumn(p: {
  id: string;
  label: string;
  limit: number;
  value: number;
  height: number;
  change: (value: number) => void;
}) {
  const values = Array.from({ length: p.limit }, (_, value) => value);
  let scroll: ScrollRef | null = null;
  let positioned = false;
  return (
    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
      <Label size={11} color={colors().muted} style={{ textAlign: "center" }}>
        {caption(p.label)}
      </Label>
      <Scroll
        testID={p.id}
        scrollbar={false}
        ref={(view) => {
          scroll = view;
        }}
        onLayout={() => {
          if (positioned) return;
          positioned = true;
          scroll?.scrollTo({
            y: Math.max(0, p.value - 2) * timeRowHeight,
            animated: false,
          });
        }}
        contentStyle={{ paddingHorizontal: 3 }}
        style={{ height: p.height }}
      >
        <Each of={values}>
          {(value) => (
            <Button
              id={`${p.id}-${twoDigits(value())}`}
              title={`${caption(p.label)} ${twoDigits(value())}`}
              label={twoDigits(value())}
              size={12}
              selected={value() === p.value}
              pressed={value() === p.value}
              style={{ height: timeRowHeight, paddingHorizontal: 0 }}
              onPress={() => p.change(value())}
            />
          )}
        </Each>
      </Scroll>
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
  const stacked = () => windowSize().width < 495;
  const width = () => Math.min(472, windowSize().width - 20);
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
          <Glyph name="◷" size={14} color={colors().muted} />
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
        <View style={{ flexDirection: stacked() ? "column" : "row", gap: 8 }}>
          <Calendar
            value={day()}
            firstDayOfWeek={1}
            previousAccessibilityLabel={caption("上个月")}
            nextAccessibilityLabel={caption("下个月")}
            renderItem={(item) => calendarItem(item, day)}
            style={{ flex: stacked() ? undefined : 1, minWidth: 0 }}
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
              alignItems: "flex-start",
              width: stacked() ? "100%" : 154,
              borderLeftWidth: stacked() ? 0 : 1,
              borderTopWidth: stacked() ? 1 : 0,
              borderColor: colors().line,
              paddingLeft: stacked() ? 0 : 5,
              paddingTop: stacked() ? 5 : 0,
            }}
          >
            <Each of={timeParts} key={(part) => part.key}>
              {(part, position) => (
                <TimeColumn
                  id={`${p.id}-${part().key}`}
                  label={part().label}
                  limit={part().limit}
                  height={stacked() ? 78 : 234}
                  value={Number(time().split(":")[position()])}
                  change={(value) => {
                    const parts = time().split(":");
                    parts[position()] = twoDigits(value);
                    time.set(parts.join(":"));
                  }}
                />
              )}
            </Each>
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
