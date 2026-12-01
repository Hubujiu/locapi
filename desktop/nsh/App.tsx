import { mount, Text, View, WebView } from "nsh";
import process from "process";
import { launchOrigin } from "./launch-origin.ts";

function App() {
  const src = process.env.LOCAL_API_WORKBENCH_LAUNCH_URL;
  const origin = launchOrigin(src);
  if (!origin || !WebView.available())
    return (
      <View class="flex-1 items-center justify-center">
        <Text>
          请通过工作台启动脚本打开窗口，或在浏览器中打开控制台显示的本地地址。
        </Text>
      </View>
    );
  return <WebView class="flex-1" src={src} allowOrigin={origin} />;
}

mount(App);
