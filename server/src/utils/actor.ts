/** Who performed an action. id is null for the automated monitor. */
export interface Actor {
  id: string | null;
  name: string;
}

export const SYSTEM_ACTOR: Actor = { id: null, name: 'CloudPulse Monitor' };
