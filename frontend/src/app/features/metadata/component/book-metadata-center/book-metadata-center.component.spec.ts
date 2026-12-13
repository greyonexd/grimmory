import {signal, type WritableSignal} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {ActivatedRoute, convertToParamMap, Router} from '@angular/router';
import {queryOptions} from '@tanstack/angular-query';
import {BehaviorSubject, Subject} from 'rxjs';
import {beforeEach, describe, expect, it, vi} from 'vitest';

import {createQueryClientHarness} from '../../../../core/testing/query-testing';
import {BookMetadataHostService} from '../../../../shared/service/book-metadata-host.service';
import {Book} from '../../../book/model/book.model';
import {BookService} from '../../../book/service/book.service';
import {UserService} from '../../../settings/user-management/user.service';
import {BookMetadataCenterComponent} from './book-metadata-center.component';
import {TranslocoService} from '@jsverse/transloco';

describe('BookMetadataCenterComponent', () => {
  let currentUserSignal: WritableSignal<{permissions?: {admin?: boolean; canEditMetadata?: boolean}} | null>;
  let queryParamMapSubject: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let routerNavigate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    const queryClientHarness = createQueryClientHarness();

    currentUserSignal = signal({permissions: {admin: true, canEditMetadata: true}});
    queryParamMapSubject = new BehaviorSubject(convertToParamMap({}));
    routerNavigate = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        ...queryClientHarness.providers,
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: new BehaviorSubject(convertToParamMap({bookId: '1'})),
            queryParamMap: queryParamMapSubject.asObservable(),
          }
        },
        {provide: Router, useValue: {navigate: routerNavigate}},
        {
          provide: BookService,
          useValue: {
            bookDetailQueryOptions: (bookId: number) => queryOptions({
              queryKey: ['books', 'detail', bookId, true],
              queryFn: async (): Promise<Book> => ({id: bookId} as Book),
            }),
          }
        },
        {provide: UserService, useValue: {currentUser: currentUserSignal}},
        {provide: BookMetadataHostService, useValue: {bookSwitches$: new Subject<number>()}},
        {provide: TranslocoService, useValue: {translate: (key: string) => key}},
      ],
    });
  });

  it('falls back to the view tab for a saved file settings link', () => {
    const component = TestBed.runInInjectionContext(() => new BookMetadataCenterComponent());

    queryParamMapSubject.next(convertToParamMap({tab: 'sidecar'}));
    component.ngOnInit();

    expect(component.tab).toBe('view');
    expect(routerNavigate).toHaveBeenCalledWith([], {
      relativeTo: TestBed.inject(ActivatedRoute),
      queryParams: {tab: 'view'},
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  it('falls back to the view tab when the user cannot open the requested tab', () => {
    currentUserSignal.set({permissions: {admin: false, canEditMetadata: false}});
    const component = TestBed.runInInjectionContext(() => new BookMetadataCenterComponent());

    queryParamMapSubject.next(convertToParamMap({tab: 'edit'}));
    component.ngOnInit();

    expect(component.tab).toBe('view');
    expect(routerNavigate).toHaveBeenCalledWith([], {
      relativeTo: TestBed.inject(ActivatedRoute),
      queryParams: {tab: 'view'},
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });
});
