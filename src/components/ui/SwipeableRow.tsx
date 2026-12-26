import React, { useRef, useState } from 'react';
import { Check, Edit2, Trash2 } from 'lucide-react';

interface SwipeableRowProps {
  children: React.ReactNode;
  onSwipeComplete?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  completed?: boolean;
}

const MAX_LEFT_REVEAL = 112;
const COMPLETE_THRESHOLD = 72;

/**
 * Lightweight, touch-friendly swipe row for planner tasks.
 * - Swipe right -> toggle completed (with crisp accessible fallback in card footer).
 * - Swipe left -> reveal Edit / Delete actions.
 * - Vertical scrolls pass through naturally without hijacking.
 * - Stops horizontal propagation so parent tab-swipe never fires accidentally.
 */
export const SwipeableRow: React.FC<SwipeableRowProps> = ({
  children,
  onSwipeComplete,
  onEdit,
  onDelete,
  completed = false,
}) => {
  const startX = useRef(0);
  const startY = useRef(0);
  const tracking = useRef<'none' | 'horizontal' | 'vertical'>('none');
  const [offsetX, setOffsetX] = useState(0);
  const [dragging, setDragging] = useState(false);

  const reset = () => {
    setOffsetX(0);
    setDragging(false);
    tracking.current = 'none';
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    startX.current = touch.clientX;
    startY.current = touch.clientY;
    tracking.current = 'none';
    setDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - startX.current;
    const dy = touch.clientY - startY.current;

    if (tracking.current === 'none') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      tracking.current = Math.abs(dx) > Math.abs(dy) * 1.4 ? 'horizontal' : 'vertical';
    }
    if (tracking.current !== 'horizontal') return;

    e.stopPropagation(); // prevent parent tab swipe
    const clamped = Math.max(-MAX_LEFT_REVEAL - 16, Math.min(COMPLETE_THRESHOLD + 24, dx));
    setOffsetX(clamped);
  };

  const handleTouchEnd = () => {
    setDragging(false);
    if (tracking.current === 'horizontal') {
      if (offsetX >= COMPLETE_THRESHOLD && onSwipeComplete) {
        onSwipeComplete();
        setOffsetX(0);
      } else if (offsetX <= -56 && (onEdit || onDelete)) {
        setOffsetX(-MAX_LEFT_REVEAL);
      } else {
        setOffsetX(0);
      }
    }
    tracking.current = 'none';
  };

  return (
    <div className="relative rounded-2xl overflow-hidden" data-no-tab-swipe="true">
      {/* Left-side reveal: complete / undo */}
      {offsetX > 0 && (
        <div
          className="absolute inset-y-0 left-0 flex items-center pl-4 bg-bg-elevated border border-border-strong rounded-l-2xl"
          style={{ width: `${Math.max(offsetX + 16, 80)}px` }}
          aria-hidden="true"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-text-primary">
            <Check className={`w-4 h-4 ${offsetX >= COMPLETE_THRESHOLD ? 'opacity-100 scale-110' : 'opacity-50'} transition-all`} />
            <span>{completed ? 'Undo' : 'Done'}</span>
          </div>
        </div>
      )}

      {/* Right-side reveal: edit / delete */}
      {offsetX < 0 && (onEdit || onDelete) && (
        <div
          className="absolute inset-y-0 right-0 flex items-stretch bg-bg-elevated border border-border-strong rounded-r-2xl"
          style={{ width: `${MAX_LEFT_REVEAL}px` }}
        >
          {onEdit && (
            <button
              type="button"
              onClick={() => {
                reset();
                onEdit();
              }}
              className="flex-1 flex flex-col items-center justify-center gap-1 text-[10px] text-text-secondary hover:text-text-primary"
              aria-label="Edit task"
            >
              <Edit2 className="w-3.5 h-3.5" />
              Edit
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={() => {
                reset();
                onDelete();
              }}
              className="flex-1 flex flex-col items-center justify-center gap-1 text-[10px] text-text-primary hover:bg-white/10"
              aria-label="Delete task"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          )}
        </div>
      )}

      {/* Foreground task card */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onClick={() => {
          if (offsetX !== 0) reset();
        }}
        style={{
          transform: offsetX !== 0 ? `translateX(${offsetX}px)` : undefined,
          transition: dragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {children}
      </div>
    </div>
  );
};
