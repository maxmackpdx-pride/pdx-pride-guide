import * as React from "react"

// Matches the drawer shell gate (App.tsx, max-width: 959px). Named breakpoint
// scale: --bp-phone 600px, --bp-drawer 959px, desktop from 960px
// (ds/tokens/layout.css). The old 768px gate was retired on 30 Dec 2026.
const MOBILE_BREAKPOINT = 960

export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(undefined)

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
    const onChange = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT)
    }
    mql.addEventListener("change", onChange)
    setIsMobile(window.innerWidth < MOBILE_BREAKPOINT)
    return () => mql.removeEventListener("change", onChange)
  }, [])

  return !!isMobile
}
