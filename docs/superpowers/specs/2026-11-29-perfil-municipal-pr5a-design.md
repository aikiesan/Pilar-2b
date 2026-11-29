# Perfil municipal, PR 5a (diretório, sitemap, imagem de compartilhamento): design

Data: 29/11/2026. Status: abordagem aprovada pelo Lucas em 29/11/2026; revisão do construtor incorporada; documento aguardando aprovação.
Base: `docs/superpowers/specs/2026-11-28-perfil-municipal-seo-design.md` (o "spec"), seção 4 ("Sitemap", "Imagem de compartilhamento") e "Entrega em PRs", item 5.
Este documento só registra o que o PR 5a decide além do spec. O que o spec já diz vale como está.

**Ponto de partida:** worktree novo `feat/profile-directory` a partir do `main` **depois** do merge do #67 (PR 4). Ordem: #67 → PR 5a → PR 5b (páginas de região e ranking) → PR de polimento.

## Intenção e porquê

O item 5 do spec ("Rede") foi dividido em dois PRs (decisão do Lucas, 29/11/2026):

- **5a, infraestrutura:** o endpoint de diretório, as datas reais no sitemap e a imagem de compartilhamento com o mapa.
- **5b, páginas:** as páginas de região imediata e de ranking por estado, com os links vindos dos perfis.

O 5a vem primeiro para que o 5b só ligue componentes a dados que já existem. Ele também resolve sozinho duas coisas do spec:

- **Sitemap:** hoje todo perfil tem `lastModified` fixo `2026-10-14`. Com a data real, o Google volta a rastrear a página quando os dados mudam.
- **Link compartilhado:** hoje mostra só nome e número. Com o recorte do mapa, ele é reconhecível no WhatsApp e no LinkedIn.

## Objetivos

1. `GET /api/v1/municipalities/directory`: uma linha enxuta por município, com a data da última carga que afeta a página.
2. O sitemap usa essa data como `lastModified` de cada perfil, nas duas línguas.
3. A imagem de compartilhamento (`[slug]/share-image`) desenha o mapa do município e dos vizinhos ao lado do nome e do número.
4. A URL da imagem leva uma marca do que a imagem mostra (`?v=<marca>`), e a resposta é cacheada por um ano. Qualquer mudança no número ou na versão do método gera uma URL nova, que traz a imagem nova.

## Não objetivos

- Páginas de região e de ranking, links dos perfis para elas e a entrada delas no sitemap: PR 5b. O payload do diretório já traz o que elas vão precisar (região, população, N4).
- Mudar o `/names`. Ele continua minúsculo, para a busca e a calculadora.
- Mudar o método, o mapa do perfil ou o `profile_map.py`.

## Anti-objetivos

- Uma falha do diretório derrubar a resolução dos perfis, os redirecionamentos (`src/proxy.ts`) ou a busca.
- Data inventada: quando não houver data real para um município, o sitemap usa a data fixa de hoje (`2026-10-14`), nunca "agora".
- N4 diferente do que o perfil mostra. O diretório usa a mesma fonte e as mesmas regras do `/metrics`: `null` fora da cobertura, `0` servido continua `0`.
- Imagem de compartilhamento presa a um número antigo por causa do cache.

## Abordagens consideradas

- **A. Endpoint novo e enxuto, `/municipalities/directory` (escolhida).** É uma fonte só para o sitemap e para as páginas do 5b, e o `/names` fica intocado.
- **B. Campos extras opcionais no `/names`.** Evita um endpoint, mas o `/names` está atrás de toda busca e da calculadora. Misturar ali um modo pesado e dependente de dados arrisca deixar essas partes lentas ou quebrá-las.
- **C. Montar no frontend a partir dos endpoints por município.** São cerca de 1.500 chamadas por geração do sitemap. Descartada.
- **Imagem:** desenhar os caminhos SVG que o `/profile` já serve dentro do `ImageResponse` do Next (escolhida). A alternativa, gerar PNG no backend, traria uma biblioteca de imagem para o Python sem ganho.

## Design

### 1. Endpoint `GET /api/v1/municipalities/directory`

**Parâmetro:** `uf`, opcional, uma ou mais siglas separadas por vírgula (`?uf=SP,MG`). Sem ele, vêm todos os 5.571 municípios. Uma sigla inválida responde 422.

**Resposta:**

```json
{
  "data": [
    {
      "ibge_code": "3521705",
      "name": "Itaberá",
      "uf": "SP",
      "immediate_region_code": "350029",
      "immediate_region": "Itapeva",
      "population": 17983,
      "n4": 10600000.0,
      "rank": { "position": 164, "of": 645 },
      "last_updated": "2026-11-28"
    }
  ],
  "updated_through": "2026-11-28"
}
```

