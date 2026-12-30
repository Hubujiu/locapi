"""Native pointer and keyboard coverage of HTTP modes with an isolated loopback peer."""

from native_window_input import window_controls
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit


def exercise_http_modes(win, keys, paste, capture, project, until):
    roles, inputs, locate, named_click, key, fill = window_controls(win, keys, paste, until)
    hits = []
    hold = threading.Event()
    release = threading.Event()

    class Peer(BaseHTTPRequestHandler):
        def do_POST(self):
            self.rfile.read(int(self.headers.get("content-length", "0")))
            hits.append(self.path)
            if hold.is_set():
                release.wait(10)
            body = b'{"ok":true}'
            try:
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def log_message(self, *_):
            pass

    def confirm_load():
        named_click("压测", roles.PUSH_BUTTON)
        named_click("开始压测", roles.PUSH_BUTTON, "开始压测")

    original = project()
    request_id = original["requests"][0]["id"]
    def saved_request():
        return next(r for r in project()["requests"] if r["id"] == request_id)

    peer = ThreadingHTTPServer(("127.0.0.1", 0), Peer)
    thread = threading.Thread(target=peer.serve_forever, daemon=True)
    thread.start()
    address = "http://127.0.0.1:" + str(peer.server_port)
    try:
        named_click("Mock", roles.PAGE_TAB)
        capture(win, "mock")
        named_click("新增响应示例", roles.PUSH_BUTTON)
        fill("示例名称", "Native example", inputs)
        fill("示例状态码", "202", inputs)
        fill("示例延迟", "15", inputs)
        fill("响应内容", '{"proof":"原生 Mock"}', inputs)
        fill("示例响应头 JSON", '{"X-Native":"true"}', inputs)
        capture(win, "mock-example")
        key("ctrl+s")
        assert saved_request()["examples"] == original["requests"][0]["examples"]
        assert not hits
        named_click("调试此示例", roles.PUSH_BUTTON, last=True)
        until(lambda: len(saved_request()["examples"]) == 2, "the original request and both examples to save")
        example = saved_request()["examples"][1]
        assert example["name"] == "Native example" and example["status"] == 202 and example["delayMs"] == 15
        assert saved_request()["url"] == original["requests"][0]["url"]
        assert len(project()["history"]) == len(original["history"])
        key("ctrl+s")
        def debug_request():
            return next((r for r in project()["requests"] if r["id"] != request_id and
                         r["name"] == "Mock 调试 · " + original["requests"][0]["name"]), {})
        until(lambda: debug_request().get("url", "").endswith("?example=1"), "the dedicated Mock debug tab")
        key("ctrl+Return")
        def got_mock():
            return any(h.get("response", {}).get("status") == 202 and
                       h["response"].get("body") == '{"proof":"原生 Mock"}' for h in project()["history"])
        until(got_mock, "one explicit debug request to return the selected example")
        assert len(project()["history"]) == len(original["history"]) + 1

        named_click("接口用例", roles.PAGE_TAB)
        capture(win, "case-empty")
        named_click("添加用例", roles.PUSH_BUTTON)
        fill("用例名称", "Native Order", inputs)
        named_click("编辑快照 JSON", roles.PUSH_BUTTON)
        frozen = {**saved_request(), "url": address + "/case", "method": "POST", "query": []}
        fill("独立请求快照", json.dumps(frozen, ensure_ascii=False), inputs)
        capture(win, "case-editor")
        key("ctrl+s")
        case = until(lambda: next((v for v in project()["cases"] if v["name"] == "Native Order"), None),
                     "the frozen case")
        assert case["request"]["url"] == frozen["url"] and case["request"]["method"] == "POST"
        # Row actions ignore pointer events until the row receives mouse-enter.
        # Hover the saved row first so the click cannot race its first paint.
        x, y = until(lambda: not locate("用例名称", inputs) and locate("Native Order", roles.PUSH_BUTTON),
                     "the saved case row after its editor closes")
        keys("mousemove", "--window", win, str(x), str(y), "sleep", ".25")
        assert not hits
        named_click("运行用例", roles.PUSH_BUTTON)
        until(lambda: hits and urlsplit(hits[0]).path == "/case", "one case snapshot to reach the loopback peer")
        until(lambda: len(project()["history"]) == len(original["history"]) + 2, "the case response history")
        capture(win, "case-result")

        named_click("调试", roles.PAGE_TAB)
        fill("请求 URL", address + "/load?row={{id}}", inputs)
        named_click("一键压测", roles.PAGE_TAB)
        fill("压测并发数", "1", inputs)
        fill("压测轮次", "2", inputs)
        named_click("编辑 CSV", roles.PUSH_BUTTON)
        fill("参数化 CSV 数据", "id\nA\nB", inputs)
        capture(win, "load")
        named_click("压测", roles.PUSH_BUTTON)
        until(lambda: locate("开始压测", roles.ALERT), "the confirmation before dispatch")
        key("Escape")
        assert len(hits) == 1
        confirm_load()
        until(lambda: len(hits) == 3, "the two CSV rows")
        assert [parse_qs(urlsplit(url).query)["row"] for url in hits[1:]] == [["A"], ["B"]]
        until(lambda: locate("压测轮次完成", roles.LABEL), "the completed load report")
        capture(win, "load-result")

        hold.set()
        fill("压测轮次", "3", inputs)
        confirm_load()
        until(lambda: len(hits) == 4, "the first pending iteration")
        named_click("停止", roles.PUSH_BUTTON)
        until(lambda: locate("手动停止", roles.LABEL), "manual cancellation to restore the load form")
        release.set()
        time.sleep(0.3)
        assert len(hits) == 4, "a queued iteration was sent after cancellation"
        capture(win, "load-cancelled")
        named_click("接口用例", roles.PAGE_TAB)
        named_click("一键压测", roles.PAGE_TAB)
        time.sleep(0.25)
        assert len(hits) == 4
        assert debug_request()["url"].endswith("?example=1")
        assert saved_request()["url"] == original["requests"][0]["url"]
        assert "id\nA\nB" not in json.dumps(project(), ensure_ascii=False).replace("\\n","\n")
    except Exception:
        capture(win, "http-mode-failure")
        raise
    finally:
        release.set()
        peer.shutdown()
        peer.server_close()
        thread.join(timeout=2)
