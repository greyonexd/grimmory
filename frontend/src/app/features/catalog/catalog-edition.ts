import {METADATA_FIELDS} from '../../shared/metadata/metadata-fields';
import type {BookMetadata, MetadataUpdateWrapper} from '../book/model/book.model';
import type {MetadataSearchResult} from '../metadata/sources/metadata-source-query.models';

function isbn13Digit(prefix: string): number {
  return (10 - [...prefix].reduce((sum, n, i) => sum + Number(n) * (i % 2 ? 3 : 1), 0) % 10) % 10;
}

export function editionIsbn(raw: string): string | null {
  const isbn = raw.replace(/[\s-]/g, '').toUpperCase();
  if (/^97[89]\d{10}$/.test(isbn)) return isbn13Digit(isbn.slice(0, 12)) === Number(isbn[12]) ? isbn : null;
  if (!/^\d{9}[\dX]$/.test(isbn)) return null;
  const sum = [...isbn].reduce((total, n, i) => total + (n === 'X' ? 10 : Number(n)) * (10 - i), 0);
  if (sum % 11 !== 0) return null;
  const prefix = '978' + isbn.slice(0, 9);
  return prefix + isbn13Digit(prefix);
}

function isbn10For(isbn: string): string | undefined {
  if (!isbn.startsWith('978')) return undefined;
  const body = isbn.slice(3, 12);
  const check = (11 - [...body].reduce((sum, n, i) => sum + Number(n) * (10 - i), 0) % 11) % 11;
  return body + (check === 10 ? 'X' : check);
}

function populated(value: unknown): boolean {
  if (typeof value === 'string') return !!value.trim();
  if (Array.isArray(value)) return value.some(populated);
  return value != null;
}

const comparisonFields = ['title', 'authors', 'publisher', 'publishedDate', 'language', 'pageCount', 'categories', 'description', 'thumbnailUrl'] as const;

function titleWords(title?: string): string[] {
  return (title ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [];
}

export function rankedEditions(results: readonly MetadataSearchResult[], isbn: string, currentTitle?: string) {
  const originalWords = titleWords(currentTitle);
  return results.flatMap(record => {
    const identifiers = [record.isbn13, record.isbn10].filter((v): v is string => !!v?.trim());
    if (identifiers.some(id => editionIsbn(id) !== isbn)) return [];
    const count = comparisonFields.filter(field => populated(record[field])).length;
    const words = titleWords(record.title);
    const differentTitle = !!(originalWords.length && words.length && !words.some(word => originalWords.includes(word)));
    return [{record, verified: identifiers.length > 0, count, differentTitle}];
  }).sort((a, b) => Number(a.differentTitle) - Number(b.differentTitle)
    || Number(b.verified) - Number(a.verified)
    || b.count - a.count
    || a.record.provider.localeCompare(b.record.provider));
}

export function editionUpdate(current: BookMetadata, record: MetadataSearchResult, isbn: string): MetadataUpdateWrapper {
  const isbn10 = isbn10For(isbn);
  if ((current.isbn13Locked && editionIsbn(current.isbn13 ?? '') !== isbn)
      || (current.isbn10Locked && current.isbn10 && editionIsbn(current.isbn10) !== isbn)) {
    throw new Error('edition.isbnLocked');
  }
  const metadata: BookMetadata = {bookId: current.bookId};
  if (!current.isbn13Locked) metadata.isbn13 = isbn;
  if (!current.isbn10Locked) metadata.isbn10 = isbn10;
  for (const field of METADATA_FIELDS) {
    if (field.model !== 'book' || field.kind === 'image' || field.kind === 'reviews'
        || field.name === 'isbn10' || field.name === 'isbn13' || current[field.lockName]) continue;
    const value = record[field.name];
    if (populated(value)) (metadata as Record<string, unknown>)[field.name] = value;
  }
  if (!current.coverLocked && record.thumbnailUrl) metadata.thumbnailUrl = record.thumbnailUrl;
  return {metadata, clearFlags: {isbn10: !isbn10 && !!current.isbn10}};
}
