import { useState, type DragEvent } from "react";
import type { DropPosition } from "#/utils/move-relative";

/**
 * Drag-and-drop reordering of a vertical list. The whole entry is the drag
 * surface; the entry under the pointer shows a line where the dragged one
 * will land: above it in its upper half, below it in its lower half.
 */
export function useDragReorder(
  onMove: (id: string, targetId: string, position: DropPosition) => void,
) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{
    id: string;
    position: DropPosition;
  } | null>(null);

  const reset = () => {
    setDraggedId(null);
    setDrop(null);
  };

  const positionAt = (event: DragEvent<HTMLElement>): DropPosition => {
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientY < rect.top + rect.height / 2 ? "before" : "after";
  };

  /** Props for the draggable element; it may differ from the drop target. */
  const dragSourceProps = (id: string) => ({
    draggable: true,
    onDragStart: (event: DragEvent<HTMLElement>) => {
      const { dataTransfer } = event;
      dataTransfer.effectAllowed = "move";
      dataTransfer.setData("text/plain", id);
      setDraggedId(id);
    },
    onDragEnd: reset,
  });

  const dropTargetProps = (id: string) => ({
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!draggedId) return;
      event.preventDefault();
      const { dataTransfer } = event;
      dataTransfer.dropEffect = "move";
      const position = positionAt(event);
      if (drop?.id !== id || drop.position !== position) {
        setDrop({ id, position });
      }
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      if (!draggedId) return;
      event.preventDefault();
      if (draggedId !== id) onMove(draggedId, id, positionAt(event));
      reset();
    },
  });

  /** The insertion line, drawn inside the target's edge. */
  const dropLineClassName = (id: string) => {
    if (drop?.id !== id || draggedId === id) return undefined;
    return drop.position === "before"
      ? "shadow-insert-before"
      : "shadow-insert-after";
  };

  return { draggedId, dragSourceProps, dropTargetProps, dropLineClassName };
}
