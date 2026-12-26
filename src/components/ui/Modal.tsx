import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
}

// Reference counter so stacked modals safely lock & restore body scrolling
let openModalCount = 0;
let savedBodyOverflow = '';

interface ViewportBox {
  top: number;
  height: number;
}

function readVisualViewport(): ViewportBox {
  if (typeof window === 'undefined') {
    return { top: 0, height: 800 };
  }
  const vv = window.visualViewport;
  if (vv) {
    return {
      top: Math.max(0, Math.round(vv.offsetTop)),
      height: Math.max(240, Math.round(vv.height)),
    };
  }
  return {
    top: 0,
    height: Math.max(240, window.innerHeight || 800),
  };
}

/**
 * Viewport-anchored, portal-rendered modal dialog.
 * Fixes vertical drift on mobile phones and Android WebView keyboards by:
 * 1. Rendering into `document.body` via React Portal (escaping ancestor transforms/overflows).
 * 2. Tracking `window.visualViewport` (`offsetTop` & `height`) so the modal stays visually
 *    centered in the available viewport even while the soft keyboard is open.
 * 3. Locking background body scroll safely across nested modals.
 * 4. Resetting internal scroll position on every open.
 * 5. Supporting a pinned `footer` so Save / Cancel remain reachable at all times.
 */
export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidthClass = 'max-w-md',
}) => {
  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<ViewportBox>(() => readVisualViewport());

  // Escape key & scroll lock
  useEffect(() => {
    if (!open) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);

    if (openModalCount === 0) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openModalCount += 1;

    return () => {
      window.removeEventListener('keydown', onKey);
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = savedBodyOverflow;
      }
    };
  }, [open, onClose]);

  // Track visual viewport (keyboard open/close, orientation change, browser bar resize)
  useEffect(() => {
    if (!open) return;
    const sync = () => setViewport(readVisualViewport());
    sync();

    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', sync);
      vv.addEventListener('scroll', sync);
    }
    window.addEventListener('resize', sync);

    // Reset internal scroll position on every fresh open
    requestAnimationFrame(() => {
      if (scrollBodyRef.current) scrollBodyRef.current.scrollTop = 0;
    });

    return () => {
      if (vv) {
        vv.removeEventListener('resize', sync);
        vv.removeEventListener('scroll', sync);
      }
      window.removeEventListener('resize', sync);
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const paddingY = 16; // top + bottom breathing margin inside visual viewport
  const maxDialogHeight = Math.max(220, viewport.height - paddingY * 2);

  return createPortal(
    <div
      className="fixed left-0 right-0 z-50 flex items-center justify-center px-4 bg-black/75 backdrop-blur-sm animate-fade-in"
      style={{
        top: `${viewport.top}px`,
        height: `${viewport.height}px`,
      }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      data-modal-backdrop="true"
    >
      <div
        className={`w-full ${maxWidthClass} flex flex-col glass-panel rounded-2xl overflow-hidden animate-modal-enter`}
        style={{
          maxHeight: `${maxDialogHeight}px`,
        }}
        onClick={(e) => e.stopPropagation()}
        data-modal-dialog="true"
      >
        {(title || subtitle) && (
          <div className="flex items-start justify-between gap-3 px-5 py-3.5 border-b border-border-subtle shrink-0">
            <div className="min-w-0">
              {title && (
                <h2 className="text-base font-semibold tracking-tight text-text-primary truncate">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="text-xs text-text-secondary mt-0.5 leading-snug">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full text-text-secondary hover:text-text-primary hover:bg-bg-elevated pressable shrink-0"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div
          ref={scrollBodyRef}
          className="overflow-y-auto overscroll-contain px-5 py-4 flex-1 min-h-0"
        >
          {children}
        </div>

        {footer && (
          <div className="px-5 py-3 border-t border-border-subtle bg-bg-secondary/70 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
