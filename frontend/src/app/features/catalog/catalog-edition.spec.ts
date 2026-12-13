import {describe, expect, it} from 'vitest';
import type {MetadataSearchResult} from '../metadata/sources/metadata-source-query.models';
import {editionIsbn, editionUpdate, rankedEditions} from './catalog-edition';

const isbn = '9780804429573';
const match: MetadataSearchResult = {bookId: 23, provider: 'GoodReads', isbn10: '080442957X', title: 'The book'};

describe('physical edition selection', () => {
  it('normalizes equivalent ISBNs and rejects invalid checksums', () => {
    expect(editionIsbn('0-8044-2957-x')).toBe(isbn);
    expect(editionIsbn(isbn)).toBe(isbn);
    expect(editionIsbn('9780804429572')).toBeNull();
    expect(editionIsbn('0804429579')).toBeNull();
  });

  it('ranks matching records by completeness and labels unidentified records last', () => {
    const rich = {...match, authors: ['Author'], categories: ['Novel']};
    const unknown = {...rich, isbn10: undefined};
    const other = {...rich, isbn13: '9780306406157'};
    expect(rankedEditions([unknown, match, other, rich], isbn)).toEqual([
      {record: rich, verified: true, differentTitle: false, count: 3},
      {record: match, verified: true, differentTitle: false, count: 1},
      {record: unknown, verified: false, differentTitle: false, count: 3},
    ]);
  });

  it('keeps an unrelated title returned for the requested ISBN visible at the end', () => {
    const novel = {...match, title: 'Cien años de soledad'};
    const unrelated = {...match, title: 'Guía completa de salud', authors: ['Editorial']};
    const ranked = rankedEditions([unrelated, novel], isbn, 'Cien anos de soledad');
    expect(ranked.map(r => r.record)).toEqual([novel, unrelated]);
    expect(ranked[1].differentTitle).toBe(true);
  });

  it('applies only the selected populated, unlocked fields to the existing book', () => {
    const current = {bookId: 7, titleLocked: true, coverLocked: true};
    const record = {...match, publisher: 'Press', authors: [], seriesNumber: 0, thumbnailUrl: 'cover'};
    expect(editionUpdate(current, record, isbn).metadata).toEqual({
      bookId: 7, isbn13: isbn, isbn10: '080442957X', publisher: 'Press', seriesNumber: 0,
    });
  });

  it('clears an obsolete ISBN-10 for 979 editions and respects a locked ISBN', () => {
    const current = {bookId: 1, isbn10: '080442957X'};
    expect(editionUpdate(current, match, '9791090636071').clearFlags?.isbn10).toBe(true);
    expect(() => editionUpdate({...current, isbn10Locked: true}, match, '9791090636071')).toThrow('edition.isbnLocked');
  });
});
