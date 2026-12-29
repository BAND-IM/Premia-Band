"""Mostra as colunas de um modelo do Datasphere (nome, tipo, papel e descrição). Não lê nem mostra dados.

    python scripts/colunas.py AM_FAT_BND_META_SAP
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from odata.config import carregar_config  # noqa: E402
from odata.metadados import ler_metadados  # noqa: E402
from odata.objetos import ANALITICO, listar_objetos  # noqa: E402

nome = sys.argv[1]
objetos = {o.nome.upper(): o for o in listar_objetos(carregar_config().space)}
if nome.upper() not in objetos:
    print(f"{nome} não está disponível para este usuário. Parecidos:")
    print("\n".join(sorted(n for n in objetos if "FAT_BND" in n or "META" in n)))
    raise SystemExit(1)
o = objetos[nome.upper()]
print(f"{o.nome}: {o.tipo}, parâmetros: {o.tem_parametros}")
m = ler_metadados(o, ANALITICO if ANALITICO in o.modos_disponiveis else None)
for p in m.parametros:
    print("PARAMETRO", p.nome, p.tipo)
for c in m.colunas:
    print(c.nome, c.tipo.removeprefix("Edm."), c.papel, c.rotulo, sep=" | ")
