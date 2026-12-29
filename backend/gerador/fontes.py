"""Consultas ao Datasphere. Metas e realizados vão separados: juntos, a fonte descarta a rota com meta e sem venda."""
from __future__ import annotations

import csv
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from . import mapeamento as M
from .calendario import Calendario
from .consulta import Consulta, e, eq, ou
from .texto import limpar, numero

MEDIDAS = ("pdvB2b", "faturamentoB2b", "volumeArtdKo", "volumeMonster", "coberturaMonster")


# meta dos Imperdoáveis lançada à mão (mes;rota;meta), enquanto ela não vem do Datasphere
METAS_MANUAIS = Path(__file__).resolve().parents[1] / "metas" / "imperdoaveis.csv"


def metas_manuais(anomes: str) -> dict[str, float]:
    if not METAS_MANUAIS.exists():
        return {}
    with METAS_MANUAIS.open(encoding="utf-8-sig", newline="") as f:
        linhas = [x for x in csv.DictReader(f, delimiter=";") if x["mes"].strip().replace("-", "") == anomes]
    rotas = [x["rota"].strip() for x in linhas]
    if len(rotas) != len(set(rotas)):
        raise RuntimeError(f"{METAS_MANUAIS.name}: rota repetida em {anomes}")
    return {r: numero(x["meta"]) for r, x in zip(rotas, linhas)}


# lista de itens dos Imperdoáveis: uma linha por código de produto aceito (lista;item;minimo;codigo;produto_unico)
ITENS = Path(__file__).resolve().parents[1] / "metas" / "itens.csv"


def regras() -> dict:
    """{lista: {item: (mínimo, {código: produto único})}}"""
    if not ITENS.exists():
        raise RuntimeError(f"falta a lista de itens dos Imperdoáveis ({ITENS.name})")
    out: dict = {}
    with ITENS.open(encoding="utf-8-sig", newline="") as f:
        for x in csv.DictReader(f, delimiter=";"):
            x = {k: v.strip() for k, v in x.items()}
            minimo, codigos = out.setdefault(x["lista"], {}).setdefault(x["item"], (int(x["minimo"]), {}))
            if minimo != int(x["minimo"]) or x["codigo"] in codigos:
                raise RuntimeError(f"{ITENS.name}: mínimo diferente ou código repetido em {x['lista']} / {x['item']}")
            codigos[x["codigo"]] = x["produto_unico"]
    for lista, itens in out.items():
        for item, (minimo, codigos) in itens.items():
            if len(set(codigos.values())) < minimo:
                raise RuntimeError(f"{ITENS.name}: {lista} / {item} pede {minimo} produtos e tem menos que isso")
    return out


def paralelo(tarefas: dict, trabalhadores: int = 4) -> dict:
    with ThreadPoolExecutor(max_workers=trabalhadores) as ex:
        futuros = {k: ex.submit(f) for k, f in tarefas.items()}
        return {k: f.result() for k, f in futuros.items()}


def base_clientes(c: Consulta) -> list[dict]:
    return c.linhas(M.OBJ_BASE, ["CD_CLIENTE", "NM_NOME_FANTASIA", "DS_SEGMENTO", "DIA_VIS", "CD_ROTA_ATUAL",
                                 "DS_SUPERVISOR_ATUAL", "DS_GC_AGRUPADA_ATUAL", "DS_SEGMENTACAO_ATUAL", "DS_SUBCANAL", "QUANTIDADE"],
                    e(M.FILTRO_BASE, ou("DS_SEGMENTACAO_ATUAL", list(M.CANAIS))))


def calendario(c: Consulta) -> list[dict]:
    return c.linhas(M.OBJ_CALENDARIO, ["DATA", "NO_DIAS_UTEIS_MES", "NO_DIA_UTIL_ATUAL_BAND",
                                       "NO_DIAS_UTEIS_RESTANTES_ATUAL_BAND"])


