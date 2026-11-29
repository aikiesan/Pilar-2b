# Perfil municipal, PR 4 (página parte 2): design

Data: 29/11/2026. Status: aprovado pelo Lucas em 29/11/2026, com as correções da revisão (divisor do GWh, unidade da pergunta 4).
Base: `docs/superpowers/specs/2026-11-28-perfil-municipal-seo-design.md` (o "spec"), seções 3 (itens 6–10), 4 (JSON-LD, title/description) e 5 (inglês). Mock: `docs/superpowers/specs/2026-11-28-perfil-municipal-seo/itabera-mock-v8.html`, do bloco `id="energia"` até o fim, mais as "Notas do mock" (title, description, JSON-LD).
Este documento só registra o que o PR 4 decide além do spec. O que o spec já diz vale como está.

**Ponto de partida:** o PR 4 começa num worktree novo (`feat/profile-page-part2`) a partir do `main` **depois** do merge do #64, sem empilhar sobre o branch do PR 3. Ordem: #64 → PR 4 → PR de polimento (minors do PR 3) → PR 5.

## Intenção e porquê

Mesma do spec: subir o CTR das páginas `/municipalities/*` (hoje ~0,15%) levando quem buscou "onde fica X" até o que só a CP2b tem, o potencial de biogás, em texto que o Google e o Gemini possam citar. O PR 3 (#64) entregou a metade "lugar" (topo, mapa, quem vive, a terra, o que produz). O PR 4 refaz a metade "energia" no formato do mock e acrescenta o que mais pesa na busca: perguntas em texto, `Dataset` em JSON-LD e o novo title/description.

## Objetivos

1. Seções 6–10 do spec na ordem e no conteúdo do mock: Energia, Vizinhos (com compartilhar e como citar), Perguntas, Explorar, Notas + linha de fontes.
2. Title e description novos, montados de dados, nas duas línguas.
3. `Dataset` no JSON-LD, ao lado do `BreadcrumbList` e do `Place` que já existem.
4. Botão "Simular uma usina em <Nome>" abrindo a calculadora com o município e a atividade principal já escolhidos.
5. pt-BR e en completos; teste de paridade de chaves passa.

## Não objetivos

- Página de ranking e de região, sitemap, imagem de compartilhamento: PR 5. O card "Ranking de <UF>" do Explorar **fica fora do PR 4** e entra no PR 5 junto com a página (sem link para página que não existe).
- Os minors adiados do PR 3 (lista no `CONTINUAR_PERFIL.md`): PR de polimento separado, para o PR 4 não crescer. *(Decisão do Claude.)*
- Mudar método, fatores ou motor da calculadora.

## Anti-objetivos

- Número inventado: a calculadora pré-preenchida **não** recebe quantidade. Nenhum valor na página que não venha da API.
- Vizinho fora do escopo (outra UF sem página) aparecendo na barra de metano com vazio, zero ou "N/A".
- Pergunta com resposta vazia ou com "—".
- Quebrar a página quando `/profile` não responde: as seções de energia vêm de `/metrics`/`/context`/`/cp2b` e continuam saindo; só as frases que dependem de `/profile` caem.

## Abordagens consideradas (botão da calculadora)

O resto do PR segue o spec (abordagem B, tudo pelo banco, já escolhida em 28/11). A única escolha nova foi a do botão:

- **A. Município + atividade principal na URL (escolhida).** `/calculator?m=<ibge>&a=<atividade>`. A calculadora lê na abertura, escolhe o município no passo 1 e a atividade no passo 2; a pessoa digita a quantidade. Pequeno, não inventa número, e parâmetro inválido ou ausente cai na calculadora vazia de hoje.
- B. A + quantidade sugerida ("usina típica"). Descartada: é um número que o método CP2b não produz.
- C. Calculadora por município (`/calculator/<slug>`). Descartada: rota nova, sobrepõe o PR 5.

Lucas escolheu A em 29/11/2026.

## Design

### Energia (seção 6 do spec)

- **Abertura com gancho**, como no mock: eyebrow + h2 + parágrafo montados pelo **setor principal** do município (maior N4 por setor: agrícola, pecuária, urbano). Três moldes por língua, um por setor; o agrícola nomeia os 1–2 resíduos principais ("A palha da soja e do milho pode virar gás"), os outros usam os resíduos do setor. *(Decisão do Claude: o mock só mostra o caso agrícola.)*
- **Número grande:** N4 em Nm³/ano, com "contando só o que chega a uma usina viável".
- **No estado:** "164º de 645". **Em eletricidade:** `N4 × 35,8 MJ/Nm³ × 0,35 ÷ 3.600.000` em GWh/ano (1 GWh = 3,6 × 10⁶ MJ; Itaberá: 10,6 mi Nm³ → ≈ 36,9 GWh, como no mock), com os fatores do `calculatorEngine.ts`, lidos do objeto `ASSUMPTIONS` que ele já exporta (`ch4LhvMjPerM3`, `elecEfficiency`): o motor da calculadora não muda. Nota com os fatores, como no mock. *(Decisão do Claude.)*
- **Mistura:** barra empilhada "De onde viria o metano" por resíduo (% do N4), com a frase dos resíduos que o CP2b ainda não conta, quando a lavoura aparece no PAM e não no CP2b (ex.: trigo, laranja no mock). *(Construtor confere se o dado para essa frase já existe; se não, a frase sai do PR.)*
- **Botões:** "Simular uma usina em <Nome>" (ver Calculadora) e "Como calculamos" (página do método, respeitando `METHOD_PAGES_ENABLED`).
- Depois, o que já existe na página, reorganizado como no mock: os 4 tiles, "De onde vem o metano" (setor → resíduo), níveis do método, clima (dobrado) e os 3 passos da transição. Os 3 passos também têm molde por setor principal. *(Decisão do Claude.)*
- `available.energy = false` (ou `n4 === null`): bloco curto "Potencial de biogás em cálculo para <UF>", sem números, com link para o método. Nada do resto da seção sai.

### Vizinhos (seção 7)

- h2 montado: "<Nome> é o Nº entre os N da vizinhança" (posição do município entre ele e os vizinhos com N4). Se não houver vizinho com N4, h2 genérico sem posição.
- Barras ordenadas por N4, link para o perfil de cada vizinho, o próprio município destacado sem link.
- **Vizinho fora do escopo público** (`isPublicMapMunicipality` falso) não entra nas barras. Vizinho de outra UF **dentro** do escopo (SP↔MG) entra, com a sigla. Isso muda o comportamento atual, que mostra "sem dado" para eles.
- Ao lado: compartilhar e como citar, como hoje.

### Perguntas (seção 8)

As 6 do mock, nesta ordem, em texto visível no HTML do servidor (sem `FAQPage`, como o spec manda):

1. Onde fica <Nome>? (mesma frase do parágrafo do topo, com a região intermediária)
2. Quantos habitantes tem <Nome>? (população 2022 + % rural, se houver)
3. Com quais cidades <Nome> faz divisa? (todos os vizinhos, inclusive fora do escopo, com UF quando diferente)
4. Qual a principal atividade de <Nome>? (as lavouras do PAM servidas pelo `/profile`, **por tonelada**, como o endpoint já ordena; a frase diz "em toneladas colhidas", não "área". Sem lavoura, o maior rebanho do PPM, e aí a unidade é "cabeças"; são dois moldes, um por origem, nunca "toneladas" para rebanho.) *(Decisão do Claude: o `/profile` não serve área por lavoura, e trazer isso aumentaria o PR para a API.)*
5. Qual é o tamanho de <Nome>? (área + densidade)
6. <Nome> pode produzir biogás? (N4 + resíduos principais; sem N4, a pergunta sai)

Cada pergunta só aparece se todos os seus números existem. O "perto de qual cidade", que é uma busca comum, fica respondido dentro da 1 (distância à sede e à capital). *(Decisão do Claude: o mock é o aprovado; o spec listava outra combinação.)*

### Explorar (seção 9)

Cards do mock: Mapa interativo, um card por resíduo principal (até 2) com link para o catálogo, Comparar, Calculadora. Sem o card de Ranking (PR 5). Os links do catálogo de resíduos que existem hoje em "Continuar" passam para cá; o "Continuar" atual some.

### Notas e fontes (seção 10)

Notas como hoje. Linha de fontes "Dados: Método CP2b, CP2b v<versão> (<data>) · IBGE · MapBiomas", com a versão do método servida pela API.

### Title e description

- **Title:** "<Nome> (<UF>): onde fica, população e potencial de biogás · PILAR-2b" / "<Nome> (<UF>): where it is, population and biogas potential · PILAR-2b".
- **Description**, como no mock: "<Nome> fica no <posição na UF> de <UF>, a N km de <sede>. <pop> habitantes (Censo 2022), <lavouras principais>, e potencial de <N4> de m³ de metano por ano." Cada oração cai se o número dela faltar. Sem `/profile`, a description atual (que já existe) continua. Limite: ~160 caracteres; se passar, cai primeiro a oração das lavouras.
- `generateMetadata` passa a ler `loadProfileData` (já em cache de 1 h, mesma chamada da página).

### JSON-LD `Dataset`

Novo nó no `@graph`, com `@id` `<url>#dataset`:
- `name`: "Potencial de biogás de <Nome> (<UF>)"; `description`: a frase da pergunta 6.
- `creator`: `Organization` CP2b / NIPE-Unicamp; `license`: `https://creativecommons.org/licenses/by/4.0/` (CC BY 4.0, a do depósito no REDU; confirmada pelo Lucas em 29/11/2026, fixa no código como o DOI); `isBasedOn`: IBGE (Censo 2022, PAM, PPM) e MapBiomas Col. 11.
- `distribution`: `DataDownload` apontando para doi:10.25824/REDU/F36WP9.
- `spatialCoverage`: referência ao `#place` que já existe. `temporalCoverage`: só se a API servir o ano dos dados; senão o campo fica fora.
- `version`: versão do método servida. Só valores servidos; nada fixo além de nomes, do DOI e da licença.
- Sai inteiro quando `n4 === null`.

### Calculadora

- `BiogasCalculator` lê `m` (código IBGE) e `a` (atividade) da URL na abertura.
- `m` válido: escolhe o município no passo 1 (`municipality_id` e `municipality_name` vindos da lista), mesmo que a pessoa ainda precise preencher nome, e-mail e consentimento.
- `a` válido (`ActivityType`): pré-seleciona a atividade no passo 2, com os meses padrão dela, quantidade em 0.
- **Qual atividade vai no `a`:** o resíduo de maior N4 do município **que tem atividade na calculadora**; se nenhum resíduo com N4 > 0 tiver (município só urbano), o link leva só `m`. *(Decisão do Claude.)*
- Mapa resíduo do perfil → atividade: `sugarcane→sugarcane`, `soybean→soy`, `corn→corn`, `coffee→coffee`, `citrus→citrus`, `cattle→cattle`, `swine→swine`, `poultry→poultry`. `rsu`, `rpo`, `sewage` não têm atividade: o link leva só `m`.
- **Só SP** (decisão do Lucas, 29/11/2026): a calculadora usa tarifa e diesel de SP e escolhe o município pelo nome, e há nomes repetidos em SP e MG (ex.: Itapeva). Por isso o botão "Simular uma usina" e o pré-preenchimento só aparecem em perfis de SP. Em perfis de MG o botão não aparece; o card "Calculadora" do Explorar continua, com link para `/calculator` sem parâmetros e texto genérico. `m` de fora de SP é ignorado.
- **Correção junto:** a lista de municípios da calculadora pede `/municipalities/names?limit=1000`, que devolve os 1.000 primeiros em ordem alfabética **do Brasil inteiro** (5.571). Boa parte de SP não aparece hoje para escolher, e o pré-preenchimento falharia para esses municípios. A lista passa a pedir o total e a manter só os de SP (código IBGE começando com `35`), como o nome `fetchSpMunicipalities` já promete. O endpoint hoje só aceita `limit` (conferido em 29/11); um filtro `?uf=` no servidor, para não baixar os 5.571 nomes, fica como melhoria futura, fora do PR 4.
- Parâmetro inválido ou município fora da lista: ignorado em silêncio, calculadora como hoje.

### Inglês

Tudo acima em `messages/pt-BR.json` e `messages/en.json`, moldes com campos, números no formato de cada língua. O teste de paridade cobre as chaves novas.

## Testes esperados

- Unitários para cada molde montado (gancho por setor, h2 dos vizinhos, as 6 perguntas, description com cortes, GWh), incluindo os casos de dado faltando.
- Unitário para o filtro de vizinhos fora do escopo.
- Calculadora: abrir com `?m=&a=` válidos, inválidos, sem parâmetros e com `m` de MG (ignorado); a lista contém municípios de SP do fim do alfabeto (ex.: Votuporanga) e nenhum de outra UF.
- JSON-LD: `Dataset` presente com N4, ausente sem N4, JSON válido.
- Visual no Docker (porta 3006) em 390 px e desktop: Itaberá (SP, agrícola), um município urbano grande (ex.: Campinas), um de MG, um de divisa SP/PR, um sem N4 se houver.

## Deixado ao construtor

- Componentização (novos componentes em `components/municipality/profile/` como no PR 3) e a divisão em commits.
- A redação final dos moldes, mantendo o tom do mock (frases curtas, cada uma com um número real).
- Se a frase "ainda não entram na conta" tem dado disponível hoje; se não tiver, sai.
