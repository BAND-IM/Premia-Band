# API Premia BAND

Gera, a partir do SAP Datasphere, os dados do painel Premia BAND em arquivos JSON publicados no GitHub Pages.
Não há servidor: o GitHub Actions roda o Python e publica a pasta `site/`. **Os dados são públicos para quem tiver o
endereço**, inclusive nome e código dos clientes.

## Endereços

Base: `https://band-im.github.io/Premia-Band/api/v1/`

| Arquivo | Conteúdo | Atualização |
|---|---|---|
| `status.json` | hora da geração, mês e avisos | 15 min |
| `indicadores.json` | meta, real e online por rota, supervisão, gerência e total | 15 min (online); real até o dia útil anterior |
| `online.json` | clientes que completaram os Imperdoáveis hoje, por rota | 15 min |
| `calendario.json` | mês, dias úteis e data da posição | diária |
| `estrutura.json` | rotas, supervisões, gerências, canal e pilares de cada canal | diária |
| `rotas/{rota}/clientes.json` | carteira, dias de visita e itens que faltam | diária |
| `imperdoaveis/resumo.json` | completos, falta pouco, falta muito e itens que mais faltam | diária |
| `itens.json` | itens de cada lista | diária |
| `historico/index.json`, `historico/{AAAA-MM}.json` | meses fechados, desde 2026-11 | diária |

## Regras

- **Real:** até o último dia útil antes de hoje. **Online:** depois disso, somando nota faturada e pedido aberto
  (cancelado e reprovado ficam fora). Nas coberturas, conta só o cliente que ainda não estava no real.
- **`meta: null`:** não há meta lançada. Nunca significa zero.
- **B2B:** PDVs pela origem B2B; faturamento pelas origens B2B e KO Boss; sem Atacado Grossista e Super.
- **Supervisão e gerência:** somam todas as rotas da hierarquia da meta (menos a T29 na supervisão), como no Analytics.
- **Imperdoáveis:** até dezembro de 2026, status e lista de itens vêm do modelo `AM_IMPERDOAVEIS_ROTA_V3`. De janeiro de
  2027 em diante, a API calcula o status pelos produtos que o cliente comprou no mês (`AM_FAT_BND_ANALISE_META`,
  `CD_PRODUTO_Produto`) e pela lista de `backend/metas/itens.csv`. O item vale quando o cliente comprou o mínimo de produtos
  diferentes dele; dois códigos com o mesmo `produto_unico` valem um. O segmento vem da base de clientes, e o subcanal separa
  AS 1-2 de AS 3-4. Em `faltam`, o campo `falta` traz "1 de 2" quando o item pede mais de um produto. A meta vem de
  `META_IMPERDOAVEL`, pelo mês da meta. Se o Datasphere não trouxer nenhuma no mês, vale a de
  `backend/metas/imperdoaveis.csv` (`mes;rota;meta`).
- **`completo: null`:** cliente sem lista de itens (Adegas, Conveniência, Outros Canais, Atacado Grossista).
- **Fora da API:** pagamento, faixas e prêmios em R$.
- **Consultas:** a primeira carga do dia lê tudo. As seguintes leem só o movimento posterior à posição; metas e realizado vêm de `backend/estado/dia.json`, que no GitHub fica no cache do
  Actions. Meta lançada ou nota corrigida durante o dia entra na carga do dia seguinte, ou na hora com
  Actions > Atualizar dados > Run workflow > `completo`.
- Se a validação reprovar, nada é gravado e a última versão boa continua no ar.

Nomes de colunas e regras ficam em `backend/gerador/mapeamento.py`.

## Rodar no computador

```bash
cd backend
pip install -r requirements.txt
copy .env.example .env            # preencha as credenciais
python scripts/gerar.py           # completo na 1ª vez do dia; depois, só o online
python -m unittest discover -s tests -t .
```

## Painel

`site/painel/` é o painel de acompanhamento e o planificador, publicado em `/painel/`. Só lê os JSONs da API. Mista e
Segmentada são somadas no próprio painel, a partir das rotas, porque a supervisão e a gerência da API juntam os dois
canais e incluem rotas de outras segmentações. Por isso os totais podem ser menores que os da API.

## Metas manuais dos Imperdoáveis

Uma linha por mês e rota em `backend/metas/imperdoaveis.csv`, com `;` entre as colunas e o mês no formato `2027-01`. A
mudança aparece na próxima carga completa. O arquivo é público: não inclua dados de clientes.

## Lista de itens dos Imperdoáveis

Uma linha por código de produto aceito em `backend/metas/itens.csv`: `lista;item;minimo;codigo;produto_unico`. Sem o arquivo,
ou com código repetido no mesmo item, a carga para e a última versão boa continua no ar.

## Página de conferência

`site/index.html` mostra os dados da API em quatro abas: Indicadores, Imperdoáveis, Clientes por rota e Histórico e
situação. Só lê os JSONs de `site/api/v1/`. Para abrir no computador, rode na pasta do projeto e acesse
http://localhost:8000 (abrir o arquivo direto não funciona, o navegador bloqueia a leitura):

```bash
python -m http.server 8000 --bind 127.0.0.1 -d site
```

Ao publicar, a página vai junto com a API e fica na raiz do endereço, também pública.

## Publicar

1. Crie o repositório e envie esta pasta.
2. Settings > Secrets and variables > Actions. Secrets: `DATASPHERE_TENANT_URL`,
   `DATASPHERE_TOKEN_URL`, `DATASPHERE_CLIENT_ID`, `DATASPHERE_CLIENT_SECRET`.
3. Settings > Pages > Source: GitHub Actions.
4. Actions > Atualizar dados > Run workflow.
