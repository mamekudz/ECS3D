"""Build the versioned ECS3D manuals before committing release files."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
MANUALS = ROOT / "docs/manual"
INDEX = MANUALS / "generated.json"
TOKEN = b"+++VERSION+++"
TITLE = re.compile(rb"(?<=>)\d+\.\d+\.\d+(?: [A-Za-z0-9. -]+)?(?=</w:t>)")


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest() if path.exists() else None


def stamp(source, target, label):
    with zipfile.ZipFile(source) as src, zipfile.ZipFile(target, "w") as dst:
        for item in src.infolist():
            data = src.read(item)
            if item.filename == "word/document.xml":
                if TOKEN in data:
                    data = data.replace(TOKEN, label)
                elif source.name.endswith(".src.docx"):
                    raise ValueError(f"{source} requires +++VERSION+++")
                else:
                    # Existing translations also serve as their editable originals.
                    cover, separator, rest = data.partition(b"<w:sdt>")
                    matches = list(TITLE.finditer(cover))
                    if len(matches) != 1:
                        raise ValueError(f"Ambiguous cover version in {source}")
                    data = TITLE.sub(label, cover) + separator + rest
            dst.writestr(item, data)


def build():
    version = json.loads((ROOT / "package.json").read_text(encoding="utf8"))["version"]
    number, _, suffix = version.partition("-")
    label = (number + (" " + suffix.capitalize() if suffix else "")).encode()
    previous = json.loads(INDEX.read_text()) if INDEX.exists() else {}
    records = {}
    with tempfile.TemporaryDirectory() as folder:
        work = Path(folder)
        changed = []
        for locale in "de-DE en-US es-ES fr-FR ja-JP ko-KR ru-RU zh-CN".split():
            doc = MANUALS / (locale + ".docx")
            pdf = doc.with_suffix(".pdf")
            source = MANUALS / (locale + ".src.docx")
            if not source.exists():
                source = doc
            entry = dict(version=version, source=digest(source), word=digest(doc), pdf=digest(pdf))
            if previous.get(locale) == entry and all(entry.values()):
                records[locale] = entry
                continue
            staged = work / doc.name
            stamp(source, staged, label)
            changed.append((source, doc, staged))
        if not changed:
            print("Manuals current:", version)
            return
        office = os.getenv("ECS3D_SOFFICE") or shutil.which("soffice") or (
            "C:/Program Files/LibreOffice/program/soffice.com" if os.name == "nt"
            else "/Applications/LibreOffice.app/Contents/MacOS/soffice")
        subprocess.run([office, "-env:UserInstallation=" + (work / "profile").as_uri(),
                        "--headless", "--convert-to", "pdf", "--outdir", work,
                        *(file for _, _, file in changed)], check=True,
                       creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0)
        for _, _, staged in changed:
            if not staged.with_suffix(".pdf").read_bytes().rstrip().endswith(b"%%EOF"):
                raise ValueError(f"Incomplete PDF for {staged.name}")
        for source, doc, staged in changed:
            pdf = doc.with_suffix(".pdf")
            for file, target in [(staged, doc), (staged.with_suffix(".pdf"), pdf)]:
                temporary = target.with_suffix(target.suffix + ".tmp")
                shutil.copyfile(file, temporary)
                temporary.replace(target)
            records[doc.stem] = dict(version=version, source=digest(source), word=digest(doc), pdf=digest(pdf))
        INDEX.write_text(json.dumps(records, indent=2, sort_keys=True) + "\n", encoding="utf8")


if __name__ == "__main__":
    build()
