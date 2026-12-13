import {Component, computed, inject, input, linkedSignal, output, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {TranslocoDirective} from '@jsverse/transloco';
import {InputText} from '@openng/optimus-ui/inputtext';
import {injectQuery} from '@tanstack/angular-query';
import {firstValueFrom} from 'rxjs';
import {LanguageResolverService} from '../../shared/service/language-resolver.service';
import {CoverComponent} from '../../shared/components/cover/cover.component';
import {MetadataCatalogService} from '../../shared/metadata/metadata-catalog.service';
import {AppButtonComponent} from '../../shared/ui/button/app-button.component';
import {Book} from '../book/model/book.model';
import {BookMetadataManageService} from '../book/service/book-metadata-manage.service';
import {BookService} from '../book/service/book.service';
import {MetadataSourceQueryService} from '../metadata/sources/metadata-source-query.service';
import type {MetadataSearchParams, MetadataSearchResult} from '../metadata/sources/metadata-source-query.models';
import {UserService} from '../settings/user-management/user.service';
import {editionIsbn, editionUpdate, rankedEditions} from './catalog-edition';
import {ACQUIRED_SHELF, CatalogShelvesService, WISHLIST_SHELF} from './catalog-shelves.service';

@Component({
  selector: 'app-edition-search',
  imports: [AppButtonComponent, CoverComponent, FormsModule, InputText, TranslocoDirective],
  templateUrl: './edition-search.component.html',
})
export class EditionSearchComponent {
  readonly book = input.required<Book>();
  readonly saved = output<void>();
  private readonly sources = inject(MetadataSourceQueryService);
  private readonly books = inject(BookService);
  private readonly metadata = inject(BookMetadataManageService);
  private readonly shelves = inject(CatalogShelvesService);
  private readonly languages = inject(LanguageResolverService);
  private readonly providers = inject(MetadataCatalogService);
  private readonly user = inject(UserService).currentUser;
  protected readonly rawIsbn = linkedSignal(() => this.book().metadata?.isbn13 || this.book().metadata?.isbn10 || '');
  protected readonly search = signal<MetadataSearchParams | null>(null);
  protected readonly query = injectQuery(() => ({
    ...this.sources.prospective(this.search() ?? {bookId: 0, providers: []}),
    enabled: !!this.search(),
  }));
  protected readonly isbn = computed(() => editionIsbn(this.rawIsbn()));
  protected readonly results = computed(() => rankedEditions(this.query.data() ?? [], this.search()?.isbn ?? '', this.book().metadata?.title));
  protected readonly selected = signal<MetadataSearchResult | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly noProviders = computed(() => !this.sources.providersLoading() && !this.sources.enabledProviders().length);
  protected readonly providersLoading = this.sources.providersLoading;
  protected readonly wishShelf = computed(() => this.wishlistId(this.book()));
  protected readonly pendingMove = signal<{bookId: number; from: number; to: number} | null>(null);

  private wishlistId(book: Book) {
    return book.shelves?.find(s => s.userId === this.user()?.id && s.name === WISHLIST_SHELF)?.id;
  }

  protected readonly nonempty = (value: string | undefined) => !!value;
  protected plainText(text: string) { return text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }

  protected languageLabel(language?: string) {
    const raw = language?.split(';')[0]?.trim();
    return this.languages.resolve(raw)?.displayName ?? language;
  }

  providerLabel(result: MetadataSearchResult) {
    return this.providers.provider(result.provider)?.labelKey ?? result.provider;
  }

  setIsbn(value: string) {
    this.rawIsbn.set(value);
    this.search.set(null);
    this.selected.set(null);
    this.error.set('');
  }

  find() {
    const isbn = this.isbn();
    if (!isbn) { this.error.set('edition.invalidIsbn'); return; }
    const providers = this.sources.enabledProviders().map(p => p.id);
    if (!providers.length || this.saving() || this.pendingMove()) return;
    this.error.set('');
    this.selected.set(null);
    if (this.search()?.isbn === isbn) {
      void this.query.refetch();
    } else {
      this.search.set({bookId: this.book().id, isbn, providers});
    }
  }

  async apply() {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    try {
      if (!this.pendingMove()) {
        const record = this.selected();
        const isbn = this.search()?.isbn;
        if (!record || !isbn || !this.results().some(r => r.record === record)) return;
        const book = await this.books.fetchFreshBookDetail(this.book().id, true);
        if (!book.metadata) throw new Error('Missing book metadata');
        const update = editionUpdate(book.metadata, record, isbn);
        const from = this.wishlistId(book);
        const to = from == null ? null : await this.shelves.ensureOwnedShelf(ACQUIRED_SHELF);
        await firstValueFrom(this.metadata.updateBookMetadata(book.id, update, false, 'REPLACE_WHEN_PROVIDED'));
        if (from != null && to != null) this.pendingMove.set({bookId: book.id, from, to});
      }
      const move = this.pendingMove();
      if (move) {
        await firstValueFrom(this.books.updateBookShelves(new Set([move.bookId]), new Set([move.to]), new Set([move.from])));
        this.pendingMove.set(null);
      }
      this.saved.emit();
    } catch (e) {
      this.error.set(this.pendingMove() ? 'edition.moveFailed' : e instanceof Error && e.message === 'edition.isbnLocked' ? e.message : 'edition.saveFailed');
    } finally {
      this.saving.set(false);
    }
  }
}
