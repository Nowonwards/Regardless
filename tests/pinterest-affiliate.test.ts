import {
  AFFILIATE_DISCLOSURE_LINE,
  appendAffiliateDisclosure,
  parseAffiliateSheetCsv,
  PINTEREST_DESCRIPTION_MAX_CHARS,
  validateAffiliateDestinationUrl,
} from '@/lib/pinterest-affiliate';

describe('Pinterest affiliate helpers', () => {
  it('validates destination URLs and warns on blocked shorteners', () => {
    expect(validateAffiliateDestinationUrl('')).toEqual({ valid: true, isShortener: false });
    expect(validateAffiliateDestinationUrl('not-a-url').valid).toBe(false);
    expect(validateAffiliateDestinationUrl('ftp://example.com/file').valid).toBe(false);

    const direct = validateAffiliateDestinationUrl('https://shop.example.com/item?ref=123');
    expect(direct.valid).toBe(true);
    expect(direct.isShortener).toBe(false);
    expect(direct.hostname).toBe('shop.example.com');

    const shortened = validateAffiliateDestinationUrl('https://bit.ly/abc123');
    expect(shortened.valid).toBe(true);
    expect(shortened.isShortener).toBe(true);
    expect(shortened.warning).toContain('bit.ly');
  });

  it('appends affiliate disclosure once and respects 800-char max length', () => {
    const withDisc = appendAffiliateDisclosure('Great ergonomic laptop stand.', true);
    expect(withDisc).toContain(AFFILIATE_DISCLOSURE_LINE);

    // Does not duplicate when already present
    expect(appendAffiliateDisclosure('Review of stand #affiliate', true)).toBe(
      'Review of stand #affiliate'
    );

    // Clamps long descriptions cleanly
    const longText = 'A'.repeat(900);
    const clamped = appendAffiliateDisclosure(longText, true);
    expect(clamped.length).toBeLessThanOrEqual(PINTEREST_DESCRIPTION_MAX_CHARS);
    expect(clamped).toContain('#affiliate');
  });

  it('parses RFC-4180 affiliate product CSV rows including quoted commas', () => {
    const csv = `product_name,affiliate_url,image_url,board_name,niche,notes
"Laptop Stand, Aluminum",https://example.com/stand?ref=1,https://cdn.example.com/stand.jpg,"Desk Setup","desk, wfh","Solid aluminum stand, adjustable height."
"Empty Url Row",,https://cdn.example.com/skip.jpg,"Skip","none","Should be skipped"
"Mechanical Keyboard",https://example.com/kb?ref=2,,"Tech Gear","coding","Low-profile wireless switches"`;

    const rows = parseAffiliateSheetCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0].productName).toBe('Laptop Stand, Aluminum');
    expect(rows[0].notes).toBe('Solid aluminum stand, adjustable height.');
    expect(rows[0].boardName).toBe('Desk Setup');
    expect(rows[1].productName).toBe('Mechanical Keyboard');
  });
});
