import { describe, expect, it } from 'vitest';
import { resolveApiBase } from './apiBase';

describe('API configuration', () => {
  it('preserves the regular default and configured origin', () => {
    expect(resolveApiBase(false)).toBe('http://localhost:8000');
    expect(resolveApiBase(false, 'https://example.invalid/')).toBe('https://example.invalid');
  });
  it('isolated mode accepts only the exact local proxy path', () => {
    expect(resolveApiBase(true, '/__isolated_api')).toBe('/__isolated_api');
    for (const candidate of [undefined, '', 'http://localhost:8000', 'http://127.0.0.1:8011', '/__isolated_api/']) {
      expect(() => resolveApiBase(true, candidate)).toThrow();
    }
  });
});
