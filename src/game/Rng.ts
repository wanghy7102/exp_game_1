const lcgMultiplier = 1_664_525;
const lcgIncrement = 1_013_904_223;
const uint32Modulus = 4_294_967_296;

/**
 * Create a deterministic linear congruential generator returning floats in [0, 1).
 * Uses unsigned 32-bit wrapping arithmetic so identical seeds always match.
 */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(lcgMultiplier, state) + lcgIncrement) >>> 0;
    return state / uint32Modulus;
  };
}
