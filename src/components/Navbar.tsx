import { Link, useNavigate } from 'react-router-dom';
import { Menu, Plus } from 'lucide-react';
import { useNotesStore } from '../store/notesStore';
import BrandLogo from './BrandLogo';
import ThemeToggle from './ThemeToggle';
import SkipLink from './navbar/SkipLink';
import NavLinks from './navbar/NavLinks';
import SyncBadge from './SyncBadge';
import AccountMenu from './navbar/AccountMenu';

export const Navbar = () => {
  const navigate = useNavigate();
  const { setDrawerOpen, drawerOpen } = useNotesStore();

  return (
    <>
      <SkipLink />
      <header className="sticky top-0 z-40 border-b border-border bg-nav-bg/90 backdrop-blur-md transition-colors">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          {/* Left Zone: Mobile toggle + Brand Logo */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              id="mobile-drawer-trigger"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              aria-controls="mobile-drawer"
              className="icon-btn text-text lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <Link
              to="/notes"
              aria-label="DevMinds Notes home"
              className="flex min-h-[40px] items-center rounded-lg"
            >
              <BrandLogo className="h-8 sm:h-9" />
            </Link>
          </div>

          {/* Middle Zone: Desktop Navigation */}
          <NavLinks className="hidden lg:flex items-center gap-1" />

          {/* Right Zone: DataMode Badge + ThemeToggle + New Note + Account */}
          <div className="flex items-center gap-2 sm:gap-3">
            <SyncBadge compactBelowSm />

            {/* Theme Toggle (3-way Light/Dark/System) */}
            <div className="hidden lg:block">
              <ThemeToggle compact />
            </div>

            {/* New Note Button */}
            <button
              type="button"
              onClick={() => navigate('/editor')}
              aria-label="New note"
              className="btn btn-primary btn-sm min-w-10 px-2.5 sm:px-3.5"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">New note</span>
            </button>

            {/* Account Menu */}
            <AccountMenu />
          </div>
        </div>
      </header>
    </>
  );
};

export default Navbar;
