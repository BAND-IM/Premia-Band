"""Gera os JSONs da API do Premia BAND.

    python scripts/gerar.py             completo se ainda não rodou hoje; senão, só o online
    python scripts/gerar.py --completo  realizado, carteira, itens, histórico e online
    python scripts/gerar.py --online    só o online (indicadores.json e online.json)

O completo guarda metas e realizado em backend/estado/dia.json (não vai para o repositório nem para o site). O online
parte dele e consulta apenas o movimento do dia. Sem esse arquivo, o modo automático volta a rodar o completo.
"""
from __future__ import annotations

import argparse
import logging
import os
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from gerador import calendario as cal_mod, fontes, mapeamento as M, montagem as mt  # noqa: E402
from gerador.consulta import Consulta  # noqa: E402
from gerador.saida import gravar, ler  # noqa: E402
from odata.config import carregar_config  # noqa: E402

log = logging.getLogger("gerar")
ESTADO = Path(__file__).resolve().parents[1] / "estado" / "dia.json"


def completos_do_mes(c: Consulta, am: str, est: dict, base: list[dict]) -> Counter:
    """{rota: clientes completos} de um mês fechado. Por produto, rota e segmento são os da base de hoje."""
    rotas = {x["rota"] for x in est["rotas"]}
    if am < M.IMP_POR_PRODUTO_DESDE:
        return Counter(rt for rt, _ in fontes.clientes_completos(c, am).values() if rt in rotas)
    compras = fontes.compras(c, am, [g["gerencia"] for g in est["gerencias"]], None)
    cart = mt.carteira(base, mt.itens_por_produto(base, compras, fontes.regras()))
    return Counter({rt: sum(1 for x in cs if x["completo"]) for rt, cs in cart.items()})


def historico(c: Consulta, pasta: Path, cal, est: dict, base: list[dict]) -> list[str]:
    """Meses fechados desde HISTORICO_DESDE. O mês anterior é refeito no começo do mês seguinte."""
    meses, m = [], cal_mod.mes_anterior(cal.mes)
    while m >= M.HISTORICO_DESDE:
        nome, recente = f"historico/{m}.json", m == cal_mod.mes_anterior(cal.mes)
        if ler(pasta, nome) is None or (recente and cal.hoje.day <= M.HISTORICO_REVISA_ATE_DIA):
            am = m.replace("-", "")
            r = fontes.paralelo({"m": lambda: fontes.metas(c, am), "p": lambda: fontes.mes_fechado(c, am),
                                 "i": lambda: completos_do_mes(c, am, est, base)}, 2)
            real = mt.valores(r["p"], r["i"])
            gravar(pasta, nome, mt.indicadores(m, r["m"][0], r["m"][1], real, None, est))
        meses.append(m)
        m = cal_mod.mes_anterior(m)
    return meses


def guardar_estado(arq: Path, completo_em: str, metas: dict, hier: dict, real: dict, compras: dict) -> None:
    gravar(arq.parent, arq.name, {
        "completoEm": completo_em, "metas": metas, "hier": hier, "valores": real["valores"],
        "clientes": {k: {r: sorted(s) for r, s in d.items()} for k, d in real["clientes"].items()},
        "compras": {k: sorted(s) for k, s in compras.items()}})


def ler_estado(arq: Path, status: dict, hoje: str) -> dict | None:
    """Metas e realizado do completo de hoje; None se não houver ou se for de outra carga."""
    try:
        x = ler(arq.parent, arq.name)
    except ValueError:
        return None
    if not x or status.get("completoDe") != hoje or x["completoEm"] != status.get("completoEm"):
        return None
    if "compras" not in x:      # estado gravado por uma versão anterior do gerador
        return None
    return {**x, "clientes": {k: {r: set(s) for r, s in d.items()} for k, d in x["clientes"].items()}}


