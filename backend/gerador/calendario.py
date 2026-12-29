"""Dias úteis do mês e datas de corte. Fonte: calendário do Datasphere; sem ele, segunda a sexta menos feriados."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

BRASILIA = timezone(timedelta(hours=-3))
DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sab", "Dom"]


def agora() -> datetime:
    return datetime.now(BRASILIA).replace(microsecond=0)


def _pascoa(ano: int) -> date:
    a, b, c = ano % 19, ano // 100, ano % 100
    d, e = divmod(b, 4)
    g = (8 * b + 13) // 25
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    m = (32 + 2 * e + 2 * i - h - k) % 7
    n = (a + 11 * h + 22 * m) // 451
    mes, dia = divmod(h + m - 7 * n + 114, 31)
    return date(ano, mes, dia + 1)


def feriados(ano: int) -> set[date]:
    p = _pascoa(ano)
    fixos = [(1, 1), (4, 21), (5, 1), (9, 7), (10, 12), (11, 2), (11, 15), (11, 20), (12, 25)]
    return {date(ano, m, d) for m, d in fixos} | {p + timedelta(days=n) for n in (-48, -47, -2, 60)}


def util(d: date) -> bool:
    return d.weekday() < 5 and d not in feriados(d.year)


@dataclass(frozen=True)
class Calendario:
    hoje: date
    posicao: date        # último dia útil antes de hoje: até ele é realizado, depois dele é online
    total: int
    fechados: int
    restantes: int       # inclui hoje
    fonte: str

    @property
    def anomes(self) -> str:
        return f"{self.hoje:%Y%m}"

    @property
    def mes(self) -> str:
        return f"{self.hoje:%Y-%m}"


def montar(hoje: date, linhas: list[dict]) -> Calendario:
    posicao = hoje - timedelta(days=1)
    while not util(posicao):
        posicao -= timedelta(days=1)
    for x in linhas:
        if str(x.get("DATA"))[:10] != hoje.isoformat():
            continue
        t, f, r = (int(x.get(c) or 0) for c in ("NO_DIAS_UTEIS_MES", "NO_DIA_UTIL_ATUAL_BAND",
                                                "NO_DIAS_UTEIS_RESTANTES_ATUAL_BAND"))
        if t > 0 and f + r == t:
            return Calendario(hoje, posicao, t, f, r, "datasphere")
    d, uteis = date(hoje.year, hoje.month, 1), []
    while d.month == hoje.month:
        if util(d):
            uteis.append(d)
        d += timedelta(days=1)
    f = sum(1 for d in uteis if d < hoje)
    return Calendario(hoje, posicao, len(uteis), f, len(uteis) - f, "calculado")


def mes_anterior(mes: str) -> str:
    a, m = map(int, mes.split("-"))
    return f"{a - 1}-12" if m == 1 else f"{a}-{m - 1:02d}"