- **Campos fechados**, como pediu o Lucas: nada de resíduos, vizinhos ou geometria. São cerca de 1.500 linhas para SP+MG, na faixa de 150 KB.
- **Sem `slug`** *(decisão do Claude)*. Os slugs de município já são calculados no frontend (`municipalitySlug(name, uf)`), e o slug de região do 5b seguirá a mesma regra. O backend serve código e nome, o frontend monta o endereço. Assim, uma regra de URL não fica duplicada em duas línguas de programação.
- **`n4`:** mesma coluna e mesmas regras do `/metrics` (`ch4_cp2b_n4_m3_year` da view `municipality_cp2b_map`). `null` fora da cobertura.
- **`population`:** a mesma que o `/metrics` serve (Censo 2022).
- **`rank`:** a posição no estado pelo N4, calculada com a **mesma regra do `/context`** (`_RANK_SQL`: `rank() OVER (PARTITION BY uf ORDER BY n4 DESC)`; empatados dividem a posição, `null` fora). Deve sair do mesmo SQL ou de uma função compartilhada, para que a página de ranking do 5b e o "164º de 645" do perfil nunca discordem. `null` quando o `n4` é `null`. *(Decisão do Claude, levantada na revisão.)*
- **Ordem:** por `name`, como o `/names`. O ranking do 5b **mostra** a posição que o diretório serve (empatados com o mesmo número, por exemplo os 26 municípios de SP com N4 = 0) e **ordena** dentro de cada empate por população decrescente, depois nome. Esse é o desempate pedido pelo Lucas para a ordem ser estável entre builds.
- **`last_updated`:** quando os dados da página **mudaram** (não quando uma carga rodou de novo; o Google desconfia de `lastmod` que muda sem conteúdo novo). É a data (dia, em UTC) mais recente entre:
  - o maior `staging.ingest_runs.created_at` entre as fontes que alimentam o perfil, com `promoted_at` não nulo. Use `created_at`, não `promoted_at`: o ledger renova o `promoted_at` quando o mesmo snapshot (mesmo `frame_checksum`) é promovido de novo, e o `created_at` só muda quando chega um snapshot novo.
  - o maior `municipality_cp2b_potential.loaded_at` das linhas daquele município, quando houver. O loader do potencial apaga e reinsere tudo, então essa data muda a cada rodada, mesmo sem mudança nos números. Aceito: rodadas do potencial são raras e deliberadas.

  As fontes do perfil ficam numa constante do backend: `ibge_censo_idade`, `ibge_censo_situacao`, `ibge_censo_historico`, `mapbiomas_cobertura`, mais as fontes da série PAM/PPM que o `/profile` lê. As duas datas, na prática, são iguais para todos os municípios de cada grupo: uma data nacional, e uma data das páginas de SP quando o potencial foi carregado depois. Não é uma data por município. O campo fica por município para não mudar o contrato quando as cargas virarem por estado. `null` quando nenhuma das duas existir. *(Decisões do Claude, levantadas na revisão.)*
- **`updated_through`:** o maior `last_updated` da resposta. O 5b vai usá-lo como `lastModified` das páginas de região e de ranking.
- **Erros:** banco fora do ar → 500, como os outros endpoints. Tabela `staging.ingest_runs` ou `municipality_cp2b_potential` ausente (banco novo) → a data correspondente é ignorada, e a resposta sai com o que houver.

### 2. Frontend: quem lê o diretório

*(Decisão do Claude, ajustando o que foi dito na conversa: lá eu disse que o `municipalityDirectory` passaria a ler o endpoint novo.)*

O `municipalityDirectory` **continua** lendo o `/names`. Ele está atrás da resolução de todo perfil, dos redirecionamentos em `src/proxy.ts`, da página índice e da busca. Trocá-lo poria tudo isso na dependência de um endpoint novo e mais pesado. E, no deploy, um frontend novo contra um backend ainda antigo quebraria todos os perfis.

Em vez disso, um módulo novo, `src/lib/municipalityIndex.ts`:

- `municipalityIndex(): Promise<IndexEntry[] | null>`. Lê `/directory?uf=<UFs do mapScope>` com o mesmo padrão de cache do `municipalityDirectory`: 1 hora, nova tentativa em 1 minuto após falha, `null` quando não há dados.
- `IndexEntry`: `{ ibge, name, uf, slug, regionCode, regionName, population, n4, lastUpdated }`, com `slug` montado no frontend.
- Filtra pelo escopo público (`isPublicMapMunicipality`), como o diretório atual.

**O sitemap:** os perfis continuam vindo do `municipalityDirectory`, e o `lastModified` de cada um vem do `municipalityIndex` (casado por código IBGE). Sem índice, ou sem data para aquele município, vale a data fixa `2026-10-14`. O sitemap nunca perde uma URL por causa do endpoint novo.

### 3. Imagem de compartilhamento

