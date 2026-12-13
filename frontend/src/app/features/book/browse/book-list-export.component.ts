import {DOCUMENT} from '@angular/common';
import {Component, DestroyRef, inject, input, linkedSignal} from '@angular/core';
import {TranslocoPipe, TranslocoService} from '@jsverse/transloco';
import {LucideDownload} from '@lucide/angular';
import {QueryClient} from '@tanstack/angular-query';
import {AppButtonComponent} from '../../../shared/ui/button/app-button.component';
import type {FacetValueMap} from '../data/book-query-params';
import {BookQueryService} from '../data/book-query.service';
import type {BookSummary} from '../data/book-response.models';

type ExportStatus = 'idle' | 'busy' | 'catalog.exportEmpty' | 'catalog.exportReady' | 'catalog.exportFailed';

function singleLine(text: string | undefined): string {
  // Simple Notes Sync also treats a literal backslash followed by n as a line break.
  return (text ?? '').replace(/(?:\\n|\s)+/gu, ' ').trim();
}

function bookListMarkdown(listTitle: string, books: readonly BookSummary[], language: string, untitled: string): string {
  const collator = new Intl.Collator(language, {sensitivity: 'base', numeric: true});
  const entries = books.map(({metadata}) => ({
    title: singleLine(metadata?.title) || untitled,
    authors: (metadata?.authors ?? []).map(singleLine).filter(Boolean).join(', '),
  }));
  entries.sort((a, b) => collator.compare(a.title, b.title) || collator.compare(a.authors, b.authors));
  const items = entries.map(({title, authors}) => '- [ ] ' + (authors ? title + ' - ' + authors : title));
  return '# ' + listTitle + '\n\n' + items.join('\n') + '\n';
}

@Component({
  selector: 'app-book-list-export',
  imports: [AppButtonComponent, LucideDownload, TranslocoPipe],
  host: {class: 'mb-3 block'},
  template: `
    @let state = status();
    <app-button variant="soft" [label]="'catalog.exportData' | transloco" [loading]="state === 'busy'"
      (clicked)="exportList()"><svg lucideDownload aria-hidden="true"></svg></app-button>
    @if (state !== 'idle' && state !== 'busy') {
      <p class="mt-2 text-sm text-text-secondary" role="status">{{ state | transloco }}</p>
    }
  `,
})
export class BookListExportComponent {
  readonly target = input.required<{title: string; facets: FacetValueMap}>();
  protected readonly status = linkedSignal({source: this.target, computation: (): ExportStatus => 'idle'});
  private readonly client = inject(QueryClient);
  private readonly books = inject(BookQueryService);
  private readonly t = inject(TranslocoService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  protected async exportList(): Promise<void> {
    if (this.status() === 'busy') return;
    this.status.set('busy');
    const target = this.target();
    const stillOpen = () => !this.destroyRef.destroyed && this.target() === target;
    try {
      const ids = await this.client.query(this.books.ids({facets: target.facets, sort: []}));
      if (!stillOpen()) return;
      if (!ids.length) {
        this.status.set('catalog.exportEmpty');
        return;
      }

      const books = await this.client.query({...this.books.batch(ids), staleTime: 0});
      if (!stillOpen()) return;
      if (books.length !== ids.length) {
        this.status.set('catalog.exportFailed');
        return;
      }
      const title = singleLine(target.title);
      const markdown = bookListMarkdown(title, books, this.t.getActiveLang(), this.t.translate('book.card.book.unknownTitle'));
      const href = URL.createObjectURL(new Blob([markdown], {type: 'text/markdown;charset=utf-8'}));
      try {
        const link = this.document.createElement('a');
        link.href = href;
        link.download = title.replace(/[<>:"/\\|?*\p{Cc}]/gu, '-') + '.md';
        link.click();
      } finally {
        setTimeout(URL.revokeObjectURL, 1000, href);
      }
      this.status.set('catalog.exportReady');
    } catch {
      if (stillOpen()) this.status.set('catalog.exportFailed');
    }
  }
}
