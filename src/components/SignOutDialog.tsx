import { AnimatePresence } from 'framer-motion';
import { Download, RefreshCw } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import { useSignOutStore } from '../store/signOut';

export const SignOutDialog = () => {
  const { unsynced, syncing, syncNow, exportUnsynced, confirmSignOut, cancelSignOut } = useSignOutStore();

  return (
    <AnimatePresence>
      {unsynced !== null && (
        <ConfirmDialog
          title="Some changes haven’t synced"
          confirmLabel="Discard and sign out"
          cancelLabel="Stay signed in"
          onConfirm={() => void confirmSignOut()}
          onCancel={cancelSignOut}
          extra={
            <>
              <button type="button" onClick={() => void syncNow()} disabled={syncing} className="btn btn-primary flex-1">
                <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                {syncing ? 'Syncing…' : 'Sync now'}
              </button>
              <button type="button" onClick={exportUnsynced} className="btn btn-secondary flex-1">
                <Download className="h-4 w-4" aria-hidden="true" />
                Export them
              </button>
            </>
          }
        >
          {unsynced} {unsynced === 1 ? 'change has' : 'changes have'} not reached the server yet. Signing out removes{' '}
          {unsynced === 1 ? 'it' : 'them'} from this device.
        </ConfirmDialog>
      )}
    </AnimatePresence>
  );
};

export default SignOutDialog;
