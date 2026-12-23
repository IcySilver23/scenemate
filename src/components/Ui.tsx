import { useEffect, useId, useRef, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, Loader2, RefreshCw, X, type LucideIcon } from 'lucide-react';
import { avatarGradient, initials } from '../lib/format';

export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return <Loader2 className={`spin ${className}`} aria-hidden="true" />;
}

export function LoadingBlock({ label = 'Loading…', className = '' }: { label?: string; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={`flex flex-col items-center justify-center gap-3 py-20 text-sm text-muted ${className}`}>
      <Spinner className="h-6 w-6 text-brand" />
      <span>{label}</span>
    </div>
  );
}

export function PageSkeleton({ cards = 6 }: { cards?: number }) {
  return (
    <div className="page-wrap py-8" role="status" aria-label="Loading content">
      <div className="skeleton h-8 w-52" />
      <div className="skeleton mt-3 h-4 w-80 max-w-full" />
      <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {Array.from({ length: cards }).map((_, i) => (
          <div key={i}>
            <div className="skeleton aspect-[2/3] w-full !rounded-2xl" />
            <div className="skeleton mt-3 h-4 w-4/5" />
            <div className="skeleton mt-2 h-3 w-2/5" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, action, className = '' }: { icon: LucideIcon; title: string; text: string; action?: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col items-center justify-center px-6 py-14 text-center ${className}`}>
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.045] text-brand">
        <Icon size={24} aria-hidden="true" />
      </div>
      <h3 className="font-display mt-5 text-2xl font-medium tracking-[-0.02em] text-cream">{title}</h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/25 bg-danger/10 px-4 py-3 text-sm text-red-100">
      <span className="flex items-start gap-2"><AlertCircle size={17} className="mt-0.5 shrink-0 text-red-300" aria-hidden="true" />{message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn btn-sm btn-secondary">
          <RefreshCw size={13} aria-hidden="true" /> Try again
        </button>
      )}
    </div>
  );
}

export function Avatar({ name, size = 'md', className = '' }: { name: string; size?: 'sm' | 'md' | 'lg' | 'xl'; className?: string }) {
  const sizes = { sm: 'h-8 w-8 text-[11px]', md: 'h-10 w-10 text-xs', lg: 'h-14 w-14 text-base', xl: 'h-20 w-20 text-2xl' };
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white shadow-inner ${sizes[size]} ${className}`}
      style={{ background: avatarGradient(name) }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

export function SectionHeader({ eyebrow, title, subtitle, action, className = '' }: { eyebrow?: string; title: string; subtitle?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={`mb-5 flex items-end justify-between gap-4 ${className}`}>
      <div>
        {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
        <h2 className="section-title">{title}</h2>
        {subtitle && <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  eyebrow?: string;
  children: ReactNode;
  className?: string;
  wide?: boolean;
  hideClose?: boolean;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function Modal({ open, onClose, title, eyebrow, children, className = '', wide = false, hideClose = false }: ModalProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const node = sheetRef.current;
    const focusDialog = () => {
      if (node && !node.contains(document.activeElement)) node.focus({ preventScroll: true });
    };
    const frame = window.requestAnimationFrame(focusDialog);

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = sheetRef.current;
      if (!dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
        .filter((item) => !item.hasAttribute('disabled') && item.getAttribute('aria-hidden') !== 'true' && (item.offsetWidth > 0 || item.offsetHeight > 0 || item === document.activeElement));
      if (items.length === 0) {
        event.preventDefault();
        dialog.focus({ preventScroll: true });
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || active === dialog || !dialog.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialog.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
      if (previousFocus && document.contains(previousFocus)) previousFocus.focus({ preventScroll: true });
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} aria-hidden="true" />
          <div className="modal-host">
            <motion.div
              ref={sheetRef}
              className={`sheet ${wide ? 'md:!w-[min(760px,94vw)]' : ''} ${className}`}
              role="dialog"
              aria-modal="true"
              aria-labelledby={title ? titleId : undefined}
              aria-label={!title ? 'Dialog' : undefined}
              tabIndex={-1}
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ type: 'spring', stiffness: 340, damping: 32 }}
            >
              <div className="sheet-handle md:hidden" aria-hidden="true" />
              {(title || !hideClose) && (
                <div className="mb-4 flex items-start justify-between gap-4">
                  <div>
                    {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
                    {title && <h3 id={titleId} className="font-display text-2xl font-medium leading-tight tracking-[-0.02em] text-cream">{title}</h3>}
                  </div>
                  {!hideClose && (
                    <button type="button" className="btn btn-ghost btn-icon -mr-1 -mt-1 !h-9 !w-9" onClick={onClose} aria-label="Close dialog">
                      <X size={18} aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
              {children}
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
}
