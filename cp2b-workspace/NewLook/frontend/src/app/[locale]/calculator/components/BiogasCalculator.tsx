'use client'

import { useState, useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import StepIdentificacao, { type IdentificacaoData } from './StepIdentificacao'
import StepAtividade, { type AtividadeData } from './StepAtividade'
import StepSazonalidade, { DEFAULT_CANE_MONTHS, ALL_MONTHS } from './StepSazonalidade'
import StepOutputs from './StepOutputs'
import ResultsDashboard from './ResultsDashboard'
import {
  runCalculation,
  isLivestockActivity,
  type OutputType,
  type CalculationResult,
  type CropType,
  type OutputResult,
  type ActivityType,
  CROP_DEFAULT_MONTHS,
} from '../calculatorEngine'
import { submitLead } from '../calculatorApi'

type Step = 0 | 1 | 2 | 3 | 'results'

const STEP_TITLES = [
  'step1.title',
  'step2.title',
  'step3.title',
  'step4.title',
] as const

const CROP_TYPES: CropType[] = ['corn', 'soy', 'coffee', 'citrus']
const ACTIVITY_TYPES: ActivityType[] = ['sugarcane', 'livestock', 'swine', 'cattle', 'poultry', ...CROP_TYPES]

/** The months an activity runs by default. */
function defaultMonths(type: ActivityType): number[] {
  if (type === 'sugarcane') return DEFAULT_CANE_MONTHS
  if (CROP_TYPES.includes(type as CropType)) return CROP_DEFAULT_MONTHS[type as CropType]
  return ALL_MONTHS
}

/** Runs the engine on the form's current answers; null before an activity is chosen. */
function calculate(
  atividade: AtividadeData,
  activeMonths: number[],
  selectedOutputs: OutputType[],
): CalculationResult | null {
  const { activityType } = atividade
  if (!activityType) return null
  return runCalculation(
    activityType,
    activityType === 'sugarcane' ? { type: atividade.sugarcaneType, value: atividade.sugarcaneValue } : null,
    isLivestockActivity(activityType) ? { heads: atividade.livestockHeads } : null,
    activeMonths,
    selectedOutputs,
    CROP_TYPES.includes(activityType as CropType) ? { tonnes: atividade.cropTonnes } : undefined,
  )
}

export default function BiogasCalculator() {
  const t = useTranslations('calculator')

  // From a profile's "Simular" link: ?m=<SP IBGE code>&a=<activity>. Never a quantity.
  const params = useSearchParams()
  const linkedIbge = /^35\d{5}$/.test(params?.get('m') ?? '') ? params!.get('m') : null
  const linkedParam = params?.get('a') ?? ''
  const linkedActivity = (ACTIVITY_TYPES as string[]).includes(linkedParam) ? (linkedParam as ActivityType) : null

  const [step, setStep] = useState<Step>(0)

  const [identificacao, setIdentificacao] = useState<IdentificacaoData>({
    nome: '', email: '',
    municipality_id: null, municipality_name: '', consent_lgpd: false,
  })

  const [atividade, setAtividade] = useState<AtividadeData>({
    activityType: linkedActivity,
    sugarcaneType: 'tons',
    sugarcaneValue: 0,
    livestockHeads: {},
    cropTonnes: 0,
  })

  const [activeMonths, setActiveMonths] = useState<number[]>(() =>
    linkedActivity ? defaultMonths(linkedActivity) : DEFAULT_CANE_MONTHS,
  )
  const [selectedOutputs, setSelectedOutputs] = useState<OutputType[]>([])
  const [calcResult, setCalcResult] = useState<CalculationResult | null>(null)

  // Preview outputs (avg scenario) for StepOutputs — the same engine call as
  // the final result, so the preview and the results screen always agree.
  const previewOutputs = useMemo((): OutputResult | null => {
    const result = calculate(atividade, activeMonths, [])
    return result && result.outputs.totalBiogasM3Year > 0 ? result.outputs : null
  }, [atividade, activeMonths])

  function handleAtividadeChange(d: AtividadeData) {
    const prevType = atividade.activityType
    setAtividade(d)
    if (d.activityType === null) return

    // Update active months per activity type
    if (d.activityType === 'sugarcane') {
      if (activeMonths.length === 12) setActiveMonths(DEFAULT_CANE_MONTHS)
    } else if (CROP_TYPES.includes(d.activityType as CropType)) {
      setActiveMonths(CROP_DEFAULT_MONTHS[d.activityType as CropType])
    } else {
      setActiveMonths(ALL_MONTHS)
    }

  }

  async function handleCalculate() {
    const result = calculate(atividade, activeMonths, selectedOutputs)
    if (!result || !atividade.activityType) return

    const isSugarcane = atividade.activityType === 'sugarcane'
    const isCrop = CROP_TYPES.includes(atividade.activityType as CropType)

    setCalcResult(result)
    setStep('results')

    if (!identificacao.nome.trim() && !identificacao.email.trim()) return

    const totalHeads = Object.values(atividade.livestockHeads).reduce((s, v) => s + (v ?? 0), 0)
    submitLead({
      lead: {
        nome: identificacao.nome,
        email: identificacao.email,
        municipality_id: identificacao.municipality_id ?? undefined,
        municipality_name: identificacao.municipality_name || undefined,
        consent_lgpd: identificacao.consent_lgpd,
      },
      activity_type: atividade.activityType,
      quantity_input: isSugarcane
        ? { type: atividade.sugarcaneType, value: atividade.sugarcaneValue }
        : isCrop
        ? { type: 'tons', value: atividade.cropTonnes }
        : { type: 'heads', value: totalHeads, species_breakdown: atividade.livestockHeads },
      active_months: activeMonths,
      outputs_selected: selectedOutputs,
      calc_results: result,
    })
  }

  function reset() {
    setStep(0)
    setIdentificacao({ nome:'', email:'', municipality_id:null, municipality_name:'', consent_lgpd:false })
    setAtividade({ activityType:null, sugarcaneType:'tons', sugarcaneValue:0, livestockHeads:{}, cropTonnes:0 })
    setActiveMonths(DEFAULT_CANE_MONTHS)
    setSelectedOutputs([])
    setCalcResult(null)
  }

  const numericStep = step === 'results' ? 4 : (step as number)

  return (
    <div className="max-w-lg mx-auto">
      {step !== 'results' && (
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            {[0,1,2,3].map(i => (
              <div key={i} className={`flex items-center ${i < 3 ? 'flex-1' : ''}`}>
                <div className={`shrink-0 w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-xs sm:text-sm font-bold
                  ${i < numericStep ? 'bg-terra-700 text-white'
                  : i === numericStep ? 'bg-terra-700 text-white ring-4 ring-terra-100 dark:ring-terra-900/40'
                  : 'bg-gray-200 text-gray-400 dark:bg-slate-700 dark:text-slate-500'}`}>
                  {i < numericStep ? '✓' : i + 1}
                </div>
                {i < 3 && (
                  <div className={`flex-1 min-w-0 h-1 mx-1 sm:mx-2 rounded
                    ${i < numericStep ? 'bg-terra-600' : 'bg-gray-200 dark:bg-slate-700'}`} />
                )}
              </div>
            ))}
          </div>
          <p className="text-center text-sm text-gray-500 dark:text-slate-400 mt-1">
            {t(STEP_TITLES[numericStep])}
          </p>
        </div>
      )}

      {step === 0 && (
        <StepIdentificacao
          data={identificacao}
          onChange={setIdentificacao}
          onNext={() => setStep(1)}
          onSkip={() => setStep(1)}
          initialIbge={linkedIbge}
        />
      )}
      {step === 1 && (
        <StepAtividade
          data={atividade}
          onChange={handleAtividadeChange}
          onNext={() => setStep(2)}
          onBack={() => setStep(0)}
        />
      )}
      {step === 2 && (
        <StepSazonalidade
          activeMonths={activeMonths}
          activityType={atividade.activityType}
          onChange={setActiveMonths}
          onNext={() => setStep(3)}
          onBack={() => setStep(1)}
        />
      )}
      {step === 3 && (
        <StepOutputs
          selected={selectedOutputs}
          onChange={setSelectedOutputs}
          onNext={handleCalculate}
          onBack={() => setStep(2)}
          previewOutputs={previewOutputs}
        />
      )}
      {step === 'results' && calcResult && (
        <ResultsDashboard
          result={calcResult}
          municipalityName={identificacao.municipality_name || 'SP'}
          onReset={reset}
        />
      )}
    </div>
  )
}
