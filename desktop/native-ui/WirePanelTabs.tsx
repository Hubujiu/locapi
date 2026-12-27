import { type ViewStyle } from "nsh";
import { MenuChoice, caption, points } from "./controls";
import { UnderlineTabs } from "./UnderlineTabs";

export function SocketTransportChoice(p: {
  socketIO?: boolean;
  disabled: boolean;
  change: () => void;
}) {
  const value = () => p.socketIO ? "socketio" : "websocket";
  return (
    <MenuChoice
      id="socket-transport"
      label={caption("连接协议")}
      bordered
      customNames
      value={value()}
      options={[
        { value: "websocket", label: "Raw" },
        { value: "socketio", label: "Socket.IO" },
      ]}
      disabled={p.disabled}
      change={(next) => { if (next !== value()) p.change(); }}
      fontSize={13}
      style={{ width: points(118), height: 36, gap: 4, paddingHorizontal: 6 }}
    />
  );
}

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
      overflowLabel={p.label === "响应视图" ? "更多响应标签" : "更多请求参数标签"}
      borderBottom={p.borderBottom ?? false}
      style={p.style}
    />
  );
}
