/**
 * Demo / sample row seeding for Assets & PPE analytics.
 * Production default: OFF. Enable only with ALLOW_SAMPLE_SEED=true or DEMO_MODE=true.
 */
export function allowSampleSeed(): boolean {
  const flag = String(process.env.ALLOW_SAMPLE_SEED ?? '')
    .trim()
    .toLowerCase();
  if (flag === '1' || flag === 'true' || flag === 'yes' || flag === 'on') return true;
  const demo = String(process.env.DEMO_MODE ?? '')
    .trim()
    .toLowerCase();
  return demo === '1' || demo === 'true' || demo === 'yes' || demo === 'on';
}
