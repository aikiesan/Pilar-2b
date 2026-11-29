# Perfil municipal, PR 5b: páginas de região imediata e de ranking estadual

**Data:** 2026-11-29 · **Autor:** Lucas Nakamura (decisões) com Claude (redação) · **Status:** em revisão

**Spec pai:** `docs/superpowers/specs/2026-11-28-perfil-municipal-seo-design.md` (seção 4, "Páginas novas"; PR 5 da sequência).
**Antecessor:** PR 5a (#68, mergeado), `docs/superpowers/specs/2026-11-29-perfil-municipal-pr5a-design.md`. Ele entregou `GET /api/v1/municipalities/directory` e `municipalityIndex()` no frontend.

**Ponto de partida:** worktree `A:/Pilar-2b-profile-region`, branch `feat/profile-region-pages`, a partir do `main` em `544db51` (#68).

## 1. Intenção

O spec pai quer que o perfil leve quem busca "onde fica X" até o que só a CP2b tem. Os perfis já existem; falta a **rede**: páginas que agrupam os perfis e são ligadas a partir deles. Essas páginas dão ao Google e aos resumos de IA mais portas de entrada e um contexto citável ("os municípios da região de Itapeva", "o ranking de biogás de São Paulo").

Duas páginas novas:

- **`/municipalities/region/<slug>`**: o mapa da região imediata, os números da região e a lista dos seus municípios (população, metano N4, posição no estado), cada um com link para o perfil.
- **`/municipalities/ranking/<uf>`**: os municípios do estado ordenados pelo metano N4, com link para cada perfil.

Os perfis passam a ligar para as duas: o chip da região imediata leva à página da região, e a posição no estado ("164º de 645") leva ao ranking.

## 2. Objetivos, não-objetivos, anti-objetivos

**Objetivos**

- 53 páginas de região em SP e 70 em MG, mais o ranking de SP, nas duas línguas, no sitemap.
- Números **idênticos** aos dos perfis. Tudo vem do diretório do 5a: mesma fonte, mesma regra de rank.
- Links dos perfis para as páginas novas e delas de volta para os perfis.

**Não-objetivos**

- Ranking de MG. **Decisão do Lucas:** `/municipalities/ranking/mg` responde 404, não entra no sitemap e nenhum link aponta para ele, até MG ter N4.
- Ranking de regiões entre si, filtros, ordenação clicável, paginação.
- Imagem de compartilhamento própria para as páginas novas: elas usam a imagem padrão do site.
- Mapa interativo. O mapa da região é uma figura; os links ficam na lista.
- Página de região intermediária.
- Mudanças no índice `/municipalities`.

**Anti-objetivos (seria um fracasso mesmo funcionando)**

- Um número na página de região ou no ranking que discorde do perfil, por exemplo um "164º de 645" no perfil e um 163º no ranking.
- Mostrar `0` onde o dado não existe. Em MG o metano é "Sem dado CP2b", nunca 0, e não há total.
- Um link para o ranking de MG em qualquer lugar.
- Inventar ou congelar números: sem diretório, a página falha como os perfis falham (a ISR mantém a última versão boa); nunca renderiza uma lista vazia como se fosse real.

## 3. Restrições

- Next.js 16 App Router, next-intl, ISR como nos perfis (`revalidate = 3600`, `dynamicParams = true`, `generateStaticParams` vazio). O `basePath` de produção é `/pilar2b`.
- Caminhos iguais nas duas línguas, só o prefixo muda (`/pt-BR/...`, `/en/...`). Segmentos em inglês, como `/municipalities`. hreflang e canonical seguem o padrão dos perfis.
- Escopo público do mapa: SP e MG (`PUBLIC_MAP_UFS`).
- O backend serve código e nome, e o frontend monta os endereços (regra do 5a: a regra de slug existe num lugar só).
- Nomes de lugares e de regiões do IBGE não se traduzem. Números no formato de cada língua.
- i18n: chaves novas nas duas línguas, e o `npm run i18n:check` passa (paridade, sem texto fixo, sem chave sem uso).
- WCAG 2.1 AA nas páginas novas (tabela com cabeçalhos, mapa com título, contraste).
- Produção só recebe dados por loaders. Este PR não muda dados nem migrações.

## 4. Abordagens consideradas

- **A. Endpoint de mapa por código de região, listas pelo diretório (escolhida pelo Lucas).** Uma rota nova no backend, `GET /api/v1/municipalities/regions/{code}/map`, devolve só a geometria. O frontend resolve `itapeva-sp` → `350004` pelo diretório. A lista e os números da página de região e todo o ranking vêm do diretório. Uma fonte só de números, e o rank é o mesmo dos perfis por construção.
- **B. Um endpoint `/regions/{code}` com membros e mapa juntos.** Uma requisição por página, mas repete o que o diretório já serve, e a lista da região poderia divergir dos perfis. Descartada.
- **C. Mapa desenhado no frontend a partir dos mapas dos perfis.** Cada mapa de perfil é enquadrado num município, e a geometria completa é o payload de 12–15 MB. Inviável.

Por que código e não slug no backend: o slug é regra do frontend (5a); uma região renomeada não quebra a API; Python e TypeScript não precisam concordar sobre slug.

## 5. O que foi decidido

### 5.1 Backend: `GET /api/v1/municipalities/regions/{code}/map`

- `code`: código IBGE da região imediata, 6 dígitos (ex.: `350004`). Código inválido → 422; região inexistente ou fora do escopo público (UF fora de SP/MG) → 404.
- **Enquadramento (decisão do Lucas):** o bbox é o **envelope de todos os municípios da região** (`ST_Extent` dos membros). Todo membro precisa caber inteiro no viewport.
- **O que se reaproveita:**
  - de `profile_map.py`: `frame_from_bbox`, `Proj.fit` e `scale_bar`;
  - de `municipality_profile.py`: o `_FRAME_CTE` (projeção afim, recorte, filtro pelo bbox) e o `_STATES_SQL` (divisas).
- **O que não se reaproveita:**
  - O `_POLYGONS_SQL` e o `_load_map` são presos aos papéis do perfil: um `code`, uma lista `near` de vizinhos e três níveis de simplificação.
  - A região precisa da **sua própria consulta de polígonos** (membros × de fora) e da sua própria função de carga, enquadrada pelos membros.
- **Resposta** *(forma: decisão do Claude)*:

  ```json
  {
    "region": {"code": "350004", "name": "Itapeva", "uf": "SP"},
    "map": {
      "viewbox": "0 0 W H",
      "members": [{"ibge_code": "3521705", "name": "Itaberá", "d": "M…"}],
      "others":  [{"ibge_code": "…", "name": "…", "uf": "SP", "d": "M…"}],
      "states":  [{"uf": "PR", "d": "M…"}],
      "labels":  [{"text": "Itaberá", "x": 0, "y": 0, "kind": "member"}],
      "scale":   {"km": 20, "px": 0}
    }
  }
  ```

  - `members`: os municípios da região. `others`: os municípios de fora que aparecem no quadro, em cinza.
  - `states`: linhas de divisa quando o quadro cruza outra UF. É a mesma regra do perfil.
  - `labels`: nomes dos membros onde couberem, pelo algoritmo de rótulos do perfil (`place_labels`: sem sobreposição, fora das bordas). Os de fora não levam rótulo.
    - Isso pede um tipo novo de rótulo, `member`.
    - O `place_labels` reserva sempre o canto superior direito (rótulo da capital) e um bloco de 225×230 px no canto inferior esquerdo (o inset do estado). O mapa da região não tem nem inset nem capital, então essas reservas passam a ser **opcionais** (parâmetro). O perfil continua com elas; na região, os membros nesses cantos não perdem o rótulo.
  - `scale`: a barra de escala do perfil.
  - Os nomes dos campos seguem o `place.map` do perfil onde o significado é o mesmo.
- Cache como o `/profile`: `cached_json_response`, chave `region-map:<code>`, TTL de 6 h.
- Testes: unitários (forma da resposta, 422/404) e de banco (Itapeva tem todos os membros, nenhum membro sai do viewport, e uma região na divisa traz `states`).

### 5.2 Frontend: dados

- **Regiões a partir do índice** *(decisão do Claude)*. Uma função agrupa as entradas de `municipalityIndex()` por `regionCode` e devolve, para cada região:
  - `code`, `name`, `uf`, `slug`, `members`;
  - os totais: municípios, população e metano.
- **Slug da região:** a mesma regra dos perfis, `slugPart(nome)-uf`. Exemplo: `itapeva-sp`. Os nomes de região são únicos por UF, e até entre SP e MG, conferido no banco: 53 em SP, 70 em MG, nenhum conflito. O slug pode reusar `municipalitySlug(name, regionCode)`, porque os dois primeiros dígitos do código da região são os da UF.
- **Totais:**
  - **Metano:** a soma dos N4 servidos. Se nenhum membro tem N4, não há total e a página diz "Sem dado CP2b". Se só alguns têm, o total vem com a nota "N municípios sem dado".
  - **População:** a soma só quando todos os membros têm população; caso contrário, o número não aparece. No banco local a população é nula; em produção é preenchida.
  - **Municípios:** a contagem dos membros.
- **Ordem (decisão do Lucas):** posição pelo N4 (a que o diretório serve, com empatados dividindo o número), depois população decrescente, depois nome (`localeCompare` pt-BR). Quem não tem N4 vai para o fim, ordenado por população e nome. A mesma ordem vale para o ranking e para a lista da região.

### 5.3 Página de região, `/[locale]/municipalities/region/[slug]`

```
Início › Municípios › Região de Itapeva
Região imediata · São Paulo
Região de Itapeva (SP)
[ 17 municípios ]  [ 289.000 habitantes ]  [ 120 mi Nm³ CH₄/ano ]
┌───────────── mapa da região ─────────────┐
│ membros em verde, vizinhos em cinza,      │
│ divisas, nomes, barra de escala           │
└───────────────────────────────────────────┘
Município        População   Metano N4/ano   Posição em SP
Itapeva  →       94.000      22 mi Nm³       35º de 645 →
Itaberá  →       17.983      10,6 mi Nm³     164º de 645 →
…
```

- A ordem do conteúdo é: breadcrumbs, eyebrow, h1, os três números, o mapa e a tabela.
- Cada nome na tabela leva ao perfil. Em SP, a posição leva ao ranking; em MG, a coluna de posição não aparece.
- **MG (decisão do Lucas):** a página existe e entra no sitemap. O metano aparece como "Sem dado CP2b", e não há total de metano nem coluna de posição.
- **Mapa:** é um bônus. Se o endpoint do mapa falhar, a página aparece sem ele, como a imagem de compartilhamento do 5a. O mapa é desenhado por um componente irmão do `LocationMap` (`RegionMap`), com o mesmo estilo e um `<title>` acessível.
- **Slug desconhecido:** 404. **Diretório indisponível:** erro, e a ISR mantém a última versão boa, como nos perfis.
- **Metadados:**
  - title: "Região de Itapeva (SP): municípios, população e potencial de biogás | CP2b";
  - description gerada dos dados;
  - canonical e hreflang `pt-BR`, `en` e `x-default`;
  - JSON-LD `BreadcrumbList` e um `ItemList` com os perfis da região.

### 5.4 Página de ranking, `/[locale]/municipalities/ranking/[uf]`

- `uf` em minúsculas. Só `sp` existe; `mg`, outra UF ou maiúsculas → 404. A lista de UFs com ranking é uma constante (`RANKING_UFS = ['SP']`) que o PR que trouxer o N4 de MG muda.
- **645 linhas numa página só, sem paginação (decisão aprovada pelo Lucas).** As colunas são posição, município (link), região imediata (link para a página da região), metano N4 por ano e população.
- Empatados mostram o mesmo número. Por exemplo, os 26 municípios de SP com N4 = 0 dividem a posição.
- Quem não tem N4 aparece no fim, sem posição, sob o subtítulo "Sem dado CP2b". Assim todo perfil de SP recebe um link.
- **Metadados:**
  - title: "Ranking de potencial de biogás dos municípios de São Paulo | CP2b";
  - canonical e hreflang;
  - JSON-LD `BreadcrumbList` e `ItemList`.

### 5.5 Links a partir dos perfis

- **Chip da região imediata:** passa a ser um link para a página da região, em SP e em MG.
  - O código da região vem do índice (`municipalityIndex()`), a mesma fonte do slug da página. Assim o link e a página nunca discordam.
  - **Isso é uma leitura nova em cada perfil.** Hoje o perfil não chama o índice. A leitura é barata, porque o índice fica em memória por 1 h e é compartilhado entre páginas. Mas ela é um novo jeito de falhar: se o índice falhar, o chip continua como texto e a página não quebra. Teste: perfil com índice nulo renderiza normalmente.
- **Posição no estado:** o tile de rank e a linha de rank na seção de energia ligam para `/municipalities/ranking/sp`. Isso só acontece quando a UF está em `RANKING_UFS`. Em MG não há rank nem link.

### 5.6 Sitemap

- Ranking de SP: as duas línguas, `lastModified` = `updated_through` do índice (sem índice, a data fixa `2026-10-14`, como os perfis).
- Regiões: as duas línguas, `lastModified` = o maior `lastUpdated` dos membros. Sem índice, as regiões ficam fora do sitemap naquela hora (a lista de regiões vem do índice). Os perfis continuam vindo do `/names`, como no 5a.

### 5.7 i18n

- Namespaces novos (`region_page`, `ranking_page`) nas duas línguas.
- Os rótulos de quantidade usam o formato de cada língua.
- "Sem dado CP2b" reaproveita a chave que o perfil já usa.

### 5.8 Duas regras resolvidas na checagem do construtor *(decisões do Claude)*

- **Defasagem do rank depois de uma carga é aceita.**
  - O "164º de 645" do perfil vem do `/profile`, com cache de 6 h. O ranking vem do diretório: 1 h no backend, 1 h no `municipalityIndex()` e 1 h de ISR.
  - Por algumas horas depois de uma carga que muda o N4, os dois podem mostrar posições diferentes. O restart do backend no deploy limpa os dois caches.
  - O anti-objetivo trata de discordância **permanente** (regra ou fonte diferente). A regra e a fonte são as mesmas.
  - Fazer o perfil ler o rank do índice mudaria o caminho de dados do perfil, o que é mais do que este PR precisa.
- **"Sem dado CP2b" segue o dado, não a UF.**
  - A página de região e o perfil mostram metano, total e posição quando o diretório os serve. É a regra de sempre: ausente não é zero, e servido aparece.
  - O ranking é a única coisa presa à UF: a página e os links existem só para as UFs em `RANKING_UFS = ['SP']`.
  - Se um dia chegar N4 parcial de MG, a região mostra total com a nota "N municípios sem dado", e o ranking de MG continua fora até a constante mudar.

## 6. O que fica para o construtor

- A divisão dos arquivos: um módulo de regiões no frontend, um serviço `region_map.py` no backend, ou funções no `profile_map.py` existente.
- Como o algoritmo de rótulos do perfil se adapta a vários membros (prioridade por área).
- A tolerância de simplificação dos membros (a dos vizinhos do perfil é o ponto de partida).
- O texto exato das descriptions, dentro do padrão dos perfis.
- O estilo visual fino, dentro do sistema de design do perfil (cores terra/ochre, `Card`, `StatTile`).