def executar(c: Consulta, pasta: Path, modo: str, agora=None, arq_estado: Path = ESTADO) -> bool:
    """True se rodou o completo, False se só o online; levanta RuntimeError se a validação reprovar (o que está publicado continua)."""
    agora = agora or cal_mod.agora()
    status = ler(pasta, "status.json") or {}
    estado = ler_estado(arq_estado, status, agora.date().isoformat())
    completo = modo == "completo" or (modo == "auto" and not estado)
    if modo == "online" and not estado:
        raise RuntimeError("o online depende do completo de hoje: rode com --completo antes")

    # o online não usa o total de dias úteis: só a data de corte, que não depende do Datasphere
    cal = cal_mod.montar(agora.date(), fontes.calendario(c) if completo else [])
    por_produto = cal.anomes >= M.IMP_POR_PRODUTO_DESDE
    regras = fontes.regras() if por_produto else {}
    tarefas = {"dia": lambda: fontes.movimento_do_dia(c, cal), 
               "comp": lambda: fontes.compras_do_dia(c, cal) if por_produto else fontes.clientes_completos(c, cal.anomes)}
    if completo:
        tarefas |= {"metas": lambda: fontes.metas(c, cal.anomes), "real": lambda: fontes.realizado(c, cal),
                    "base": lambda: fontes.base_clientes(c)}
    r = fontes.paralelo(tarefas, 2)

    if completo:
        (metas, hier), realizado = r["metas"], r["real"]
        est = mt.estrutura(r["base"])
        gerencias, compras = [g["gerencia"] for g in est["gerencias"]], {}
        if por_produto:
            compras = fontes.compras(c, cal.anomes, gerencias, f"{M.DATA} le {cal.posicao.isoformat()}")
            if cal.fechados and not compras:
                raise RuntimeError("nenhuma compra por produto no mês, com dias úteis já fechados")
            itens = mt.itens_por_produto(r["base"], compras, regras)
        else:
            itens = fontes.itens_por_cliente(c, cal.anomes, gerencias)
        cart = mt.carteira(r["base"], itens)
    else:
        metas, hier, realizado = estado["metas"], estado["hier"], estado
        compras = estado["compras"]
        est = ler(pasta, "estrutura.json")
        cart = {x["rota"]: ler(pasta, f"rotas/{x['rota']}/clientes.json")["clientes"] for x in est["rotas"]}
    rota_de = {x["cliente"]: rt for rt, cs in cart.items() for x in cs}
    feitos = {x["cliente"] for cs in cart.values() for x in cs if x["completo"]}
    agora_completos = r["comp"] if not por_produto else mt.completos_por_produto(
        {x["cliente"]: x["lista"] for cs in cart.values() for x in cs}, mt.somar_compras(compras, r["comp"]), regras)
    real = mt.valores(realizado, Counter(rota_de[x] for x in feitos))
    on, fecham = mt.online(realizado, r["dia"], feitos, agora_completos, rota_de)
    ind = mt.indicadores(cal.mes, metas, hier, real, on, est)
    erros, avisos = mt.validar(est, cart if completo else {}, ind, status.get("rotas"))
    if erros:
        raise RuntimeError("; ".join(erros))

    if completo:
        for nome, dado in {"calendario.json": mt.calendario(cal), "estrutura.json": est, "itens.json": mt.lista_itens(itens, M.OBJ_META if por_produto else M.OBJ_IMPERDOAVEIS),
                           "imperdoaveis/resumo.json": {"mes": cal.mes, **mt.resumo_imperdoaveis(cart, est)}}.items():
            gravar(pasta, nome, dado)
        for rt, cs in cart.items():
            gravar(pasta, f"rotas/{rt}/clientes.json", {"rota": rt, "mes": cal.mes, "clientes": cs})
        gravar(pasta, "historico/index.json", {"meses": historico(c, pasta, cal, est, r["base"])})
        guardar_estado(arq_estado, agora.isoformat(), metas, hier, realizado, compras)
    gravar(pasta, "indicadores.json", ind)
    gravar(pasta, "online.json", {"mes": cal.mes, "completaramHoje": fecham})
    gravar(pasta, "status.json", {
        "versao": 1, "geradoEm": agora.isoformat(), "completoDe": cal.hoje.isoformat(),
        "completoEm": agora.isoformat() if completo else status.get("completoEm"),
        "mes": cal.mes, "rotas": len(est["rotas"]), "avisos": avisos})
    for a in avisos:
        log.warning("Aviso: %s", a)
    log.info("%s: %d rotas, %d clientes em %s", "completo" if completo else "online", len(est["rotas"]), len(rota_de), pasta)
    return completo


def main() -> int:
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--completo", action="store_const", const="completo", dest="modo")
    g.add_argument("--online", action="store_const", const="online", dest="modo")
    ap.add_argument("--saida", type=Path)
    a = ap.parse_args()
    for f in (sys.stdout, sys.stderr):
        f.reconfigure(errors="replace")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s | %(message)s", datefmt="%H:%M:%S", stream=sys.stdout)
    logging.getLogger("urllib3").setLevel(logging.WARNING)
    cfg = carregar_config()
    try:
        completo = executar(Consulta(cfg), a.saida or cfg.pasta_dados, a.modo or "auto")
    except RuntimeError as x:
        log.error("Nada foi publicado: %s", x)
        return 1
    if os.getenv("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"completo={'true' if completo else 'false'}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
