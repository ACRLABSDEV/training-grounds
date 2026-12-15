import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest

import bundle


candidate = (bundle.WORK / sys.argv.pop(1)).resolve()
if candidate.parent != bundle.WORK:
    raise SystemExit("Expected private candidate name")


class SwitchTest(unittest.TestCase):
    def setUp(self):
        self.room = Path(tempfile.mkdtemp(prefix="switch-", dir=candidate))
        self.live = self.room / "live"
        self.record = self.room / "transaction"
        self.live.mkdir()
        bundle.write(self.live / "manifest.json", {"units": "meters", "assets": {
            "target": {"path": "kept.glb", "quality": 3},
            "warriorBody": {"path": "warrior_body.glb"},
        }})
        (self.live / "kept.glb").write_bytes(b"unrelated current build")
        (self.live / "warrior_body.glb").write_bytes(b"prior actor")
        self.before = bundle.inventory(self.live)
        self.token = bundle.sha(candidate / "check.json")

    def test_switch_and_revert(self):
        bundle.switch(candidate, self.live, self.record, self.token)
        after = bundle.inventory(self.live)
        self.assertNotEqual(self.before["warrior_body.glb"], after["warrior_body.glb"])
        self.assertEqual(self.before["kept.glb"], after["kept.glb"])
        meta = bundle.read(self.live / "manifest.json")["assets"]
        self.assertEqual(meta["target"], {"path": "kept.glb", "quality": 3})
        self.assertEqual(len(meta), 8)
        for key in set(meta) - {"target"}:
            self.assertEqual(after[meta[key]["path"]], meta[key]["sha256"])
        bundle.restore(self.live, self.record)
        self.assertEqual(bundle.inventory(self.live), self.before)
        self.assertEqual(bundle.inventory(self.record / "other"), after)

    def test_stale_receipt(self):
        with self.assertRaisesRegex(SystemExit, "receipt digest"):
            bundle.switch(candidate, self.live, self.record, "0" * 64)
        self.assertEqual(bundle.inventory(self.live), self.before)

    def test_stale_input(self):
        altered = self.room / "candidate"
        shutil.copytree(candidate / "assets", altered / "assets", copy_function=bundle.clone)
        bundle.clone(candidate / "check.json", altered / "check.json")
        f = altered / "assets/manifest.d/clips.json"
        f.chmod(0o644)
        f.write_text(json.dumps(bundle.read(f)) + "\n")
        with self.assertRaisesRegex(SystemExit, "Bundle differs"):
            bundle.switch(altered, self.live, self.record, self.token)
        self.assertEqual(bundle.inventory(self.live), self.before)

    def test_preserve_newer_work(self):
        bundle.switch(candidate, self.live, self.record, self.token)
        (self.live / "concurrent").write_bytes(b"later")
        after = bundle.inventory(self.live)
        with self.assertRaisesRegex(SystemExit, "preserving newer work"):
            bundle.restore(self.live, self.record)
        self.assertEqual(bundle.inventory(self.live), after)
        self.assertEqual(bundle.inventory(self.record / "other"), self.before)


if __name__ == "__main__":
    unittest.main()
