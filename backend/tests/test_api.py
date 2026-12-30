"""Testes sem rede, com dados fictícios. Rodar em backend/: python -m unittest discover -s tests -t ."""
import json
import sys
import tempfile
import unittest
from datetime import date, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import gerar  # noqa: E402
from gerador import calendario as cal, fontes, mapeamento as M, montagem as mt  # noqa: E402

AGORA = datetime(2027, 3, 15, 9, 0, tzinfo=cal.BRASILIA)


def cli(cod, rota="111", seg="Boteco", canal="Mista", dia="Seg - Qui", sv="Sv. G1.1", sub="Bar"):
    return {"CD_CLIENTE": cod, "NM_NOME_FANTASIA": f"Bar {cod}", "DS_SEGMENTO": seg, "DIA_VIS": dia, "CD_ROTA_ATUAL": rota,
            "DS_SUPERVISOR_ATUAL": sv, "DS_GC_AGRUPADA_ATUAL": "Gc. G1", "DS_SEGMENTACAO_ATUAL": canal, "DS_SUBCANAL": sub, "QUANTIDADE": 1}


def item(cod, nome, ok, fonte="HISTORICO"):
    return {M.IMP_CLIENTE: cod, "DS_SEGMENTO": "Boteco", "AGRUPADOR": nome, "NR_STATUS_AGRUPADOR": int(ok),
            "CONDICAO_PENDENTE": None if ok else "LT 350ML", "DS_FONTE": fonte if ok else None}


BASE = [cli("1"), cli("2"), cli("3"), cli("4", seg="Adegas", dia=""), cli("9", rota="131", canal="Segmentada Mod", sv="Sv. G1.3")]
ITENS = [item("1", "A", 1), item("1", "B", 1), item("2", "A", 1), item("2", "B", 1, "ONLINE"), item("3", "A", 0), item("3", "B", 0)]

# item A: 1 produto; item B: 2 produtos diferentes (11 e 12 são o mesmo produto com dois códigos)
LISTA = """lista;item;minimo;codigo;produto_unico
Boteco;A;1;10;COLA
Boteco;B;2;11;NECTAR UVA
Boteco;B;2;12;NECTAR UVA
Boteco;B;2;13;NECTAR CAJU
AS 1-2;A;1;10;COLA
AS 3-4;C;1;13;NECTAR CAJU
"""
COMPRAS = {"1": ["10", "11", "13"], "2": ["10", "11", "12"], "3": ["99"]}
COMPRAS_DIA = {"2": ["13"]}


class ComLista(unittest.TestCase):
    """Troca a lista de itens real pela fictícia."""
    def usar_lista(self, texto=LISTA):
        pasta = tempfile.TemporaryDirectory()
        self.addCleanup(pasta.cleanup)
        self.addCleanup(setattr, fontes, "ITENS", fontes.ITENS)
        fontes.ITENS = Path(pasta.name) / "itens.csv"
        fontes.ITENS.write_text(texto, encoding="utf-8")


class Falsa:
    """Consulta de mentira: responde pelo objeto e pelas colunas pedidas."""
    itens = ITENS
    compras = COMPRAS

    def __init__(self):
        self.pedidos = []

    def linhas(self, obj, sel, filtro=None, **_):
        self.pedidos.append((obj, filtro or ""))
        if obj == M.OBJ_CALENDARIO:
            return []
        if obj == M.OBJ_BASE:
            return BASE
        if obj == M.OBJ_IMPERDOAVEIS:
            if "AGRUPADOR" in sel:
                return self.itens
            hist = [{M.IMP_CLIENTE: "1", "CD_ROTA_ATUAL": "111", "DS_FONTE_CLIENTE": "HISTORICO"}]
            return hist + [{M.IMP_CLIENTE: "2", "CD_ROTA_ATUAL": "111", "DS_FONTE_CLIENTE": "ONLINE"}]
        dia = f"{M.DATA} gt" in filtro
        if M.PRODUTO in sel:
            return [{M.CLIENTE: c, M.PRODUTO: p, M.COB: 0 if dia else 1, M.COB_ON_GERAL: 1}
                    for c, ps in (COMPRAS_DIA if dia else self.compras).items() for p in ps]
        r = {M.ROTA: "111"}
        if M.SUPERVISAO in sel:
            return [{**r, M.SUPERVISAO: "Sv. G1.1", M.GERENCIA: "Gc. G1", M.META_B2B: 10},
                    {M.ROTA: "EVX", M.SUPERVISAO: "Sv. G1.1", M.GERENCIA: "Gc. G1", M.META_B2B: 5}]
        if M.META_IMP in sel:
            return [{**r, M.META_B2B: 10, M.META_B2B_FAT: 1000.5, M.META_IMP: 0}, {M.ROTA: "EVX", M.META_B2B: 5, M.META_B2B_FAT: 0, M.META_IMP: 0}]
        if M.META_COB in sel:
            return [{**r, M.AGRUPADOR: "Monster", M.META_COB: 4, M.META_VOL: 50}]
        if M.AGRUPADOR in sel:
            return [{**r, M.AGRUPADOR: "Monster", M.VOL: 2, M.VOL_ON: 3}]
        if M.FAT in sel:
            return [{**r, M.SEGMENTO: "Boteco", M.ORIGEM: "B2B", M.FAT: 100, M.FAT_ON: 7},
                    {**r, M.SEGMENTO: "Super", M.ORIGEM: "B2B", M.FAT: 999, M.FAT_ON: 999}]
        if M.SEGMENTO in sel:
            cods = ["1", "3"] if dia else ["1", "2"]
            return [{**r, M.SEGMENTO: "Boteco", M.CLIENTE: c, M.COB: 1, M.COB_ON_GERAL: 0} for c in cods]
        return [{**r, M.CLIENTE: "1", M.COB: 0 if dia else 1, M.COB_ON: 1}]


