import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveDefaultApiBaseUrl } from '../services/api';

describe('resolveDefaultApiBaseUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('defaults to localhost Flask URL when served on localhost without VITE_API_URL', () => {
    vi.stubEnv('VITE_API_URL', '');
    vi.stubGlobal('window', { location: { hostname: 'localhost' } });
    expect(resolveDefaultApiBaseUrl()).toBe('http://localhost:5000/api/v1');
  });

  it('defaults to same-origin /api/v1 when deployed to a non-localhost domain such as Vercel', () => {
    vi.stubEnv('VITE_API_URL', '');
    vi.stubGlobal('window', { location: { hostname: 'cin-llpin-checker.vercel.app' } });
    expect(resolveDefaultApiBaseUrl()).toBe('/api/v1');
  });

  it('honors explicit VITE_API_URL override and strips trailing slashes', () => {
    vi.stubEnv('VITE_API_URL', 'https://api.example.com/api/v1///');
    vi.stubGlobal('window', { location: { hostname: 'cin-llpin-checker.vercel.app' } });
    expect(resolveDefaultApiBaseUrl()).toBe('https://api.example.com/api/v1');
  });
});
