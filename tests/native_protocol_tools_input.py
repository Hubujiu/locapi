"""Verify protocol captures and session recovery in the native protocol workspaces."""
import base64
import json
from pathlib import Path
import queue
import socketserver
import subprocess
import threading
import tkinter
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from native_window_input import window_controls


def exercise_protocol_tools(win, keys, paste, capture, project, api, until):
    roles, inputs, locate, click, key, fill = window_controls(win, keys, paste, until)
    initial = project()
    seen = queue.Queue()
    button = roles.PUSH_BUTTON
    base = "/projects/" + initial["id"]
    sessions = base + "/protocol-sessions"
    title = "本地交互连接"

    class Peer(socketserver.BaseRequestHandler):
        def handle(self):
            self.request.settimeout(60)  # Keep the fixture alive across user-driven tab changes.
            pending = bytearray()
            while True:
                data = self.request.recv(1024)
                if not data:
                    return
                pending.extend(data)
                if not pending.endswith(b"\n"):
                    continue
                value = bytes(pending)
                seen.put(value)
                self.request.sendall(b"reply:" + value)
                pending.clear()
                if value == b"capture\n":
                    return

    def shot(name):
        keys("mousemove", "--window", win, "13", "19")
        time.sleep(.24)
        capture(win, name)

    def read():
        try:
            return seen.get_nowait()
        except queue.Empty:
            return None

    with socketserver.ThreadingTCPServer(("127.0.0.1", 0), Peer) as fixture:
        fixture.daemon_threads = True
        worker = threading.Thread(target=fixture.serve_forever, daemon=True)
        worker.start()
        try:
            keys("windowsize", "--sync", win, "1363", "1023")
            # The standalone protocol menu was retired. The packaged API still
            # supports a one-shot capture, and TCP clients own interactive sessions.
            port = fixture.server_address[1]
            assert project() == initial and seen.empty()
            capture_receipt = api(base + "/protocol", {
                "type": "tcp", "host": "127.0.0.1", "port": port, "message": "capture\n",
            })
            assert capture_receipt["recordSaved"]
            assert until(read, "the one-shot TCP payload") == b"capture\n"
            result = until(lambda: next(iter(project().get("protocolRuns", [])), None), "the scoped capture record")
            assert result["type"] == "tcp" and result["status"] == "completed"
            assert base64.b64decode(result["result"]["base64"]) == b"reply:capture\n"

            click("新建接口标签页", button)
            click("TCP客户端", button)
            fill("定义名称", title, inputs)
            fill("连接地址", "127.0.0.1", inputs)
            fill("端口", str(port), inputs)
            click("连接", button)
            until(lambda: locate("关闭连接", button), "the explicit interactive TCP session")
            until(lambda: locate("open", roles.LABEL), "the TCP connection at the peer")
            assert seen.empty()
            keys("mousemove", "--window", win, "782", "622", "click", "--repeat", "8", "5")
            fill("消息", "interactive\n", inputs)
            click("发送", button)
            until(lambda: locate("协议响应", inputs), "the interactive receipt")
            assert until(read, "one interactive send at the peer") == b"interactive\n"
            click("协议响应", inputs)
            key("ctrl+a")
            key("ctrl+c")
            root = tkinter.Tk()
            try:
                root.withdraw()
                active = json.loads(root.clipboard_get())
            finally:
                root.destroy()
            assert active["state"] == "open" and active["type"] == "tcp"
            click("新建接口标签页", button)
            click("gRPC", button)
            until(lambda: locate("gRPC 名称", inputs, "新建gRPC"), "the gRPC creation dialog")
            key("Escape")
            click("新建接口标签页", button)
            click("Socket.IO", button)
            until(lambda: locate("会话记录与入站确认", button), "the Socket.IO workspace")
            click(title, roles.PAGE_TAB)
            until(lambda: locate("关闭连接", button), "retaining the same TCP connection across tabs")
            assert seen.empty()
            receipt = api(sessions + "/" + active["id"])
            assert receipt["type"] == "tcp" and receipt["state"] == "open"
            data = [entry["data"] for entry in receipt["events"] if entry["direction"] in ("sent", "received")]
            assert data == ["interactive\n", "reply:interactive\n"]
            assert len(project()["protocolRuns"]) == 1 and seen.empty()
            shot("protocol-tools-session")
            click("关闭连接", button)
            until(lambda: locate("连接", button) and not locate("关闭连接", button), "the verified stop receipt")
            until(lambda: any(r["id"] == active["id"] for r in project()["protocolRuns"]),
                  "the retained session receipt alongside the one-shot capture")

            click("切换主题", button)
            keys("windowsize", "--sync", win, "430", "760")
            for label in ("连接", "保存", "新建TCP方法"):
                until(lambda: locate(label, button, in_frame=True), "the compact TCP control " + label)
            shot("protocol-tools-dark-430")
            assert project()["protocols"] == initial["protocols"] and project()["requests"] == initial["requests"]
        except Exception:
            shot("protocol-tools-failure")
            raise
        finally:
            fixture.shutdown()
            worker.join(timeout=5)