def metas(c: Consulta, anomes: str) -> tuple[dict, dict]:
    """({rota: {indicador: meta}}, {rota: (supervisão, gerência)}). Meta zero ou ausente não entra: vira null.
    A meta dos Imperdoáveis vem da planilha manual só quando o Datasphere não traz nenhuma no mês."""
    mes = eq(M.MES, anomes)
    r = paralelo({
        "rota": lambda: c.linhas(M.OBJ_META, [M.ROTA, M.META_B2B, M.META_B2B_FAT, M.META_IMP], mes),
        "agr": lambda: c.linhas(M.OBJ_META, [M.ROTA, M.AGRUPADOR, M.META_COB, M.META_VOL],
                                e(mes, ou(M.AGRUPADOR, [M.AGR_MONSTER, M.AGR_ARTD]))),
        "hier": lambda: c.linhas(M.OBJ_META, [M.ROTA, M.SUPERVISAO, M.GERENCIA, M.META_B2B], mes)})
    out: dict = defaultdict(lambda: defaultdict(float))
    for x in r["rota"]:
        for col, k in ((M.META_B2B, "pdvB2b"), (M.META_B2B_FAT, "faturamentoB2b"), (M.META_IMP, "imperdoaveis")):
            out[x[M.ROTA]][k] += numero(x[col])
    for x in r["agr"]:
        if x[M.AGRUPADOR] == M.AGR_ARTD:
            out[x[M.ROTA]]["volumeArtdKo"] += numero(x[M.META_VOL])
        else:
            out[x[M.ROTA]]["volumeMonster"] += numero(x[M.META_VOL])
            out[x[M.ROTA]]["coberturaMonster"] += numero(x[M.META_COB])
    if not any(d["imperdoaveis"] for d in out.values()):
        for rota, meta in metas_manuais(anomes).items():
            out[rota]["imperdoaveis"] = meta
    hier: dict = {}
    for x in r["hier"]:
        s, g = hier.get(x[M.ROTA], ("", ""))
        hier[x[M.ROTA]] = (s or limpar(x[M.SUPERVISAO]), g or limpar(x[M.GERENCIA]))
    return {rt: {k: v for k, v in d.items() if v} for rt, d in out.items() if rt}, hier


def _periodo(c: Consulta, anomes: str, data: str | None) -> dict:
    """{'valores': {rota: {indicador: x}}, 'clientes': {indicador: {rota: {clientes}}}} no recorte de data pedido.
    Soma a nota faturada e o pedido aberto; no realizado (até a posição) a coluna de pedido não é lida."""
    online = bool(data and " gt " in data)
    comum = e(eq(M.MES, anomes), data, M.FILTRO_PEDIDO if online else None)
    mais = lambda *cols: list(cols) if online else []
    vol, fat, cob, cob_g = [M.VOL, *mais(M.VOL_ON)], [M.FAT, *mais(M.FAT_ON)], [M.COB, *mais(M.COB_ON)], \
        [M.COB, *mais(M.COB_ON_GERAL)]
    r = paralelo({
        "vol": lambda: c.linhas(M.OBJ_META, [M.ROTA, M.AGRUPADOR, *vol],
                                e(comum, ou(M.AGRUPADOR, [M.AGR_MONSTER, M.AGR_ARTD]))),
        "fat": lambda: c.linhas(M.OBJ_META, [M.ROTA, M.SEGMENTO, M.ORIGEM, *fat], e(comum, ou(M.ORIGEM, M.B2B_ORIGENS_FAT))),
        "pdv": lambda: c.linhas(M.OBJ_META, [M.ROTA, M.SEGMENTO, M.CLIENTE, *cob_g],
                                e(comum, ou(M.ORIGEM, M.B2B_ORIGENS_PDV))),
        "mon": lambda: c.linhas(M.OBJ_META, [M.ROTA, M.CLIENTE, *cob], e(comum, eq(M.AGRUPADOR, M.AGR_MONSTER)))})
    val: dict = defaultdict(lambda: defaultdict(float))
    cli: dict = {"pdvB2b": defaultdict(set), "coberturaMonster": defaultdict(set)}
    for x in r["vol"]:
        k = "volumeArtdKo" if x[M.AGRUPADOR] == M.AGR_ARTD else "volumeMonster"
        val[x[M.ROTA]][k] += sum(numero(x[m]) for m in vol)
    for x in r["fat"]:
        if x[M.SEGMENTO] not in M.B2B_SEGMENTOS_FORA:
            val[x[M.ROTA]]["faturamentoB2b"] += sum(numero(x[m]) for m in fat)
    for x in r["pdv"]:
        if x[M.SEGMENTO] not in M.B2B_SEGMENTOS_FORA and any(numero(x[m]) > 0 for m in cob_g):
            cli["pdvB2b"][x[M.ROTA]].add(x[M.CLIENTE])
    for x in r["mon"]:
        if any(numero(x[m]) > 0 for m in cob):
            cli["coberturaMonster"][x[M.ROTA]].add(x[M.CLIENTE])
    return {"valores": val, "clientes": cli}


