import { type ViewStyle } from "nsh";
import { points } from "./controls";
import { UnderlineTabs } from "./UnderlineTabs";

export function WirePanelTabs(p: {
  id: string;
  label: string;
  items: readonly (readonly [string, string] | readonly [string, string, number | undefined])[];
  active: string;
  choose: (key: string) => void;
  inset?: number;
  overflow?: boolean;
  borderBottom?: boolean;
  style?: ViewStyle;
}) {
  return (
    <UnderlineTabs
      prefix={p.id + "-"}
      label={p.label}
      items={p.items.map(([key, label, count]) => ({ key, label, count }))}
      value={p.active}
      onChange={p.choose}
      height={Math.max(36, points(13) + 22)}
      gap={4}
      inset={p.inset || 0}
      fontSize={13}
      tabPadding={10}
      overflow={p.overflow !== false}
      borderBottom={p.borderBottom ?? false}
      style={p.style}
    />
  );
}
