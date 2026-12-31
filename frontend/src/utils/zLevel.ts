/** Z levels as typed and named in dialogs: 0 is the ground, negative below it, positive above. */

/** A Z level as typed (a whole number, with either minus sign), or null when it isn't one. */
export function parseZ(text: string): number | null {
  const t = text.trim().replace('−', '-');
  return /^[+-]?\d{1,3}$/.test(t) ? Number(t) + 0 : null; // + 0: not -0
}

/** What a Z level means: "ground", "1 below ground", "2 above ground". */
export function zLevelName(z: number): string {
  return z === 0 ? 'ground' : `${Math.abs(z)} ${z < 0 ? 'below' : 'above'} ground`;
}
