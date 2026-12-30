import { mount } from "nsh";
import { Workbench } from "../Workbench";
import { desktopServices } from "../desktop-services.js";

const session = "http://127.0.0.1:4318/#token=" + "a".repeat(64);
const { desktop } = desktopServices(session);

mount(() => (
  <Workbench session={session} desktop={{
    formCode: Reflect.get(desktop, "formCode"),
    formatResponsePage: Reflect.get(desktop, "formatResponsePage"),
  }} />
));
