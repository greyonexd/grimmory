import {HttpTestingController} from '@angular/common/http/testing';
import {Component, signal, type WritableSignal} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {Router, provideRouter} from '@angular/router';
import {RouterTestingHarness} from '@angular/router/testing';
import {QueryClient} from '@tanstack/angular-query';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {API_CONFIG} from '../../../core/config/api-config';
import {getTranslocoModule} from '../../../core/testing/transloco-testing';
import {createQueryClientHarness, flushQueryAsync} from '../../../core/testing/query-testing';
import {BrowseGridComponent} from '../../../shared/browse/grid/grid.component';
import {BrowseGridViewportComponent} from '../../../shared/browse/grid/grid-viewport.component';
import {AppSettingsService} from '../../../shared/service/app-settings.service';
import {SEARCH_DEBOUNCE_MS} from '../../../shared/util/search-terms';
import {UrlHelperService} from '../../../shared/service/url-helper.service';
import {type BrowseLink} from '../../../core/data/browse.models';
import {type BookSummary} from '../data/book-response.models';
import {ConfirmationService, MessageService} from '@openng/optimus-ui/api';
import {DialogService} from '@openng/optimus-ui/dynamicdialog';

import {BookFileService} from '../service/book-file.service';
import {LibraryService} from '../service/library.service';
import {LibraryShelfMenuService} from '../service/library-shelf-menu.service';
import {MagicShelfService} from '../../magic-shelf/service/magic-shelf.service';
import {ShelfQueryService} from '../../shelf/data/shelf-query.service';
import {BookDialogHelperService} from '../service/book-dialog-helper.service';
import {ACQUIRED_SHELF, WISHLIST_SHELF} from '../../catalog/catalog-shelves.service';
import {UserService} from '../../settings/user-management/user.service';
import {EmailService} from '../../settings/email-v2/email.service';
import {type BookSortTerm} from '../data/book-query-params';
import {BookBrowsePageComponent} from './book-browse-page.component';
import {BookBrowseFilterPageComponent} from './book-browse-filter-page.component';
import {UNSHELVED_BROWSE_SCOPE} from './book-browse-scope';

const PAGE_URL = `${API_CONFIG.BASE_URL}/api/v1/books/page`;
const FACETS_URL = `${API_CONFIG.BASE_URL}/api/v1/books/facets`;

@Component({selector: 'app-test-route', template: ''})
class TestRouteComponent {}

function bookPage(ids: number[], totalElements = ids.length, links: BrowseLink[] = []) {
  return {
    content: ids.map(book),
    page: {number: 0, size: 60, totalElements, totalPages: Math.ceil(totalElements / 60)},
    links,
  };
}

function book(id: number): BookSummary {
  return {id, libraryId: 1, libraryName: 'Library'};
}

interface PageHarness {
  detailLineFor(book: BookSummary): string | null;
  page: {
    setSortTerms(terms: readonly BookSortTerm[]): void;
    searchDraft: {set(value: string): void};
    clearQuery(): void;
  };
}

const GLOBAL_PREFERENCE = {
  sortKey: 'title', sortDir: 'ASC', view: 'GRID', coverSize: 1, seriesCollapsed: false, overlayBookType: true,
};

function userFixture(permissions: Record<string, boolean>, id?: number, global: Record<string, unknown> = {}) {
  return {
    ...(id === undefined ? {} : {id}),
    permissions,
    userSettings: {entityViewPreferences: {global: {...GLOBAL_PREFERENCE, ...global}, overrides: []}},
  };
}

