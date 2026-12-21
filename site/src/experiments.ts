import type { Task } from './engine'

export const experiments: Record<string, [Task, string[]]> = {
  p: ['movej', ['pid', 'ff']],
  pid: ['step', ['p']],
  ff: ['movej', ['p', 'lead']],
  lead: ['bias', ['ff']],
  sliding: ['bias', ['ff', 'pid']],
  mpc: ['step', ['p', 'ff']],
  transpose: ['eight', ['pinv', 'dls']],
  pinv: ['singular', ['dls', 'adaptive']],
  dls: ['pose', ['pinv', 'qp']],
  adaptive: ['singular', ['dls', 'pinv']],
  weighted: ['singular', ['dls', 'null']],
  null: ['circle', ['dls', 'weighted']],
  qp: ['eight', ['dls', 'pinv']],
}
