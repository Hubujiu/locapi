"""Run the existing CI SSH flow against fresh local PostgreSQL and MySQL instances."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from queue import Queue
from threading import Event
import json
import os
import secrets
import subprocess
import sys

repo = Path.cwd()
launcher = (repo / 'audit/review/logs/a-native-db-probe.py').read_text(encoding='utf-8')
ready = Queue()
done = Event()
password = secrets.token_hex(20)

def hold(config):
    ready.put(config)
    if not done.wait(360):
        raise RuntimeError("paired database fixture exceeded its deadline")

def database(provider):
    program = launcher[launcher.index('with tempfile.TemporaryDirectory'):]
    program = program.replace('pw=secrets.token_hex(20)', 'pw=fresh_password')
    setup = launcher[:launcher.index('from hashlib import sha256')]
    scope = dict(provider=provider, probe=hold, fresh_password=password)
    exec(setup + program, scope)

with ThreadPoolExecutor(2) as pool:
    workers = [pool.submit(database, provider) for provider in ['postgres', 'mysql']]
    try:
        pairs = [ready.get(timeout=180), ready.get(timeout=180)]
        ports = {item['type'] + 'Port': item['port'] for item in pairs}
        source = """
import {verifySSHDatabaseFlows} from './tests/ssh-database-integration.mjs';
const {options,ports}=JSON.parse(process.env.AUDIT_SQL_DBS);
await verifySSHDatabaseFlows(options, ports);
"""
        env = dict(os.environ,
                   AUDIT_SQL_DBS=json.dumps(dict(options=dict(host='127.0.0.1', user='tester',
                       password=password, database='fixture'), ports=ports)),
                   PATH=str(repo/'dist/LocalAPI/resources') + os.pathsep + os.environ['PATH'])
        subprocess.run([repo/'dist/LocalAPI/resources/node.exe'],
                       input=source, env=env, encoding='utf-8', timeout=180, check=True)
    finally:
        done.set()
        for worker in workers:
            worker.result()
