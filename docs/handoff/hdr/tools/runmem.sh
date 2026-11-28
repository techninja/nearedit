#!/usr/bin/env bash
# runmem.sh <label> <command...> — runs a command, samples the memory of its process tree
# (memwatch.py, 7 GB safety limit) and prints the elapsed time and the peak.
S="$(cd "$(dirname "$0")/.." && pwd)"
label="$1"; shift
log="$S/logs/mem-$label.jsonl"; : > "$log"
start=$(date +%s.%N)
"$@" &
pid=$!
python3 "$S/scripts/memwatch.py" "$pid" "$log" --limit-mb 7000 &
wait "$pid"; code=$?
end=$(date +%s.%N)
sleep 0.3
python3 - "$log" "$label" "$start" "$end" "$code" <<'PY'
import json, sys
log, label, start, end, code = sys.argv[1:]
peak, by, killed = 0, {}, False
for line in open(log):
    r = json.loads(line)
    if "killed" in r: killed = True
    elif r["mb"] > peak: peak, by = r["mb"], r["by"]
print(f"{label}: exit {code}, {float(end) - float(start):.1f} s, peak {peak} MB {by}" + (" — stopped by the 7 GB safety limit" if killed else ""))
PY
