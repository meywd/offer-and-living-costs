// What other sites' assistants may run here: three read-only look-ups over public data.
// This file loads in a hidden frame with no page, so it can't see what any visitor typed.
import { LOOKUPS } from '../lookups.js';

export function registerActions(actions) {
  for (const lookup of LOOKUPS) {
    if (lookup.effect !== 'read') throw new Error(`Only reads are shared: ${lookup.name}`);
    actions.register({ ...lookup, availability: 'bridge', callerOrigins: ['*'] });
  }
}
