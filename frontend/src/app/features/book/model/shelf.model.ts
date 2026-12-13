import {SortOption} from './sort.model';
import {IconType} from '../../../shared/icons/icon-selection';

export type ShelfSystemKey = 'kobo';

export interface Shelf {
  id?: number;
  name: string;
  icon?: string | null;
  iconType?: IconType | null;
  sort?: SortOption;
  publicShelf?: boolean;
  userId?: number;
  bookCount?: number;
  systemKey?: ShelfSystemKey | null;
}

export function isCatalogShelf(shelf: Pick<Shelf, 'name' | 'icon' | 'systemKey'>): boolean {
  return shelf.systemKey !== 'kobo' && !(shelf.name === 'Kobo' && shelf.icon === 'pi pi-tablet');
}

export function localizedShelf<T extends Pick<Shelf, 'name' | 'icon' | 'iconType'>>(shelf: T, favorites: string): T {
  // The backend seeds this name and icon together, including for existing accounts.
  return shelf.name === 'Favorites' && shelf.icon === 'heart' && shelf.iconType === 'LUCIDE'
    ? {...shelf, name: favorites}
    : shelf;
}
