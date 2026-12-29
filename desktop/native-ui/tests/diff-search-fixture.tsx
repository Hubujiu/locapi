import { mount } from "nsh";
import { TextDiff } from "../primitives";

const gap = "unchanged\n".repeat(60);
mount(() => (
  <TextDiff
    id="versions"
    layout="split"
    oldValue={"[A] old\n" + gap + "end"}
    newValue={"start\n" + gap + "[a] new"}
  />
));