class TestCalendario(unittest.TestCase):
    def test_marco_2027_do_mockup(self):
        c = cal.montar(date(2027, 3, 15), [])
        self.assertEqual((c.total, c.fechados, c.restantes, c.posicao), (22, 10, 12, date(2027, 3, 12)))

    def test_usa_datasphere_quando_coerente(self):
        x = {"DATA": "2026-12-29", "NO_DIAS_UTEIS_MES": 22, "NO_DIA_UTIL_ATUAL_BAND": 19, "NO_DIAS_UTEIS_RESTANTES_ATUAL_BAND": 3}
        self.assertEqual(cal.montar(date(2026, 12, 29), [x]).fonte, "datasphere")
        self.assertEqual(cal.montar(date(2026, 12, 29), [{**x, "NO_DIA_UTIL_ATUAL_BAND": 2}]).fonte, "calculado")

    def test_virada(self):
        c = cal.montar(date(2027, 1, 4), [])
        self.assertEqual((c.anomes, c.fechados, c.posicao), ("202701", 0, date(2026, 12, 31)))
        self.assertEqual(cal.mes_anterior("2027-01"), "2026-12")


class TestCarteira(unittest.TestCase):
    def setUp(self):
        self.c = {x["cliente"]: x for x in mt.carteira(BASE, ITENS)["111"]}

    def test_pedido_de_hoje_nao_completa_o_realizado(self):
        self.assertTrue(self.c["1"]["completo"])
        self.assertFalse(self.c["2"]["completo"])
        self.assertEqual([f["item"] for f in self.c["2"]["faltam"]], ["B"])

    def test_cliente_sem_lista_e_dias(self):
        self.assertIsNone(self.c["4"]["completo"])
        self.assertEqual((self.c["4"]["diasVisita"], self.c["1"]["diasVisita"]), ([], ["Seg", "Qui"]))


class TestPorProduto(ComLista):
    def status(self, compras, base=BASE):
        self.usar_lista()
        return {x["cliente"]: x for cs in mt.carteira(base, mt.itens_por_produto(base, compras, fontes.regras())).values() for x in cs}

    def test_dois_codigos_do_mesmo_produto_valem_um(self):
        c = self.status({"1": {"10", "11", "13"}, "2": {"10", "11", "12"}})
        self.assertTrue(c["1"]["completo"])
        self.assertEqual(c["2"]["faltam"], [{"item": "B", "falta": "1 de 2"}])
        self.assertEqual([f["falta"] for f in c["3"]["faltam"]], [None, "0 de 2"])
        self.assertIsNone(c["4"]["completo"])       # Adegas não tem lista

    def test_as_separa_pelo_subcanal(self):
        base = [cli(n, seg="As 1-4", sub=s) for n, s in (("5", "Minimercado 1a2 Ckou"), ("6", "Minimercado 3a4 Ckou"), ("7", "Outro"))]
        c = self.status({"5": {"13"}, "6": {"13"}}, base)
        self.assertEqual([(c[n]["lista"], c[n]["completo"]) for n in "567"], [("AS 1-2", False), ("AS 3-4", True), (None, None)])

    def test_lista_com_erro_impede_a_carga(self):
        for linha in ("Boteco;A;2;14;X", "Boteco;A;1;10;COLA", "Boteco;D;2;15;X"):
            self.usar_lista(LISTA + linha + "\n")
            with self.assertRaises(RuntimeError):
                fontes.regras()

    def test_dezembro_continua_no_modelo_antigo(self):
        self.usar_lista()
        with tempfile.TemporaryDirectory() as t:
            c = Falsa()
            gerar.executar(c, Path(t) / "api", "completo", datetime(2026, 12, 15, 9, 0, tzinfo=cal.BRASILIA), Path(t) / "e.json")
            self.assertTrue(any(o == M.OBJ_IMPERDOAVEIS for o, _ in c.pedidos))
            self.assertFalse(any(M.MES_VENDA + " eq" in f and o == M.OBJ_META for o, f in c.pedidos))


