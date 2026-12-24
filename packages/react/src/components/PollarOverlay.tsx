'use client';

import { useEffect, useRef, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface PollarOverlayProps {
  style?: CSSProperties;
  /**
   * Closes the modal: a click on the backdrop and the Escape key both call it. Absent while the
   * modal cannot be closed (a signature or a submit in flight, a prompt that must be answered).
   */
  onClick?: (() => void) | undefined;
  children: ReactNode;
}

/** The overlays on screen, bottom first: only the last one answers the keyboard. */
const openOverlays: HTMLElement[] = [];
/** The page's own `overflow` while the first overlay holds its scroll. */
let pageOverflow: string | null = null;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * What makes the backdrop a modal for the keyboard: focus moves into it and comes back to where it
 * was, Tab stays inside, Escape closes it when it can be closed, and the page behind does not scroll.
 * With one Pollar modal over another only the top one answers.
 */
function OverlayLayer({ style, onClick, children }: PollarOverlayProps) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClick);
  close.current = onClick;

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const previous = document.activeElement as HTMLElement | null;
    openOverlays.push(node);
    if (openOverlays.length === 1) {
      pageOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    // A field that asked for focus (autoFocus) keeps it.
    if (!node.contains(document.activeElement)) node.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (openOverlays[openOverlays.length - 1] !== node) return;
      if (event.key === 'Escape') {
        // A control inside that used the key (an open list) marks it handled.
        if (event.defaultPrevented || !close.current) return;
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE));
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!first || !last) {
        event.preventDefault();
      } else if (!node.contains(active)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && (active === first || active === node)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      openOverlays.splice(openOverlays.indexOf(node), 1);
      if (openOverlays.length === 0) {
        document.body.style.overflow = pageOverflow ?? '';
        pageOverflow = null;
      }
      if (previous?.isConnected && typeof previous.focus === 'function') previous.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div ref={ref} className="pollar-overlay" data-react-aria-top-layer="true" tabIndex={-1} style={style} onClick={onClick}>
      {children}
    </div>
  );
}

const noSubscription = () => () => {};

/**
 * The fixed backdrop every Pollar modal sits on, rendered straight into
 * `document.body`. A host modal from React Aria (HeroUI), Radix or Headless UI
 * makes everything outside itself `inert` or `aria-hidden` while it is open; a
 * Pollar prompt rendered inside the host's root would show on top of it and
 * take no clicks, and a signature started from that host modal would wait on a
 * prompt nobody can answer. A direct child of body is outside the host's
 * subtree, and `data-react-aria-top-layer` tells React Aria to leave it
 * reachable: it skips the node when hiding, and neither its focus trap nor its
 * outside-click dismissal treats an interaction inside as leaving the modal.
 *
 * React events still bubble through the React tree, so a nested Pollar modal
 * behaves as it did when it was rendered inline.
 */
export function PollarOverlay({ style, onClick, children }: PollarOverlayProps) {
  // False while hydrating server markup, true on any client render: the server
  // has no body to portal into, and rendering nothing there keeps hydration
  // from comparing an inline overlay against a portal.
  const canPortal = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  if (!canPortal) return null;
  return createPortal(
    <OverlayLayer {...(style && { style })} onClick={onClick}>
      {children}
    </OverlayLayer>,
    document.body,
  );
}