Layout 1200×630: à esquerda, o que existe hoje (PILAR-2b, nome, estado, número N4 ou "sem dado CP2b"); à direita, o mapa.

- **Mapa:** o `place.map` do `/profile` (viewBox 760×560, já projetado e simplificado). Desenha:
  - o município em destaque (cor `terra-600`);
  - os vizinhos em cinza claro;
  - a linha da divisa estadual, quando houver.

  Sem rótulos, ponto da sede ou escala, que são ilegíveis no tamanho de miniatura. *(Decisão do Claude.)*
- **Fonte dos dados:** o route handler já carrega o perfil (`loadMunicipalityProfile`). Ele passa a carregar também o `/profile` (`loadProfileData`, o mesmo do PR 3). Sem `/profile`, ou sem mapa, a imagem sai como hoje, só com o texto. Uma falha do mapa nunca derruba a imagem.
- **Peso:** os caminhos do mapa têm até ~60 KB por página (limite do spec), o que cabe no `ImageResponse`.

### 4. Cache da imagem

- **URL com marca do conteúdo:** a URL no `og:image` e no `twitter:image` (`generateMetadata` do perfil) passa a ser `…/share-image?v=<marca>`. A marca são 8 caracteres hexadecimais de um hash do que a imagem mostra: versão do método, N4 (ou "sem dado") e nome. A versão sozinha não basta: o loader do potencial pode mudar o N4 sem mudar a versão, que é uma constante no script (`METHOD_VERSION`). A função que calcula a marca fica num módulo só, usada pela metadata e pelo handler. *(Decisão do Claude, levantada na revisão.)*
- **Cabeçalho:** o handler lê o `v` e recalcula a marca do que vai desenhar.
  - Se elas batem, envia `Cache-Control: public, max-age=31536000, immutable`.
  - Se não batem (uma versão nova em trânsito, ou um `v` antigo ou inventado), desenha a imagem atual com `Cache-Control: public, max-age=300`. Assim, nenhum cache externo guarda por um ano uma imagem que não corresponde à URL.
- **Regra para o construtor:** o route handler hoje é ISR (`revalidate = 3600`), e o Next pode sobrescrever o `Cache-Control` de respostas ISR. O construtor confere, num build de produção, o cabeçalho que realmente sai (com `curl -I`, atrás do `next start`). Se o Next o sobrescrever, ajusta o handler para o cabeçalho de um ano sair de fato, sem deixar de cachear no servidor. Registra no ledger o que foi preciso.
- **O handler sempre desenha a imagem atual.** O `v` só decide o cabeçalho. Ler o `v` torna o handler dinâmico por URL. O construtor garante que o cache do servidor continue valendo (por exemplo, cacheando os dados do perfil, não a resposta) e registra a escolha no ledger.

### 5. Inglês

Nenhum texto novo visível, a não ser que o construtor precise de um rótulo na imagem. Nesse caso, a chave vai para os dois arquivos, e o `i18n:check` passa.

## Testes

- **Backend:**
  - forma da resposta;
  - filtro `uf` e 422 para sigla inválida;
  - `n4` `null` fora da cobertura e `0` servido como `0`;
  - `last_updated` como máximo das duas fontes;
  - tabelas ausentes ignoradas.

  Segue o padrão de `tests/unit/endpoints/test_municipality_profile.py`.
- **Frontend:**
  - `municipalityIndex`: forma, escopo, falha → `null`, cache;
  - sitemap: data real quando há, fixa quando não há, nenhuma URL perdida sem índice;
  - imagem: com mapa, sem `/profile`, fora da cobertura;
  - metadata: `og:image` com `?v=<marca>`;
  - handler: cabeçalho de um ano quando a marca bate, curto quando não bate;
  - backend: `rank` igual ao do `/context` para os mesmos dados, empates incluídos.
- **Docker:**
  - `curl` do endpoint com e sem `uf`;
  - sitemap com as datas que as tabelas dão (conferidas por SQL), sem exigir que SP e MG difiram;
  - a imagem de Itaberá aberta no navegador;
  - o `Cache-Control` conferido num build de produção.

## Deploy

- **Sem migração e sem carga nova:** o endpoint lê tabelas que já existem em produção.
- **Ordem:** backend antes do frontend. Por desenho, a ordem inversa também funciona: o sitemap cai na data fixa, e a imagem sai sem mapa se o `/profile` faltar.

## Deixado ao construtor

- O SQL exato do endpoint e onde ele mora (no arquivo de endpoints ou num serviço), seguindo o padrão do `/profile`.
- A lista exata das fontes PAM/PPM na constante, conferida no `staging.ingest_runs` local.
- Cores e espessuras do mapa na imagem, dentro dos tokens do app.
- Como garantir o `Cache-Control` de um ano se o Next interferir (seção 4).
