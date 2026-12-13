import {inject, Service} from '@angular/core';
import {QueryClient} from '@tanstack/angular-query';
import {firstValueFrom} from 'rxjs';
import {ShelfService} from '../book/service/shelf.service';
import {ShelfQueryService} from '../shelf/data/shelf-query.service';
import {UserService} from '../settings/user-management/user.service';

export const WISHLIST_SHELF = 'Quiero Leer - Sin ejemplar';
export const ACQUIRED_SHELF = 'Quiero Leer - Adquirido';

@Service()
export class CatalogShelvesService {
  private readonly shelves = inject(ShelfService);
  private readonly source = inject(ShelfQueryService);
  private readonly client = inject(QueryClient);
  private readonly user = inject(UserService).currentUser;

  async ensureOwnedShelf(name: string): Promise<number> {
    const userId = this.user()?.id;
    if (userId == null) throw new Error('No current user');
    const find = async () => {
      const shelves = await this.client.query({...this.source.shelves(), staleTime: 0});
      return shelves.find(s => s.userId === userId && s.name === name)?.id;
    };
    const existing = await find();
    if (existing != null) return existing;
    try {
      const shelf = await firstValueFrom(this.shelves.createShelf({name, icon: 'bookmark', iconType: 'LUCIDE', publicShelf: false}));
      if (shelf.id != null) return shelf.id;
    } catch (error) {
      // Another tab may have created the same personal shelf.
      const id = await find();
      if (id != null) return id;
      throw error;
    }
    throw new Error('Missing shelf ID');
  }
}
