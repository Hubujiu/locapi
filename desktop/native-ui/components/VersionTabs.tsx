import { View } from "nsh";
import { cornerRadius } from "../theme";
import { Button, caption, colors, row } from "../controls";

export function VersionTabs(p: {
  value: string;
  change: (section: string) => void;
}) {
  return (
    <View style={{ ...row, gap: 4, backgroundColor: colors().panel, borderRadius: cornerRadius, padding: 3 }}>
      <Each of={[["history", "历史记录"], ["tags", "Tag 版本"]]}>
        {(item) => (
          <Button
            label={caption(item()[1])}
            pressed={p.value === item()[0]}
            selected={p.value === item()[0]}
            onPress={() => p.change(item()[0])}
            style={{ flex: 1 }}
          />
        )}
      </Each>
    </View>
  );
}
