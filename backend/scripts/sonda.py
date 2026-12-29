"""Temporário: confere campos por produto. Só imprime contagens, nunca cliente, valor ou código."""
import re
import sys
import time
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from gerador import mapeamento as M  # noqa: E402
from gerador.consulta import Consulta, e, eq, ou  # noqa: E402
from gerador.texto import numero  # noqa: E402
from odata.config import carregar_config  # noqa: E402

c = Consulta(carregar_config())
P, G = "CD_PRODUTO_Produto", "DS_GC_AGRUPADA_ATUAL_Clien"


def passo(nome, f):
    t = time.time()
    try:
        r = f()
        print(f"== {nome} ({time.time()-t:.0f}s)")
        return r
    except Exception as x:
        print(f"== {nome} FALHOU: {str(x)[-300:]}")


cb = c.colunas(M.OBJ_BASE)
print("base:", [x for x in cb if re.search("CANAL|SEGM", x)])
sub = [x for x in cb if x in ("DS_CANAL", "DS_SUBCANAL")]
r = passo("segmento x canal x subcanal", lambda: c.linhas(M.OBJ_BASE, ["DS_SEGMENTO", *sub, "QUANTIDADE"], e(M.FILTRO_BASE, ou("DS_SEGMENTACAO_ATUAL", list(M.CANAIS)))))
for x in sorted(r or [], key=lambda x: str(x["DS_SEGMENTO"])):
    print(x["DS_SEGMENTO"], *[x[s] for s in sub], sep=" | ")
print("tipo", {k: c.tipo(M.OBJ_META, k) for k in (P, "ID_PRODUTO", "ANOMES_REF")})
g = (passo("gerencias", lambda: c.linhas(M.OBJ_META, [G, "FX_COBERTURA_REALIZADO"], eq("ANOMES_REF", "202612"))) or [{}])
g = next(x[G] for x in g if str(x.get(G)).startswith("Gc."))
pares = {}
for mes in ("ANOMES_REF", M.MES):
    ls = passo(f"cliente x produto por {mes}", lambda: c.linhas(M.OBJ_META, [M.CLIENTE, P, "ID_PRODUTO", M.COB, M.VOL, "FX_CAIXA_FISICA_FAT", M.COB_ON_GERAL, M.VOL_ON],
               e(eq(mes, "202612"), eq(G, g), M.FILTRO_PEDIDO))) or []
    pares[mes] = {(x[M.CLIENTE], x[P]) for x in ls if numero(x[M.COB]) > 0}
    print("linhas", len(ls), "clientes", len({x[M.CLIENTE] for x in ls}), "produtos", len({x[P] for x in ls}))
    print("cod=id", sum(x[P] == x["ID_PRODUTO"] for x in ls), "formato", Counter(re.sub(r"\d", "9", str(x[P])) for x in ls).most_common(6))
    print("cob>0/vol>0/cx>0", Counter((numero(x[M.COB]) > 0, numero(x[M.VOL]) > 0, numero(x["FX_CAIXA_FISICA_FAT"]) > 0) for x in ls))
    print("online cob/vol", Counter((numero(x[M.COB_ON_GERAL]) > 0, numero(x[M.VOL_ON]) > 0) for x in ls))
a, b = pares["ANOMES_REF"], pares[M.MES]
print("pares so no mes do fato", len(a - b), "so na chave da meta", len(b - a), "nos dois", len(a & b))
r = passo("operacao/fonte", lambda: c.linhas(M.OBJ_META, ["FONTE", "DS_COD_OPER_Nota_Fiscal", M.COB], e(eq("ANOMES_REF", "202612"), eq(G, g))))
for x in r or []:
    print(x["FONTE"], x["DS_COD_OPER_Nota_Fiscal"], "conta" if numero(x[M.COB]) > 0 else "nao conta", sep=" | ")
