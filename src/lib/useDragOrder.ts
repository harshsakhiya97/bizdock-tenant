import { useState } from 'react'

/** move the item at `from` to `to` */
export const moveItem = <T,>(list: T[], from: number, to: number) => {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list
  const c = [...list]
  const [x] = c.splice(from, 1)
  c.splice(to, 0, x)
  return c
}

/**
 * Drag to reorder a list (mouse; HTML drag and drop). Spread rowProps(i) on each row; onMove(from, to) is called on drop.
 * dragging / over give the row being moved and the row it's over (for styling).
 */
export function useDragOrder(onMove: (from: number, to: number) => void) {
  const [dragging, setDragging] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const rowProps = (i: number) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      setDragging(i)
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', String(i))
    },
    onDragOver: (e: React.DragEvent) => {
      if (dragging === null) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      if (over !== i) setOver(i)
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      if (dragging !== null && dragging !== i) onMove(dragging, i)
      setDragging(null)
      setOver(null)
    },
    onDragEnd: () => {
      setDragging(null)
      setOver(null)
    },
  })
  return { rowProps, dragging, over }
}
