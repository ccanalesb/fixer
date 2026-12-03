/**
 * Where a provider's address points: this Mac, the photographer's own network, or an
 * online service. Photos go to an online service only with the photographer's consent.
 */
import { normalizeBaseUrlInput } from './base-url.js';

export type ProviderWhere = 'this_mac' | 'your_network' | 'online';

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return false;
  const [a, b] = parts as [number, number, number, number];
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}

export function providerWhere(baseUrl: string): ProviderWhere {
  let host: string;
  try {
    host = new URL(normalizeBaseUrlInput(baseUrl)).hostname.toLowerCase();
  } catch {
    return 'online';
  }
  host = host.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host === '::1' || host === '0.0.0.0' || host.startsWith('127.')) return 'this_mac';
  if (isPrivateIpv4(host)) return 'your_network';
  if (/^f[cd][0-9a-f]{2}:/.test(host) || host.startsWith('fe80:')) return 'your_network';
  if (!host.includes('.') || /\.(local|lan|home|internal|localdomain)$/.test(host)) return 'your_network';
  return 'online';
}
