// Icône « onde sonore » (7 barres irrégulières) : remplace le micro partout.
const H = [4, 10, 16, 8, 18, 10, 5]
export const Wave = ({ size = 20 }: { size?: number }) => (
  <svg className="wave-ic" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    {H.map((h, i) => {
      const x = 3 + i * 3
      return <line key={i} x1={x} y1={12 - h / 2} x2={x} y2={12 + h / 2} />
    })}
  </svg>
)
