import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Modal, Spinner } from './Ui';
import type { MovieSession } from '../types';

interface DeleteRoomDialogProps {
  session: MovieSession | null;
  open: boolean;
  onClose: () => void;
  onDeleted?: () => void;
}

export function DeleteRoomDialog({ session, open, onClose, onDeleted }: DeleteRoomDialogProps) {
  const { deleteSession, notify } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function close() {
    if (busy) return;
    setError('');
    onClose();
  }

  async function handleDelete() {
    if (!session || busy) return;
    setBusy(true);
    setError('');
    try {
      await deleteSession(session.id);
      notify('Room deleted.', 'success');
      setBusy(false);
      onClose();
      onDeleted?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete this room.');
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={close} eyebrow="Host only" title="Delete this room?">
      {session && (
        <p className="text-[12.5px] leading-relaxed text-muted">
          Room {session.code} and its setup, swipes and presence will be removed for both of you. Completed movie nights stay in History. This cannot be undone.
        </p>
      )}
      {error && <div className="mt-3 rounded-2xl border border-danger/25 bg-danger/10 px-4 py-3 text-[12.5px] text-red-100" role="alert">{error}</div>}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={close} disabled={busy} className="btn btn-ghost">Cancel</button>
        <button type="button" onClick={() => void handleDelete()} disabled={busy} className="btn btn-primary !bg-[#b83246] !text-white">
          {busy ? <Spinner className="h-4 w-4" /> : <Trash2 size={15} />} Delete room
        </button>
      </div>
    </Modal>
  );
}
