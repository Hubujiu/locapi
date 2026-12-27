import { signal } from "nsh";
import type { RecordData } from "./workspace";

export function createDesignInputs() {
  const schemaInputs = signal<Record<string, { text: string; error: string }>>(
    {},
  );
  function pendingSchema(id: string, value?: { text: string; error: string }) {
    const next = { ...schemaInputs() };
    if (value) next[id] = value;
    else if (Object.hasOwn(next, id)) delete next[id];
    else return;
    schemaInputs.set(next);
  }
  type DesignInput = { text: string; error: string; data?: RecordData };
  const designInputs = signal<Record<string, Record<string, DesignInput>>>({});
  function pendingDesign(id: string, field: string, value?: DesignInput) {
    const all = { ...designInputs() },
      fields = { ...all[id] };
    if (value) fields[field] = value;
    else if (Object.hasOwn(fields, field)) delete fields[field];
    else return;
    if (Object.keys(fields).length) all[id] = fields;
    else delete all[id];
    designInputs.set(all);
  }
  return { schemaInputs, pendingSchema, designInputs, pendingDesign };
}
