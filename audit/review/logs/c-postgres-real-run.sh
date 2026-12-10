set -eu
dir=$(mktemp -d /tmp/workbench-semantic-c-XXXXXX)
chown postgres:postgres "$dir"
printf '%s\n' 'synthetic-fresh-fixture' > "$dir/credentials"
chown postgres:postgres "$dir/credentials"
chmod 600 "$dir/credentials"
bin=/usr/lib/postgresql/17/bin
runuser -u postgres -- "$bin/initdb" --no-locale -D "$dir/data" -U reviewagent --pwfile "$dir/credentials" --auth-host=scram-sha-256 --auth-local=trust > "$dir/init.log"
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
runuser -u postgres -- "$bin/pg_ctl" -D "$dir/data" -l "$dir/pg.log" -o "-p $port -h 127.0.0.1 -k $dir" -w start
trap 'runuser -u postgres -- "$bin/pg_ctl" -D "$dir/data" -m fast -w stop' EXIT
REVIEW_PG_PORT="$port" /tmp/workbench-audit-node24/node-v24.22.3-linux-x64/bin/node "$1"