MANAGER_PEERS = """
import { createServer } from 'node:http';
import { Server as SocketIO } from 'socket.io';
import * as grpc from '@grpc/grpc-js';
const http = createServer();
const socket = new SocketIO(http);
socket.on('connection', (peer) => peer.on('echo', (message) => peer.emit('echo', message)));
const rpc = new grpc.Server();
rpc.addService({ chat: {
  path: '/manager.Echo/Chat', requestStream: true, responseStream: true,
  requestSerialize: (data) => data, requestDeserialize: (data) => data,
  responseSerialize: (data) => data, responseDeserialize: (data) => data,
}}, { chat(call) {
  call.on('data', (data) => call.write(data));
  call.on('end', () => call.end());
}});
const [ioPort, rpcPort] = await Promise.all([
  new Promise((resolve) => http.listen(0, '127.0.0.1', () => resolve(http.address().port))),
  new Promise((resolve, reject) => rpc.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(),
    (error, port) => error ? reject(error) : resolve(port))),
]);
console.log(JSON.stringify({ ioPort, rpcPort }));
"""


def exercise_protocol_managers(win, keys, paste, capture, project, api, until, package):
    roles, inputs, locate, click, _, fill = window_controls(win, keys, paste, until)
    button = roles.PUSH_BUTTON
    owner = project()["id"]
    base = "/projects/" + owner
    root = Path(__file__).resolve().parents[1]

    def shot(name):
        keys("mousemove", "--window", win, "13", "19")
        time.sleep(.24)
        capture(win, name)

    with subprocess.Popen([str(package.resolve() / "resources/node"), "--input-type=module", "-e", MANAGER_PEERS],
                          cwd=root, stdout=subprocess.PIPE, text=True) as peers:
        try:
            ports = json.loads(peers.stdout.readline())
            socket_name = "本地 Socket.IO 会话"
            grpc_name = "本地 gRPC 双向流"
            socket_id = "manager-local-socket"
            grpc_id = "manager-local-grpc"
            api(base + "/socketio-definitions", {
                "id": socket_id, "name": socket_name, "url": f"http://127.0.0.1:{ports['ioPort']}",
                "path": "/socket.io/", "transport": "websocket", "version": 4, "events": ["echo"],
            })
            api(base + "/grpc-definitions", {
                "id": grpc_id, "name": grpc_name, "target": f"grpc://127.0.0.1:{ports['rpcPort']}",
                "service": "manager.Echo", "method": "Chat", "timeoutMs": 30000,
                "proto": 'syntax="proto3"; package manager; service Echo { rpc Chat(stream Note) returns (stream Note); } message Note { string text=1; }',
            })
            io = api(base + "/socketio-sessions", {"definitionId": socket_id})
            until(lambda: api(base + "/socketio-sessions/" + io["id"])["state"] == "open", "the owned Socket.IO fixture session")

            keys("windowsize", "--sync", win, "1363", "1023")
            click("重新加载项目", button)
            click("Socket.IO " + socket_name, button, "全部接口")
            click("会话记录与入站确认", button)
            click("列出已有会话", button)
            click("会话", roles.COMBO_BOX)
            click(socket_name + " · open", roles.OPTION_PANE)
            click("刷新会话", button)
            until(lambda: locate("已连接", roles.LABEL), "the selected live Socket.IO session")
            shot("socketio-session-manager")
            assert len(api(base + "/socketio-sessions")) == 1
            assert api(base + "/socketio-sessions/" + io["id"])["state"] == "open"

            grpc = api(base + "/grpc-sessions", {"definitionId": grpc_id})
            click(grpc_name, button, "全部接口")
            click("交互式流", button)
            click("恢复会话", button)
            fill("原会话 ID", grpc["id"], inputs)
            click("刷新会话", button)
            until(lambda: locate("已连接", roles.LABEL), "the owned gRPC stream receipt")
            click("会话回执", button)
            until(lambda: locate("会话回执", inputs), "the active stream receipt in the native editor")
            shot("grpc-session-manager")
            click("切换主题", button)
            keys("windowsize", "--sync", win, "430", "760")
            for caption in ("刷新会话", "恢复会话"):
                until(lambda: locate(caption, button, in_frame=True), "the compact management control " + caption)
            shot("grpc-session-manager-dark-430")
            receipt = api(base + "/grpc-sessions/" + grpc["id"])
            assert receipt["id"] == grpc["id"] and receipt["lifecycle"] == "active" and not receipt["requestMessages"]
        except Exception:
            shot("protocol-manager-failure")
            raise
        finally:
            peers.terminate()


