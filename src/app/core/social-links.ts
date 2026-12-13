/** Daywave's official profiles, in the order the footer shows them. */
export const socialLinks = [
  { id: 'x', platform: 'X', url: 'https://x.com/daywave365' },
  { id: 'instagram', platform: 'Instagram', url: 'https://www.instagram.com/daywave365/' },
  { id: 'threads', platform: 'Threads', url: 'https://www.threads.com/@daywave365' },
  {
    id: 'facebook',
    platform: 'Facebook',
    url: 'https://www.facebook.com/profile.php?id=61597356305668',
  },
] as const;

export type SocialLink = (typeof socialLinks)[number];
