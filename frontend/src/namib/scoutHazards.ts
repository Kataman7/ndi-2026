import { dune, routes } from './mission'

export const scoutHazards = [
  {
    id: 'soft-sand',
    title: 'Sable meuble',
    position: dune,
    detail: 'CH2019 signale une zone de sable meuble sur l’approche de la dune.',
  },
  {
    id: 'rockfall',
    title: 'Chute de pierres',
    position: routes['gravel-track'].points[7],
    detail: 'CH2019 signale des pierres sur la piste près du canyon.',
  },
] as const

export type ScoutHazardId = typeof scoutHazards[number]['id']
