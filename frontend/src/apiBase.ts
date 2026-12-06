/** Shared API origin. Isolated mode fails closed rather than falling back. */
export function resolveApiBase(isolated: boolean, configured?: string): string {
  if (isolated) {
    if (configured !== '/__isolated_api') throw new Error('Invalid isolated API configuration');
    return configured;
  }
  return (configured || 'http://localhost:8000').replace(/\/$/, '');
}

export const apiBase = resolveApiBase(import.meta.env.MODE === 'isolated', import.meta.env.VITE_API_BASE_URL);
