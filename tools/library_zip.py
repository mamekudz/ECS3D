"""Create a reproducible EffectCraft folder bundle using only the standard library."""
from pathlib import Path
import sys
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

folder, archive = map(Path, sys.argv[1:])
with ZipFile(archive, "w") as output:
    for source in sorted(folder.iterdir()):
        entry = ZipInfo("ECS3D/" + source.name)
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        output.writestr(entry, source.read_bytes(), compress_type=ZIP_DEFLATED)

