"""Cache de resposta em processo, com ETag, para payloads grandes e estáveis.

MOTIVAÇÃO, medida na VM antes de escrever isto
----------------------------------------------
`/municipalities/geojson?fields=map` custa 4,1 s com um único usuário e 49,8 s
com 25 — a latência cresce linearmente com a concorrência e a vazão satura em
~2,5 req/s. São 1.770 KB remontados do PostGIS a cada visita: a consulta agrega
5.571 geometrias em jsonb, o FastAPI reserializa o dicionário inteiro, e nada
disso muda entre uma requisição e a seguinte. O resto da API é confortável
(statistics 3 ms, metrics 7 ms) — o problema é uma rota só, e é toda trabalho
repetido.

O QUE ISTO FAZ
--------------
Guarda os BYTES já serializados, não o dicionário: numa segunda chamada não há
consulta, nem agregação, nem `json.dumps`. Emite `ETag`, de modo que o navegador
que já tem o payload recebe `304 Not Modified` — resposta vazia — em vez de
1,8 MB comprimidos.

INVALIDAÇÃO
-----------
Duas camadas, ambas deliberadas:

* **O cache morre com o processo.** É em memória, e todo deploy reinicia o
  `pilar-backend` (`pm2 restart`), então código novo nunca serve payload velho.
  Essa é a garantia forte, e é por isso que o TTL pode ser generoso.
* **TTL**, para o caso de os dados mudarem sem restart — rodar
  `load_scenarios_real_ideal.py` na VM, por exemplo. Padrão de 15 min, que
  limita a janela de dado velho sem devolver o custo.

O `max-age` enviado ao navegador é curto de propósito (60 s) enquanto o ETag faz
o trabalho: o cliente revalida com frequência, mas a revalidação custa um 304 de
poucos bytes. Preferir um `max-age` longo economizaria pouco e faria uma
correção de dado levar horas para aparecer na tela de quem já visitou.

NÃO é um cache distribuído. Com mais de um worker cada um terá o seu, o que
significa no máximo uma geração por worker — aceitável, e sem a dependência de
um Redis que a plataforma hoje não tem.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import logging
import os
import threading
import time
from concurrent.futures import Future
from typing import Any, Callable

from fastapi import Request, Response

from app.core.json_default import json_default
from app.core.log_sanitizer import log_safe

logger = logging.getLogger(__name__)

# Segundos que uma entrada permanece válida. Ver INVALIDAÇÃO acima.
DEFAULT_TTL = int(os.environ.get("RESPONSE_CACHE_TTL", "900"))
# Quanto o navegador pode reusar sem perguntar. Curto por escolha: o ETag é que
# evita o tráfego, e um max-age longo atrasaria correções de dado.
BROWSER_MAX_AGE = int(os.environ.get("RESPONSE_CACHE_BROWSER_MAX_AGE", "60"))
# Teto de entradas. O payload do mapa tem ~15 MB de JSON cru, entao guardar
# variantes sem limite é um vazamento de memória com outro nome.
MAX_ENTRIES = int(os.environ.get("RESPONSE_CACHE_MAX_ENTRIES", "8"))
# Teto separado para as entradas por lugar (perfil de um município, mapa de uma
# região): pequenas (~40 KB) e numerosas. Um robô que percorre o sitemap pede
# centenas delas; no mesmo teto, expulsariam o mapa nacional e o diretório, que
# voltariam a custar segundos. Cada pool só expulsa entradas suas.
PLACE_MAX_ENTRIES = int(os.environ.get("RESPONSE_CACHE_PLACE_MAX_ENTRIES", "512"))

# Espera, por chave, depois de uma renovação ao fundo que falhou. Sem ela, com o
# banco fora, cada visita abriria outra renovação fadada a falhar.
REFRESH_RETRY_S = float(os.environ.get("RESPONSE_CACHE_REFRESH_RETRY", "30"))

# "map" guarda só o mapa nacional aquecido na partida. Ele vence antes das outras
# entradas grandes, mas ainda é servido vencido: em "shared", sairia primeiro.
POOLS = ("shared", "place", "monitor", "map")

# key -> (etag, body, gzipped_body, expires_at_monotonic, pool)
_CACHE: dict[str, tuple[str, bytes, bytes, float, str]] = {}
_LOCK = threading.Lock()

_STATS = {"hits": 0, "misses": 0, "not_modified": 0}

# A construção em andamento de cada chave: pedidos simultâneos recebem o resultado
# dela em vez de repetir a consulta. Chaves diferentes não esperam umas pelas outras.
_BUILDING: dict[str, Future] = {}
# Chaves com renovação ao fundo em andamento.
_REFRESHING: set[str] = set()
# key -> instante (monotonic) antes do qual não se tenta renovar de novo.
_RETRY_AT: dict[str, float] = {}


def _evict_if_needed(pool: str) -> None:
    """Descarta a entrada do pool que expira primeiro. Chamar com o lock tomado."""
    # Ao menos 1: um teto 0 ou negativo no env não pode virar 500 a cada falta.
    limit = max(1, PLACE_MAX_ENTRIES if pool in ("place", "monitor") else MAX_ENTRIES)
    while True:
        mine = [k for k, v in _CACHE.items() if v[4] == pool]
        if len(mine) < limit:
            return
        oldest = min(mine, key=lambda k: _CACHE[k][3])
        del _CACHE[oldest]
        _RETRY_AT.pop(oldest, None)


def _build_and_store(
    key: str, build: Callable[[], Any], ttl: int, pool: str
) -> tuple[str, bytes, bytes, float, str]:
    """Roda `build`, serializa, comprime e guarda. É aqui que mora o custo."""
    now = time.monotonic()
    payload = build()
    # separators sem espaço: ~4% menor que o default do FastAPI, de graça.
    body = json.dumps(
        payload, separators=(",", ":"), ensure_ascii=False, default=json_default
    ).encode("utf-8")
    etag = f'W/"{hashlib.sha256(body).hexdigest()[:32]}"'
    # Comprimir AQUI, uma vez por entrada, e não no middleware a cada
    # requisição. Medido: com o cache de bytes crus, um acerto ainda custava
    # 284 ms, dos quais 256 ms eram o GZipMiddleware refazendo gzip nível 9
    # sobre 12 MB — a mesma saída, byte a byte, milhares de vezes. Sem gzip
    # a mesma resposta saía em 28 ms. Nível 9 é caro por requisição e barato
    # uma vez só, então aqui ele é a escolha certa.
    gz_body = gzip.compress(body, compresslevel=9)
    entry = (etag, body, gz_body, now + ttl, pool)
    with _LOCK:
        _CACHE.pop(key, None)
        _evict_if_needed(pool)
        _CACHE[key] = entry
        _RETRY_AT.pop(key, None)
        _STATS["misses"] += 1
    logger.info(
        "response_cache MISS %s (%.1f KB, gzip %.1f KB)",
        log_safe(key),
        len(body) / 1024,
        len(gz_body) / 1024,
    )
    return entry


def _build_once(
    key: str, build: Callable[[], Any], ttl: int, pool: str
) -> tuple[str, bytes, bytes, float, str]:
    """Uma construção por chave de cada vez; quem chega no meio recebe o resultado dela.

    A falha também vale para todos: com o banco fora, tentar um por um faria o
    último da fila esperar a soma dos tempos limite.
    """
    with _LOCK:
        entry = _CACHE.get(key)
        if entry and entry[3] > time.monotonic():
            return entry
        running = _BUILDING.get(key)
        if running is None:
            mine = _BUILDING[key] = Future()
    if running is not None:
        return running.result()
    try:
        entry = _build_and_store(key, build, ttl, pool)
    except BaseException as error:
        with _LOCK:
            del _BUILDING[key]
        mine.set_exception(error)
        raise
    with _LOCK:
        del _BUILDING[key]
    mine.set_result(entry)
    return entry


def _refresh_in_background(key: str, build: Callable[[], Any], ttl: int, pool: str) -> None:
    """Renova a entrada numa thread; uma por chave.

    Se falhar, a antiga fica, e a próxima tentativa espera `REFRESH_RETRY_S`.
    """
    with _LOCK:
        if key in _REFRESHING or time.monotonic() < _RETRY_AT.get(key, 0):
            return
        _REFRESHING.add(key)

    def run() -> None:
        try:
            _build_once(key, build, ttl, pool)
        except Exception:
            with _LOCK:
                _RETRY_AT[key] = time.monotonic() + REFRESH_RETRY_S
            logger.exception("response_cache refresh failed for %s", log_safe(key))
        finally:
            with _LOCK:
                _REFRESHING.discard(key)

    try:
        threading.Thread(target=run, name="response-cache-refresh", daemon=True).start()
    except RuntimeError:
        with _LOCK:
            _REFRESHING.discard(key)
        logger.exception("response_cache could not start a refresh for %s", log_safe(key))


def warm_cache(
    key: str, build: Callable[[], Any], ttl: int = DEFAULT_TTL, pool: str = "shared"
) -> None:
    """Constrói a entrada antes da primeira visita, se ainda não houver uma válida."""
    if pool not in POOLS:
        raise ValueError(f"unknown cache pool: {pool!r}")
    _build_once(key, build, ttl, pool)


def cached_json_response(
    request: Request,
    key: str,
    build: Callable[[], Any],
    ttl: int = DEFAULT_TTL,
    private: bool = False,
    pool: str = "shared",
    stale_ttl: float = 0,
) -> Response:
    """Serve `build()` como JSON, com ETag e cache em processo.

    `build` só é chamado quando não há entrada válida — é onde mora o custo, e
    a graça é justamente não pagá-lo. `key` deve conter todos os parâmetros que
    mudam o corpo da resposta, ou dois pedidos diferentes compartilharão bytes.

    `private=True` para dados atrás de login: o navegador pode guardar, mas um
    proxy ou CDN no caminho não, senão serviria a resposta a quem não entrou.

    `pool="place"` para entradas de um só lugar (perfil, mapa de região): têm
    teto próprio e nunca expulsam as compartilhadas (`"shared"`, o padrão).
    `pool="map"` é só do mapa nacional aquecido na partida.

    `stale_ttl` > 0: por até esses segundos depois de vencida, a entrada ainda é
    servida na hora e uma thread a renova. Ninguém espera a reconstrução; em
    troca, a primeira visita depois do vencimento vê o dado anterior.
    """
    if pool not in POOLS:
        raise ValueError(f"unknown cache pool: {pool!r}")

    def lookup() -> tuple[str, bytes, bytes, float, str] | None:
        with _LOCK:
            found = _CACHE.get(key)
            if found and found[3] + stale_ttl > time.monotonic():
                _STATS["hits"] += 1
                return found
        return None

    entry = lookup()
    max_age = BROWSER_MAX_AGE
    if entry is None:
        entry = _build_once(key, build, ttl, pool)
    elif entry[3] <= time.monotonic():
        _refresh_in_background(key, build, ttl, pool)
        max_age = 0  # a próxima visita já pergunta pela versão nova
    etag, body, gz_body, _, _ = entry

    headers = {
        "ETag": etag,
        "Cache-Control": f"{'private' if private else 'public'}, max-age={max_age}",
        # Sem isto, um proxy pode servir a versão gzip para um cliente que não
        # aceita gzip — o GZipMiddleware varia a resposta pelo Accept-Encoding.
        # Atrás de login, varia também pelo Authorization: sem isso o próprio
        # navegador entregaria a cópia guardada a um pedido sem token, depois
        # de sair da conta.
        "Vary": "Accept-Encoding, Authorization" if private else "Accept-Encoding",
    }

    # If-None-Match pode trazer uma lista, e o RFC permite o prefixo W/.
    inm = request.headers.get("if-none-match", "")
    if etag in [t.strip() for t in inm.split(",") if t.strip()]:
        with _LOCK:
            _STATS["not_modified"] += 1
        return Response(status_code=304, headers=headers)

    # Servir já comprimido quando o cliente aceita. O GZipMiddleware do
    # Starlette respeita um Content-Encoding pré-definido e não recomprime, que
    # é exatamente o que se quer: a compressão já foi paga na construção.
    if "gzip" in request.headers.get("accept-encoding", "").lower():
        headers["Content-Encoding"] = "gzip"
        return Response(content=gz_body, media_type="application/json", headers=headers)

    return Response(content=body, media_type="application/json", headers=headers)


def cache_stats() -> dict[str, Any]:
    with _LOCK:
        return {
            **_STATS,
            "entries": len(_CACHE),
            "by_pool": {p: sum(1 for v in _CACHE.values() if v[4] == p) for p in POOLS},
            "bytes": sum(len(v[1]) + len(v[2]) for v in _CACHE.values()),
            "ttl_seconds": DEFAULT_TTL,
        }


def clear_cache() -> int:
    """Esvazia o cache. Usado nos testes e disponível para operação."""
    with _LOCK:
        n = len(_CACHE)
        _CACHE.clear()
        _RETRY_AT.clear()
        return n