def exercise_global_sse(win, keys, paste, capture, project, api, until):
    roles, inputs, locate, click, _, fill = window_controls(win, keys, paste, until)
    button = roles.PUSH_BUTTON
    seen = []
    selected = "全局事件核对"
    body = '{"channel":"alerts","limit":2}'
    before = 'console.log("before-global", wire.request.method);'
    after = 'console.log("after-global", wire.result.result.events.length);'

    class Peer(BaseHTTPRequestHandler):
        def do_POST(self):
            data = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            seen.append((self.path, self.headers.get("x-global-proof"), data))
            payload = b'id: first\ndata: alpha\n\nid: second\ndata: beta\n\n'
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("X-Global-Fixture", "verified-sse")
            self.send_header("Set-Cookie", "local-one=first; Path=/")
            self.send_header("Set-Cookie", "local-two=second; Path=/; HttpOnly")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def log_message(self, *_):
            pass

    def shot(name):
        keys("mousemove", "--window", win, "13", "19")
        time.sleep(.24)
        capture(win, name)

    with ThreadingHTTPServer(("127.0.0.1", 0), Peer) as fixture:
        worker = threading.Thread(target=fixture.serve_forever, daemon=True)
        worker.start()
        try:
            saved = project()
            target = f"http://127.0.0.1:{fixture.server_port}/global-events?fixture=one"
            definition = {
                "id": "global-sse-fixture", "type": "sse", "name": selected, "url": target,
                "method": "POST", "bodyType": "json", "body": body,
                "handshake": {"requiredHeaders": ["x-global-proof"]},
            }
            saved["protocols"].append(definition)
            saved["settings"]["wireTabEditors"] = {definition["id"]: {"before": before, "after": after}}
            api("/projects/" + saved["id"], saved, "PUT")
            keys("windowsize", "--sync", win, "1363", "1023")
            click("重新加载项目", button)
            click(selected, button, "全部接口")
            click("Header", roles.PAGE_TAB)
            click("文本编辑", button)
            fill("请求头（每行名称: 值）", "X-Global-Proof: current-session", inputs)
            assert not seen
            click("发送", button)
            until(lambda: locate("已结束", roles.LABEL), "ending the saved SSE stream after both events")
            assert seen == [("/global-events?fixture=one", "current-session", body.encode())]

            click("响应头", roles.PAGE_TAB, "响应视图")
            until(lambda: locate("verified-sse", roles.LABEL), "the actual native SSE response headers")
            shot("global-sse-headers")
            click("Cookie", roles.PAGE_TAB, "响应视图")
            until(lambda: locate("local-two=second; Path=/; HttpOnly", roles.LABEL), "the native SSE response cookies")
            shot("global-sse-cookies")
            click("控制台", roles.PAGE_TAB, "响应视图")
            until(lambda: locate("控制台", inputs), "the native SSE before and after logs")
            shot("global-sse-console")
            run = until(lambda: next(iter(project().get("protocolRuns", [])), None), "the saved event stream receipt")
            assert run["type"] == "sse" and run["status"] == "completed"
            evidence = api(f"/projects/{saved['id']}/protocol-sessions/{run['id']}?view=live")
            assert evidence["status"] == 200
            assert evidence["events"] == run["result"]["events"]
            assert {"status", "responseHeaders", "scriptLogs"}.isdisjoint(run["result"])
            history = json.dumps(run)
            for marker in ("current-session", "local-one=first", "local-two=second", "verified-sse",
                           "before-global POST", "after-global 2"):
                assert marker not in history
            assert [event["sse"]["id"] for event in evidence["events"]] == ["first", "second"]
            assert ["x-global-fixture", "verified-sse"] in evidence["responseHeaders"]
            assert [entry for entry in evidence["responseHeaders"] if entry[0] == "set-cookie"] == [
                ["set-cookie", "local-one=first; Path=/"],
                ["set-cookie", "local-two=second; Path=/; HttpOnly"],
            ]
            assert evidence["scriptLogs"] == ["before-global POST", "after-global 2"]
            persisted = next(item for item in project()["protocols"] if item["id"] == definition["id"])
            assert "current-session" not in json.dumps(persisted)
            assert len(seen) == 1 and len(project()["protocolRuns"]) == 1

            click("切换主题", button)
            keys("windowsize", "--sync", win, "430", "760")
            until(lambda: locate("控制台", roles.PAGE_TAB, "响应视图", in_frame=True),
                  "the selected console tab inside the compact SSE workspace")
            shot("global-sse-dark-430")
        except Exception:
            shot("global-sse-failure")
            raise
        finally:
            fixture.shutdown()
            worker.join(timeout=5)
