import { LogOut } from 'lucide-react';
import { useSignOutStore } from '../../store/signOut';
import ThemeToggle from '../ThemeToggle';

type DrawerFooterProps = {
  onClose: () => void;
};

export const DrawerFooter = ({ onClose }: DrawerFooterProps) => {
  const requestSignOut = useSignOutStore((s) => s.requestSignOut);

  const handleLogout = () => {
    onClose();
    void requestSignOut();
  };

  return (
    <div className="space-y-4 border-t border-border pt-4">
      <div className="space-y-2">
        <p className="text-xs font-medium text-text-muted">Appearance</p>
        <ThemeToggle className="w-full justify-between" />
      </div>

      <button
        type="button"
        onClick={handleLogout}
        className="btn w-full border border-rose-500/30 text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" />
        <span>Sign out</span>
      </button>
    </div>
  );
};

export default DrawerFooter;
