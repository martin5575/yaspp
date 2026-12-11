// Colours of the prediction models in all charts (zielbild-v3.md §3.6): dyn
// and sv stand out, the other models are muted but still distinguishable.
export const EMPHASIZED: Record<string, string> = { dyn: '#2563eb', sv: '#dc2626' }
const MUTED = ['#7f9db9', '#c2a36b', '#86b391', '#b48fb4', '#c98f7e', '#8c96a0', '#a3b45f', '#79b4b0', '#b9a08f', '#9b9bd0']

export const isEmphasized = (name: string) => name in EMPHASIZED

// Stable colour per model short name (the same name gets the same colour
// whatever subset is drawn, as long as `names` is the full set)
export function getAgentColorScale(names: string[]) {
  const others = Array.from(new Set(names)).filter((n) => !isEmphasized(n)).sort()
  return (name: string) => EMPHASIZED[name] ?? MUTED[Math.max(0, others.indexOf(name)) % MUTED.length]
}
