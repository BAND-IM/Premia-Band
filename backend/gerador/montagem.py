"""Transforma as linhas do Datasphere nos JSONs da API. Sem rede: tudo aqui é testável com dados fictícios."""
from __future__ import annotations

from collections import Counter, defaultdict

from . import mapeamento as M
from .calendario import DIAS, Calendario
from .texto import limpar, normalizar

INTEIROS = {"pdvB2b", "coberturaMonster", "imperdoaveis"}
SEM_ACENTO = {"SEG": "Seg", "TER": "Ter", "QUA": "Qua", "QUI": "Qui", "SEX": "Sex", "SAB": "Sab", "DOM": "Dom"}


def _num(k: str, v):
    return None if v is None else int(round(v)) if k in INTEIROS else round(v, 2)


def calendario(cal: Calendario) -> dict:
    return {"mes": cal.mes, "hoje": cal.hoje.isoformat(), "posicaoRealizado": cal.posicao.isoformat(),
            "diasUteis": cal.total, "diasUteisFechados": cal.fechados, "diasUteisRestantes": cal.restantes,
            "restantesIncluiHoje": True, "fonte": cal.fonte}


def estrutura(base: list[dict]) -> dict:
    votos: dict = defaultdict(Counter)
    for x in base:
        canal = M.CANAIS.get(limpar(x["DS_SEGMENTACAO_ATUAL"]))
        if canal and limpar(x["CD_ROTA_ATUAL"]):
            votos[limpar(x["CD_ROTA_ATUAL"])][(limpar(x["DS_SUPERVISOR_ATUAL"]), limpar(x["DS_GC_AGRUPADA_ATUAL"]), canal)] += 1
    rotas = [{"rota": r, "supervisao": s, "gerencia": g, "canal": c}
             for r, v in sorted(votos.items()) for (s, g, c) in [v.most_common(1)[0][0]]]

    def nivel(campo: str, *acima: str) -> list[dict]:
        out: dict = {}
        for r in rotas:
            d = out.setdefault(r[campo], {campo: r[campo], **{a: r[a] for a in acima}, "canais": set(), "rotas": 0})
            d["canais"].add(r["canal"])
            d["rotas"] += 1
        return [{**d, "canais": sorted(d["canais"])} for _, d in sorted(out.items())]
    return {"rotas": rotas, "supervisoes": nivel("supervisao", "gerencia"), "gerencias": nivel("gerencia"),
            "pilaresPorCanal": M.PILARES}


def lista_do_cliente(b: dict) -> str | None:
    return M.LISTA_POR_SEGMENTO.get(limpar(b["DS_SEGMENTO"])) or M.LISTA_POR_SUBCANAL.get(limpar(b["DS_SUBCANAL"]))


def _tem(codigos: dict, comprados: set) -> int:
    """Quantos produtos diferentes do item o cliente comprou (dois códigos do mesmo produto valem 1)."""
    return len({unico for cod, unico in codigos.items() if cod in comprados})


def itens_por_produto(base: list[dict], compras: dict, regras: dict) -> list[dict]:
    """Status de cada item por cliente, no mesmo formato do modelo V3, calculado pelos produtos comprados."""
    out = []
    for cod, lista in {limpar(b["CD_CLIENTE"]): lista_do_cliente(b) for b in base}.items():
        for item, (minimo, codigos) in regras.get(lista, {}).items():
            n = _tem(codigos, compras.get(cod, set()))
            out.append({M.IMP_CLIENTE: cod, "DS_SEGMENTO": lista, "AGRUPADOR": item, "NR_STATUS_AGRUPADOR": int(n >= minimo),
                        "CONDICAO_PENDENTE": f"{n} de {minimo}" if n < minimo and minimo > 1 else None,
                        "DS_FONTE": "HISTORICO" if n >= minimo else None})
    return out


def completos_por_produto(listas: dict, compras: dict, regras: dict) -> set:
    """Clientes ({cliente: lista}) que têm todos os itens da lista deles."""
    return {cod for cod, lista in listas.items() if regras.get(lista) and cod in compras and
            all(_tem(codigos, compras[cod]) >= minimo for minimo, codigos in regras[lista].values())}


