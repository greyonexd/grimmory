import {ChangeDetectionStrategy, Component, computed, effect, inject, signal} from '@angular/core';
import {RouterLink} from '@angular/router';
import {translateSignal, TranslocoPipe} from '@jsverse/transloco';
import {LucideBookMarked, LucideLibraryBig, LucidePlus, LucideSparkles} from '@lucide/angular';
import {injectQuery} from '@tanstack/angular-query';

import {facetQueryParams} from '../../core/data/browse-query-params';
import {AppPageHeaderComponent} from '../../shared/layout/page-header/app.page-header.component';
import {PageTitleService} from '../../shared/service/page-title.service';
import {DialogLauncherService} from '../../shared/services/dialog-launcher.service';
import {AppButtonComponent} from '../../shared/ui/button/app-button.component';
import {BookMenuComponent} from '../book/components/book-menu/book-menu.component';
import {BookRowComponent} from '../book/components/book-row/book-row.component';
import {type FacetValueMap} from '../book/data/book-query-params';
import {BookQueryService} from '../book/data/book-query.service';
import {BookDialogHelperService} from '../book/service/book-dialog-helper.service';
import {BookNavigationService} from '../book/service/book-navigation.service';
import {LibraryService} from '../book/service/library.service';
import {UserService} from '../settings/user-management/user.service';
import {ShelfQueryService} from '../shelf/data/shelf-query.service';

const PENDING: FacetValueMap = {read_status: {include: ['UNREAD', 'UNSET'], exclude: []}};

@Component({
  selector: 'app-catalog-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppButtonComponent, AppPageHeaderComponent, BookMenuComponent, BookRowComponent,
    LucideBookMarked, LucideLibraryBig, LucidePlus, LucideSparkles, RouterLink, TranslocoPipe],
  templateUrl: './catalog-page.component.html',
  styleUrl: './catalog-page.component.scss',
})
export class CatalogPageComponent {
  private readonly books = inject(BookQueryService);
  private readonly shelfSource = inject(ShelfQueryService);
  private readonly user = inject(UserService).currentUser;
  private readonly title = translateSignal('catalog.title');
  private readonly pageTitle = inject(PageTitleService);
  protected readonly libraries = inject(LibraryService);
  protected readonly dialogs = inject(DialogLauncherService);
  protected readonly bookDialogs = inject(BookDialogHelperService);
  protected readonly navigation = inject(BookNavigationService);
  protected readonly header = computed(() => ({title: this.title()}));
  protected readonly canAdd = computed(() => this.user()?.permissions.admin || this.user()?.permissions.canManageLibrary);

  protected readonly shelves = injectQuery(() => this.shelfSource.shelves());
  protected readonly magicShelves = injectQuery(() => this.shelfSource.magicShelves());
  protected readonly expanded = signal(false);
  protected readonly shelfLinks = computed(() => [
    ...(this.shelves.data() ?? [])
      .filter(s => s.userId === this.user()?.id && !(s.name === 'Kobo' && s.icon === 'pi pi-tablet'))
      .map(s => ({name: s.name, route: '/shelf', id: s.id})),
    ...(this.magicShelves.data() ?? []).map(s => ({name: s.name, route: '/magic-shelf', id: s.id})),
  ]);
  protected readonly visibleShelves = computed(() => this.expanded() ? this.shelfLinks() : this.shelfLinks().slice(0, 4));
  protected readonly pending = injectQuery(() => this.books.page({
    facets: PENDING, sort: [{key: 'addedOn', direction: 'desc'}], size: 20,
  }));
  protected readonly cards = computed(() => (this.pending.data()?.content ?? []).map(book => ({book})));
  protected readonly cardIds = computed(() => this.cards().map(card => card.book.id));
  protected readonly pendingParams = {...facetQueryParams(PENDING), sort: '-addedOn'};
  protected readonly genres = injectQuery(() => this.books.facet('genre', {facets: {}}, '', {size: 8}));
  protected readonly genreLinks = computed(() => (this.genres.data()?.values ?? []).map(genre => ({
    name: genre.title || genre.value,
    params: facetQueryParams({genre: {include: [genre.value], exclude: []}}),
  })));

  constructor() {
    effect(() => this.pageTitle.setPageTitle(this.title()));
  }
}
