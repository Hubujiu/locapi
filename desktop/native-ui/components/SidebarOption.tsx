import { Button, colors } from "../controls";

export function SidebarOption(p: {
  id?: string;
  label: string;
  icon?: string;
  selected: boolean;
  disabled?: boolean;
  compact?: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      id={p.id}
      label={p.label}
      icon={p.icon}
      selected={p.selected}
      current={p.selected ? "page" : undefined}
      listItem
      disabled={p.disabled}
      style={{
        width: "100%",
        justifyContent: "flex-start",
        height: p.compact ? 34 : 38,
        paddingHorizontal: p.compact ? 8 : 12,
        gap: p.compact ? 6 : 9,
      }}
      hoverColor={colors().link}
      activeStyle={{ backgroundColor: colors().soft }}
      onPress={p.onPress}
    />
  );
}