def realizado(c: Consulta, cal: Calendario) -> dict:
    return _periodo(c, cal.anomes, f"{M.DATA} le {cal.posicao.isoformat()}")


def movimento_do_dia(c: Consulta, cal: Calendario) -> dict:
    return _periodo(c, cal.anomes, f"{M.DATA} gt {cal.posicao.isoformat()}")


def mes_fechado(c: Consulta, anomes: str) -> dict:
    return _periodo(c, anomes, None)


def compras(c: Consulta, anomes: str, gerencias: list[str], data: str | None) -> dict:
    """{cliente: {códigos de produto comprados}} no mês: nota faturada até a data. Uma consulta por gerência."""
    comum = e(eq(M.MES_VENDA, anomes), data)
    r = paralelo({g: (lambda g=g: c.linhas(M.OBJ_META, [M.CLIENTE, M.PRODUTO, M.COB],
                                           e(comum, eq(M.GERENCIA_CLIENTE, g)))) for g in gerencias})
    return _por_cliente([x for ls in r.values() for x in ls], [M.COB])


def compras_do_dia(c: Consulta, cal: Calendario) -> dict:
    """O mesmo depois da posição: nota faturada e pedido aberto que não foi cancelado nem reprovado."""
    cols = [M.COB, M.COB_ON_GERAL]
    return _por_cliente(c.linhas(M.OBJ_META, [M.CLIENTE, M.PRODUTO, *cols], e(
        eq(M.MES_VENDA, cal.anomes), f"{M.DATA} gt {cal.posicao.isoformat()}", M.FILTRO_PEDIDO)), cols)


def _por_cliente(linhas: list[dict], medidas: list[str]) -> dict:
    out: dict = defaultdict(set)
    for x in linhas:
        if any(numero(x[m]) > 0 for m in medidas):
            out[limpar(x[M.CLIENTE])].add(limpar(x[M.PRODUTO]))
    return dict(out)


def itens_por_cliente(c: Consulta, anomes: str, gerencias: list[str]) -> list[dict]:
    """Status de cada item, por cliente ativo, uma consulta por gerência."""
    cols = [M.IMP_CLIENTE, "DS_SEGMENTO", "AGRUPADOR", "CONDICAO_PENDENTE", "DS_FONTE", "NR_STATUS_AGRUPADOR"]
    r = paralelo({g: (lambda g=g: c.linhas(M.OBJ_IMPERDOAVEIS, cols, e(
        eq("ANOMES_REF", anomes), eq("DS_GC_AGRUPADA_ATUAL_ID_CLIENTE", g), eq("STATUS_CLIENTE_ID_CLIENTE", "Ativo"),
        ou("DS_SEGMENTACAO_ATUAL_ID_CLIENTE", list(M.CANAIS))))) for g in gerencias})
    return [x for ls in r.values() for x in ls]


def clientes_completos(c: Consulta, anomes: str) -> dict:
    """{cliente: (rota, 'HISTORICO' ou 'ONLINE')} de quem já tem todos os itens."""
    ls = c.linhas(M.OBJ_IMPERDOAVEIS, ["CD_ROTA_ATUAL", M.IMP_CLIENTE, "DS_FONTE_CLIENTE", "NR_STATUS_AGRUPADOR"],
                  e(eq("ANOMES_REF", anomes), ou("DS_FONTE_CLIENTE", ["HISTORICO", "ONLINE"]),
                    eq("STATUS_CLIENTE_ID_CLIENTE", "Ativo")))
    return {x[M.IMP_CLIENTE]: (x["CD_ROTA_ATUAL"], x["DS_FONTE_CLIENTE"]) for x in ls}
