#!/usr/bin/env python3
"""Complete the pinned native German UI without changing circuit data or model IDs."""
from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parents[1]
ENGINE = ROOT / ".engine/ts"
PAIR = re.compile(r'^"([^"]+)"="(.*)"$')
MENU = re.compile(r'"(Add [^"]+)"\s*,\s*"([A-Za-z0-9]+Elm(?::[^"]+)?)"')

def parse_catalog(text):
    return {m.group(1): m.group(2) for line in text.splitlines()
            if (m := PAIR.fullmatch(line))}

def merge_catalog(original, additions):
    for k, v in additions.items():
        if not k or '"' in k or any(c in k + v for c in "\r\n"):
            raise ValueError(f"Invalid translation entry: {k!r}")
    lines = [line for line in original.splitlines()
             if not ((m := PAIR.fullmatch(line)) and m.group(1) in additions)]
    lines.extend(f'"{key}"="{value}"' for key, value in sorted(additions.items()))
    return "\n".join(lines) + "\n"

def component_labels(menu, catalog):
    result = {}
    for key, identifier in MENU.findall(menu):
        if key not in catalog:
            raise ValueError(f"Missing German component label: {key}")
        label = re.sub(r"\s+(einfügen|hinzufügen|platzieren|zeichnen|erstellen|setzen)$", "", catalog[key])
        result.setdefault("component:" + identifier.split(":")[0], label)
    return result

def patch(path, old, new):
    file = ENGINE / path
    text = file.read_text(encoding="utf-8")
    if new in text:
        return
    if text.count(old) != 1:
        raise ValueError(f"Localization patch anchor changed: {path}: {old[:80]}")
    file.write_text(text.replace(old, new, 1), encoding="utf-8")

def main():
    loc = ENGINE / "public/locale/locale_de.txt"
    original = loc.read_text(encoding="utf-8")
    additions = json.loads((ROOT / "scripts/german-overrides.json").read_text(encoding="utf-8"))
    catalog = {**parse_catalog(original), **additions}
    labels = component_labels((ENGINE / "Menus.ts").read_text(encoding="utf-8"), catalog)
    additions = {**labels, **additions}
    reg = (ENGINE / "registerElements.ts").read_text(encoding="utf-8")
    registered = set(re.findall(r'(?:registerClass|register)\("([A-Za-z0-9_]+)"', reg))
    registered.update(re.findall(r'registerLazy\(\{\s*name:\s*"([A-Za-z0-9_]+)"', reg))
    missing = sorted(i for i in registered if "component:" + i not in additions)
    if missing:
        raise ValueError("Missing German component names: " + ", ".join(missing))
    loc.write_text(merge_catalog(original, additions), encoding="utf-8")
    # Keep explicit lang=... and a deliberate user language selection supported.
    patch("Locale.ts", "lang = Locale.language();", 'lang = "de";')
    patch("Locale.ts", '        // locale_en.txt is the base layer:', '        document.documentElement.lang = lang;\n\n        // locale_en.txt is the base layer:')
    patch("circuitjs.html", "<html>", '<html lang="de">')
    # UI only: do not translate getType(), numerical data, user names or netlists.
    patch("CircuitElm.ts", "        p['getType']        = () => this.getClassName();",
          "        p['getType']        = () => this.getClassName();\n"
          "        p['getDisplayName'] = () => Locale.lookup('component:' + this.getClassName()) ?? Locale.LS(this.getElmType() || this.getClassName());")
    patch("EditDialog.ts", "document.createTextNode(ei.checkbox.name)", "document.createTextNode(Locale.LS(ei.checkbox.name))")
    patch("EditDialog.ts", "btn.textContent = ei.button.label ?? ei.button.textContent ?? String(ei.button);",
          "btn.textContent = Locale.LS(ei.button.label ?? ei.button.textContent ?? String(ei.button));")
    # Localize only literal built-in choices, never names of user-created models.
    for file in ENGINE.glob("*Elm.ts"):
        text = file.read_text(encoding="utf-8")
        def translate_choice(m):
            key = m.group(1)
            return m.group(0) if key not in catalog else f'ei.choice.add(Locale.LS("{key}"))'
        result = re.sub(r'ei\.choice\.add\("([^"\\\n]+)"\)', translate_choice, text)
        if result != text:
            if not re.search(r'import\s+\{\s*Locale\s*\}\s+from\s+"./Locale";', result):
                result = 'import { Locale } from "./Locale";\n' + result
            file.write_text(result, encoding="utf-8")
    patch("UIManager.ts", 'info[i++] = "(saved)";', 'info[i++] = Locale.LS("(saved)");')
    patch("ImportFromDropboxDialog.ts", 'window.alert("Dropbox links must start https://www.dropbox.com/");',
          'window.alert(Locale.LS("Dropbox links must start https://www.dropbox.com/"));')
    print(f"German localization: {len(additions)} additions/overrides, {len(registered)} registered class names covered")

if __name__ == "__main__":
    main()
