# Changelog - PILAR-2b

Todas mudanças notáveis serão documentadas aqui.
Formato baseado em [Keep a Changelog](https://keepachangelog.com/).

---

## [Unreleased]

---

## [4.0.0] - 2027-01-04

Closes the work merged into `main` from 23 November to 29 December 2026, in five stages, listed below
in order. The dates are those of the merges; no version was released between 3.1.0 and this one.

The number skips 3.2 to 3.9: the news page used 3.2.0 to 3.8.5 for updates made between September and
October 2026, before the public repository. From here the release, the citation and the news page
share one number. The API keeps its address, `/api/v1`. Full list: `git log v3.1.0..v4.0.0`.

### 23 November 2026: map tools and accounts
- Tools for approved accounts: land around a point (#40), compare two places (#42), four combined
  analyses (#43), gather around a point (#46), find similar (#47) and truck reach (#39, #49)
- Dots and circles by origin replace heat and bubbles (#44); motion and one loader (#45, #52, #53)
- Sign-up with e-mail confirmation and approval (#56); analyses opened by access level (#55)

### 28 November to 3 December 2026: municipality pages
- Rebuilt as a page about the place (#61, #63, #64, #65, #67), with a directory (#68), region pages
  and a São Paulo ranking (#69)
- Request values kept out of SQL text and logs (#66)
- Crawlers no longer push the national map out of the cache (#70); a shorter sitemap (#71)

### 8 to 11 December 2026: Biomass Monitor and the national map
- Biomass Monitor: national page of crop areas, production and residue, by satellite (MapBiomas) and
  as declared to IBGE (PAM), from a Biomass Brasil Pipeline release (#72, #73, #79, #81, #82). Needs
  `MONITOR_ENABLED` and `NEXT_PUBLIC_MONITOR_ENABLED`
- Full-viewport map (#74, #88), with Brasil as a place (#80, #87) and crops, herds, aquaculture and
  urban waste (#84, #85, #86)
- 404 for a municipality that does not exist (#76)

### 23 to 26 December 2026: one panel, one search
- One side panel with tabs, one search for any place, a control row on one line (#93, #94, #95)
- The first map answers are ready at startup (#92)
- Data licence stated as CC BY-NC 4.0 (#91); sign-in required for the truck reach list (#90)

### 27 to 29 December 2026: both sources, open standards and accessibility
- Both area sources and their ratio on the map (#96)
- Municipal areas as OGC API - Features, Part 1: Core (#97)
- Every Monitor answer carries the release version; years IBGE has no record of say so; zeros leave
  the rankings (#100, #101)
- Contrast, target size and keyboard faults found with WCAG 2.2 checks in the browser (#98)
- Page language set before React runs; readable map loading screen in the dark theme (#102)

### 4.0.0
- One version number everywhere, kept by a test (#99); the API's name drops "V3"

---

## [3.1.0] - 2026-11-21

First release from the clean public repository (2026-11-18). Grouped by type, from the
commits on `main`.

#### Features
- Map search highlights the searched municipality; map controls on a single row (#30)
- Municipal boundaries simplified along shared borders, smooth mouse-wheel zoom (#29)
- C23 sources and CP2b evidence; mandate and funding rendered at request time (#26)

#### Performance
- Municipality profile compares neighbours in subdivided pieces: Unaí/MG 30.5 s -> 1.4 s, no more timeouts (#28)

#### Fixes
- Restore the files missing from the initial import (#24)

#### Tests
- Warm up routes before the e2e run and locate the canonical parameters inside Docker (#22)

#### Build and CI
- Bump next to 16.4.6, closing the critical audit advisories (#25)
- Dependabot keeps security alerts and stops opening automatic PRs (#23)

#### Repository
- Commit messages on `main` rewritten to Conventional Commits in English; old-to-new hash map in
  `docs/maintenance/sha-map-2026-11-20.csv`
- Commit message rules enforced by `.githooks/commit-msg` and the `Commit messages` CI workflow (#31)
- `LICENSE` holds the full GPL-3.0 text, so GitHub detects the licence
- Version aligned to 3.1.0 across `CITATION.cff`, frontend, backend and the citation page

---

## [3.0.3] - 2026-05-18

### 🏛️ Institucional
- Registro oficial no INPI Brasil — Processo Nº **BR512026003115-0**
  - Expedido em 12/05/2026, válido por 50 anos (até 2076)
  - Titular: Universidade Estadual de Campinas (UNICAMP)
  - Autores: Lucas Nakamura Cerejo; Rubens Augusto Camargo Lamparelli; Bruna de Souza Moraes; Ana Beatriz Soares Aguiar
  - Facilitado pela **INOVA Unicamp**
  - Lei 9.609/1998, hash SHA-512
- Plataforma ao vivo em **https://cp2b.unicamp.br/pilar2b** (pt-BR e en)

### 🔧 Infraestrutura
- Apache2 + PM2 deployment na VM da Unicamp (`cp2b.unicamp.br`)
- Roteamento `/api/` para backend porta 3001 (PostgREST interno na 3000)
- Suporte completo a subpath `/pilar2b/` sem `basePath` hardcoded
- Configurações Apache2 de produção para `cp2b.unicamp.br`

### ✨ Features
- Diagrama Sankey com visual polish + split flow para múltiplos resíduos
- Deploy script automatizado com cópia de `static/public`

### 🐛 Correções
- E2E tests públicos — locale, auth e error handling
- ESLint 9 flat config + correções de lint errors
- Caminhos de imagem sem `basePath` hardcoded corrigidos

### 📚 Documentação
- README atualizado com registro INPI, URLs da Unicamp, versões corretas
- Guia de atualização da VM (`docs/VM_UPDATE_GUIDE.md`)

### 🧹 Limpeza
- Removidos scripts arquivados e arquivos de migração duplicados

---

## [3.0.2] - 2026-04-12

### 🔒 Segurança
- Corrigido especificador de versão do Next.js de `^16.2.2` para `^16.2.3`
  - Garante que qualquer `npm install` futuro não resolva para versão vulnerável
  - CVE-2026-23869 (DoS via React Server Components)

### 🧹 Limpeza para Repositório Público
- Removidos scripts de implantação internos (`deploy-vm.sh`, `setup-vm.sh`)
  - Continham infra interna da UNICAMP — mantidos apenas no repositório privado
- Removido arquivo temporário `frontend/temp.txt`
- Anonimizado `docs/qa/QA_GUIDE_LUCAS.md` — removido nome pessoal do cabeçalho

---

## [3.0.1] - 2025-12-07

### 🔒 Segurança
- **CRÍTICO**: Atualizado Next.js de 15.0.3 para 15.5.7
- Corrigido CVE-2025-66478 (CVSS 10.0 - RCE em React Server Components)
- 0 vulnerabilidades de segurança detectadas

### 🧹 Limpeza e Organização
- Removido código legado V2 (Streamlit) - ~97MB de arquivos
- Removidas 31 arquivos da raiz do repositório → 8 arquivos essenciais
- Organizados 18 documentos em `docs/` e `docs/archive/`
- Movidos scripts SQL para `backend/migrations/`
- Movidos scripts Python para `backend/scripts/utilities/`
- Removidos diretórios: `config/`, `src/` (código Streamlit antigo)
- Criado script de limpeza de branches: `scripts/cleanup-stale-branches.sh`

### 📚 Documentação
- Atualizado README.md com Next.js 15.5.7 e nota de segurança
- Criado REPOSITORY_ORGANIZATION_REPORT.md com análise completa
- Criado V2_PROJECT_MAP_ARCHIVED.md com instruções de restauração
- Adicionado deployment para Vercel além de Cloudflare Pages

### 🔧 Configuração
- Removida opção deprecated `swcMinify` do next.config.js (agora padrão)
- Atualizado eslint-config-next para 15.5.7

### 📊 Impacto
- Redução de 80% no tamanho do repositório (120MB → 23MB)
- Estrutura mais profissional e organizada
- Repositório 100% focado em V3 (Next.js + FastAPI)

---

## [3.0.0-alpha] - 2025-11-16

### ✨ Adicionado
- Estrutura inicial do projeto
- Configuração de ambiente
- Cópia de dados do project_map
- Documentação base

### 🔧 Configuração
- Setup Cursor + Claude Code
- Git workflow definido
- Scripts de sync e verificação

---

## [2.0.0] - 2025-10-13 (project_map - Referência)

Ver: https://github.com/aikiesan/project_map/blob/main/CHANGELOG.md

**Base para migração V3:**
- 8 módulos funcionais
- Bagacinho IA com RAG
- Sistema WCAG 2.1 Level A
- 20+ referências científicas
- Dados validados FAPESP

---

**Convenções:**
- ✨ Adicionado: Novas features
- 🔧 Configuração: Mudanças de config
- 🐛 Corrigido: Bug fixes
- 📚 Documentação: Docs
- ♻️ Refatoração: Code refactor
- 🚀 Performance: Melhorias