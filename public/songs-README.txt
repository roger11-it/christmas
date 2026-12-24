HOW TO ADD YOUR 2 SONGS (m1 & m2) FOR GITHUB PAGES
===================================================

1. Put your two song files in EITHER `public/` OR the main repo root folder:
   - m1.mp3   (also supports .m4a, .wav, .ogg, .aac)
   - m2.mp3   (also supports .m4a, .wav, .ogg, .aac)
   The GitHub Pages build copies them automatically and starts playing `m1`
   as soon as the page opens, then continues to `m2` in a loop.

2. Lyrics / captions (automatic, checked in this order):
   a) External lyric file beside the songs (best for exact timing):
      - m1.lrc   (also supports .vtt or .srt)
      - m2.lrc   (also supports .vtt or .srt)
   b) Embedded lyrics inside the MP3 file itself (ID3v2 SYLT or USLT tags).
      If your MP3 already has embedded lyrics or title/artist tags, the page
      reads them automatically right in the browser!
   c) Or paste lyrics directly in `src/config/songs.ts`.

3. Push to GitHub:
   - GitHub Actions (`.github/workflows/deploy.yml`) builds `dist/` and deploys
     straight to GitHub Pages.
   - Because `base: './'` is already configured, `m1`, `m2`, and their lyric
     files work seamlessly on any GitHub Pages URL.

Note: Rename `public/m1.mp3` and `public/m2.mp3` with exact lowercase names.
You can also test with `?preview` at the end of the URL to see the 5-second
countdown before Christmas.
