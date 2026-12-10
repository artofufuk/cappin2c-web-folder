"""Pack the local site into one HTML file for offline review."""

import argparse
import base64
from functools import lru_cache
from html import escape
from html.parser import HTMLParser
import mimetypes
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"


def asset_path(reference, directory):
    path = (directory / reference).resolve()
    if not path.is_relative_to(ASSETS):
        raise ValueError(f"Resource outside assets: {reference}")
    return path


@lru_cache(maxsize=None)
def data_uri(path):
    content_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    encoded = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{content_type};base64,{encoded}"


def embedded_style(path):
    def inline_url(match):
        return 'url("' + data_uri(asset_path(match["url"], path.parent)) + '")'

    return re.sub(
        r"""url\(\s*['"]?(?P<url>\.\.?/[^)'"]+)['"]?\s*\)""",
        inline_url,
        path.read_text(encoding="utf-8"),
    )


class StandalonePage(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.output = []
        self.scripts = []
        self.external_script = False

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "link" and attributes.get("rel") == "preload":
            return
        if tag == "link" and attributes.get("rel") == "stylesheet":
            sheet = asset_path(attributes["href"], ROOT)
            self.output.extend(["<style>", embedded_style(sheet), "</style>"])
            return
        if tag == "script" and attributes.get("src"):
            path = asset_path(attributes["src"], ROOT)
            script = path.read_text(encoding="utf-8")
            if path.name == "embla-carousel.umd.js":
                license_text = path.with_name("LICENSE.embla-carousel.txt").read_text(
                    encoding="utf-8"
                )
                script = "/*\n" + license_text + "\n*/\n" + script
            self.scripts.append(re.sub(r"</script", r"<\\/script", script, flags=re.I))
            self.external_script = True
            return
        # Preserve attribute case inside SVG such as viewBox and preserve whitespace
        # between inline text and tags when replacing linked image sources.
        raw = self.get_starttag_text()

        def inline_attribute(match):
            name, url = match.groups()
            if name == "srcset":
                entries = []
                for candidate in url.split(","):
                    parts = candidate.strip().split()
                    parts[0] = data_uri(asset_path(parts[0], ROOT))
                    entries.append(" ".join(parts))
                value = ", ".join(entries)
            else:
                value = data_uri(asset_path(url, ROOT))
            return f'{name}="{escape(value, quote=True)}"'

        self.output.append(
            re.sub(r'\b(srcset|src|href)="(assets/[^"]+)"', inline_attribute, raw)
        )

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        if tag == "script" and self.external_script:
            self.external_script = False
            return
        if tag == "body":
            self.output.extend(
                "<script>\n" + code + "\n</script>\n" for code in self.scripts
            )
        self.output.append(f"</{tag}>")

    def handle_data(self, data):
        self.output.append(data)

    def handle_decl(self, declaration):
        self.output.append(f"<!{declaration}>")

    def handle_entityref(self, name):
        self.output.append(f"&{name};")

    def handle_charref(self, name):
        self.output.append(f"&#{name};")

    def handle_comment(self, data):
        self.output.append(f"<!--{data}-->")


def build():
    page = StandalonePage()
    page.feed((ROOT / "index.html").read_text(encoding="utf-8"))
    page.close()
    return "".join(page.output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "output", type=Path, nargs="?", default=ROOT / "build/cappin2c.html"
    )
    target = parser.parse_args().output.resolve()
    if target == ROOT / "index.html":
        parser.error("Choose a different path from the source index.html")
    content = build()
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding="utf-8")
    print(target)
