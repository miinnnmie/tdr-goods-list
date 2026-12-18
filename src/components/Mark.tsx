import type { Decision } from '../lib'

/** ペンで書いた ○（買う）と △（迷う）。halo は写真の上で読めるようにする白フチ */
const PATH: Record<Decision, string> = {
  buy: 'M22.5 6.2C13.4 4.9 5.6 11 5.2 19.6c-.4 8.700 6.200 15.200 14.900 15.200 8.600 0 15-6.600 14.700-15C34.500 11.600 28.200 5.800 19.400 6.300',
  maybe: 'M20.600 5.400C16 14.500 10.600 24 4.800 33.400c10.200-.7 20.300-.8 30.600-.2C30.700 23.600 25.600 14.600 19.700 6.200',
}
export function Mark({ kind, className = '', halo = false }: { kind: Decision; className?: string; halo?: boolean }) {
  return (
    <svg viewBox="0 0 40 40" className={className} fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {halo && <path d={PATH[kind]} stroke="#fff" strokeWidth="9" />}
      <path d={PATH[kind]} stroke="currentColor" strokeWidth="4.2" />
    </svg>
  )
}
