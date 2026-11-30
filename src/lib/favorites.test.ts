import { expect, it } from 'vitest';
import { quickFavorites, promoteFavorite } from './favorites';
it('shows at most eight quick favorites while preserving overflow', () => {
  const list = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
  expect(quickFavorites(list)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
  expect(promoteFavorite(list, 'I')).toEqual(['I', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
  expect(quickFavorites(promoteFavorite(list, 'I'))).toHaveLength(8);
});