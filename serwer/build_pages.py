# -*- coding: utf-8 -*-
"""Buduje statyczną wersję prototypu (pod GitHub Pages) w katalogu _site/.

Kopiuje zasoby z mockup/, generuje bootstrap.json bezpośrednio z serwer/persony.py
(jedno źródło prawdy) oraz dodaje plik .nojekyll.
"""
import json
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

from persony import (
    EMERYTURA_MINIMALNA_2026_BRUTTO,
    EMERYTURA_MINIMALNA_2026_NETTO,
    KATALOG_PRODUKTOW,
    PERSONY,
)


def build(out_dir=None):
    target = os.path.abspath(out_dir or os.path.join(REPO_ROOT, "_site"))
    mockup_dir = os.path.join(REPO_ROOT, "mockup")

    if os.path.exists(target):
        shutil.rmtree(target)
    shutil.copytree(mockup_dir, target)

    bootstrap = {
        "persony": PERSONY,
        "katalog": KATALOG_PRODUKTOW,
        "stala": {
            "min_brutto": EMERYTURA_MINIMALNA_2026_BRUTTO,
            "min_netto": EMERYTURA_MINIMALNA_2026_NETTO,
        },
    }
    with open(os.path.join(target, "bootstrap.json"), "w", encoding="utf-8") as f:
        json.dump(bootstrap, f, ensure_ascii=False, indent=2)

    with open(os.path.join(target, ".nojekyll"), "w", encoding="utf-8") as f:
        f.write("")

    print(f"Zbudowano wersję statyczną w: {target}")


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else None)
