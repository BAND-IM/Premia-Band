"""Leitura e gravação dos JSONs. Só regrava o arquivo cujo conteúdo mudou."""
from __future__ import annotations

import json
from pathlib import Path


def ler(pasta: Path, nome: str):
    p = pasta / nome
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None


def gravar(pasta: Path, nome: str, dado) -> bool:
    p = pasta / nome
    txt = json.dumps(dado, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    if p.exists() and p.read_text(encoding="utf-8") == txt:
        return False
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_name(p.name + ".tmp")
    tmp.write_text(txt, encoding="utf-8", newline="\n")
    tmp.replace(p)
    return True
