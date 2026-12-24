export const colors = [
  '#e36373',
  '#ef8952',
  '#dba32a',
  '#1cb596',
  '#744bef',
  '#3c94ed',
  '#6868e4',
  '#ae5edb',
  '#d7579b',
]
export function Rosette({ index }: { index: number }) {
  const count = [6, 8, 9, 10, 12, 8, 14, 9, 16][index]
  return (
    <svg
      width="40"
      height="40"
      viewBox="-21 -21 42 42"
      fill="none"
      stroke={colors[index]}
      strokeWidth="1.12"
      aria-hidden="true"
    >
      {Array.from({ length: count }, (_, i) => (
        <ellipse
          key={i}
          cx="0"
          cy={index % 3 === 0 ? -7 : -6}
          rx={[7.4, 6.6, 5.1, 7.1, 5, 4.7, 5.8, 7.6, 4.9][index]}
          ry={index % 3 === 0 ? 11.6 : 12.6}
          transform={`rotate(${(i * 360) / count})`}
        />
      ))}
    </svg>
  )
}
