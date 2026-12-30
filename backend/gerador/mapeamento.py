"""Nomes de objetos, colunas e regras do Premia BAND. É o único arquivo a ajustar se o Datasphere mudar."""

OBJ_META = "AM_FAT_BND_ANALISE_META"            # metas, realizado e pedidos do dia
OBJ_BASE = "AM_BND_BASE_CLIENTE"                # carteira de clientes
OBJ_CALENDARIO = "AM_BND_MTR_CALENDARIO_DATA_ATUAL"
OBJ_IMPERDOAVEIS = "AM_IMPERDOAVEIS_ROTA_V3"    # status de cada item por cliente (a lista de itens é a do modelo)
# código do cliente na V3. O ID_CLIENTE de lá é chave interna (muda a cada alteração de cadastro): não usar no cruzamento
IMP_CLIENTE = "CD_CLIENTE_ID_CLIENTE"
# A partir deste mês os Imperdoáveis são calculados pelas compras por produto (OBJ_META) e pela lista de
# backend/metas/itens.csv. Os meses anteriores continuam com a lista antiga, do modelo V3.
IMP_POR_PRODUTO_DESDE = "202701"

# --- AM_FAT_BND_ANALISE_META. Tudo pela chave da meta (mês, rota e agrupador), como no Analytics desde nov/26.
MES = "ANOMES_REF_Chave_Meta_SAP"
ROTA = "CD_ROTA_Chave_Meta_SAP"
SUPERVISAO = "DS_SUPERVISAO_Chave_Meta_SAP"
GERENCIA = "DS_GC_AGRUPADA__Chave_Meta_SAP"
AGRUPADOR = "AGRUPADOR_PRODU_Chave_Meta_SAP"
CLIENTE = "CD_CLIENTE"
PRODUTO = "CD_PRODUTO_Produto"
GERENCIA_CLIENTE = "DS_GC_AGRUPADA_ATUAL_Clien"
# mês da venda: a chave da meta (MES) deixa de fora o produto que não tem agrupador na meta SAP
MES_VENDA = "ANOMES_REF"
SEGMENTO = "DS_SEGMENTO_Clien"
ORIGEM = "ORIGEM_Pedido"
DATA = "DATA_MOVIMENTO"
META_COB, META_VOL = "META_COBERTURA_Chave_Meta_SAP", "META_VOLUME_Chave_Meta_SAP"
META_B2B, META_B2B_FAT, META_IMP = "META_B2B", "META_B2B_FAT", "META_IMPERDOAVEL"
COB, COB_ON, COB_ON_GERAL = "FX_COBERTURA_REALIZADO", "FX_COBERTURA_WF_ONLINE", "FX_COBERTURA_WF_ONLINE_GERAL"
VOL, VOL_ON = "FX_VOL_PADRAO_FAT", "FX_VOL_PADRAO_WF_ONLINE"
FAT, FAT_ON = "FX_VL_FATURAMENTO_REALIZADO", "FX_VL_FATURAMENTO_WF_ONLINE"
# pedido de hoje cancelado ou reprovado não conta
FILTRO_PEDIDO = "(FONTE ne 'WF Online' or SITUACAO_Pedido eq 'Inc. e Exp.')"

AGR_MONSTER, AGR_ARTD = "Monster", "Artd Ko"
# B2B: mesma regra do Fechamento de Incentivos (igual às medidas "Real B2" e "Real FB2" do Analytics)
B2B_ORIGENS_PDV = ["B2B"]
B2B_ORIGENS_FAT = ["B2B", "KO Boss"]
B2B_SEGMENTOS_FORA = {"Atacado Grossista", "Super"}

INDICADORES = {
    "pdvB2b": {"nome": "PDVs positivados B2B", "unidade": "clientes"},
    "faturamentoB2b": {"nome": "Faturamento B2B", "unidade": "reais"},
    "volumeArtdKo": {"nome": "Volume ARTD KO", "unidade": "volume padrão"},
    "volumeMonster": {"nome": "Volume Monster", "unidade": "volume padrão"},
    "coberturaMonster": {"nome": "Cobertura Monster", "unidade": "clientes"},
    "imperdoaveis": {"nome": "Imperdoáveis", "unidade": "clientes completos"},
}
PILARES = {
    "Mista": {"todos": ["pdvB2b", "faturamentoB2b", "imperdoaveis"]},
    "Segmentada": {"rota": ["volumeArtdKo", "coberturaMonster", "imperdoaveis"],
                   "supervisao": ["volumeArtdKo", "coberturaMonster", "imperdoaveis"],
                   "gerencia": ["volumeMonster", "coberturaMonster", "imperdoaveis"]},
}

# --- Estrutura: segmentação da rota na base -> canal do Premia (rota de outra segmentação fica fora da lista de rotas)
CANAIS = {"Mista": "Mista", "Segmentada Mod": "Segmentada", "Segmentada Mini": "Segmentada"}
# rotas que não somam na supervisão delas (regra do Fechamento de Incentivos)
ROTAS_FORA_DA_SUPERVISAO = {"T29"}
# segmento da base (e subcanal, quando o segmento junta duas listas) -> lista de itens. Sem lista: não entra na conta
LISTA_POR_SEGMENTO = {"Mercearia": "Mercearia", "Padarias": "Padaria", "Lanchonete": "Lanchonete", "Boteco": "Boteco",
                      "Restaurante": "Restaurante", "Cash & Carry": "C&C", "Super": "Super & Hyper", "Hiper": "Super & Hyper"}
LISTA_POR_SUBCANAL = {"Minimercado 1a2 Ckou": "AS 1-2", "Minimercado 3a4 Ckou": "AS 3-4"}
FILTRO_BASE = "FL_CORRENTE eq 'S' and STATUS_CLIENTE eq 'Ativo'"

QUASE = 3                      # "falta pouco": de 1 a 3 itens
HISTORICO_DESDE = "2026-11"    # antes disso o Analytics calculava o realizado por outra chave
HISTORICO_REVISA_ATE_DIA = 12  # o mês anterior é refeito até este dia (acertos de nota fiscal)
