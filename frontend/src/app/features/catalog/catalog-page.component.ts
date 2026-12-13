import {ChangeDetectionStrategy, Component, computed, effect, inject} from '@angular/core';
import {RouterLink} from '@angular/router';
import {translateSignal, TranslocoPipe} from '@jsverse/transloco';
import {LucidePlus} from '@lucide/angular';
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

const READING: FacetValueMap = {read_status: {include: ['READING', 'RE_READING'], exclude: []}};

@Component({
  selector: 'app-catalog-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppButtonComponent, AppPageHeaderComponent, BookMenuComponent, BookRowComponent,
    LucidePlus, RouterLink, TranslocoPipe],
  templateUrl: './catalog-page.component.html',
  host: {class: 'block'},
})
export class CatalogPageComponent {
  private readonly books = inject(BookQueryService);
  private readonly user = inject(UserService).currentUser;
  private readonly title = translateSignal('catalog.title');
  private readonly pageTitle = inject(PageTitleService);
  protected readonly libraries = inject(LibraryService);
  protected readonly dialogs = inject(DialogLauncherService);
  protected readonly bookDialogs = inject(BookDialogHelperService);
  protected readonly navigation = inject(BookNavigationService);
  protected readonly header = computed(() => ({title: this.title()}));
  protected readonly canAdd = computed(() => this.user()?.permissions.admin || this.user()?.permissions.canManageLibrary);

  protected readonly canWishlist = computed(() => this.canAdd() && (this.user()?.permissions.admin || this.user()?.permissions.canEditMetadata));

  protected readonly reading = injectQuery(() => this.books.page({
    facets: READING, sort: [{key: 'addedOn', direction: 'desc'}], size: 20,
  }));
  protected readonly cards = computed(() => (this.reading.data()?.content ?? []).map(book => ({book})));
  protected readonly cardIds = computed(() => this.cards().map(card => card.book.id));
  protected readonly readingParams = {...facetQueryParams(READING), sort: '-addedOn'};

  constructor() {
    effect(() => this.pageTitle.setPageTitle(this.title()));
  }
}
