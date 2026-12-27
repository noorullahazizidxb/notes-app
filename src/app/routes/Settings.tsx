import { useRef, useState, type ReactNode } from 'react';
import { Database, Download, LogOut, Monitor, MoonStar, Palette, Sun, Upload, User, type LucideIcon } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { isNetworkFailure } from '../../lib/notesApi';
import { useNotesStore, type ThemeMode } from '../../store/notesStore';
import { useAuthStore } from '../../store/authStore';
import { useSignOutStore } from '../../store/signOut';
import { downloadNotes } from '../../utils/exportNotes';
import SyncBadge from '../../components/SyncBadge';
import GoogleConnection from '../../components/settings/GoogleConnection';

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string; description: string; icon: LucideIcon }> = [
  { value: 'light', label: 'Light theme', description: 'Blue and violet on white.', icon: Sun },
  { value: 'dark', label: 'Dark theme', description: 'Amber on charcoal.', icon: MoonStar },
  { value: 'system', label: 'System match', description: 'Follow your device setting.', icon: Monitor },
];

const Panel = ({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) => (
  <section className="surface-card min-w-0 space-y-4 p-5 sm:p-6">
    <div className="flex items-center gap-2">
      <Icon className="h-5 w-5 text-accent" aria-hidden="true" />
      <h2 className="font-display text-xl font-bold text-text">{title}</h2>
    </div>
    {children}
  </section>
);

export const Settings = () => {
  const { theme, setTheme, dataMode, notes } = useNotesStore();
  const user = useAuthStore((s) => s.user);
  const requestSignOut = useSignOutStore((s) => s.requestSignOut);
  const importRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);

  const handleExport = () => {
    downloadNotes(notes);
    toast.success(`Exported ${notes.length} notes.`);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new Error('That file is larger than 5 MB.');
      let parsed: unknown;
      try {
        parsed = JSON.parse(await file.text());
      } catch {
        throw new Error('That file is not valid JSON.');
      }
      const list = Array.isArray(parsed) ? parsed : (parsed as { notes?: unknown } | null)?.notes;
      if (!Array.isArray(list)) throw new Error('The file must contain a list of notes.');
      if (list.length === 0) throw new Error('No notes found in that file.');

      // Notes the server cannot read are counted in the summary; the rest are still imported.
      const { imported, skipped, failed } = await useNotesStore.getState().importBackup(list);
      const summary = `Imported ${imported} · skipped ${skipped}${failed > 0 ? ` · ${failed} failed` : ''}`;
      if (imported === 0 && failed > 0) toast.error(`${summary}. Notes can be up to 60,000 characters.`);
      else toast.success(summary);
    } catch (error) {
      toast.error(
        isNetworkFailure(error) ? 'You appear to be offline. Connect to the internet to import a backup.' : error instanceof Error ? error.message : 'Import failed.',
      );
    } finally {
      setImporting(false);
      if (importRef.current) importRef.current.value = '';
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      <header className="surface-card space-y-2 rounded-3xl p-5 sm:p-8">
        <h1 className="font-display text-3xl font-bold text-text">Settings</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-text-muted">Appearance, your account and your data.</p>
      </header>

      <div className="grid min-w-0 gap-5 lg:grid-cols-2">
        <Panel icon={Palette} title="Appearance">
          <div className="space-y-2.5">
            {THEME_OPTIONS.map(({ value, label, description, icon: Icon }) => {
              const isSelected = theme === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setTheme(value)}
                  className={`flex w-full items-start gap-3.5 rounded-xl border p-3.5 text-left transition ${
                    isSelected
                      ? 'border-accent bg-accent/10'
                      : 'border-border hover:border-accent/40 hover:bg-paper-elevated'
                  }`}
                >
                  <span
                    className={`mt-0.5 rounded-lg p-2 ${
                      isSelected ? 'bg-accent text-accent-text' : 'bg-paper-elevated text-text-muted'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-text">{label}</span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-text-muted">{description}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </Panel>

        <Panel icon={User} title="Account">
          <dl className="space-y-2 rounded-xl border border-border bg-paper-elevated p-4">
            <div>
              <dt className="text-xs font-medium text-text-muted">Name</dt>
              <dd className="break-words text-sm font-semibold text-text">{user?.name ?? 'Not set'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-text-muted">Email</dt>
              <dd className="break-all text-sm text-text">{user?.email}</dd>
            </div>
          </dl>

          <GoogleConnection />

          <button
            type="button"
            onClick={() => void requestSignOut()}
            className="btn border border-rose-600/40 text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </Panel>

        <Panel icon={Database} title="Sync">
          <SyncBadge />
          <p className="text-sm leading-relaxed text-text-muted">
            {dataMode === 'api'
              ? 'Your notes are stored in your account and available on your other devices.'
              : 'The server can’t be reached. Changes are kept in this browser and sync when it is back.'}
          </p>
        </Panel>

        <Panel icon={Download} title="Backup">
          <p className="text-sm text-text-muted">Download your notes as a JSON file, or import a backup.</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={handleExport} disabled={notes.length === 0} className="btn btn-primary">
              <Download className="h-4 w-4" aria-hidden="true" />
              Export notes {notes.length > 0 ? `(${notes.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              disabled={importing}
              className="btn btn-secondary"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              {importing ? 'Importing…' : 'Import JSON'}
            </button>
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => void handleImport(e)}
            />
          </div>
        </Panel>
      </div>
    </div>
  );
};

export default Settings;
