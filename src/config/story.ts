export interface TimelineItem {
  date: string;
  title: string;
  more: string;
}

export interface StoryConfig {
  name: string;
  fullName: string;
  from: string;
  year: string;
  envelopeNote: string;
  specialGreeting: string;
  special: string[];
  timeline: TimelineItem[];
  greeting: string;
  letter: string[];
  closing: string;
  signoff: string;
}

/* ============================================================
   EDIT YOUR WORDS HERE. Keep the quotation marks and commas.
   ============================================================ */
export const STORY: StoryConfig = {
  name: 'Alfiya',
  fullName: 'Alfiya',
  from: 'Balaji',
  year: '2026',
  envelopeNote: 'Only for you, Alfiya ♥',
  specialGreeting: 'My Alfiya,',
  special: [
    'If I could wrap up one feeling for you this Christmas, it would be how much you mean to me.',
    'Even on the days that feel heavy or messy, the way I care about you never fades—it stays quiet, steady, and real.',
    'You are still my favourite person to laugh with, to dream with, and to come back to.',
    'So take a breath, smile for me, and know that my heart is right here with you.',
  ],
  timeline: [
    {
      date: '12 April 2022',
      title: 'The day our paths crossed.',
      more: 'Neither of us knew then how much that day would come to mean. I am so glad it happened.',
    },
    {
      date: '25 February 2024',
      title: 'The beginning of a new chapter.',
      more: 'The day “you” and “I” started to become “us”.',
    },
    {
      date: 'December 2026',
      title: 'Another Christmas and another page in our story.',
      more: 'Still being written, and I still want every warm chapter with you.',
    },
  ],
  greeting: 'Dear Alfiya,',
  letter: [
    "I built this little world for you hoping it would make you smile this Christmas—something warm you could open slowly and come back to whenever you need a reminder of how loved you are.",
    "Ever since 12 April 2022, when our paths first crossed, you've been such a bright part of my life. On 25 February 2024, our new chapter began, and even through the ups and downs, you've meant more to me than words can easily hold.",
    "I know we've had our hard moments, and I hate that we ever ended up hurting each other. I'm truly sorry for the times I made you feel unheard—all I ever wanted was to be on your team, to protect what we have, and to love you well.",
    "What I love most about us is still the simplest stuff: your laugh, the way ordinary days feel lighter when you're in them, and the quiet comfort of just being yours.",
    "This Christmas, I'm wishing you a heart full of peace, the sweetest surprises, and every bit of happiness you deserve. I'm still right here, choosing you and rooting for us.",
  ],
  closing: 'Merry Christmas, my love.',
  signoff: 'Always yours,',
};
