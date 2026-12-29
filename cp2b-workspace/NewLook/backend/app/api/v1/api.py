"""
Main API router for PILAR-2b V3
"""

from fastapi import APIRouter

from app.api.v1.endpoints import (
    admin_analyses,
    analyses,
    analysis,
    analytics,
    auth,
    codigestion,
    cp2b,
    financing,
    geospatial,
    ghg,
    infrastructure,
    intermediate_regions,
    mandate,
    mapbiomas,
    monitor,
    monitor_feedstock,
    municipalities,
    newsletter,
    ogc,
    proximity,
    residuos,
    scientific,
    sources,
    statistics,
    truck_reach,
)
from app.routers import calculator, technology_routes

api_router = APIRouter()

# Include endpoint routers
api_router.include_router(auth.router, prefix="/auth", tags=["authentication"])

# Newsletter sign-ups and first-party page-view statistics (LGPD: consent-based)
api_router.include_router(newsletter.router, prefix="/newsletter", tags=["newsletter"])
api_router.include_router(analytics.router, prefix="/analytics", tags=["analytics"])

api_router.include_router(municipalities.router, prefix="/municipalities", tags=["municipalities"])

api_router.include_router(analysis.router, prefix="/analysis", tags=["analysis"])

# Registry analyses, filtered by who is asking (migration 043)
api_router.include_router(analyses.router, prefix="/analyses", tags=["analyses"])

# Admin: set analysis levels, opening dates and per-person grants
api_router.include_router(
    admin_analyses.router, prefix="/admin/analyses", tags=["admin", "analyses"]
)

api_router.include_router(geospatial.router, prefix="/geospatial", tags=["geospatial", "postgis"])

api_router.include_router(
    infrastructure.router, prefix="/infrastructure", tags=["infrastructure", "geospatial"]
)

# Truck reach: stored truck routes around biogas and biomethane sites (migration 042)
api_router.include_router(
    truck_reach.router, prefix="/truck-reach", tags=["truck-reach", "geospatial"]
)

# MapBiomas raster tile endpoints
api_router.include_router(
    mapbiomas.router, prefix="/mapbiomas", tags=["mapbiomas", "raster", "environmental"]
)

# Proximity analysis endpoints
api_router.include_router(
    proximity.router, prefix="/proximity", tags=["proximity", "spatial-analysis", "geospatial"]
)

# Residuos (residues) with chemical parameters and scientific references
api_router.include_router(
    residuos.router,
    prefix="/residuos",
    tags=["residuos", "chemical-parameters", "scientific-references"],
)

# Statistics endpoints
api_router.include_router(statistics.router, prefix="/statistics", tags=["statistics", "summary"])

# Scientific database endpoints (Kinetics, etc.)
api_router.include_router(
    scientific.router, prefix="/scientific", tags=["scientific", "kinetics", "database"]
)

# Technology Routes endpoints (Educational pathway builder)
api_router.include_router(
    technology_routes.router,
    prefix="/technology-routes",
    tags=["technology-routes", "educational", "biogas-pathways"],
)

# Co-digestion clustering and C:N analysis
api_router.include_router(
    codigestion.router,
    prefix="/codigestion",
    tags=["codigestion", "clustering", "spatial-analysis", "cn-ratio"],
)

# CP2b method: N1-N4 potential per municipality x substrate x scenario (migration 034)
api_router.include_router(cp2b.router, prefix="/cp2b", tags=["cp2b", "potential", "methane"])

# Avoided GHG emissions: ER = BE_methane + BE_fossil − PE (docs/data/ESPEC_MODULO_GEE.md)
api_router.include_router(ghg.router, prefix="/ghg", tags=["ghg", "emissions", "climate"])

# Financing observatory: CAPEX per m³/day from BNDES approvals (C18)
api_router.include_router(
    financing.router, prefix="/financing", tags=["financing", "capex", "biomethane"]
)

# Biomethane mandate panel: CNPE targets against ANP production (C26)
api_router.include_router(mandate.router, prefix="/mandate", tags=["mandate", "biomethane"])

# Biomass Monitor: bbp releases, read-only, behind MONITOR_ENABLED (docs/monitor/)
api_router.include_router(monitor.router, prefix="/monitor", tags=["monitor", "biomass"])
# Feedstock map (PPM herds and aquaculture, SNIS), read-only from
# municipality_timeseries, behind the same flag
api_router.include_router(monitor_feedstock.router, prefix="/monitor", tags=["monitor", "biomass"])

# Sources of every map layer and page block (fontes_dados.yaml)
api_router.include_router(sources.router, prefix="/sources", tags=["sources"])

# National intermediate regions (Phase 1 — 133 IBGE regions)
api_router.include_router(
    intermediate_regions.router,
    prefix="/intermediate-regions",
    tags=["intermediate-regions", "national", "geospatial"],
)

# CP2B Biogas Viability Calculator (lead capture)
api_router.include_router(
    calculator.router, prefix="/calculator", tags=["calculator", "leads", "viability"]
)

# OGC API - Features: the Monitor's municipal areas for GIS software
api_router.include_router(ogc.router, prefix="/ogc", tags=["ogc"])
