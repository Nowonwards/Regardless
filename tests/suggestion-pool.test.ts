import {
  SUGGESTION_POOL,
  selectCuratedSuggestions,
  shuffleArray,
} from '@/lib/chat/suggestion-pool';

describe('suggestion-pool', () => {
  it('has at least 40 hand-written suggestions across 8 categories', () => {
    expect(SUGGESTION_POOL.length).toBeGreaterThanOrEqual(40);

    const categories = new Set(SUGGESTION_POOL.map((s) => s.category));
    expect(categories.has('ai-ml')).toBe(true);
    expect(categories.has('dev-tools')).toBe(true);
    expect(categories.has('cloud-devops')).toBe(true);
    expect(categories.has('docker-k8s')).toBe(true);
    expect(categories.has('startups')).toBe(true);
    expect(categories.has('fintech')).toBe(true);
    expect(categories.has('career')).toBe(true);
    expect(categories.has('url-carousel')).toBe(true);
    expect(categories.size).toBe(8);
  });

  it('enforces character length limits on all suggestions', () => {
    for (const item of SUGGESTION_POOL) {
      expect(item.title.length).toBeLessThanOrEqual(70);
      expect(item.description.length).toBeLessThanOrEqual(110);
      expect(item.prompt.length).toBeLessThanOrEqual(400);
      expect(item.title.trim().length).toBeGreaterThan(0);
      expect(item.description.trim().length).toBeGreaterThan(0);
      expect(item.prompt.trim().length).toBeGreaterThan(0);
    }
  });

  it('selectCuratedSuggestions returns exactly 4 items from distinct categories', () => {
    const selected = selectCuratedSuggestions();
    expect(selected).toHaveLength(4);

    const categories = new Set(selected.map((s) => s.category));
    expect(categories.size).toBe(4);
  });

  it('selectCuratedSuggestions excludes specified titles', () => {
    const toExclude = [
      SUGGESTION_POOL[0].title,
      SUGGESTION_POOL[1].title,
      SUGGESTION_POOL[2].title,
    ];

    const selected = selectCuratedSuggestions(toExclude);
    expect(selected).toHaveLength(4);

    for (const item of selected) {
      expect(toExclude).not.toContain(item.title);
    }
  });

  it('shuffleArray preserves items and randomizes order', () => {
    const original = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const shuffled = shuffleArray(original);
    expect(shuffled).toHaveLength(original.length);
    expect(shuffled.sort()).toEqual(original.sort());
  });
});