class TestMetasManuais(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.arq = Path(self.tmp.name) / "m.csv"
        original = fontes.METAS_MANUAIS
        fontes.METAS_MANUAIS = self.arq
        self.addCleanup(setattr, fontes, "METAS_MANUAIS", original)

    def test_preenche_so_o_mes_pedido_e_zero_fica_sem_meta(self):
        self.arq.write_text("mes;rota;meta\n2027-01;111;29\n2027-01;411;0\n2027-02;111;30\n", encoding="utf-8")
        metas, _ = fontes.metas(Falsa(), "202701")
        self.assertEqual(metas["111"]["imperdoaveis"], 29)
        self.assertNotIn("imperdoaveis", metas["411"])
        self.assertNotIn("imperdoaveis", fontes.metas(Falsa(), "202703")[0]["111"])

    def test_datasphere_prevalece(self):
        self.arq.write_text("mes;rota;meta\n2027-01;111;29\n", encoding="utf-8")

        class ComMeta(Falsa):
            def linhas(self, obj, sel, filtro=None, **k):
                return [{**x, M.META_IMP: 7} if M.META_IMP in x else x for x in super().linhas(obj, sel, filtro, **k)]
        self.assertEqual(fontes.metas(ComMeta(), "202701")[0]["111"]["imperdoaveis"], 7)

    def test_rota_repetida_impede_a_carga(self):
        self.arq.write_text("mes;rota;meta\n2027-01;111;29\n2027-01;111;30\n", encoding="utf-8")
        with self.assertRaises(RuntimeError):
            fontes.metas(Falsa(), "202701")


class TestGeracao(ComLista):
    def setUp(self):
        self.usar_lista()
        self.tmp = tempfile.TemporaryDirectory()
        self.p = Path(self.tmp.name) / "api"
        self.estado = Path(self.tmp.name) / "estado" / "dia.json"
        self.addCleanup(self.tmp.cleanup)
        self.assertTrue(self.rodar(Falsa()))

    def rodar(self, c, modo="auto", agora=AGORA):
        return gerar.executar(c, self.p, modo, agora, self.estado)

    def ler(self, n):
        return json.loads((self.p / n).read_text(encoding="utf-8"))

    def test_indicadores(self):
        i = self.ler("indicadores.json")
        r = i["rotas"]["111"]
        self.assertEqual(r["pdvB2b"], {"meta": 10, "real": 2, "online": 1})            # cliente 1 já contava
        self.assertEqual(r["faturamentoB2b"], {"meta": 1000.5, "real": 100, "online": 107})  # Super fica fora
        self.assertEqual(r["volumeMonster"], {"meta": 50, "real": 2, "online": 5})      # nota do dia + pedido aberto
        self.assertEqual(r["coberturaMonster"], {"meta": 4, "real": 1, "online": 0})
        self.assertEqual(r["imperdoaveis"], {"meta": None, "real": 1, "online": 1})     # meta zero vira null
        self.assertEqual(i["supervisoes"]["Sv. G1.1"]["pdvB2b"]["meta"], 15)            # soma a rota fora da lista
        self.assertNotIn("EVX", i["rotas"])

    def test_arquivos_e_online(self):
        self.assertEqual(self.ler("online.json")["completaramHoje"], {"111": ["2"]})
        self.assertEqual(self.ler("imperdoaveis/resumo.json")["total"]["completos"], 1)
        self.assertEqual(self.ler("historico/index.json")["meses"], ["2027-02", "2027-01", "2026-12", "2026-11"])
        self.assertNotIn("online", self.ler("historico/2027-02.json")["rotas"]["111"]["pdvB2b"])
        antes = self.ler("indicadores.json")
        self.assertFalse(self.rodar(Falsa()))       # segunda rodada do dia: só online, mesmo resultado
        self.assertEqual(self.ler("indicadores.json"), antes)

    def test_segunda_rodada_consulta_so_o_movimento_do_dia(self):
        c = Falsa()
        self.rodar(c, agora=AGORA.replace(hour=10))
        self.assertEqual(len(c.pedidos), 5)
        for obj, filtro in c.pedidos:
            self.assertIn(f"{M.DATA} gt 2027-03-12", filtro, obj)
        self.assertEqual(self.ler("status.json")["completoEm"], AGORA.isoformat())

    def test_sem_estado_valido_volta_ao_completo(self):
        self.estado.write_text('{"completoEm":"outra carga"}', encoding="utf-8")
        with self.assertRaises(RuntimeError):
            self.rodar(Falsa(), "online")
        self.assertTrue(self.rodar(Falsa()))
        self.estado.unlink()
        self.assertTrue(self.rodar(Falsa()))
        self.assertTrue(self.rodar(Falsa(), agora=AGORA.replace(day=16)))      # dia novo

    def test_reprovado_nao_grava(self):
        f = Falsa()
        f.compras = {}
        antes = self.ler("status.json")
        with self.assertRaises(RuntimeError):
            self.rodar(f, "completo")
        self.assertEqual(self.ler("status.json"), antes)

    def test_online_exige_completo_do_dia(self):
        with self.assertRaises(RuntimeError):
            self.rodar(Falsa(), "online", AGORA.replace(day=16))


if __name__ == "__main__":
    unittest.main()
