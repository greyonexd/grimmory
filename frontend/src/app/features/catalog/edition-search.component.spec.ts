import {signal} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {of, throwError} from 'rxjs';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {createQueryClientHarness} from '../../core/testing/query-testing';
import {MetadataCatalogService} from '../../shared/metadata/metadata-catalog.service';
import {LanguageResolverService} from '../../shared/service/language-resolver.service';
import type {Book} from '../book/model/book.model';
import {BookService} from '../book/service/book.service';
import {BookMetadataManageService} from '../book/service/book-metadata-manage.service';
import type {MetadataSearchParams, MetadataSearchResult} from '../metadata/sources/metadata-source-query.models';
import {MetadataSourceQueryService} from '../metadata/sources/metadata-source-query.service';
import {UserService} from '../settings/user-management/user.service';
import {ACQUIRED_SHELF, CatalogShelvesService, WISHLIST_SHELF} from './catalog-shelves.service';
import {EditionSearchComponent} from './edition-search.component';

describe('saving a physical edition', () => {
  const isbn = '9788437604947';
  const record: MetadataSearchResult = {bookId: 0, provider: 'GoodReads', isbn13: isbn, title: 'Cien años de soledad'};
  const shelf = {id: 14, name: WISHLIST_SHELF, userId: 1, publicShelf: false};
  const book: Book = {id: 7, libraryName: 'Libros', libraryId: 1, metadata: {bookId: 7}, shelves: [shelf]};
  const freshBook = vi.fn(async () => book);
  const updateMetadata = vi.fn(() => of({}));
  const move = vi.fn(() => of([]));
  const destination = vi.fn(async () => 21);

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({providers: [
      ...createQueryClientHarness().providers,
      {provide: BookService, useValue: {fetchFreshBookDetail: freshBook, updateBookShelves: move}},
      {provide: BookMetadataManageService, useValue: {updateBookMetadata: updateMetadata}},
      {provide: CatalogShelvesService, useValue: {ensureOwnedShelf: destination}},
      {provide: MetadataCatalogService, useValue: {}},
      {provide: LanguageResolverService, useValue: {}},
      {provide: UserService, useValue: {currentUser: signal({id: 1})}},
      {provide: MetadataSourceQueryService, useValue: {
        providersLoading: signal(false), enabledProviders: signal([{id: 'GoodReads'}]),
        prospective: (params: MetadataSearchParams) => ({queryKey: ['editions', params], queryFn: async () => [record]}),
      }},
    ]}).overrideComponent(EditionSearchComponent, {set: {template: '', imports: []}});
  });

  async function selectRecord() {
    const fixture = TestBed.createComponent(EditionSearchComponent);
    fixture.componentRef.setInput('book', book);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.setIsbn(isbn);
    component.find();
    await vi.waitFor(() => expect(component['results']()).toHaveLength(1));
    component['selected'].set(component['results']()[0].record);
    return component;
  }

  it('retries only the shelf transfer after the metadata has been saved', async () => {
    move.mockReturnValueOnce(throwError(() => new Error('transfer interrupted')));
    const component = await selectRecord();
    const saved = vi.fn();
    component.saved.subscribe(saved);
    await component.apply();
    expect(saved).not.toHaveBeenCalled();
    expect(component['error']()).toBe('edition.moveFailed');
    await component.apply();
    expect(updateMetadata).toHaveBeenCalledTimes(1);
    expect(destination).toHaveBeenCalledWith(ACQUIRED_SHELF);
    expect(move).toHaveBeenCalledTimes(2);
    expect(move).toHaveBeenLastCalledWith(new Set([7]), new Set([21]), new Set([14]));
    expect(saved).toHaveBeenCalledOnce();
  });

  it('checks current membership before moving and leaves another user’s shelf alone', async () => {
    freshBook.mockResolvedValueOnce({...book, shelves: [{...shelf, userId: 2}]});
    const component = await selectRecord();
    await component.apply();
    expect(updateMetadata).toHaveBeenCalledOnce();
    expect(destination).not.toHaveBeenCalled();
    expect(move).not.toHaveBeenCalled();
  });
});
