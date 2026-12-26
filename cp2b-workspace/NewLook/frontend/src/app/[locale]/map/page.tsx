/**
 * PILAR-2b V3 - Public Interactive Map
 * Accessible to all visitors - showcases biogas potential data
 * Same functionality as dashboard but without authentication requirement
 */

'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { DEFAULT_MAP_OPACITY } from '@/lib/mapOpacity';
import type { FilterCriteria, BiomassType } from '@/types/map'
import MapLoadingSkeleton from '@/components/map/MapLoadingSkeleton'

// Dynamically import Map component to avoid SSR issues
const MapComponent = dynamic(() => import('@/components/map/MapComponent'), {
  ssr: false,
  loading: () => <MapLoadingSkeleton />,
})

export default function PublicMapPage() {
  // Map state
  const [biomassType, setBiomassType] = useState<BiomassType>('total')
  const [opacity, setOpacity] = useState(DEFAULT_MAP_OPACITY)

  // Filter state
  const [activeFilters, setActiveFilters] = useState<FilterCriteria>({
    residueTypes: [],
    regions: [],
    searchQuery: '',
    nearRailway: false,
    nearPipeline: false,
    nearSubstation: false,
    proximityRadius: 50
  })

  // The header is 64 px plus its 1 px bottom rule: 65 px, or the page scrolls by one pixel.
  return (
    <div className="h-[calc(100dvh-var(--header-height)-1px)] flex flex-col bg-gray-50 dark:bg-slate-900 transition-colors overflow-hidden">
      {/* Full-Page Map */}
      {/*
        min-h-0 é obrigatório, não decorativo. Um item flex tem
        `min-height: auto`, que o impede de encolher abaixo do próprio conteúdo:
        sem isso, este <div> media 856px dentro de um pai de 656px, a barra
        lateral herdava a altura estourada e o `overflow-y-auto` interno dela
        nunca engatava — as últimas camadas simplesmente ficavam fora da tela,
        sem barra de rolagem. Só apareceu quando a aba Camadas passou de 11 para
        20 itens; com a lista curta, o vazamento cabia na viewport e não se via.
      */}
      <div className="flex-1 relative min-h-0">
        <MapComponent
          activeFilters={activeFilters}
          biomassType={biomassType}
          onBiomassTypeChange={setBiomassType}
          opacity={opacity}
          onOpacityChange={setOpacity}
        />
      </div>
    </div>
  )
}
