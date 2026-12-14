import subprocess
from pathlib import Path
from tempfile import NamedTemporaryFile


root = Path(__file__).resolve().parent
with NamedTemporaryFile("w", dir=root, suffix=".ts") as source:
    source.write('import type { Profile } from "../contracts/profile";\n')
    source.write("const profile: Profile = " + (root / "profile.json").read_text())
    source.flush()
    subprocess.run(["tsc", "--strict", "--noEmit", source.name], check=True)
