import { agentKey } from './agentName';

// WebP made by scripts/optimize-images.mjs; a PNG that hasn't been through it
// yet still resolves (just heavier).
const iconModules = import.meta.glob('../assets/agents/*.{webp,png}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const iconMap: Record<string, string> = {};
for (const [path, url] of Object.entries(iconModules)) {
  const file = path.split('/').pop() ?? '';
  const name = file.replace(/\.(webp|png)$/i, '');
  iconMap[agentKey(name)] = url;
}

export function agentIconUrl(agent: string | undefined | null): string | undefined {
  if (!agent) return undefined;
  return iconMap[agentKey(agent)];
}
