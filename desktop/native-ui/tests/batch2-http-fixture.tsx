import { mount, Storage } from "nsh";
import { Workbench } from "../Workbench";

const origin = "http://127.0.0.1:4318";

mount(() => (
  <Workbench
    session={`${origin}/#token=${"a".repeat(64)}`}
    desktop={{
      generatePythonModel: async (req: any) => {
        const hasMoney = !!req?.schema?.components?.schemas?.Money;
        await Storage.setItem("batch2-python-ref", String(hasMoney));
        return hasMoney
          ? "class ResponseModel(BaseModel):\n    order_id: str\n    total: Money\n"
          : "class ResponseModel(BaseModel):\n    order_id: str\n";
      },
      generateJavaScriptModel: async () => "function toResponseModel(json) {}\n",
      generateModelFiles: async (req: any) => {
        const hasMoney = !!req?.schema?.components?.schemas?.Money;
        await Storage.setItem("batch2-go-ref", String(hasMoney));
        return [
          {
            name: "ResponseModel.go",
            text:
              "package main\n\ntype ResponseModel struct {\n\tOrderID string `json:\"orderId\"`\n\tTotal Money `json:\"total\"`\n}\n",
          },
        ];
      },
      saveFile: async (name: string, blob: Blob) => {
        const text = await blob.text();
        await Storage.setItem("batch2-saved-file", JSON.stringify({ name, text }));
        return true;
      },
    }}
  />
));
