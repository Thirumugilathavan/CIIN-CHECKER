import { describe, expect, it } from 'vitest';
import { annotateDuplicates, parseIdentifierLines } from '../utils/formatters';

describe('formatters utilities', () => {
  it('parses multiline input while ignoring blank lines and preserving non-blank content', () => {
    const lines = parseIdentifierLines('\n  L17110MH1973PLC019786  \r\n\r\nAAA-1234\n   \n');
    expect(lines).toEqual(['  L17110MH1973PLC019786  ', 'AAA-1234']);
  });

  it('annotates duplicate identifiers while preserving input order', () => {
    const annotated = annotateDuplicates([
      { original_input: 'AAA-1234', normalized_identifier: 'AAA-1234' },
      { original_input: 'L17110MH1973PLC019786', normalized_identifier: 'L17110MH1973PLC019786' },
      { original_input: 'aaa1234', normalized_identifier: 'AAA-1234' },
    ]);

    expect(annotated[0].isDuplicate).toBe(true);
    expect(annotated[0].duplicateCount).toBe(2);
    expect(annotated[0].firstSeenRow).toBe(1);
    expect(annotated[1].isDuplicate).toBe(false);
    expect(annotated[2].rowNumber).toBe(3);
    expect(annotated[2].firstSeenRow).toBe(1);
  });
});
