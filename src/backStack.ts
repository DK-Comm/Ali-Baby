// Pile des fenêtres ouvertes (bulle, fiche, feuille…) : le geste « retour » ferme la plus récente d'abord.
import { useEffect, useRef } from 'react'

const stack: { close: () => void }[] = []

/** Ferme la dernière fenêtre ouverte ; false s'il n'y en a aucune. */
export const closeTop = (): boolean => {
  const top = stack[stack.length - 1]
  if (!top) return false
  top.close()
  return true
}

/** À appeler dans une fenêtre : tant que `open` est vrai, « retour » appelle `onClose`. */
export const useBackClose = (open: boolean, onClose: () => void) => {
  const cb = useRef(onClose)
  cb.current = onClose
  useEffect(() => {
    if (!open) return
    const entry = { close: () => cb.current() }
    stack.push(entry)
    return () => {
      const i = stack.indexOf(entry)
      if (i >= 0) stack.splice(i, 1)
    }
  }, [open])
}
