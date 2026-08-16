import sys
from pathlib import Path

# Add project root to sys.path so we can import patch_torch
root_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root_dir))

import patch_torch
