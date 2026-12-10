"""Check local navigation, embedded graphics and script syntax before publication."""

from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
import re
import subprocess
from urllib.parse import unquote, urlsplit

from standalone import ROOT, build


class Inventory(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.targets = []
        self.paths = []
        self.scripts = []
        self.errors = []
        self.sections = 0

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if tag == "section" and "id" in attrs:
            self.sections += 1
        for key in ["aria-controls", "aria-labelledby", "aria-describedby"]:
            self.targets.extend(attrs.get(key, "").split())
        if tag == "img" and "alt" not in attrs:
            self.errors.append(f"Missing alt: {attrs.get('src')}")
        if tag == "script" and attrs.get("src"):
            self.scripts.append(attrs["src"])
        for key in ["src", "href", "srcset"]:
            if not attrs.get(key):
                continue
            raw = attrs[key]
            if raw.startswith("#"):
                self.targets.append(unquote(raw[1:]))
            elif not urlsplit(raw).scheme and not raw.startswith("//"):
                self.paths.extend(
                    [part.split()[0] for part in raw.split(",")]
                    if key == "srcset"
                    else [raw]
                )

    def validate(self):
        ids = set(self.ids)
        self.errors.extend(
            f"Duplicate id: {k}" for k, n in Counter(self.ids).items() if n > 1
        )
        self.errors.extend(
            f"Unknown target: {k}" for k in sorted(set(self.targets) - ids)
        )
        self.errors.extend(
            f"Missing file: {p}" for p in self.paths if not (ROOT / p).is_file()
        )
        if self.errors:
            raise ValueError("\n".join(self.errors))


def inventory(source):
    result = Inventory()
    result.feed(source)
    result.close()
    result.validate()
    return result


def main():
    site = inventory((ROOT / "index.html").read_text(encoding="utf-8"))
    for script in site.scripts:
        subprocess.run(["node", "--check", str(ROOT / script)], check=True)
    portable = build()
    packed = inventory(portable)
    if packed.paths or packed.ids != site.ids or packed.scripts:
        raise ValueError(
            "Offline page differs in document IDs or still references local files"
        )
    if re.search(r'url\(\s*["\']?\.\.?/', portable):
        raise ValueError("Unpacked stylesheet resource")
    print(
        f"{site.sections} sections, {len(set(site.paths))} local resources, {len(site.scripts)} scripts checked."
    )


if __name__ == "__main__":
    main()
