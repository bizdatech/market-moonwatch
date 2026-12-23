import { expect, it } from 'vitest';
import { quickFavorites, promoteFavorite, reorderFavorites } from './favorites';
it('shows at most eight quick favorites while preserving overflow', () => {
  const list = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
  expect(quickFavorites(list)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
  expect(promoteFavorite(list, 'I')).toEqual(['I', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
  expect(quickFavorites(promoteFavorite(list, 'I'))).toHaveLength(8);
});
it('reorders quick favorites left and right while preserving overflow', () => {
  const list = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
  expect(reorderFavorites(list, 'A', 'C')).toEqual(['B', 'C', 'A', 'D', 'E', 'F', 'G', 'H', 'I']);
  expect(reorderFavorites(list, 'D', 'A')).toEqual(['D', 'A', 'B', 'C', 'E', 'F', 'G', 'H', 'I']);
  expect(reorderFavorites(list, 'B', 'B')).toEqual(list);
  expect(reorderFavorites(list, 'Z', 'A')).toEqual(list);
});