"""Gera os JSONs da API do Premia BAND.

    python scripts/gerar.py             completo se ainda não rodou hoje; senão, só o online
    python scripts/gerar.py --completo  realizado, carteira, itens, histórico e online
    python scripts/gerar.py --online    só o online (indicadores.json e online.json)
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


def historico(c: Consulta, pasta: Path, cal, est: dict) -> list[str]:
    """Meses fechados desde HISTORICO_DESDE. O mês anterior é refeito no começo do mês seguinte."""
    meses, m, rotas = [], cal_mod.mes_anterior(cal.mes), {x["rota"] for x in est["rotas"]}
    while m >= M.HISTORICO_DESDE:
        nome, recente = f"historico/{m}.json", m == cal_mod.mes_anterior(cal.mes)
        if ler(pasta, nome) is None or (recente and cal.hoje.day <= M.HISTORICO_REVISA_ATE_DIA):
            am = m.replace("-", "")
            r = fontes.paralelo({"m": lambda: fontes.metas(c, am), "p": lambda: fontes.mes_fechado(c, am),
                                 "i": lambda: fontes.clientes_completos(c, am)}, 2)
            real = mt.valores(r["p"], Counter(rt for rt, _ in r["i"].values() if rt in rotas))
            gravar(pasta, nome, mt.indicadores(m, r["m"][0], r["m"][1], real, None, est))
        meses.append(m)
        m = cal_mod.mes_anterior(m)
    return meses


def executar(c: Consulta, pasta: Path, modo: str, agora=None) -> bool:
    """True se gravou; levanta RuntimeError se a validação reprovar (o que está publicado continua)."""
    agora = agora or cal_mod.agora()
    cal = cal_mod.montar(agora.date(), fontes.calendario(c))
    status = ler(pasta, "status.json") or {}
    completo = modo == "completo" or (modo == "auto" and status.get("completoDe") != cal.hoje.isoformat())
    if modo == "online" and status.get("completoDe") != cal.hoje.isoformat():
        raise RuntimeError("o online depende do completo de hoje: rode com --completo antes")

    tarefas = {"metas": lambda: fontes.metas(c, cal.anomes), "real": lambda: fontes.realizado(c, cal),
               "dia": lambda: fontes.movimento_do_dia(c, cal), "comp": lambda: fontes.clientes_completos(c, cal.anomes)}
    if completo:
        tarefas["base"] = lambda: fontes.base_clientes(c)
    r = fontes.paralelo(tarefas, 2)

    if completo:
        est = mt.estrutura(r["base"])
        itens = fontes.itens_por_cliente(c, cal.anomes, [g["gerencia"] for g in est["gerencias"]])
        cart = mt.carteira(r["base"], itens)
    else:
        est = ler(pasta, "estrutura.json")
        cart = {x["rota"]: ler(pasta, f"rotas/{x['rota']}/clientes.json")["clientes"] for x in est["rotas"]}
    rota_de = {x["cliente"]: rt for rt, cs in cart.items() for x in cs}
    feitos = {x["cliente"] for cs in cart.values() for x in cs if x["completo"]}
    real = mt.valores(r["real"], Counter(rota_de[x] for x in feitos))
    on, fecham = mt.online(r["real"], r["dia"], feitos, r["comp"], rota_de)
    metas, hier = r["metas"]
    ind = mt.indicadores(cal.mes, metas, hier, real, on, est)
    erros, avisos = mt.validar(est, cart if completo else {}, ind, status.get("rotas"))
    if erros:
        raise RuntimeError("; ".join(erros))

    if completo:
        for nome, dado in {"calendario.json": mt.calendario(cal), "estrutura.json": est, "itens.json": mt.lista_itens(itens),
                           "imperdoaveis/resumo.json": {"mes": cal.mes, **mt.resumo_imperdoaveis(cart, est)}}.items():
            gravar(pasta, nome, dado)
        for rt, cs in cart.items():
            gravar(pasta, f"rotas/{rt}/clientes.json", {"rota": rt, "mes": cal.mes, "clientes": cs})
        gravar(pasta, "historico/index.json", {"meses": historico(c, pasta, cal, est)})
    gravar(pasta, "indicadores.json", ind)
    gravar(pasta, "online.json", {"mes": cal.mes, "completaramHoje": fecham})
    gravar(pasta, "status.json", {
        "versao": 1, "geradoEm": agora.isoformat(), "completoDe": cal.hoje.isoformat(),
        "completoEm": agora.isoformat() if completo else status.get("completoEm"),
        "mes": cal.mes, "rotas": len(est["rotas"]), "avisos": avisos})
    for a in avisos:
        log.warning("Aviso: %s", a)
    log.info("%s: %d rotas, %d clientes em %s", "completo" if completo else "online", len(est["rotas"]), len(rota_de), pasta)
    return True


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
        ok = executar(Consulta(cfg), a.saida or cfg.pasta_dados, a.modo or "auto")
    except RuntimeError as x:
        log.error("Nada foi publicado: %s", x)
        return 1
    if os.getenv("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"mudou={'true' if ok else 'false'}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
