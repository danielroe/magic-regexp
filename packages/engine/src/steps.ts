import type { EventSink, Trace } from './trace'

import { replay } from './trace'

export interface StepHistogram {
  sink: EventSink
  /** `counts[p]` is the number of events emitted at input offset `p`. One cell per offset from `0` to the input length inclusive. */
  counts: Uint32Array
}

/** Count events per input offset as they are emitted, without storing them. */
export function createStepHistogram(inputLength: number): StepHistogram {
  const counts = new Uint32Array(inputLength + 1)
  return {
    counts,
    sink(_index, _kind, _node, pos) {
      counts[pos]!++
    },
  }
}

/** Events per input offset for the stored part of a trace. The counts add up to `trace.length`. */
export function stepsByPosition(trace: Trace): Uint32Array {
  const histogram = createStepHistogram(trace.input.length)
  replay(trace, histogram.sink)
  return histogram.counts
}