describe('BookBrowsePageComponent', () => {
  let fixture: ComponentFixture<BookBrowsePageComponent>;

  let http: HttpTestingController;
  let queryClient: QueryClient;
  let currentUser: WritableSignal<ReturnType<typeof userFixture> | null>;
  let updateUserSetting: ReturnType<typeof vi.fn>;

  function grid(): BrowseGridComponent<BookSummary> {
    return fixture.debugElement.query(By.directive(BrowseGridComponent))
      .componentInstance as BrowseGridComponent<BookSummary>;
  }

  function viewport(): BrowseGridViewportComponent<BookSummary> {
    return fixture.debugElement.query(By.directive(BrowseGridViewportComponent))
      .componentInstance as BrowseGridViewportComponent<BookSummary>;
  }

  function page(): PageHarness {
    return fixture.componentInstance as unknown as PageHarness;
  }

  function flushFacetRegistry(): void {
    http.expectOne(candidate => candidate.url === FACETS_URL).flush({
      links: [{rel: 'self', href: '/api/v1/books/facets', type: 'application/json'}],
      facets: [{
        metadata: {rel: 'sort', key: 'sort', title: 'Sort'},
        links: [
          {rel: 'sort', href: '', type: '', title: 'title ascending', value: 'title'},
          {rel: 'sort', href: '', type: '', title: 'title descending', value: '-title'},
          {rel: 'sort', href: '', type: '', title: 'page count', value: 'pageCount'},
        ],
      }],
    });
  }

  function expectInitialPageRequest() {
    flushFacetRegistry();
    return http.expectOne(request =>
      request.url === PAGE_URL &&
      request.params.get('sort') === 'title' &&
      request.params.get('size') === '60' &&
      !request.params.has('page') &&
      !request.params.has('cursor'),
    );
  }

  async function routeTo(url: string): Promise<RouterTestingHarness> {
    const routerHarness = await RouterTestingHarness.create();
    await routerHarness.navigateByUrl(url);
    routerHarness.detectChanges();
    return routerHarness;
  }

  async function openExportItem(harness: RouterTestingHarness): Promise<HTMLElement> {
    const header = harness.routeNativeElement!.querySelector('app-page-header')!;
    header.querySelector<HTMLButtonElement>('button[aria-label="More Actions"]')!.click();
    await flushQueryAsync();
    return document.querySelector<HTMLElement>('.cdk-overlay-pane app-menu-item[value="export-book-list"]')!;
  }

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    });
    const harness = createQueryClientHarness();
    queryClient = harness.queryClient;
    queryClient.setDefaultOptions({queries: {retry: false}});
    currentUser = signal(null);
    updateUserSetting = vi.fn();

    TestBed.configureTestingModule({
      imports: [BookBrowsePageComponent, getTranslocoModule()],
      providers: [
        ...harness.providers,
        provideRouter([
          {path: '', component: TestRouteComponent},
          {path: 'book/:bookId', component: TestRouteComponent},
          {path: 'all-books', children: [{path: '', component: BookBrowsePageComponent}]},
          {path: 'library/:libraryId/books', children: [
            {path: '', component: BookBrowsePageComponent},
            {path: 'filter', component: BookBrowseFilterPageComponent},
          ]},
          {path: 'magic-shelf/:magicShelfId/books', children: [{path: '', component: BookBrowsePageComponent}]},
          {path: 'shelf/:shelfId/books', children: [{path: '', component: BookBrowsePageComponent}]},
          {path: 'unshelved-books', children: [
            {path: '', component: BookBrowsePageComponent, data: {browseScope: UNSHELVED_BROWSE_SCOPE}},
          ]},
        ]),
        {
          provide: UrlHelperService,
          useValue: {
            getThumbnailUrl: (id: number) => `/thumb/${id}`,
            getAudiobookThumbnailUrl: (id: number) => `/audio-thumb/${id}`,
          },
        },
        {
          provide: ShelfQueryService,
          useValue: {
            shelves: () => ({
              queryKey: ['shelves', 'query', 'regular'] as const,
              queryFn: () => Promise.resolve([
                {id: 14, name: WISHLIST_SHELF, userId: 5, publicShelf: false},
                {id: 15, name: ACQUIRED_SHELF, userId: 5, publicShelf: false},
                {id: 16, name: WISHLIST_SHELF, userId: 6, publicShelf: true},
              ]),
            }),
          },
        },
        {provide: MagicShelfService, useValue: {shelves: () => [{id: 9, name: 'Witchy Reads'}]}},
        {provide: LibraryService, useValue: {libraries: () => [{id: 3, name: 'Cookbooks'}]}},
        {provide: LibraryShelfMenuService, useValue: {}},
        {provide: UserService, useValue: {currentUser, updateUserSetting}},
        {provide: AppSettingsService, useValue: {appSettings: signal({diskType: 'LOCAL'})}},
        {provide: BookDialogHelperService, useValue: {}},
        {provide: BookFileService, useValue: {}},
        {provide: EmailService, useValue: {}},
        {provide: ConfirmationService, useValue: {confirm: () => undefined}},
        {provide: MessageService, useValue: {add: () => undefined}},
        {provide: DialogService, useValue: {open: () => null}},
      ],
    });

    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
    history.replaceState({}, '', '/');
  });

  it.each([
    ['/shelf/14/books', WISHLIST_SHELF, '+shelf:14'],
    ['/shelf/15/books', ACQUIRED_SHELF, '+shelf:15'],
    ['/shelf/16/books', WISHLIST_SHELF, '+shelf:16'],
    ['/magic-shelf/9/books', 'Witchy Reads', '+shelf:magic:9'],
    ['/all-books', 'All Books', null],
  ])('exports the complete list from %s even with a filter active', async (path, title, facet) => {
    currentUser.set(userFixture({}, 5));
    const harness = await routeTo(path + '?facet=genre:Fantasy&sort=-title');
    flushFacetRegistry();
    http.expectOne(r => r.url === PAGE_URL).flush(bookPage([3]));
    await flushQueryAsync();
    const createUrl = vi.fn((_blob: Blob) => 'blob:books');
    vi.stubGlobal('URL', class extends URL {
      static override createObjectURL = createUrl;
      static override revokeObjectURL = vi.fn();
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const item = await openExportItem(harness);
    item.click();
    item.click();
    const ids = http.expectOne(r => r.url.endsWith('/books/ids'));
    expect(ids.request.params.getAll('facet')).toEqual(facet ? [facet] : null);
    expect(ids.request.params.has('page')).toBe(false);
    ids.flush([3, 5, 6, 8]);
    await flushQueryAsync();
    http.expectOne(r => r.url.endsWith('/books/batch') && r.params.get('ids') === '3,5,6,8').flush([
      {id: 3, metadata: {title: 'Zona', authors: ['Zeta'], isbn13: '9781234567897'}},
      {id: 5, metadata: {title: 'Árbol', authors: ['Zeta']}},
      {id: 6, metadata: {title: 'Árbol', authors: ['Ana', 'María']}},
      {id: 8, metadata: {title: 'El\nmar', authors: ['José\\nLuis']}},
    ]);
    await flushQueryAsync();
    expect(click).toHaveBeenCalledOnce();
    expect(click.mock.contexts[0]).toHaveProperty('download', title + '.md');
    const [blob] = createUrl.mock.calls[0];
    const text = await new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsText(blob);
    });
    expect(text).toBe('# ' + title + '\n\n- [ ] Árbol - Ana, María\n- [ ] Árbol - Zeta\n- [ ] El mar - José Luis\n- [ ] Zona - Zeta\n');
  });

  it('keeps the download available after an empty or incomplete response', async () => {
    const harness = await routeTo('/all-books');
    expectInitialPageRequest().flush(bookPage([]));
    await flushQueryAsync();
    const notify = vi.spyOn(TestBed.inject(MessageService), 'add');
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    (await openExportItem(harness)).click();
    http.expectOne(r => r.url.endsWith('/books/ids')).flush([]);
    await flushQueryAsync();
    expect(notify).toHaveBeenLastCalledWith({severity: 'info', summary: 'There are no books to export.'});
    (await openExportItem(harness)).click();
    http.expectOne(r => r.url.endsWith('/books/ids')).flush([1, 2]);
    await flushQueryAsync();
    http.expectOne(r => r.url.endsWith('/books/batch')).flush([book(1)]);
    await flushQueryAsync();
    expect(notify).toHaveBeenLastCalledWith({severity: 'error', summary: 'Could not export the list. Please try again.'});
    expect((await openExportItem(harness)).getAttribute('aria-disabled')).not.toBe('true');
    expect(click).not.toHaveBeenCalled();
  });

  it('adds the route scope as a required facet on page and facet requests, alongside URL facets', async () => {
    const routerHarness = await routeTo('/library/3/books?facet=genre:Fantasy&facet=library:99');
    const index = http.expectOne(candidate => candidate.url === FACETS_URL);
    expect(index.request.params.getAll('facet')).toEqual(['+library:3']);
    index.flush({links: [], facets: []});
    const library = http.expectOne(candidate => candidate.url === PAGE_URL);
    expect(library.request.params.getAll('facet')).toEqual(['+library:3', 'genre:Fantasy', 'library:99']);
    library.flush(bookPage([1], 1));
    await flushQueryAsync();

    await routerHarness.navigateByUrl('/magic-shelf/9/books');
    routerHarness.detectChanges();
    flushFacetRegistry();
    const magic = http.expectOne(candidate => candidate.url === PAGE_URL);
    expect(magic.request.params.getAll('facet')).toEqual(['+shelf:magic:9']);
    magic.flush(bookPage([1], 1));
    await flushQueryAsync();

    await routerHarness.navigateByUrl('/unshelved-books');
    routerHarness.detectChanges();
    flushFacetRegistry();
    const unshelved = http.expectOne(candidate => candidate.url === PAGE_URL);
    expect(unshelved.request.params.getAll('facet')).toEqual(['+shelf_status:unshelved']);
    unshelved.flush(bookPage([1], 1));
    await flushQueryAsync();
  });

  it('serves a remount from the shared cache and ignores view-only URL changes', async () => {
    fixture = TestBed.createComponent(BookBrowsePageComponent);
    fixture.detectChanges();
    expectInitialPageRequest().flush(bookPage([1, 2, 3], 100_000));
    await flushQueryAsync();

    fixture.destroy();
    fixture = TestBed.createComponent(BookBrowsePageComponent);
    fixture.detectChanges();
    await flushQueryAsync();

    http.expectNone(candidate => candidate.url === PAGE_URL);
    expect(grid().items().map(item => item.id)).toEqual([1, 2, 3]);

    await TestBed.inject(Router).navigate([], {queryParams: {view: 'grid'}});
    await fixture.whenStable();
    await flushQueryAsync(1);

    http.expectNone(candidate => candidate.url === PAGE_URL);
  });

  it('follows the opaque next link and retries a continuation failure', async () => {
    fixture = TestBed.createComponent(BookBrowsePageComponent);
    fixture.detectChanges();
    expectInitialPageRequest().flush(bookPage([1], 600, [{
      rel: ['next'],
      href: '/api/v1/books/page?cursor=opaque%2Bcursor&sort=title&size=60',
      type: 'application/json',
    }]));
    await flushQueryAsync();

    viewport().renderedRange.set({start: 0, end: 0});
    await flushQueryAsync(1);

    const nextUrl = `${API_CONFIG.BASE_URL}/api/v1/books/page?cursor=opaque%2Bcursor&sort=title&size=60`;
    http.expectOne(nextUrl).flush('Could not load', {status: 400, statusText: 'Bad Request'});
    await flushQueryAsync();

    expect(grid().status()).toBe('success');
    expect(grid().nextPageError()).toBe(true);
    expect(grid().items().map(item => item.id)).toEqual([1]);

    grid().retryNextPage.emit();
    http.expectOne(nextUrl).flush(bookPage([2], 600));
    await flushQueryAsync();

    expect(grid().nextPageError()).toBe(false);
    expect(grid().items().map(item => item.id)).toEqual([1, 2]);
  });

  it('passes sort, search and facets to the endpoint exactly while the URL keeps the raw query', async () => {
    fixture = TestBed.createComponent(BookBrowsePageComponent);
    await TestBed.inject(Router).navigate([], {
      queryParams: {sort: '-title,pageCount', query: 'dune!', facet: ['genre:Fantasy', 'language:en']},
    });
    fixture.detectChanges();
    flushFacetRegistry();

    const request = http.expectOne(candidate => candidate.url === PAGE_URL);
    expect(request.request.params.get('sort')).toBe('-title,pageCount');
    expect(request.request.params.get('query')).toBe('dune');
    expect(request.request.params.getAll('facet')).toEqual(['genre:Fantasy', 'language:en']);
    expect(request.request.params.has('page')).toBe(false);
    request.flush(bookPage([1], 1));
    await flushQueryAsync();

    expect(TestBed.inject(Router).routerState.snapshot.root.queryParamMap.get('query')).toBe('dune!');
  });

  it('applies the saved default sort when the URL has none, mapping old author keys, then drops sorts the server does not offer', async () => {
    fixture = TestBed.createComponent(BookBrowsePageComponent);
    currentUser.set(userFixture({}, undefined, {
      sortKey: 'author',
      sortCriteria: [{field: 'author', direction: 'ASC'}, {field: 'title', direction: 'DESC'}],
    }));
    fixture.detectChanges();
    flushFacetRegistry();

    http.expectOne(request =>
      request.url === PAGE_URL &&
      request.params.get('sort') === 'authorName,-title' &&
      !request.params.has('cursor'),
    ).flush(bookPage([1], 1));
    await flushQueryAsync();
    http.expectOne(request =>
      request.url === PAGE_URL && request.params.get('sort') === '-title',
    ).flush(bookPage([1], 1));
    await flushQueryAsync();
  });

  it('keeps None on a library with a default card detail instead of falling back to the default', async () => {
    currentUser.set(userFixture({}, 5, {cardDetail: 'addedOn'}));
    const routerHarness = await routeTo('/library/3/books');
    flushFacetRegistry();
    http.expectOne(candidate => candidate.url === PAGE_URL).flush(bookPage([1], 1));
    await flushQueryAsync();
    const pageElement = routerHarness.routeDebugElement!;
    const libraryPage = pageElement.componentInstance as PageHarness;
    const dated = {...book(1), addedOn: '2026-02-14T10:00:00Z'};
    expect(libraryPage.detailLineFor(dated)).toContain('2026');

    pageElement.query(By.css('app-book-browse-toolbar')).componentInstance.cardDetail.set(null);
    expect(libraryPage.detailLineFor(dated)).toBeNull();

    const saved = updateUserSetting.mock.calls.at(-1)![2];
    expect(saved.overrides).toEqual([expect.objectContaining({
      entityType: 'LIBRARY',
      entityId: 3,
      preferences: expect.objectContaining({cardDetail: null}),
    })]);
    currentUser.set({...userFixture({}, 5), userSettings: {entityViewPreferences: saved}});
    expect(libraryPage.detailLineFor(dated)).toBeNull();
  });

  it('applies card detail and series collapse on unshelved books without saving them', async () => {
    currentUser.set(userFixture({}, 5));
    const routerHarness = await routeTo('/unshelved-books');
    flushFacetRegistry();
    http.expectOne(candidate => candidate.url === PAGE_URL).flush(bookPage([1], 1));
    await flushQueryAsync();
    const pageElement = routerHarness.routeDebugElement!;
    const unshelvedPage = pageElement.componentInstance as PageHarness;
    const toolbar = pageElement.query(By.css('app-book-browse-toolbar')).componentInstance;

    toolbar.cardDetail.set('addedOn');
    expect(unshelvedPage.detailLineFor({...book(1), addedOn: '2026-02-14T10:00:00Z'})).toContain('2026');
    toolbar.collapseSeries.set(true);

    expect(updateUserSetting).not.toHaveBeenCalled();
  });

  it('ignores reselecting the active sort and flips only the primary term on a direction toggle', async () => {
    fixture = TestBed.createComponent(BookBrowsePageComponent);
    await TestBed.inject(Router).navigate([], {queryParams: {sort: 'pageCount'}});
    fixture.detectChanges();
    flushFacetRegistry();
    http.expectOne(request =>
      request.url === PAGE_URL && request.params.get('sort') === 'pageCount',
    ).flush(bookPage([1], 1));
    await flushQueryAsync();

    page().page.setSortTerms([{key: 'pageCount', direction: 'asc'}]);
    await fixture.whenStable();
    await flushQueryAsync(1);
    http.expectNone(candidate => candidate.url === PAGE_URL);

    await TestBed.inject(Router).navigate([], {queryParams: {sort: '-title,pageCount'}});
    await flushQueryAsync(1);
    http.expectOne(request =>
      request.url === PAGE_URL && request.params.get('sort') === '-title,pageCount',
    ).flush(bookPage([1], 1));
    await flushQueryAsync();

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button[aria-label="Sort Ascending"]')!.click();
    await flushQueryAsync();
    http.expectOne(request =>
      request.url === PAGE_URL && request.params.get('sort') === 'title,pageCount',
    ).flush(bookPage([1], 1));
    await flushQueryAsync();
  });

  it('debounces typed text into one replaceUrl navigation and clears immediately', () => {
    fixture = TestBed.createComponent(BookBrowsePageComponent);
    vi.useFakeTimers();
    try {
      fixture.detectChanges();
      expectInitialPageRequest().flush(bookPage([1], 1));
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      page().page.searchDraft.set('the war');
      page().page.searchDraft.set('the warden ');
      TestBed.flushEffects();
      vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS - 1);
      expect(navigate).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      TestBed.flushEffects();
      expect(navigate).toHaveBeenCalledExactlyOnceWith([], expect.objectContaining({
        queryParams: {query: 'the warden'},
        replaceUrl: true,
      }));

      navigate.mockClear();
      page().page.searchDraft.set('the wardens');
      TestBed.flushEffects();
      page().page.clearQuery();
      expect(navigate).toHaveBeenCalledExactlyOnceWith([], expect.objectContaining({
        queryParams: {query: null},
        queryParamsHandling: 'merge',
      }));

      vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
      TestBed.flushEffects();
      expect(navigate).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
