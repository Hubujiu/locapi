import { Picker } from "nsh";
import "./workbench-fixture";

const pickFiles = Picker.pickFiles.bind(Picker);
Picker.pickFiles = async (options) => {
  const files = await pickFiles(options);
  for (const file of files) {
    if (file.file?.name !== "delayed.png") continue;
    const read = file.file.arrayBuffer.bind(file.file);
    file.file.arrayBuffer = async () => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return read();
    };
  }
  return files;
};
