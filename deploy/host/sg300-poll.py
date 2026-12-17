#!/usr/bin/python3
"""Poll the Cisco SG300-28 over one long-lived SSH session, for cnet-host-publish.

Prints one JSON line per poll on stdout: {"ts": <ms>, "out": {"<command>": "<text>", ...}}.
Parsing happens in sg300.ts, where it is tested; this script only keeps the session alive.

SNMP is off on the switch, so its CLI is the only source, and its management CPU is slow:
measured 2026-12-17, a login keeps it busy for about ten seconds, the full counters table for
three, one port's counters for one. So the session is opened once and reused (the host agent
restarts this script if the switch drops it), link state is read once a minute, and only the
ports with a link have their counters read on each poll. That held the switch's one-minute CPU
near 10%, against 25% for the full table every 15 s. The login is read from
/root/sg300-login.txt (user: / password: lines) and never printed.
"""
import json
import os
import pty
import re
import select
import sys
import time

HOST = os.environ.get("SG300_HOST", "192.168.1.159")
LOGIN_FILE = os.environ.get("SG300_LOGIN", "/root/sg300-login.txt")
KNOWN_HOSTS = os.environ.get("SG300_KNOWN_HOSTS", "/root/sg300/known_hosts")
EVERY = float(os.environ.get("SG300_POLL_SECONDS", "15"))
# Link state, uptime, CPU and the version change slowly: read them on every SLOW-th poll only.
SLOW = 4

STATUS = "show interfaces status"
SLOWER = [STATUS, "show cpu utilization", "show system", "show version",
          "show interfaces description"]
LINKED = re.compile(r"^(gi\d+)\s.*\sUp\s", re.M)

PROMPT = re.compile(rb"(\S+[#>]|User Name:|Password:)\s*$")
ANSI = re.compile(rb"\x1b\[[0-9;?]*[A-Za-z]")


def login():
    user = pw = None
    with open(LOGIN_FILE) as f:
        for line in f:
            if line.startswith("user: "):
                user = line[6:].strip()
            elif line.startswith("password: "):
                pw = line[10:].strip()
    if not user or not pw:
        sys.exit("sg300-poll: no login in " + LOGIN_FILE)
    return user, pw


def connect(user):
    pid, fd = pty.fork()
    if pid == 0:
        os.execvp("ssh", ["ssh", "-tt",
                          "-o", "KexAlgorithms=+diffie-hellman-group1-sha1,diffie-hellman-group14-sha1",
                          "-o", "HostKeyAlgorithms=+ssh-rsa",
                          "-o", "PubkeyAcceptedAlgorithms=+ssh-rsa",
                          "-o", "Ciphers=+aes128-cbc,aes256-cbc,3des-cbc",
                          "-o", "StrictHostKeyChecking=yes",
                          "-o", "UserKnownHostsFile=" + KNOWN_HOSTS,
                          "-o", "ConnectTimeout=10",
                          "-o", "ServerAliveInterval=30",
                          user + "@" + HOST])
    return fd


class Session:
    def __init__(self):
        user, self.pw = login()
        self.fd = connect(user)
        self.buf = b""
        for _ in range(6):
            tail = self.wait(25)
            if tail.endswith(b"User Name:"):
                self.send(user)
            elif tail.endswith(b"Password:"):
                self.send(self.pw)
            elif tail.endswith((b"#", b">")):
                break
        else:
            sys.exit("sg300-poll: never reached a prompt")
        self.run("terminal datadump")

    def send(self, text):
        os.write(self.fd, text.encode() + b"\r")

    def wait(self, limit):
        """Read until the output ends at a prompt; returns that tail, prompt included."""
        end = time.time() + limit
        while time.time() < end:
            ready, _, _ = select.select([self.fd], [], [], 0.5)
            if not ready:
                continue
            chunk = os.read(self.fd, 65536)
            if not chunk:
                sys.exit("sg300-poll: the switch closed the session")
            self.buf += chunk
            tail = ANSI.sub(b"", self.buf[-200:]).rstrip(b"\x00 \r\n")
            if PROMPT.search(tail):
                # a prompt can be a log line's last word; wait for a quiet moment to be sure
                more, _, _ = select.select([self.fd], [], [], 0.3)
                if not more:
                    return tail
        sys.exit("sg300-poll: no prompt within %ds" % limit)

    def run(self, command):
        self.buf = b""
        self.send(command)
        self.wait(30)
        text = ANSI.sub(b"", self.buf).decode("utf-8", "replace").replace("\r", "")
        lines = text.split("\n")
        # drop the echoed command and the trailing prompt
        if lines and command in lines[0]:
            lines = lines[1:]
        if lines and PROMPT.search(lines[-1].encode()):
            lines = lines[:-1]
        return "\n".join(lines).replace(self.pw, "***")


def main():
    session = Session()
    n = 0
    linked = []
    while True:
        started = time.time()
        out = {}
        if n % SLOW == 0:
            out = {c: session.run(c) for c in SLOWER}
            linked = LINKED.findall(out[STATUS])
        for port in linked:
            command = "show interfaces counters " + port
            out[command] = session.run(command)
        print(json.dumps({"ts": int(time.time() * 1000), "out": out}), flush=True)
        n += 1
        time.sleep(max(0.0, EVERY - (time.time() - started)))


if __name__ == "__main__":
    main()
