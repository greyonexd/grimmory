import { describe, expect, it } from 'vitest';

import { Shelf } from '../../../features/book/model/shelf.model';
import { MagicShelf } from '../../../features/magic-shelf/service/magic-shelf.service';
import { normalizeSortPref } from '../sidebar-sort-preferences';
import {
  buildHomeSection,
  buildMagicShelfSection,
  buildShelfSection,
} from './sidebar-sections';

const translate = (key: string): string => key;

function shelf(overrides: Partial<Shelf> & { name: string }): Shelf {
  return { ...overrides };
}

function magicShelf(overrides: Partial<MagicShelf> & { name: string }): MagicShelf {
  return { filterJson: '{}', ...overrides };
}

describe('normalizeSortPref', () => {
  it('defaults to name/asc and only honors known field/order values', () => {
    expect(normalizeSortPref({}, { field: 'name', order: 'asc' })).toEqual({ field: 'name', order: 'asc' });
    expect(normalizeSortPref({ field: 'id', order: 'desc' }, { field: 'name', order: 'asc' })).toEqual({ field: 'id', order: 'desc' });
    expect(normalizeSortPref({ field: 'bogus', order: 'sideways' }, { field: 'name', order: 'asc' })).toEqual({ field: 'name', order: 'asc' });
  });
});

describe('buildHomeSection', () => {
  it('emits the standard home items and attaches counts only to counted entries', () => {
    const [section] = buildHomeSection(translate, { series: 3, authors: 7 });

    expect(section.id).toBe('home');
    expect(section.expandable).toBe(true);
    expect(section.items?.map((item) => item.id)).toEqual([
      'dashboard', 'allBooks', 'series', 'authors',
    ]);

    const counts = Object.fromEntries(
      (section.items ?? []).map((item) => [item.id, item.bookCount]),
    );
    expect(counts).toEqual({
      dashboard: undefined,
      allBooks: undefined,
      series: 3,
      authors: 7,
    });
  });
});

describe('buildShelfSection', () => {
  const sort = { field: 'name', order: 'asc' } as const;

  it('renders Unshelved even when no shelves are persisted', () => {
    const [section] = buildShelfSection([], sort, translate);

    expect(section.items).toEqual([
      expect.objectContaining({
        id: 'shelfUnshelved',
        routerLink: ['/unshelved-books'],
      }),
    ]);
  });

  it('always renders Unshelved as the first item when shelves exist', () => {
    const shelves = [shelf({ id: 1, name: 'Reading' })];
    const [section] = buildShelfSection(shelves, sort, translate);

    expect(section.items?.[0]).toMatchObject({
      id: 'shelfUnshelved',
      routerLink: ['/unshelved-books'],
    });
  });

  it('omits the device-managed Kobo shelf', () => {
    const shelves = [
      shelf({ id: 1, name: 'Reading' }),
      shelf({ id: 2, name: 'Kobo', systemKey: 'kobo' }),
      shelf({ id: 3, name: 'Archive' }),
    ];
    const [section] = buildShelfSection(shelves, sort, translate);

    expect(section.items?.map((item) => item.label))
      .toEqual(['layout.menu.unshelved', 'Archive', 'Reading']);
  });

  it('keeps the standard ordering when no shelf is marked for pinning', () => {
    const shelves = [
      shelf({ id: 1, name: 'Reading' }),
      shelf({ id: 2, name: 'Kobo' }),
      shelf({ id: 3, name: 'Archive' }),
    ];
    const [section] = buildShelfSection(shelves, sort, translate);

    expect(section.items?.map((item) => item.label))
      .toEqual(['layout.menu.unshelved', 'Archive', 'Kobo', 'Reading']);
  });

});

describe('buildMagicShelfSection', () => {
  const sort = { field: 'name', order: 'asc' } as const;

  it('returns no section when no magic shelves are persisted', () => {
    expect(buildMagicShelfSection([], sort, translate)).toEqual([]);
  });

  it('renders sorted magic shelves with route and icon metadata', () => {
    const shelves = [
      magicShelf({ id: 2, name: 'Beta', icon: 'sparkles', iconType: 'LUCIDE' }),
      magicShelf({ id: 1, name: 'Alpha' }),
    ];

    const [section] = buildMagicShelfSection(shelves, sort, translate);
    expect(section.items).toEqual([
      expect.objectContaining({
        id: 'magicShelf:1', label: 'Alpha', routerLink: ['/magic-shelf/1/books'],
        menuTarget: {type: 'magicShelf', entity: shelves[1]},
      }),
      expect.objectContaining({
        id: 'magicShelf:2', label: 'Beta', icon: 'sparkles', iconType: 'LUCIDE',
        menuTarget: {type: 'magicShelf', entity: shelves[0]},
        routerLink: ['/magic-shelf/2/books'],
      }),
    ]);
  });
});
