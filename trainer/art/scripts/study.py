import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import build_all
import showcase
for asset in sys.argv[sys.argv.index('--')+1:]:
    if asset!='scene':
        build_all.export(asset)
    showcase.render(asset)
