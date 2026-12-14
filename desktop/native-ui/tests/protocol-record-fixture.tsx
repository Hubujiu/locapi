import { mount } from "nsh";
import { Workbench } from "../Workbench";

const origin = "http://127.0.0.1:4318";
mount(() => (
  <Workbench
    session={origin + "/#token=" + "a".repeat(64)}
    desktop={{
      async saveFile(name: string, blob: Blob) {
        await fetch(origin + "/api/fixture/saved", {
          method: "POST",
          body: JSON.stringify({ name, record: JSON.parse(await blob.text()) }),
        });
        return name;
      },
    }}
  />
));