def somar_compras(a: dict, b: dict) -> dict:
    return {k: set(a.get(k, ())) | set(b.get(k, ())) for k in a.keys() | b.keys()}


def carteira(base: list[dict], itens: list[dict]) -> dict:
    """{rota: [cliente]}. Item só conta como comprado quando veio do histórico: pedido de hoje é online."""
    status: dict = defaultdict(list)
    for x in itens:
        status[limpar(x[M.IMP_CLIENTE])].append(x)
    rotas: dict = defaultdict(dict)
    for b in base:
        cod, rota = limpar(b["CD_CLIENTE"]), limpar(b["CD_ROTA_ATUAL"])
        if limpar(b["DS_SEGMENTACAO_ATUAL"]) not in M.CANAIS or not rota or cod in rotas[rota]:
            continue
        ls = sorted(status.get(cod, []), key=lambda x: limpar(x["AGRUPADOR"]))
        faltam = [{"item": limpar(x["AGRUPADOR"]), "falta": limpar(x["CONDICAO_PENDENTE"]) or None}
                  for x in ls if not (int(x["NR_STATUS_AGRUPADOR"] or 0) and x["DS_FONTE"] != "ONLINE")]
        dias = [SEM_ACENTO[p] for p in normalizar(b["DIA_VIS"]).replace(" ", "").split("-") if p in SEM_ACENTO]
        rotas[rota][cod] = {
            "cliente": cod, "nome": limpar(b["NM_NOME_FANTASIA"]), "segmento": limpar(b["DS_SEGMENTO"]),
            "lista": limpar(ls[0]["DS_SEGMENTO"]) if ls else None, "diasVisita": sorted(set(dias), key=DIAS.index),
            "itensLista": len(ls), "itensComprados": len(ls) - len(faltam),
            "completo": (not faltam) if ls else None, "faltam": faltam}
    return {r: sorted(c.values(), key=lambda x: (x["completo"] is None, len(x["faltam"]), x["nome"], x["cliente"]))
            for r, c in sorted(rotas.items())}


def lista_itens(itens: list[dict], origem: str = M.OBJ_IMPERDOAVEIS) -> dict:
    d: dict = defaultdict(set)
    for x in itens:
        d[limpar(x["DS_SEGMENTO"])].add(limpar(x["AGRUPADOR"]))
    return {"origem": origem, "segmentos": [{"lista": s, "itens": sorted(v)} for s, v in sorted(d.items())]}


def _resumo(clientes: list[dict]) -> dict:
    com = [c for c in clientes if c["lista"]]
    n = [len(c["faltam"]) for c in com]
    seg: dict = defaultdict(lambda: [0, 0])
    falta: dict = defaultdict(lambda: [0, 0])
    for c in com:
        seg[c["lista"]][0] += 1
        seg[c["lista"]][1] += c["completo"]
        if 0 < len(c["faltam"]) <= M.QUASE:
            for f in c["faltam"]:
                falta[f["item"]][0] += 1
                falta[f["item"]][1] += len(c["faltam"]) == 1
    return {"clientes": len(clientes), "comLista": len(com), "semLista": len(clientes) - len(com),
            "completos": n.count(0), "faltaPouco": sum(1 for x in n if 0 < x <= M.QUASE),
            "faltaMuito": sum(1 for x in n if x > M.QUASE),
            "porSegmento": [{"lista": s, "clientes": a, "completos": b} for s, (a, b) in sorted(seg.items())],
            "itensQueMaisFaltam": [{"item": i, "clientes": a, "soFaltaEle": b} for i, (a, b) in
                                   sorted(falta.items(), key=lambda t: (-t[1][0], t[0]))[:15]]}


def resumo_imperdoaveis(cart: dict, est: dict) -> dict:
    grupos: dict = {"supervisoes": defaultdict(list), "gerencias": defaultdict(list)}
    for r in est["rotas"]:
        cs = cart.get(r["rota"], [])
        grupos["supervisoes"][r["supervisao"]] += cs
        grupos["gerencias"][r["gerencia"]] += cs
    return {"faltaPoucoAte": M.QUASE, "total": _resumo([c for cs in cart.values() for c in cs]),
            **{k: {n: _resumo(cs) for n, cs in sorted(v.items())} for k, v in grupos.items()},
            "rotas": {r: _resumo(cs) for r, cs in cart.items()}}


