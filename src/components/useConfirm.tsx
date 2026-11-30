import { useRef, useState, type ReactNode } from 'react';
import ConfirmDialog from './ConfirmDialog';

type Opts = { title: string; body: ReactNode; confirmLabel?: string; danger?: boolean };

/** Pengganti window.confirm: `if (!(await ask({...}))) return;` lalu render `{dialog}` di komponen. */
export function useConfirm() {
  const [opts, setOpts] = useState<Opts | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const ask = (o: Opts) => new Promise<boolean>((resolve) => { resolver.current = resolve; setOpts(o); });
  const close = (v: boolean) => { resolver.current?.(v); resolver.current = null; setOpts(null); };
  const dialog = opts ? (
    <ConfirmDialog title={opts.title} confirmLabel={opts.confirmLabel || 'Hapus'} danger={opts.danger !== false} onConfirm={() => close(true)} onClose={() => close(false)}>
      {opts.body}
    </ConfirmDialog>
  ) : null;
  return { ask, dialog };
}
