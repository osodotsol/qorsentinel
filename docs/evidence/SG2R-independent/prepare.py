"""Key-free SG-2R review setup; never visits the external key directory."""
from pathlib import Path
import hashlib
import shutil
import subprocess
import tempfile

repo = Path(__file__).resolve().parents[3]
rows = [line.split(" *", 1) for line in (repo / "docs/evidence/SG2R/remediation-manifest.txt").read_text().splitlines() if " *" in line]
bad = [name for expected, name in rows if hashlib.sha256((repo / name).read_bytes()).hexdigest() != expected]
print(f"Manifest: {len(rows)} entries, mismatches: {bad}", flush=True)
assert bad in ([], ["docs/reviews/2026-11-27-SG2.md"]), "Unexpected manifest mismatch"
scratch = Path(tempfile.mkdtemp(prefix="sg2r-independent-", dir=Path.home()))
for name in ("contracts", "tools"):
    shutil.copytree(repo / name, scratch / name, ignore=shutil.ignore_patterns("node_modules", "out", "cache", "broadcast", ".git"))
(scratch / "docs/evidence").mkdir(parents=True)
for name in ("0C", "SG2R"):
    shutil.copytree(repo / "docs/evidence" / name, scratch / "docs/evidence" / name)
deps = repo / "tools/node_modules"
assert deps.exists(), "Installed dependencies missing; no installation authorized"
(scratch / "tools/node_modules").symlink_to(deps, target_is_directory=True)
(repo / "docs/evidence/SG2R-independent/scratch-path.txt").write_text(str(scratch) + "\n")
print(f"Scratch: {scratch}", flush=True)
subprocess.run(["git", "diff", "--exit-code", "f83b521", "--", "contracts/src"], cwd=repo, check=True)
print("Product Solidity unchanged from reviewed base", flush=True)
