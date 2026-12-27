import ConfirmDialog from './ConfirmDialog';

type DeleteConfirmModalProps = {
  title: string;
  onConfirm: () => void;
  onCancel: () => void;
};

export const DeleteConfirmModal = ({ title, onConfirm, onCancel }: DeleteConfirmModalProps) => (
  <ConfirmDialog title="Delete this note?" confirmLabel="Delete note" onConfirm={onConfirm} onCancel={onCancel}>
    <span className="font-semibold text-text">“{title}”</span> will be permanently removed. This action cannot be undone.
  </ConfirmDialog>
);

export default DeleteConfirmModal;
