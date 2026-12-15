import sys
from pathlib import Path
sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).parent))
if 'paint-only' not in sys.argv:
    import portraits
    import props
from paint import export
import combat
import items
import auras
export()
