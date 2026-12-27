// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import ConfirmDialog from './ConfirmDialog';
import RichTextEditor from './RichTextEditor';
import NoteGrid from './NoteGrid';
import AccountMenu from './navbar/AccountMenu';
import FilterToolbar from './dashboard/FilterToolbar';

afterEach(cleanup);

const Opener = ({ removesTrigger = false }: { removesTrigger?: boolean }) => {
  const [open, setOpen] = useState(false);
  const [gone, setGone] = useState(false);
  return (
    <main id="main-content" tabIndex={-1}>
      {!gone && <button onClick={() => setOpen(true)}>Open</button>}
      {open && (
        <ConfirmDialog
          title="Sure?"
          confirmLabel="Yes"
          onConfirm={() => {
            setOpen(false);
            setGone(removesTrigger);
          }}
          onCancel={() => setOpen(false)}
        >
          body
        </ConfirmDialog>
      )}
    </main>
  );
};

const openDialog = () => {
  const trigger = screen.getByRole('button', { name: 'Open' });
  trigger.focus();
  fireEvent.click(trigger);
  act(() => screen.getByRole('button', { name: 'Cancel' }).focus());
  return trigger;
};

describe('closing a confirmation dialog', () => {
  it('returns focus to the control that opened it', () => {
    render(<Opener />);
    const trigger = openDialog();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.activeElement).toBe(trigger);
  });

  it('moves focus to the main region when that control is gone', () => {
    render(<Opener removesTrigger />);
    openDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expect(document.activeElement?.id).toBe('main-content');
  });
});

describe('formatting toolbar', () => {
  it('is a single tab stop that arrow keys, Home and End move within', () => {
    render(<RichTextEditor value="<p></p>" onChange={() => undefined} />);
    const toolbar = screen.getByRole('toolbar');
    const buttons = [...toolbar.querySelectorAll('button')];
    const stops = () => buttons.filter((b) => b.tabIndex === 0);
    expect(stops()).toEqual([buttons[0]]);

    act(() => buttons[0].focus());
    fireEvent.keyDown(buttons[0], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(buttons[1]);
    expect(stops()).toEqual([buttons[1]]);

    fireEvent.keyDown(buttons[1], { key: 'End' });
    expect(document.activeElement).toBe(buttons[buttons.length - 1]);
    fireEvent.keyDown(buttons[buttons.length - 1], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(buttons[0]);
  });
});

describe('account menu', () => {
  it('closes when focus moves elsewhere', () => {
    render(
      <MemoryRouter>
        <AccountMenu />
        <button>Elsewhere</button>
      </MemoryRouter>,
    );
    const trigger = screen.getByRole('button', { name: 'User account menu' });
    act(() => trigger.focus());
    fireEvent.click(trigger);
    act(() => screen.getByRole('button', { name: 'Elsewhere' }).focus());
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('filtering the list', () => {
  const toolbar = (searchQuery: string, totalNotes: number) => (
    <FilterToolbar
      searchQuery={searchQuery}
      onSearchChange={() => undefined}
      sortKey="updatedAt"
      onSortChange={() => undefined}
      allTags={[]}
      activeTag={null}
      onTagClick={() => undefined}
      onClearTag={() => undefined}
      totalNotes={totalNotes}
    />
  );

  it('announces how many notes are shown, and stays quiet without a filter', () => {
    const view = render(toolbar('', 4));
    expect(screen.getByRole('status').textContent).toBe('');
    view.rerender(toolbar('trip', 1));
    expect(screen.getByRole('status').textContent).toBe('1 note shown');
  });
});

describe('deleting a note from the list', () => {
  const note = (id: string) => ({ id, title: id, content: '', tags: [], isFavorite: false, createdAt: '2026-01-01', updatedAt: '2026-01-01' });
  const nothing = () => undefined;
  const Grid = () => {
    const [notes, setNotes] = useState(['first', 'middle', 'last'].map(note));
    return (
      <NoteGrid
        notes={notes}
        activeTag={null}
        onDelete={(id) => setNotes((all) => all.filter((n) => n.id !== id))}
        onToggleFavorite={nothing}
        onOpen={nothing}
        onTagClick={nothing}
      />
    );
  };
  const deleteCard = (position: number) => {
    const button = screen.getAllByRole('button', { name: 'Delete' })[position];
    act(() => button.focus());
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('button', { name: 'Delete note' }));
  };

  it('carries on from the next note', () => {
    render(<Grid />);
    deleteCard(1);
    expect(document.activeElement?.textContent).toBe('last');
  });

  it('falls back to the previous note at the end of the list', () => {
    render(<Grid />);
    deleteCard(2);
    expect(document.activeElement?.textContent).toBe('middle');
  });
});
