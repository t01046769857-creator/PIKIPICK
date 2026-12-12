const pendingBadgeSlugs = new Set<string>();

/** Keeps server-confirmed badge awards until the treasure scene is mounted. */
export function publishAwardedBadges(slugs: string[]): void {
  for (const slug of slugs) {
    if (typeof slug === 'string' && slug) pendingBadgeSlugs.add(slug);
  }
}

/** Takes each pending award once; a page reload starts with an empty buffer. */
export function takePendingAwardedBadges(): string[] {
  const slugs = [...pendingBadgeSlugs];
  pendingBadgeSlugs.clear();
  return slugs;
}
