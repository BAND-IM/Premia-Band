"""Ensaio: roda a carga do mês atual com a regra por produto numa pasta temporária. Não publica; só imprime contagens."""
import sys
import tempfile
import time
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import gerar  # noqa: E402
from gerador import fontes, mapeamento as M  # noqa: E402
from gerador.consulta import Consulta  # noqa: E402
from gerador.saida import ler  # noqa: E402
from odata.config import carregar_config  # noqa: E402

M.IMP_POR_PRODUTO_DESDE = "000000"
M.HISTORICO_DESDE = "9999-99"
vistos = {}
original = fontes.compras
fontes.compras = lambda *a: vistos.setdefault("x", original(*a))
c = Consulta(carregar_config())
with tempfile.TemporaryDirectory() as t:
    p, e = Path(t) / "api", Path(t) / "e.json"
    for modo in ("completo", "online"):
        i = time.time()
        gerar.executar(c, p, modo, arq_estado=e)
        ind = ler(p, "indicadores.json")["rotas"]
        print(f"{modo}: {time.time()-i:.0f}s", {k: sum(r["imperdoaveis"][k] for r in ind.values()) for k in ("real", "online")})
    res = ler(p, "imperdoaveis/resumo.json")["total"]
    print({k: v for k, v in res.items() if not isinstance(v, list)})
    novo = {x["cliente"]: x for r in ler(p, "estrutura.json")["rotas"] for x in ler(p, f"rotas/{r['rota']}/clientes.json")["clientes"]}
velho = {x["cliente"]: x for r in ler(gerar.ESTADO.parents[2] / "site/api/v1", "estrutura.json")["rotas"]
         for x in ler(gerar.ESTADO.parents[2] / "site/api/v1", f"rotas/{r['rota']}/clientes.json")["clientes"]}
listas = sorted({x["lista"] for x in novo.values() if x["lista"]})
for s in listas:
    g = [x for x in novo.values() if x["lista"] == s]
    print(s, "| clientes", len(g), "| completos", sum(x["completo"] for x in g), "| antes",
          sum(bool(velho.get(x["cliente"], {}).get("completo")) for x in g), "| faltam 1-3", sum(0 < len(x["faltam"]) <= 3 for x in g),
          "| media itens", round(sum(x["itensComprados"] for x in g) / len(g), 1), "de", g[0]["itensLista"])
print("lista antes x agora", Counter((velho[k]["lista"], v["lista"]) for k, v in novo.items() if k in velho))
sem = Counter(x["segmento"] for x in novo.values() if not x["lista"])
print("sem lista", sem)
vend = {p for s in vistos["x"].values() for p in s}
r = fontes.regras()
cods = {k for l in r.values() for _, d in l.values() for k in d}
print("codigos da lista", len(cods), "sem nenhuma venda no mes", sorted(cods - vend))
print("itens sem nenhum cliente completo", [(l, i) for l in listas for i in r[l] if all(any(f["item"] == i for f in x["faltam"]) for x in novo.values() if x["lista"] == l)])
# item novo x item antigo mais parecido pelos clientes que compraram: os de mesma regra têm que dar quase 100%
antigo = {q["lista"]: q["itens"] for q in ler(gerar.ESTADO.parents[2] / "site/api/v1", "itens.json")["segmentos"]}
for s in listas:
    cs = [k for k, x in novo.items() if x["lista"] == s and velho.get(k, {}).get("lista")]
    ls = velho[cs[0]]["lista"]
    tem = lambda fonte, i: {k for k in cs if all(f["item"] != i for f in fonte[k]["faltam"])}
    velhos = {i: tem(velho, i) for i in antigo[ls]}
    out = []
    for i in r[s]:
        a = tem(novo, i)
        j, v = max(((len(a & b) / max(1, len(a | b)), n) for n, b in velhos.items()))
        out.append((round(j * 100), i, v, len(a), len(velhos[v])))
    for x in sorted(out, reverse=True):
        print("PAR", s, *x, sep=" | ")
