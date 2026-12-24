/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { AtmosphereCanvases, type FxHandle } from './components/AtmosphereCanvases';
import { SongPlayer } from './components/SongPlayer';
import { STORY } from './config/story';

type Stage = 'count' | 'leader' | 'intro' | 'envelope' | 'site';

const INTRO_CARDS = [
  `${STORY.from} presents`,
  'In a world full of Christmas lights…',
  'one smile outshines them all.',
  'It belongs to someone who makes ordinary days feel like a movie.',
  'And in every take, he would choose her again.',
  STORY.name,
];

const CREDITS = [
  `Starring ${STORY.fullName}`,
  'as the love of the story',
  `Written and directed by ${STORY.from}`,
  'Music: songs chosen just for you',
  'Special effects: a thousand little hearts',
  'Running time: always',
  'To be continued…',
];

const ORNAMENTS = [
  { left: '8%', len: 78, color: '#8B3037', delay: '0s' },
  { left: '86%', len: 112, color: '#C9A66D', delay: '-2s' },
];

export default function App() {
  const reduced = useMemo(
    () =>
      typeof window !== 'undefined'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : false,
    [],
  );

  const fxRef = useRef<FxHandle | null>(null);
  const introTimerRef = useRef<number | null>(null);
  const sealTimerRef = useRef<number | null>(null);
  const leaderTimerRef = useRef<number | null>(null);
  const lightsRef = useRef<SVGSVGElement | null>(null);
  const bulbsRef = useRef<HTMLDivElement | null>(null);
  const siteRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLElement | null>(null);
  const finaleRef = useRef<HTMLElement | null>(null);
  const flareRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLParagraphElement | null>(null);

  const [stage, setStage] = useState<Stage>('count');
  const [countdownReady, setCountdownReady] = useState(false);
  const [timeLeft, setTimeLeft] = useState({ d: 0, h: '00', m: '00', s: '00' });
  const [leaderNum, setLeaderNum] = useState(3);
  const [cardIndex, setCardIndex] = useState(-1);
  const [envOpen, setEnvOpen] = useState(false);
  const [envRead, setEnvRead] = useState(false);
  const [openChapters, setOpenChapters] = useState<Record<number, boolean>>({});
  const [letterWritten, setLetterWritten] = useState(false);
  const [letterInstant, setLetterInstant] = useState(false);
  const [finaleLive, setFinaleLive] = useState(false);
  const [activeNav, setActiveNav] = useState('home');

  const locked = stage !== 'site';

  // Lock body scroll during intro/countdown stages
  useEffect(() => {
    document.body.classList.toggle('locked', locked);
    return () => {
      document.body.classList.remove('locked');
    };
  }, [locked]);

  // Countdown to Christmas (add ?preview for a 5-second test countdown)
  useEffect(() => {
    const target = window.location.search.includes('preview')
      ? Date.now() + 5000
      : new Date(2026, 11, 25).getTime();

    let fired = false;
    let timer = 0;

    const tick = () => {
      const t = Math.max(0, Math.ceil((target - Date.now()) / 1000));
      setTimeLeft({
        d: (t / 86400) | 0,
        h: String(((t / 3600) % 24) | 0).padStart(2, '0'),
        m: String(((t / 60) % 60) | 0).padStart(2, '0'),
        s: String(t % 60 | 0).padStart(2, '0'),
      });
      if (t === 0 && !fired) {
        fired = true;
        window.clearInterval(timer);
        setCountdownReady(true);
        fxRef.current?.show(6);
      }
    };

    timer = window.setInterval(tick, 250);
    tick();
    return () => window.clearInterval(timer);
  }, []);

  // Precompute word stagger indices for letter reveal
  const letterData = useMemo(() => {
    let idx = 0;
    const makeWords = (text: string) =>
      text.split(' ').map((word) => ({ word, delay: reduced ? 0 : idx++ * 55 }));

    const greeting = makeWords(STORY.greeting);
    const paragraphs = STORY.letter.filter((p) => p.trim()).map((p) => makeWords(p));
    const closing = makeWords(STORY.closing);
    const signoffDelay = reduced ? 0 : (idx += 6) * 55;
    const fromDelay = reduced ? 0 : (idx += 6) * 55;

    return { greeting, paragraphs, closing, signoffDelay, fromDelay };
  }, [reduced]);

  // Precompute twinkling bulb coordinates
  const bulbs = useMemo(() => {
    return Array.from({ length: 20 }, (_, i) => {
      const x = (i + 0.5) / 20;
      const t = (x * 4) % 1;
      const seg = Math.floor(x * 4);
      const y =
        seg === 0
          ? 2 * t * (1 - t) * 34 + (1 - t) * (1 - t) * 4 + t * t * 8
          : 8 + (seg % 2 ? -1 : 1) * 2 * t * (1 - t) * 26;
      return {
        left: `calc(${x * 100}% - 4px)`,
        top: `${44 + y * 2}px`,
        delay: `${-((i * 0.47) % 3)}s`,
      };
    });
  }, []);

  // Clear timers on unmount
  useEffect(() => {
    return () => {
      if (introTimerRef.current) window.clearTimeout(introTimerRef.current);
      if (sealTimerRef.current) window.clearTimeout(sealTimerRef.current);
      if (leaderTimerRef.current) window.clearInterval(leaderTimerRef.current);
    };
  }, []);

  const toEnvelope = () => {
    if (introTimerRef.current) window.clearTimeout(introTimerRef.current);
    fxRef.current?.release();
    setStage('envelope');
  };

  const runIntro = () => {
    if (introTimerRef.current) window.clearTimeout(introTimerRef.current);
    let i = 0;

    const showNext = () => {
      if (i >= INTRO_CARDS.length) {
        toEnvelope();
        return;
      }
      const current = i;
      const last = current === INTRO_CARDS.length - 1;
      i += 1;

      setCardIndex(current);

      const c = cardRef.current;
      if (c) {
        c.className = '';
        void c.offsetWidth;
        c.className = `${last ? 'name ' : current === 0 ? 'first ' : ''}show`;
      }

      const flare = flareRef.current;
      if (flare) {
        flare.classList.remove('go');
        void flare.offsetWidth;
        if (!reduced) flare.classList.add('go');
      }

      if (last) {
        fxRef.current?.release();
        fxRef.current?.show(7);
      } else {
        fxRef.current?.heart();
        fxRef.current?.burst(
          window.innerWidth * Math.random(),
          window.innerHeight * (0.15 + 0.2 * Math.random()),
          40,
        );
      }

      introTimerRef.current = window.setTimeout(showNext, last ? 5500 : 3200);
    };

    setStage('intro');
    // Allow intro stage to mount visibly before starting animations
    introTimerRef.current = window.setTimeout(showNext, 40);
  };

  const handleOpenGift = () => {
    if (reduced) {
      runIntro();
      return;
    }
    setLeaderNum(3);
    setStage('leader');
    let n = 3;
    if (leaderTimerRef.current) window.clearInterval(leaderTimerRef.current);
    leaderTimerRef.current = window.setInterval(() => {
      n -= 1;
      if (n > 0) {
        setLeaderNum(n);
      } else {
        if (leaderTimerRef.current) window.clearInterval(leaderTimerRef.current);
        runIntro();
      }
    }, 1000);
  };

  const handleBreakSeal = () => {
    if (envOpen) return;
    setEnvOpen(true);
    sealTimerRef.current = window.setTimeout(() => {
      setEnvRead(true);
      fxRef.current?.show(4);
    }, reduced ? 100 : 2600);
  };

  const handleEnterStory = () => {
    setStage('site');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleReplay = () => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    setEnvOpen(false);
    setEnvRead(false);
    setCardIndex(-1);
    runIntro();
  };

  const handleShowAllLetter = () => {
    setLetterInstant(true);
    setLetterWritten(true);
    sheetRef.current?.classList.add('in');
  };

  // Scroll observers once inside the story site
  useEffect(() => {
    if (stage !== 'site') return;
    const root = siteRef.current;
    if (!root) return;

    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 },
    );
    root.querySelectorAll('.reveal').forEach((node) => revealObserver.observe(node));

    let letterObserver: IntersectionObserver | null = null;
    if (sheetRef.current) {
      letterObserver = new IntersectionObserver(
        (entries, obs) => {
          if (entries[0].isIntersecting) {
            setLetterWritten(true);
            obs.disconnect();
          }
        },
        { rootMargin: '0px 0px -35% 0px' },
      );
      letterObserver.observe(sheetRef.current);
    }

    let finaleObserver: IntersectionObserver | null = null;
    if (finaleRef.current) {
      finaleObserver = new IntersectionObserver(
        (entries) => setFinaleLive(entries[0].isIntersecting),
        { threshold: 0.3 },
      );
      finaleObserver.observe(finaleRef.current);
    }

    const navObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.target.id) {
            setActiveNav(entry.target.id);
          }
        });
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    root.querySelectorAll('section').forEach((sec) => navObserver.observe(sec));

    return () => {
      revealObserver.disconnect();
      letterObserver?.disconnect();
      finaleObserver?.disconnect();
      navObserver.disconnect();
    };
  }, [stage]);

  // Subtle parallax for hero string lights
  useEffect(() => {
    if (reduced) return;
    const onScroll = () => {
      const y = window.scrollY;
      if (y < window.innerHeight) {
        if (bulbsRef.current) bulbsRef.current.style.transform = `translateY(${y * 0.15}px)`;
        if (lightsRef.current) lightsRef.current.style.transform = `translateY(${y * 0.15}px)`;
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [reduced]);

  return (
    <>
      <AtmosphereCanvases ref={fxRef} reduced={reduced} locked={locked} />

      {/* Stage 1: Christmas countdown */}
      <div className={`stage${stage !== 'count' ? ' gone' : ''}`} id="count">
        <h1>{countdownReady ? `Merry Christmas, ${STORY.name}!` : `${STORY.name}, something made for you is waiting`}</h1>
        <div className="clock">
          <div>
            <b>{timeLeft.d}</b>
            <span>days</span>
          </div>
          <div>
            <b>{timeLeft.h}</b>
            <span>hours</span>
          </div>
          <div>
            <b>{timeLeft.m}</b>
            <span>minutes</span>
          </div>
          <div>
            <b>{timeLeft.s}</b>
            <span>seconds</span>
          </div>
        </div>
        <p>
          {countdownReady
            ? 'It’s time. Turn your sound on.'
            : 'until Christmas. Tap anywhere for a little love ♥'}
        </p>
        {countdownReady && (
          <button type="button" className="btn" id="gift" onClick={handleOpenGift}>
            Open your gift ♥
          </button>
        )}
      </div>

      {/* Stage 2: Cinema leader countdown */}
      <div className={`stage${stage !== 'leader' ? ' gone' : ''}`} id="leader" hidden={stage !== 'leader'}>
        <div className="reel">{leaderNum}</div>
      </div>

      {/* Stage 3: Opening title cards */}
      <div className={`stage${stage !== 'intro' ? ' gone' : ''}`} id="intro">
        <div className="leak" />
        <div className="bar top" />
        <div className="bar bot" />
        <div className="flare" ref={flareRef} />
        <p id="card" ref={cardRef} aria-live="polite">
          {cardIndex >= 0 ? INTRO_CARDS[cardIndex] : ''}
        </p>
        <button type="button" className="btn" id="skip" onClick={toEnvelope}>
          Skip intro
        </button>
      </div>

      {/* Stage 4: Wax seal envelope & special note */}
      <div
        className={`stage${stage !== 'envelope' ? ' gone' : ''}${envRead ? ' ready read' : ''}`}
        id="envelope"
        hidden={stage !== 'envelope'}
      >
        <div className="leak" />
        <div className={`env-wrap${envOpen ? ' open' : ''}`}>
          <div className="env-back" />
          <div className="note">{STORY.envelopeNote}</div>
          <div className="env-front">
            <i />
            <i />
            <i />
          </div>
          <div className="flap">
            <i />
          </div>
          <button
            type="button"
            id="seal"
            onClick={handleBreakSeal}
            aria-label="Break the wax seal and open the letter"
          >
            <span className="wax">{STORY.name[0]}</span>
          </button>
        </div>
        <p className="caps" id="hint">
          Touch the seal to open
        </p>
        <article className="sheet" id="special">
          <p className="hello">{STORY.specialGreeting}</p>
          {STORY.special.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
          <p className="sign">
            {STORY.signoff} {STORY.from} ♥
          </p>
        </article>
        <button type="button" className="btn" id="enter" onClick={handleEnterStory}>
          Step into the story
        </button>
      </div>

      {/* Stage 5: Main story experience */}
      <div id="site" ref={siteRef} inert={locked ? true : undefined}>
        <nav aria-label="Scenes">
          <a href="#home" className={activeNav === 'home' ? 'on' : ''}>
            Opening
          </a>
          <a href="#story" className={activeNav === 'story' ? 'on' : ''}>
            Our story
          </a>
          <a href="#letter" className={activeNav === 'letter' ? 'on' : ''}>
            The letter
          </a>
          <a href="#finale" className={activeNav === 'finale' ? 'on' : ''}>
            Finale
          </a>
        </nav>

        <main>
          <section id="home">
            <svg
              ref={lightsRef}
              className="lights"
              viewBox="0 0 100 40"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path d="M0 4Q12.5 34 25 8T50 8T75 8T100 4" vectorEffect="non-scaling-stroke" />
            </svg>
            <div ref={bulbsRef} aria-hidden="true">
              {bulbs.map((b, i) => (
                <i
                  key={i}
                  className="bulb"
                  style={{ left: b.left, top: b.top, animationDelay: b.delay }}
                />
              ))}
            </div>
            {ORNAMENTS.map((o, i) => (
              <svg
                key={i}
                className="orn"
                style={{ left: o.left, animationDelay: o.delay }}
                viewBox={`0 0 34 ${o.len + 34}`}
                aria-hidden="true"
              >
                <path d={`M17 0V${o.len}`} stroke="#C9A66D" />
                <rect x="12" y={o.len - 3} width="10" height="7" fill="#C9A66D" />
                <circle cx="17" cy={o.len + 18} r="15" fill={o.color} />
                <circle cx="11" cy={o.len + 12} r="4" fill="#fff" opacity=".35" />
              </svg>
            ))}

            <p className="caps reveal">Christmas {STORY.year}</p>
            <h1 className="reveal d1">
              A Christmas love story
              <em>{STORY.name}</em>
            </h1>
            <p className="sub reveal d2">One girl, one story, and a love still being written.</p>
            <p className="billing reveal d2">
              {STORY.from} presents
              <br />
              Starring {STORY.name}
              <br />
              Written and directed with love by {STORY.from}
            </p>
            <a className="down caps" href="#thought">
              Scroll gently ↓
            </a>
          </section>

          <section id="thought" className="parch">
            <p className="caps reveal">A little thought</p>
            <div className="rule" />
            <p className="q">
              <span className="reveal">Every day with you has a little magic.</span>
              <span className="reveal d2">And my favourite part is you.</span>
            </p>
            <div className="rule" />
          </section>

          <section id="story">
            <p className="caps reveal">Chapter by chapter</p>
            <h2 className="reveal d1">Our story</h2>
            <ol className="tl">
              {STORY.timeline.map((item, i) => {
                const isOpen = Boolean(openChapters[i]);
                return (
                  <li key={item.date} className={`reveal${isOpen ? ' on' : ''}`}>
                    <i className="mk" />
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenChapters((prev) => ({ ...prev, [i]: !prev[i] }))}
                    >
                      <span className="date caps">{item.date}</span>
                      <h3>{item.title}</h3>
                      <span className="more">
                        <span>{item.more}</span>
                      </span>
                      <span className="tap caps">Touch to light this page</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>

          <section id="letter">
            <h2 className="reveal">A Christmas letter</h2>
            {!letterInstant && (
              <button type="button" className="caps" id="showall" onClick={handleShowAllLetter}>
                Show the whole letter
              </button>
            )}
            <article
              ref={sheetRef}
              className={`sheet reveal${letterWritten ? ' written' : ''}`}
            >
              <p className="hello">
                {letterData.greeting.map((w, i) => (
                  <span
                    key={i}
                    className="w"
                    style={
                      letterInstant
                        ? { transition: 'none' }
                        : { transitionDelay: `${w.delay}ms` }
                    }
                  >
                    {w.word}{' '}
                  </span>
                ))}
              </p>
              {letterData.paragraphs.map((para, pIdx) => (
                <p key={pIdx}>
                  {para.map((w, wIdx) => (
                    <span
                      key={wIdx}
                      className="w"
                      style={
                        letterInstant
                          ? { transition: 'none' }
                          : { transitionDelay: `${w.delay}ms` }
                      }
                    >
                      {w.word}{' '}
                    </span>
                  ))}
                </p>
              ))}
              <p className="sign">
                {letterData.closing.map((w, i) => (
                  <span
                    key={i}
                    className="w"
                    style={
                      letterInstant
                        ? { transition: 'none' }
                        : { transitionDelay: `${w.delay}ms` }
                    }
                  >
                    {w.word}{' '}
                  </span>
                ))}
                <br />
                <span
                  className="w"
                  style={
                    letterInstant
                      ? { transition: 'none' }
                      : { transitionDelay: `${letterData.signoffDelay}ms` }
                  }
                >
                  {STORY.signoff}
                </span>
                <br />
                <span
                  className="w"
                  style={
                    letterInstant
                      ? { transition: 'none' }
                      : { transitionDelay: `${letterData.fromDelay}ms` }
                  }
                >
                  {STORY.from}.
                </span>
              </p>
              <div className="wax" aria-hidden="true">
                {STORY.name[0]}
              </div>
            </article>
          </section>

          <section id="finale" ref={finaleRef} className={finaleLive ? 'live' : ''}>
            <div className="zoom" />
            <div className="final-in">
              <p className="wish reveal">May your days be gentle and golden.</p>
              <p className="merry reveal d2">{STORY.closing}</p>
              <svg className="star reveal" viewBox="0 0 100 100" aria-hidden="true">
                <path fill="#F6D69B" d="M50 2 57 40 98 50 57 60 50 98 43 60 2 50 43 40Z" />
              </svg>
              <div className="credits caps reveal cr">
                <div>
                  {CREDITS.map((line, i) => (
                    <div key={i}>{line}</div>
                  ))}
                </div>
              </div>
              <button type="button" className="btn" onClick={handleReplay}>
                Watch the opening again
              </button>
            </div>
          </section>
        </main>
      </div>

      {/* Real 2-song player (m1 & m2) with automatic ID3/LRC/VTT/SRT lyric captions */}
      <SongPlayer />
    </>
  );
}
