// The car's model-space +Z axis points forward. Flatten and normalize it
// before projecting the existing low-beam footprint onto the road.
// Store world X/Z origin and horizontal X/Z heading in one shader uniform.
export function headlightBasis(m: ArrayLike<number>): [number, number, number, number] {
  const length = Math.hypot(m[8], m[10])
  return [m[12], m[14], length > 0 ? m[8] / length : 0, length > 0 ? m[10] / length : 1]
}
