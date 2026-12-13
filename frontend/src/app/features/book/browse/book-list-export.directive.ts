import {DOCUMENT} from '@angular/common';
import {DestroyRef, Directive, inject, input, linkedSignal} from '@angular/core';
import {TranslocoService} from '@jsverse/transloco';
import {MessageService} from '@openng/optimus-ui/api';
import {QueryClient} from '@tanstack/angular-query';
import type {FacetValueMap} from '../data/book-query-params';
import {BookQueryService} from '../data/book-query.service';
import type {BookSummary} from '../data/book-response.models';

export interface BookListExportTarget {
  title: string;
  facets: FacetValueMap;
}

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

@Directive({selector: '[appBookListExport]', exportAs: 'bookListExport'})
export class BookListExportDirective {
  readonly target = input.required<BookListExportTarget>({alias: 'appBookListExport'});
  readonly busy = linkedSignal({source: this.target, computation: () => false});
  private readonly client = inject(QueryClient);
  private readonly books = inject(BookQueryService);
  private readonly t = inject(TranslocoService);
  private readonly messages = inject(MessageService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  async exportList(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    const target = this.target();
    const stillOpen = () => !this.destroyRef.destroyed && this.target() === target;
    try {
      const ids = await this.client.query(this.books.ids({facets: target.facets, sort: []}));
      if (!stillOpen()) return;
      if (!ids.length) {
        this.messages.add({severity: 'info', summary: this.t.translate('catalog.exportEmpty')});
        return;
      }

      const books = await this.client.query({...this.books.batch(ids), staleTime: 0});
      if (!stillOpen()) return;
      if (books.length !== ids.length) throw new Error('Incomplete book list');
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
    } catch {
      if (stillOpen()) this.messages.add({severity: 'error', summary: this.t.translate('catalog.exportFailed')});
    } finally {
      if (stillOpen()) this.busy.set(false);
    }
  }
}