def valores(periodo: dict, completos: dict) -> dict:
    """{rota: {indicador: valor}} a partir dos valores somados e dos conjuntos de clientes distintos."""
    out: dict = defaultdict(dict)
    for r, d in periodo["valores"].items():
        out[r].update(d)
    for k, d in periodo["clientes"].items():
        for r, s in d.items():
            out[r][k] = len(s)
    for r, n in completos.items():
        out[r]["imperdoaveis"] = n
    return out


def online(real: dict, dia: dict, completos_real: set, completos_agora: dict | set, rotas_cliente: dict) -> tuple[dict, dict]:
    """Movimento depois da posição. Coberturas: só cliente que ainda não contava no realizado.
    Devolve ({rota: {indicador: x}}, {rota: [clientes que completaram os Imperdoáveis]})."""
    novos = {k: {r: s - real["clientes"][k].get(r, set()) for r, s in d.items()} for k, d in dia["clientes"].items()}
    fecham: dict = defaultdict(list)
    for cod in completos_agora:
        if cod not in completos_real and cod in rotas_cliente:
            fecham[rotas_cliente[cod]].append(cod)
    fecham = {r: sorted(v) for r, v in sorted(fecham.items())}
    return valores({"valores": dia["valores"], "clientes": novos}, {r: len(v) for r, v in fecham.items()}), fecham


def indicadores(cal_mes: str, metas: dict, hier: dict, real: dict, on: dict | None, est: dict) -> dict:
    """Meta, realizado e online por rota, supervisão, gerência e total. Os níveis acima somam todas as rotas da
    hierarquia da META (inclusive as que não têm canal do Premia), como no Analytics."""
    ks = list(M.INDICADORES)

    def bloco(rotas: list[str]) -> dict:
        out = {}
        for k in ks:
            ms = [metas[r][k] for r in rotas if metas.get(r, {}).get(k)]
            d = {"meta": _num(k, sum(ms) if ms else None), "real": _num(k, sum(real.get(r, {}).get(k, 0) for r in rotas))}
            if on is not None:
                d["online"] = _num(k, sum(on.get(r, {}).get(k, 0) for r in rotas))
            out[k] = d
        return out
    sup, ger = defaultdict(list), defaultdict(list)
    for r, (s, g) in hier.items():
        if s and r not in M.ROTAS_FORA_DA_SUPERVISAO:
            sup[s].append(r)
        if g:
            ger[g].append(r)
    for r in est["rotas"]:      # sem meta no mês ainda: vale a estrutura da base
        if r["rota"] not in hier:
            sup[r["supervisao"]].append(r["rota"])
            ger[r["gerencia"]].append(r["rota"])
    nomes_s, nomes_g = {x["supervisao"] for x in est["supervisoes"]}, {x["gerencia"] for x in est["gerencias"]}
    return {"mes": cal_mes, "indicadores": M.INDICADORES,
            "total": bloco(sorted({r for g in nomes_g for r in ger.get(g, [])})),
            "gerencias": {g: bloco(ger[g]) for g in sorted(nomes_g) if g in ger},
            "supervisoes": {s: bloco(sup[s]) for s in sorted(nomes_s) if s in sup},
            "rotas": {r["rota"]: bloco([r["rota"]]) for r in est["rotas"]}}


def validar(est: dict, cart: dict, ind: dict, anterior_rotas: int | None) -> tuple[list[str], list[str]]:
    """(erros que impedem a publicação, avisos)."""
    erros, avisos = [], []
    n = len(est["rotas"])
    if not n:
        erros.append("nenhuma rota na base de clientes")
    if anterior_rotas and n < anterior_rotas * 0.8:
        erros.append(f"a base trouxe {n} rotas; a publicação anterior tinha {anterior_rotas}")
    if cart and not any(c["lista"] for cs in cart.values() for c in cs):
        erros.append("nenhum cliente ficou com lista de Imperdoáveis no mês")
    for k, d in ind["total"].items():
        if d["meta"] is None:
            avisos.append(f"sem meta de {M.INDICADORES[k]['nome']} em {ind['mes']}: o campo meta sai null")
    return erros, avisos
