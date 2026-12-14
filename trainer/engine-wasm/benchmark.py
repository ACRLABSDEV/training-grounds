import statistics
import subprocess
import sys
import time

before, after = sys.argv[1:]
times = {before: [], after: []}
reference = None
for round_number in range(22):
    for binary in ((before, after) if round_number % 2 == 0 else (after, before)):
        start = time.perf_counter()
        output = subprocess.check_output([binary, "validate", "--iterations", "20000", "--seed", "1"])
        elapsed = time.perf_counter() - start
        if reference is None:
            reference = output
        elif output != reference:
            raise SystemExit("The reference report changed")
        if round_number >= 2:
            times[binary].append(elapsed)

rates = []
for binary, samples in times.items():
    median = statistics.median(samples)
    rates.append(20000 / median)
    print(f"{binary} median {median:.6f} s, {rates[-1]:.0f} fights/s")
change = 100 * (rates[1] / rates[0] - 1)
print(f"Throughput change {change:+.2f}%")
if change < -3:
    raise SystemExit("Throughput fell by more than 3%")
