#!/usr/bin/env bash
set -euo pipefail
repo=$(pwd -P)
binary=/tmp/workbench-audit-clickhouse-26.8.3.105/clickhouse
node_bin=/tmp/workbench-audit-node24/node-v24.22.3-linux-x64/bin/node
"$binary" --version
root=$(mktemp -d /tmp/workbench-clickhouse-fixture.XXXXXXXX)
test -n "$root" && [[ "$root" = /tmp/workbench-clickhouse-fixture.* ]]
python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",8123));s.close()'
cat > "$root/users.xml" <<'XML'
<clickhouse><profiles><default><max_threads>4</max_threads></default></profiles><users>
<tester><password>local-fixture-only</password><networks><ip>127.0.0.1</ip></networks><profile>default</profile><quota>default</quota><access_management>1</access_management></tester>
</users><quotas><default><interval><duration>3600</duration><queries>0</queries><errors>0</errors><result_rows>0</result_rows><read_rows>0</read_rows><execution_time>0</execution_time></interval></default></quotas></clickhouse>
XML
cat > "$root/config.xml" <<XML
<clickhouse><logger><level>warning</level><log>$root/server.log</log><errorlog>$root/error.log</errorlog></logger>
<listen_host>127.0.0.1</listen_host><http_port>8123</http_port><path>$root/data/</path><tmp_path>$root/tmp/</tmp_path><user_files_path>$root/user_files/</user_files_path><format_schema_path>$root/schemas/</format_schema_path><user_directories><users_xml><path>$root/users.xml</path></users_xml><local_directory><path>$root/access/</path></local_directory></user_directories><mark_cache_size>10485760</mark_cache_size><background_schedule_pool_size>8</background_schedule_pool_size><background_buffer_flush_schedule_pool_size>2</background_buffer_flush_schedule_pool_size><background_message_broker_schedule_pool_size>2</background_message_broker_schedule_pool_size><background_distributed_schedule_pool_size>2</background_distributed_schedule_pool_size><max_thread_pool_size>256</max_thread_pool_size><merge_tree><number_of_free_entries_in_pool_to_execute_mutation>2</number_of_free_entries_in_pool_to_execute_mutation><number_of_free_entries_in_pool_to_execute_optimize_entire_partition>2</number_of_free_entries_in_pool_to_execute_optimize_entire_partition></merge_tree></clickhouse>
XML
"$binary" server --config-file "$root/config.xml" > "$root/process.log" 2>&1 &
pid=$!
trap 'kill -TERM "$pid" 2>/dev/null || true; wait "$pid" || true' EXIT
ready=
for i in $(seq 1 100); do
  if curl --noproxy '*' -fs http://127.0.0.1:8123/ping > /dev/null; then ready=1;break;fi
  if ! kill -0 "$pid" 2>/dev/null; then break;fi
  sleep 0.2
done
if [[ -z "$ready" ]]; then cat "$root/process.log"; tail -40 "$root/error.log" || true;exit 1;fi
curl --noproxy '*' -fsS -u tester:local-fixture-only --data-binary 'CREATE DATABASE fixture' http://127.0.0.1:8123/
"$node_bin" "$repo/tests/clickhouse-integration.mjs"
