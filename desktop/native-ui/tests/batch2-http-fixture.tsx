import { mount, Storage } from "nsh";
import { Workbench } from "../Workbench";

const origin = "http://127.0.0.1:4318";

mount(() => (
  <Workbench
    session={`${origin}/#token=${"a".repeat(64)}`}
    desktop={{
      formCode: async (request: any) => {
        if (!request.schemaMode) throw Error("Expected the shared schema code catalog");
        if (!request.format) return [
          { value: "typescript", label: "TypeScript", options: [] },
          { value: "python", label: "Python", options: [] },
          { value: "go", label: "Go", options: [] },
        ];
        const { schema, format, name } = request;
        await Storage.setItem("batch2-model-code-request", JSON.stringify(request));
        const outputs = {
          typescript: [`${name}.ts`, JSON.stringify(schema)],
          python: [`${name}.py`, "class ResponseModel:\n    total: Money\n"],
          go: [`${name}.go`, "package main\n\ntype ResponseModel struct {\n\tTotal Money\n}\n"],
        };
        const [filename, text] = outputs[format as keyof typeof outputs];
        return [{ name: filename, text }];
      },
      saveFile: async (name: string, blob: Blob) => {
        const text = await blob.text();
        await Storage.setItem("batch2-saved-file", JSON.stringify({ name, text }));
        return true;
      },
    }}
  />
));
