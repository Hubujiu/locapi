import assert from "node:assert/strict";
import test from "node:test";
import { createMCP } from "../src/mcp.mjs";

const nativeNames = {
  read: [
    "apipost_get_api_detail",
    "apipost_get_environment_variables",
    "apipost_get_execution_flow",
    "apipost_get_execution_result",
    "apipost_get_global_variables",
    "apipost_list_apis",
    "apipost_list_environment_servers",
    "apipost_list_environments",
    "apipost_list_execution_flows",
    "apipost_list_execution_runs",
    "apipost_list_projects",
  ],
  write: [
    "apipost_create_environment",
    "apipost_create_environment_server",
    "apipost_create_execution_flow",
    "apipost_create_project",
    "apipost_delete_apis",
    "apipost_delete_environment",
    "apipost_delete_environment_server",
    "apipost_delete_environment_variable",
    "apipost_delete_execution_flow",
    "apipost_delete_global_variable",
    "apipost_switch_environment",
    "apipost_sync_openapi",
    "apipost_update_environment",
    "apipost_update_environment_server",
    "apipost_update_execution_flow",
    "apipost_upsert_environment_variable",
    "apipost_upsert_global_variable",
  ],
  execute: ["apipost_execute_api", "apipost_execute_flow"],
};

for (const write of [false, true]) {
  for (const execute of [false, true]) {
    test(`native MCP catalog with write=${write}, execute=${execute} preserves the original tool names and permission requirements`, async () => {
      const dispatch = createMCP({ write, execute });
      const response = await dispatch({ id: 1, method: "tools/list" });
      const names = response.result.tools.map((tool) => tool.name);
      for (const [mode, tools] of Object.entries(nativeNames)) {
        for (const name of tools) {
          const allowed =
            mode === "read" || (write && (mode === "write" || execute));
          assert.equal(
            names.filter((entry) => entry === name).length,
            Number(allowed),
            name,
          );
        }
      }
    });
  }
}
