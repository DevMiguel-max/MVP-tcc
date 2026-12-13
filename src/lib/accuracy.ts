export interface Comparison {
  measured: number;
  reference: number;
}

/** Amostras independentes do ajuste. O R² preditivo pode ser negativo. */
export function accuracy(samples: Comparison[]) {
  if (samples.length < 2 || samples.some(s =>
    [s.reference, s.measured].some(v => !Number.isFinite(v) || v < 0 || v > 100))) return null;
  const mean = samples.reduce((sum, s) => sum + s.reference, 0) / samples.length;
  let absolute = 0, signed = 0, squared = 0, total = 0;
  for (const s of samples) {
    const error = s.measured - s.reference;
    absolute += Math.abs(error);
    signed += error;
    squared += error ** 2;
    total += (s.reference - mean) ** 2;
  }
  const n = samples.length;
  return {
    mae: absolute / n,
    rmse: Math.sqrt(squared / n),
    bias: signed / n,
    r2: samples.every(s => s.reference === samples[0].reference) ? null : 1 - squared / total,
  };
}
