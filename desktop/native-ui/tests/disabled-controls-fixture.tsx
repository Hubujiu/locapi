import { mount, signal, View } from "nsh";
import { Button, Field, Label } from "../controls";
import { RequestSplitButton } from "../HTTPRequestParts";

mount(() => {
  const locked = signal(true);
  const count = signal(0);
  const run = () => count.set(count() + 1);
  return (
    <View style={{ flex: 1, padding: 16, gap: 16, backgroundColor: "#ffffff" }}>
      <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
        <Field id="first" label="Start" value="" change={() => {}} style={{ width: 60 }} />
        <Button id="main" label="Save" disabled={locked()} primary onPress={run} />
        <Button id="delete" label="Delete" disabled={locked()} danger onPress={run} />
        <Button id="custom" disabled={locked()} icon="add" title="Add"
          color="#0055ff" style={{ opacity: 1, cursor: "pointer" }}
          onKey={run} onPress={run} />
        <Button id="last" label="Toggle" outline onPress={() => locked.set(!locked())} />
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <RequestSplitButton id="send" label="Send" title="Actions" width={112}
          primary disabled={locked()} actions={[{ label: "Test", run }]} onPress={run} />
        <RequestSplitButton id="save" label="Save" title="Save options" width={112}
          disabled={locked()} actions={[{ label: "Test", run }]} onPress={run} />
      </View>
      <Label>{"Count " + count()}</Label>
      <Button id="long-hint" label="Details" tooltip={"Long tooltip content ".repeat(6)} onPress={run} />
    </View>
  );
});
