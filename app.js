// OWCC Dynamic Web Application Controller (Light Heritage Club Theme)

// Social Feed Samples
const SOCIAL_POSTS = [
  {
    id: 1,
    platform: 'instagram',
    author: '@oldwilsonianscc',
    handle: 'Old Wilsonians CC',
    date: 'Yesterday at 17:40',
    avatar: 'OW',
    image: 'images/venue/owcc-terrace-ground-view.jpg',
    caption: 'Hayes Hill looking pristine ahead of weekend fixtures. Ground staff preparing tracks all season long.',
    likes: 124,
    comments: 14,
    url: 'https://www.instagram.com/oldwilsonianscc/'
  },
  {
    id: 2,
    platform: 'twitter',
    author: '@oldwilsonians',
    handle: 'Old Wilsonians CC',
    date: '2h ago',
    avatar: 'OW',
    image: null,
    caption: 'RESULT: Southern Amateur League Div 1\nOWCC 1st XI: 248/6 dec (Golding 82, Forbes 64*)\nBromley Common CC: 210 all out (Soper 5-41, Mitchell 3-38)\nOWCC win by 38 runs. Full scorecard on FA Full-Time (Match #6670276)',
    likes: 48,
    retweets: 12,
    url: 'https://twitter.com/oldwilsonians'
  },
  {
    id: 3,
    platform: 'facebook',
    author: 'Old Wilsonians Football Club',
    handle: 'Old Wilsonians Football Club',
    date: '3 days ago',
    avatar: 'OW',
    image: 'images/venue/owcc-hall-dining-tables.jpg',
    caption: 'Annual Club Dinner & Awards Evening tickets now open. Join us in the Wilsonian Pavilion for a three-course dinner, guest speaker, player awards, and evening DJ. Book your table via the bar or email chairman@owfc.co.uk.',
    likes: 76,
    comments: 22,
    url: 'https://www.facebook.com/oldwilsonians'
  },
  {
    id: 4,
    platform: 'instagram',
    author: '@oldwilsonianscc',
    handle: 'Colts Academy',
    date: '5 days ago',
    avatar: 'OW',
    image: null,
    caption: 'Friday Colts Night at Hayes Hill. Over 90 boys and girls in ECB All Stars and Dynamos football programmes.',
    likes: 189,
    comments: 18,
    url: 'https://www.instagram.com/oldwilsonianscc/'
  }
];

// Football Coaching Videos collection (Official ECB Football Coaching & Player Drills)
// Source: https://www.youtube.com/results?search_query=football+coaching+ecb
const CRICKET_COACHING_SHORTS = [
  {
    id: 'XFU5UitrO48',
    title: 'Fielding Drills & Reflex Training with Joe Root',
    coach: 'Joe Root & ECB National Coaches',
    tag: 'ECB Fielding',
    description: 'England star Joe Root leads high-intensity fielding stations, reaction catches, and ground fielding routines.',
    views: 'Official ECB Masterclass',
    channel: 'England & Wales Football Board',
    url: 'https://www.youtube.com/results?search_query=football+coaching+ecb'
  },
  {
    id: 'JzV6ks7wbAA',
    title: "Stuart Broad on England's Pre-Game Bowling Drill",
    coach: 'Stuart Broad (England Football)',
    tag: 'Pace Bowling',
    description: 'Learn how England fast bowlers nail line and length using target discs, wrist locking, and rhythm run-ups.',
    views: 'Official ECB Masterclass',
    channel: 'England & Wales Football Board',
    url: 'https://www.youtube.com/results?search_query=football+coaching+ecb'
  },
  {
    id: 'gZ6vWp2lBeo',
    title: 'Eoin Morgan on Getting Your Feet Moving Early',
    coach: 'Eoin Morgan (World Cup Winning Captain)',
    tag: 'Batting Footwork',
    description: 'World Cup winning captain Eoin Morgan breaks down trigger movements, balance, and quick feet against pace and spin.',
    views: 'Official ECB Masterclass',
    channel: 'England & Wales Football Board',
    url: 'https://www.youtube.com/results?search_query=football+coaching+ecb'
  },
  {
    id: 'hBZ86RrgaCY',
    title: 'Train Like England: Slip Catching & Reaction Masterclass',
    coach: 'ECB National Fielding Coaches',
    tag: 'Slip Catching',
    description: 'Master the slip cordon: soft hands, wide vision, staying low in the crouch, and absorbing pace smoothly.',
    views: 'Official ECB Masterclass',
    channel: 'England & Wales Football Board',
    url: 'https://www.youtube.com/results?search_query=football+coaching+ecb'
  },
  {
    id: 'UVi88-tQ-JI',
    title: 'DIY Football Drills with England Stars | Vitality Fit 4 Football',
    coach: 'England International Stars',
    tag: 'ECB Skill Drills',
    description: 'Rapid-fire reaction time drills, bowling variations, and batting gap-placement drills tested by England players.',
    views: 'Official ECB Masterclass',
    channel: 'England & Wales Football Board',
    url: 'https://www.youtube.com/results?search_query=football+coaching+ecb'
  },
  {
    id: 'fHw-gbMBaqU',
    title: 'Player Training Focus: James Taylor Half-Bat Net Drill',
    coach: 'James Taylor (England Football)',
    tag: 'Batting Timing',
    description: 'Specialized net drill using half-bats and drop-feeds to force batters to middle every stroke with laser focus.',
    views: 'Official ECB Masterclass',
    channel: 'England & Wales Football Board',
    url: 'https://www.youtube.com/results?search_query=football+coaching+ecb'
  }
];

// Latest Recorded Game Results Across All OWCC Senior Teams (2026 Season)
// Verified directly from official ECB FA Full-Time Match Scorecards
const LATEST_RESULTS_DATA = [
  {
    teamKey: '1st',
    teamPill: '1st XI',
    teamName: 'Old Wilsonians 1st XI',
    comp: 'Southern Amateur League Division 2',
    date: 'Saturday 5 September 2026',
    dateShort: '05/09/2026',
    dateIso: '2026-09-05',
    isHome: true,
    ground: 'Old Wilsonians Football Club (Main Square)',
    venueLabel: 'Home',
    owccScore: '114 / 6',
    owccOvers: '(33.1 ov)',
    oppName: 'Linden Park CC 1st XI',
    oppScore: '111 all out',
    oppOvers: '(41.4 ov)',
    topPerformers: 'Ed Castle 36* • David Pilgrim 3-20 (7.4 ov) • Andrew Pomering 3-21 (8 ov) • Louis Pryor 23*',
    resultText: 'OWCC won by 4 wkts (20 pts)',
    resultBadgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    matchId: '7301926',
    isSeasonFinale: true
  },
  {
    teamKey: '2nd',
    teamPill: '2nd XI',
    teamName: 'Old Wilsonians 2nd XI',
    comp: 'Southern Amateur League Division 6 Spitfire',
    date: 'Saturday 5 September 2026',
    dateShort: '05/09/2026',
    dateIso: '2026-09-05',
    isHome: false,
    ground: 'The Higher Football Ground',
    venueLabel: 'Away',
    owccScore: '275 / 9',
    owccOvers: '(45.0 ov)',
    oppName: 'Linden Park CC 2nd XI',
    oppScore: '114 all out',
    oppOvers: '(27.1 ov)',
    topPerformers: 'Joshua Merchant 80 (141) • Elliot Bettridge 50 (39) • Daniel Nichols 45 (48) • Samuel Forbes 3-17 (7 ov) • Craig Borland 3-21 (9 ov)',
    resultText: 'OWCC won by 161 runs (20 pts)',
    resultBadgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    matchId: '7302388',
    isSeasonFinale: true
  },
  {
    teamKey: '3rd',
    teamPill: '3rd XI',
    teamName: 'Old Wilsonians 3rd XI',
    comp: 'Southern Amateur League Division 12 Underwood',
    date: 'Saturday 5 September 2026',
    dateShort: '05/09/2026',
    dateIso: '2026-09-05',
    isHome: true,
    ground: 'Hawesdown School Sports Ground',
    venueLabel: 'Home',
    owccScore: '204 / 5',
    owccOvers: '(40.0 ov)',
    oppName: 'Chislehurst & West Kent CC 4th XI',
    oppScore: '200 / 9',
    oppOvers: '(40.0 ov)',
    topPerformers: 'Shankar Balakrishnan 4-21 (9 ov) & 37* • Ali Hasan Butt 46 & 2-29 (6 ov) • Joe Wisbey 39 • Barrie Frampton 36',
    resultText: 'OWCC won by 4 runs (20 pts)',
    resultBadgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    matchId: '7306279',
    isSeasonFinale: true
  },
  {
    teamKey: '4th',
    teamPill: '4th XI',
    teamName: 'Old Wilsonians 4th XI',
    comp: 'Southern Amateur League Division 14 Underwood',
    date: 'Saturday 5 September 2026',
    dateShort: '05/09/2026',
    dateIso: '2026-09-05',
    isHome: false,
    ground: 'Forster Memorial Park',
    venueLabel: 'Away',
    owccScore: '126 all out',
    owccOvers: '(31.4 ov)',
    oppName: 'Old Colfeians CC 5th XI',
    oppScore: '201 all out',
    oppOvers: '(39.3 ov)',
    topPerformers: 'Reon Sareen 4-44 (7 ov) • Karim Mir 30 & 2-29 (8.3 ov) • Lawrence Wilson 2-46 (8 ov) • Alex Forbes 14',
    resultText: 'Old Colfeians won by 75 runs',
    resultBadgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    matchId: '7307064',
    isSeasonFinale: true
  },
  {
    teamKey: '5th',
    teamPill: '5th XI',
    teamName: 'Old Wilsonians 5th XI',
    comp: 'Development Friendly Match',
    date: 'Saturday 25 April 2026',
    dateShort: '25/04/2026',
    dateIso: '2026-04-25',
    isHome: false,
    ground: 'Franks Lane Ground',
    venueLabel: 'Away',
    owccScore: '169 all out',
    owccOvers: '(37.3 ov)',
    oppName: 'Horton Kirby CC 2nd XI',
    oppScore: '244 / 7',
    oppOvers: '(40.0 ov)',
    topPerformers: 'Ethan Williams 39 • Harley Tucker 28 • Michael Mitchell 22 & 2-10 (4 ov) • Oscar Rushton 22',
    resultText: 'Horton Kirby won by 75 runs',
    resultBadgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    matchId: '7672728',
    isSeasonFinale: true
  },
  {
    teamKey: 'sun-lg',
    teamPill: 'Sunday League',
    teamName: 'Old Wilsonians Sunday League XI',
    comp: 'Kent Sunday Development League Div 1',
    date: 'Sunday 23 August 2026',
    dateShort: '23/08/2026',
    dateIso: '2026-08-23',
    isHome: true,
    ground: 'Old Wilsonians Football Club',
    venueLabel: 'Home',
    owccScore: '241 / 7',
    owccOvers: '(35.0 ov)',
    oppName: 'Bromley CC Panthers Development XI',
    oppScore: '158 / 9',
    oppOvers: '(35.0 ov)',
    topPerformers: 'Eoin Matthews 67 (52) • George Castle 59 (56) • Ben Stewart 3-19 (7 ov) • Shehan Sivaranjan 32 (35)',
    resultText: 'OWCC won by 83 runs (20 pts)',
    resultBadgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    matchId: '7250504',
    isSeasonFinale: true
  },
  {
    teamKey: 'sun-fr',
    teamPill: 'Sunday Friendly',
    teamName: 'Old Wilsonians Sunday Friendly XI',
    comp: 'Traditional Sunday Friendly',
    date: 'Sunday 7 June 2026',
    dateShort: '07/06/2026',
    dateIso: '2026-06-07',
    isHome: true,
    ground: 'Old Wilsonians Football Club',
    venueLabel: 'Home',
    owccScore: '73 / 9',
    owccOvers: '(18.0 ov)',
    oppName: 'Blackheath CC Sunday 2nd XI',
    oppScore: '198 / 4',
    oppOvers: '(30.0 ov)',
    topPerformers: 'Joseph Gubb 22* • Harley Tucker 16 & 1-26 (4 ov) • Reon Sareen 12 • Kevin Gubb 1-17 (3 ov)',
    resultText: 'Blackheath won by 125 runs',
    resultBadgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    matchId: '7313651',
    isSeasonFinale: true
  }
];

class OWCCApp {
  constructor() {
    this.currentSeason = 'in_season'; // 'in_season' or 'off_season'
    this.currentVideoMode = 'live'; // 'live' or 'historic'
    this.socialFilter = 'all';
    this.currentShortIndex = 0;
    this.socialPosts = [...SOCIAL_POSTS];
    
    this.initSeasonToggle();
    this.initSeasonCountdown();
    this.initLiveFA Full-TimeSync();
    this.initRotatingLatestResults();
    this.initVideoPlayer();
    this.initSocialTabs();
    this.initCoachingShorts();
    this.initStatOfTheDay();
    this.initModals();
    this.fetchInstagramFeed();
  }

  // Live FA Full-Time & Southern Amateur League Synchronization (Site ID: 4870)
  initLiveFA Full-TimeSync() {
    const PC_CONFIG = {
      siteId: '4870',
      matchId: '6182132'
    };

    const applyMatchData = (match) => {
      if (!match) return;
      const summaryEl = document.getElementById('pc-result-summary');
      if (summaryEl && match.result_summary) {
        summaryEl.textContent = match.result_summary;
      }
    };

    if (window.location.protocol.startsWith('http')) {
      // First attempt serverless function, then direct FA Full-Time API via CORS
      fetch(`/api/play-football?type=result&match_id=${PC_CONFIG.matchId}`)
        .then(res => {
          if (!res.ok) throw new Error('Proxy not active');
          return res.json();
        })
        .then(data => {
          if (data && data.match) applyMatchData(data.match);
        })
        .catch(() => {
          // Proxy unavailable; keep verified fallback match data
        });
    }
  }

  // Rotating 'Latest Results' Banner Across All OWCC Senior Teams
  initRotatingLatestResults() {
    const banner = document.getElementById('latest-results-banner');
    if (!banner) return;

    // Filter results using user's explicit rule:
    // "If the latest match recorded is over 4 weeks ago then do not show a result for that team. Unless it is the last match of the season."
    const now = new Date();
    const fourWeeksMs = 28 * 24 * 60 * 60 * 1000;

    const filteredResults = LATEST_RESULTS_DATA.filter(item => {
      const matchTime = new Date(item.dateIso).getTime();
      const isOver4WeeksAgo = (now.getTime() - matchTime) > fourWeeksMs;
      if (isOver4WeeksAgo && !item.isSeasonFinale) {
        return false; // Skip this team!
      }
      return true; // Keep team
    });

    if (filteredResults.length === 0) {
      banner.classList.add('hidden');
      return;
    }

    let currentIndex = 0;
    let isPaused = false;
    let progressTimer = null;
    let progressMs = 0;
    const intervalMs = 5500;
    const stepMs = 50;

    const compEl = document.getElementById('banner-comp');
    const dateEl = document.getElementById('banner-date');
    const owccTeamEl = document.getElementById('banner-owcc-team');
    const owccScoreEl = document.getElementById('banner-owcc-score');
    const oppTeamEl = document.getElementById('banner-opp-team');
    const oppScoreEl = document.getElementById('banner-opp-score');
    const performersEl = document.getElementById('banner-performers');
    const groundEl = document.getElementById('banner-ground');
    const venueBadgeEl = document.getElementById('banner-venue-badge');
    const resultStatusEl = document.getElementById('banner-result-status');
    const scorecardLinkEl = document.getElementById('banner-scorecard-link');
    const pillsContainer = document.getElementById('banner-team-pills');
    const progressBar = document.getElementById('results-progress-bar');
    const prevBtn = document.getElementById('banner-prev-btn');
    const nextBtn = document.getElementById('banner-next-btn');
    const pauseBtn = document.getElementById('banner-pause-btn');
    const resultBody = document.getElementById('banner-result-body');

    // Render team navigation pills
    if (pillsContainer) {
      pillsContainer.innerHTML = filteredResults.map((item, idx) => `
        <button type="button" data-result-idx="${idx}" class="banner-pill px-2.5 py-1 rounded-full text-xs transition cursor-pointer flex items-center gap-1 shrink-0 ${idx === 0 ? 'bg-[#111214] hover:bg-[#3A3D44] text-white font-bold shadow-xs border-2 border-[#F5C518]' : 'bg-[#EFEFEC] hover:bg-[#FEF9C3] text-zinc-700 font-semibold border border-[#D6D6D0]'}">
          <span>${item.teamPill}</span>
        </button>
      `).join('');

      pillsContainer.querySelectorAll('.banner-pill').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = parseInt(btn.getAttribute('data-result-idx'), 10);
          goToResult(idx);
        });
      });
    }

    const renderResult = (idx, animated = true) => {
      const match = filteredResults[idx];
      if (!match) return;

      if (animated && resultBody) {
        resultBody.classList.add('opacity-0');
      }

      setTimeout(() => {
        if (compEl) compEl.textContent = match.comp;
        if (dateEl) {
          if (match.isSeasonFinale) {
            dateEl.innerHTML = `<span>${match.date}</span> <span class="ml-1 text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 border border-amber-300">Season Finale</span>`;
          } else {
            dateEl.textContent = match.date;
          }
        }
        if (owccTeamEl) owccTeamEl.textContent = match.teamName;
        if (venueBadgeEl) {
          venueBadgeEl.textContent = match.venueLabel;
          venueBadgeEl.className = match.isHome ?
            'text-[10px] px-1.5 py-0.5 rounded font-bold bg-emerald-50 text-emerald-800 border border-emerald-200' :
            'text-[10px] px-1.5 py-0.5 rounded font-bold bg-slate-100 text-slate-700 border border-slate-300';
        }
        if (owccScoreEl) {
          owccScoreEl.innerHTML = `${match.owccScore} <span class="text-xs font-normal text-slate-500">${match.owccOvers}</span>`;
        }
        if (oppTeamEl) oppTeamEl.textContent = match.oppName;
        if (oppScoreEl) {
          oppScoreEl.innerHTML = `${match.oppScore} <span class="text-xs font-normal text-slate-500">${match.oppOvers}</span>`;
        }
        if (performersEl) performersEl.textContent = match.topPerformers;
        if (groundEl) groundEl.innerHTML = `<span><i data-lucide="map-pin" class="w-3 h-3 inline mr-1"></i>${match.ground}</span> • <span class="text-slate-500 font-medium">Played ${match.dateShort}</span>`;
        if (resultStatusEl) {
          resultStatusEl.textContent = match.resultText;
          resultStatusEl.className = `px-3.5 py-1.5 rounded-lg border text-xs font-bold ${match.resultBadgeClass}`;
        }
        if (scorecardLinkEl) {
          scorecardLinkEl.href = `https://www.southernamateurleague.co.uk/old-wilsonians.html/website/results/${match.matchId}`;
          scorecardLinkEl.innerHTML = `Scorecard (#${match.matchId}) ↗`;
        }

        // Update active pill
        if (pillsContainer) {
          const pills = pillsContainer.querySelectorAll('.banner-pill');
          pills.forEach((p, pIdx) => {
            if (pIdx === idx) {
              p.className = 'banner-pill px-2.5 py-1 rounded-full text-xs font-bold transition cursor-pointer flex items-center gap-1 shrink-0 bg-[#111214] hover:bg-[#3A3D44] text-white shadow-xs border-2 border-[#F5C518]';
            } else {
              p.className = 'banner-pill px-2.5 py-1 rounded-full text-xs font-semibold transition cursor-pointer flex items-center gap-1 shrink-0 bg-[#EFEFEC] hover:bg-[#FEF9C3] text-zinc-700 border border-[#D6D6D0]';
            }
          });
        }

        if (animated && resultBody) {
          resultBody.classList.remove('opacity-0');
        }
        if (window.lucide) { lucide.createIcons(); }
      }, animated ? 140 : 0);
    };

    const goToResult = (idx) => {
      currentIndex = (idx + filteredResults.length) % filteredResults.length;
      progressMs = 0;
      if (progressBar) progressBar.style.width = '0%';
      renderResult(currentIndex, true);
    };

    // Navigation buttons
    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        goToResult(currentIndex - 1);
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        goToResult(currentIndex + 1);
      });
    }

    if (pauseBtn) {
      pauseBtn.addEventListener('click', () => {
        isPaused = !isPaused;
        pauseBtn.innerHTML = isPaused ? '<i data-lucide="play" class="w-3.5 h-3.5"></i>' : '<i data-lucide="pause" class="w-3.5 h-3.5"></i>'; if (window.lucide) lucide.createIcons();
        pauseBtn.title = isPaused ? 'Resume auto-rotation' : 'Pause auto-rotation';
      });
    }

    // Hover pause
    banner.addEventListener('mouseenter', () => {
      isPaused = true;
      if (pauseBtn) pauseBtn.textContent = '▶';
    });

    banner.addEventListener('mouseleave', () => {
      isPaused = false;
      if (pauseBtn) { pauseBtn.innerHTML = '<i data-lucide="pause" class="w-3.5 h-3.5"></i>'; if (window.lucide) lucide.createIcons(); }
    });

    // Auto-rotation timer loop
    progressTimer = setInterval(() => {
      if (isPaused) return;

      progressMs += stepMs;
      const pct = Math.min(100, (progressMs / intervalMs) * 100);
      if (progressBar) progressBar.style.width = `${pct}%`;

      if (progressMs >= intervalMs) {
        progressMs = 0;
        goToResult(currentIndex + 1);
      }
    }, stepMs);

    // Initial render
    renderResult(0, false);
  }

  // Live Countdown to Start of Next Season (Southern Amateur League 2027)
  initSeasonCountdown() {
    // Opening Matchday for next season: Saturday April 17, 2027 at 12:00:00
    const seasonStartDate = new Date('2027-04-17T12:00:00').getTime();

    const updateCountdown = () => {
      const now = new Date().getTime();
      const distance = seasonStartDate - now;

      const daysEl = document.getElementById('cd-days');
      const hoursEl = document.getElementById('cd-hours');
      const minsEl = document.getElementById('cd-minutes');
      const secsEl = document.getElementById('cd-seconds');
      const heroDaysEl = document.getElementById('hero-cd-days');

      if (distance <= 0) {
        if (daysEl) daysEl.textContent = '00';
        if (hoursEl) hoursEl.textContent = '00';
        if (minsEl) minsEl.textContent = '00';
        if (secsEl) secsEl.textContent = '00';
        if (heroDaysEl) heroDaysEl.textContent = '0';
        return;
      }

      const days = Math.floor(distance / (1000 * 60 * 60 * 24));
      const hours = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((distance % (1000 * 60)) / 1000);

      if (daysEl) daysEl.textContent = String(days).padStart(2, '0');
      if (hoursEl) hoursEl.textContent = String(hours).padStart(2, '0');
      if (minsEl) minsEl.textContent = String(minutes).padStart(2, '0');
      if (secsEl) secsEl.textContent = String(seconds).padStart(2, '0');
      if (heroDaysEl) heroDaysEl.textContent = days;
    };

    updateCountdown();
    setInterval(updateCountdown, 1000);
  }

  // Season Switcher (Dynamic transformation between Summer Football & Winter Off-Season)
  initSeasonToggle() {
    const adminBar = document.getElementById('admin-status-bar');
    const params = new URLSearchParams(window.location.search);
    if (params.has('debug') || localStorage.getItem('owcc_debug') === 'true') {
      if (adminBar) adminBar.classList.remove('hidden');
    }

    const toggleBtn = document.getElementById('season-toggle-btn');
    if (!toggleBtn) return;
    
    toggleBtn.addEventListener('click', () => {
      this.currentSeason = this.currentSeason === 'in_season' ? 'off_season' : 'in_season';
      this.applySeasonTheme();
    });
    
    this.applySeasonTheme();
  }

  applySeasonTheme() {
    const isSummer = this.currentSeason === 'in_season';
    const badge = document.getElementById('season-badge');
    const heroTitle = document.getElementById('hero-title');
    const heroSubtitle = document.getElementById('hero-subtitle');
    const heroActionBtn = document.getElementById('hero-cta-btn');
    const seasonToggleLabel = document.getElementById('season-toggle-label');
    const inSeasonSection = document.getElementById('in-season-content');
    const offSeasonSection = document.getElementById('off-season-content');

    if (isSummer) {
      if (seasonToggleLabel) seasonToggleLabel.innerHTML = `<span class="inline-block w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse mr-2"></span>In-Season Mode (April - Sept)`;
      if (badge) {
        badge.className = 'hidden';
      }
      if (heroTitle) heroTitle.innerHTML = 'Welcome to Old Wilsonians Football Club';
      if (heroSubtitle) heroSubtitle.textContent = 'Southern Amateur League Division 2 • Hayes Hill & Hawesdown • 5 Senior Saturday Sides, Sunday Friendly & Colts Academy.';
      if (heroActionBtn) {
        heroActionBtn.textContent = 'Read Latest Club News';
        heroActionBtn.href = '#latest-news';
      }
      if (inSeasonSection) inSeasonSection.classList.remove('hidden');
      if (offSeasonSection) offSeasonSection.classList.add('hidden');
    } else {
      if (seasonToggleLabel) seasonToggleLabel.innerHTML = `<span class="inline-block w-2.5 h-2.5 rounded-full bg-sky-400 mr-2"></span>Off-Season / Winter Mode (Oct - March)`;
      if (badge) {
        badge.className = 'hidden';
      }
      if (heroTitle) heroTitle.innerHTML = 'Winter Training & Countdown to Next Season';
      if (heroSubtitle) heroSubtitle.textContent = 'Track the countdown to opening day, join senior & colts winter nets at Beckenham, and explore coaching masterclasses.';
      if (heroActionBtn) {
        heroActionBtn.textContent = 'Explore Winter Nets & Training';
        heroActionBtn.href = 'about.html#training';
      }
      if (inSeasonSection) inSeasonSection.classList.add('hidden');
      if (offSeasonSection) offSeasonSection.classList.remove('hidden');
    }
  }

  // Video Section: Switch between Live Stream & Historic Classics
  initVideoPlayer() {
    const liveBtn = document.getElementById('video-tab-live');
    const historicBtn = document.getElementById('video-tab-historic');
    const iframe = document.getElementById('main-video-frame');
    const videoTitle = document.getElementById('video-player-title');
    const videoDesc = document.getElementById('video-player-desc');
    const liveStatusBadge = document.getElementById('live-indicator-badge');

    const setVideo = (mode, videoId, title, desc, isLive) => {
      this.currentVideoMode = mode;
      if (iframe) {
        iframe.src = `https://www.youtube.com/embed/${videoId}?autoplay=0&rel=0`;
      }
      if (videoTitle) videoTitle.textContent = title;
      if (videoDesc) videoDesc.textContent = desc;
      
      if (liveStatusBadge) {
        if (isLive) {
          liveStatusBadge.innerHTML = `<span class="w-2 h-2 rounded-full bg-red-600 animate-ping"></span> Live Broadcast`;
          liveStatusBadge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-red-100 text-red-700 border border-red-200 flex items-center gap-2';
        } else {
          liveStatusBadge.innerHTML = `Classic Archive`;
          liveStatusBadge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200';
        }
      }

      if (liveBtn && historicBtn) {
        if (mode === 'live') {
          liveBtn.className = 'px-4 py-2 rounded-lg text-xs font-bold bg-red-600 text-white shadow transition flex items-center gap-2';
          historicBtn.className = 'px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 transition flex items-center gap-2';
        } else {
          historicBtn.className = 'px-4 py-2 rounded-lg text-xs font-bold bg-owcc-navy text-white shadow transition flex items-center gap-2';
          liveBtn.className = 'px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 transition flex items-center gap-2';
        }
      }
    };

    if (liveBtn) {
      liveBtn.addEventListener('click', () => {
        setVideo('live', '4jGk5r_3s68', 'Hayes Hill Matchday Live Stream — OWCC 1st XI vs Bromley Common CC', 'Direct live camera feed from the Hayes Hill pavilion with ball-by-ball score overlay powered by ECB NV Play / FrogBox integration.', true);
      });
    }

    if (historicBtn) {
      historicBtn.addEventListener('click', () => {
        setVideo('historic', 'pZq9m655xG8', 'Old Wilsonians CC — Classic Moments & Centennial Highlights', 'Relive memorable finishes, historic cup runs, trophy celebrations, and player milestones from the OWCC archives at Hayes Hill.', false);
      });
    }

    // Video playlist items click
    const playlistItems = document.querySelectorAll('[data-yt-id]');
    playlistItems.forEach(item => {
      item.addEventListener('click', () => {
        const id = item.getAttribute('data-yt-id');
        const title = item.getAttribute('data-title');
        const desc = item.getAttribute('data-desc');
        setVideo('historic', id, title, desc, false);
      });
    });
  }

  // Social Feeds Filter & Render
  initSocialTabs() {
    // Restore cached Instagram feed if available for instant display
    try {
      const cached = localStorage.getItem('owcc_behold_ig_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.data) {
          this.applyInstagramData(parsed.data, false);
        }
      }
    } catch (e) {
      console.warn('Could not read cached social feed', e);
    }

    const tabs = document.querySelectorAll('[data-social-filter]');
    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        tabs.forEach(t => t.className = 'px-4 py-2 text-xs font-semibold bg-white border border-[#D6D6D0] text-zinc-700 hover:bg-[#EFEFEC] transition');
        tab.className = 'px-4 py-2 text-xs font-bold bg-[#111214] hover:bg-[#3A3D44] text-white border-2 border-[#F5C518] transition';
        this.socialFilter = tab.getAttribute('data-social-filter');
        this.renderSocialFeed();
      });
    });

    this.renderSocialFeed();
  }

  // Fetch live Instagram posts from Behold.so feed endpoint
  async fetchInstagramFeed() {
    const BEHOLD_URL = 'https://feeds.behold.so/SYcYhkjOHHFYwr4yHZ7X';
    try {
      const res = await fetch(BEHOLD_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data || !Array.isArray(data.posts) || data.posts.length === 0) return;

      try {
        localStorage.setItem('owcc_behold_ig_cache', JSON.stringify({
          timestamp: Date.now(),
          data: data
        }));
      } catch (e) {
        // Ignore storage quota
      }

      this.applyInstagramData(data, true);
    } catch (err) {
      console.warn('Behold Instagram feed fetch error; using cached/fallback posts:', err);
    }
  }

  applyInstagramData(data, shouldRender = true) {
    if (!data || !Array.isArray(data.posts) || data.posts.length === 0) return;

    const profilePic = data.profilePictureUrl || null;
    const username = data.username ? `@${data.username}` : '@oldwilsonianscc';

    const igPosts = data.posts.map((post, idx) => {
      let dateStr = 'Recent';
      if (post.timestamp) {
        const d = new Date(post.timestamp);
        if (!isNaN(d.getTime())) {
          dateStr = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
        }
      }

      // Best available image resolution from Behold
      const img = post.sizes?.medium?.mediaUrl || post.sizes?.large?.mediaUrl || post.mediaUrl || '';
      const rawCaption = post.caption || post.prunedCaption || '';

      return {
        id: post.id || `behold-${idx}`,
        platform: 'instagram',
        author: username,
        handle: 'Old Wilsonians CC',
        date: dateStr,
        avatarImg: profilePic,
        avatar: 'OW',
        image: img,
        caption: rawCaption,
        likes: typeof post.likeCount === 'number' ? post.likeCount : 0,
        comments: typeof post.commentsCount === 'number' ? post.commentsCount : 0,
        mediaType: post.mediaType || 'IMAGE',
        url: post.permalink || 'https://www.instagram.com/oldwilsonianscc/'
      };
    });

    // Retain Twitter and Facebook posts from base config
    const nonIgPosts = SOCIAL_POSTS.filter(p => p.platform !== 'instagram');

    // Combine live Instagram posts with Twitter & Facebook
    this.socialPosts = [...igPosts, ...nonIgPosts];

    if (shouldRender) {
      this.renderSocialFeed();
    }
  }

  renderSocialFeed() {
    const container = document.getElementById('social-feed-container');
    if (!container) return;

    const postsPool = this.socialPosts || SOCIAL_POSTS;
    let filtered = [];

    if (this.socialFilter === 'all') {
      // In "All Feeds", show up to 6 live Instagram posts plus Twitter & Facebook (fills 2 rows cleanly in 4-col grid)
      const ig = postsPool.filter(p => p.platform === 'instagram').slice(0, 6);
      const tw = postsPool.filter(p => p.platform === 'twitter').slice(0, 1);
      const fb = postsPool.filter(p => p.platform === 'facebook').slice(0, 1);
      filtered = [...ig, ...tw, ...fb];
    } else {
      filtered = postsPool.filter(p => p.platform === this.socialFilter);
    }

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="col-span-full p-8 text-center bg-slate-50 border border-slate-200 rounded-2xl text-slate-500 text-sm">
          No posts available right now for this platform.
        </div>
      `;
      return;
    }

    const escapeHTML = (str) => {
      if (!str) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    };

    container.innerHTML = filtered.map(post => {
      const platformBadge = {
        instagram: '<span class="text-pink-700 bg-pink-50 border border-pink-200 px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1">Instagram</span>',
        twitter: '<span class="text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1">X / Twitter</span>',
        facebook: '<span class="text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1">Facebook</span>'
      }[post.platform] || '';

      const avatarMarkup = post.avatarImg
        ? `<img src="${post.avatarImg}" alt="${escapeHTML(post.handle)}" class="w-full h-full object-cover">`
        : post.avatar;

      let mediaBadge = '';
      if (post.mediaType === 'CAROUSEL_ALBUM') {
        mediaBadge = `
          <div class="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/65 backdrop-blur-sm text-white text-[10px] font-bold flex items-center gap-1 shadow-sm">
            <i data-lucide="copy" class="w-3 h-3 inline mr-1"></i> Carousel
          </div>
        `;
      } else if (post.mediaType === 'VIDEO') {
        mediaBadge = `
          <div class="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/65 backdrop-blur-sm text-white text-[10px] font-bold flex items-center gap-1 shadow-sm">
            <i data-lucide="play" class="w-3 h-3 inline mr-1"></i> Video
          </div>
        `;
      }

      return `
        <article class="club-card overflow-hidden flex flex-col justify-between group transition-all duration-300 hover:shadow-xl hover:border-amber-400">
          <div>
            <div class="p-3.5 flex items-center justify-between border-b border-slate-100 bg-slate-50/50">
              <div class="flex items-center gap-2.5 min-w-0">
                <div class="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center text-sm overflow-hidden flex-shrink-0 border border-slate-200">
                  ${avatarMarkup}
                </div>
                <div class="min-w-0">
                  <div class="font-bold text-slate-900 text-xs leading-tight truncate">${escapeHTML(post.handle)}</div>
                  <div class="text-slate-400 text-[11px] truncate">${escapeHTML(post.author)} • ${post.date}</div>
                </div>
              </div>
              <div class="flex-shrink-0 ml-2">
                ${platformBadge}
              </div>
            </div>

            ${post.image ? `
              <a href="${post.url}" target="_blank" rel="noopener noreferrer" class="block relative overflow-hidden aspect-square sm:aspect-[4/3] bg-slate-900 group-hover:opacity-95 transition">
                <img src="${post.image}" alt="OWCC Social Post" loading="lazy" class="w-full h-full object-cover group-hover:scale-105 transition duration-500" onerror="this.parentElement.style.display='none';">
                ${mediaBadge}
              </a>
            ` : ''}

            <div class="p-4 text-slate-700 text-xs whitespace-pre-line leading-relaxed line-clamp-4">
              ${escapeHTML(post.caption)}
            </div>
          </div>

          <div class="p-3.5 pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 bg-slate-50/30">
            <div class="flex items-center gap-3">
              <span title="Likes"><i data-lucide="heart" class="w-3.5 h-3.5 inline mr-1 text-slate-400"></i> ${post.likes}</span>
              ${post.comments ? `<span title="Comments"><i data-lucide="message-circle" class="w-3.5 h-3.5 inline mr-1 text-slate-400"></i> ${post.comments}</span>` : ''}
              ${post.retweets ? `<span title="Retweets"><i data-lucide="repeat" class="w-3.5 h-3.5 inline mr-1 text-slate-400"></i> ${post.retweets}</span>` : ''}
            </div>
            <a href="${post.url}" target="_blank" rel="noopener noreferrer" class="text-owcc-navy hover:text-amber-600 font-bold flex items-center gap-1 transition">
              ${post.platform === 'instagram' ? 'Instagram' : (post.platform === 'twitter' ? 'X' : 'Facebook')} ↗
            </a>
          </div>
        </article>
      `;
    }).join('');
    if (window.lucide) { lucide.createIcons(); }
  }

  // Football Coaching YouTube Shorts & ECB Masterclass Spotlight
  // Randomly selects an ECB football coaching drill on each page load
  // Source: https://www.youtube.com/results?search_query=football+coaching+ecb
  initCoachingShorts() {
    const frame = document.getElementById('coaching-short-frame');
    if (!frame) return;

    const titleEl = document.getElementById('coaching-short-title');
    const coachEl = document.getElementById('coaching-short-coach');
    const tagEl = document.getElementById('coaching-short-tag');
    const descEl = document.getElementById('coaching-short-desc');
    const viewsEl = document.getElementById('coaching-short-views');
    const channelEl = document.getElementById('coaching-short-channel');
    const linkEl = document.getElementById('coaching-short-link');
    const shuffleBtn = document.getElementById('shuffle-coaching-btn');
    const playlistContainer = document.getElementById('coaching-playlist-container');

    const setShort = (index, autoplay = false) => {
      this.currentShortIndex = index;
      const short = CRICKET_COACHING_SHORTS[index];
      if (!short) return;

      // Update iframe with responsive Shorts embed
      frame.src = `https://www.youtube.com/embed/${short.id}?autoplay=${autoplay ? 1 : 0}&rel=0&modestbranding=1`;

      if (titleEl) titleEl.textContent = short.title;
      if (coachEl) coachEl.textContent = short.coach;
      if (tagEl) tagEl.textContent = `#${short.tag}`;
      if (descEl) descEl.textContent = short.description;
      if (viewsEl) viewsEl.textContent = short.views;
      if (channelEl) channelEl.textContent = short.channel;
      if (linkEl) linkEl.href = short.url;

      // Highlight active in playlist
      if (playlistContainer) {
        const items = playlistContainer.querySelectorAll('[data-short-index]');
        items.forEach((item, idx) => {
          if (idx === index) {
            item.className = 'p-2.5 rounded-xl border border-amber-400 bg-amber-50/80 text-left transition text-xs flex items-center gap-2.5 font-bold text-owcc-navy shadow-xs';
          } else {
            item.className = 'p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-left transition text-xs flex items-center gap-2.5 text-slate-700';
          }
        });
      }
    };

    // Render quick-pick playlist
    if (playlistContainer) {
      playlistContainer.innerHTML = CRICKET_COACHING_SHORTS.map((s, idx) => `
        <button data-short-index="${idx}" class="p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-left transition text-xs flex items-center gap-2.5 text-slate-700">
          <span class="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs font-bold flex-shrink-0">OW</span>
          <div class="truncate">
            <div class="font-bold truncate text-slate-900">${s.tag}</div>
            <div class="text-[11px] text-slate-500 truncate">${s.coach} • ${s.views}</div>
          </div>
        </button>
      `).join('');

      playlistContainer.querySelectorAll('[data-short-index]').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = parseInt(btn.getAttribute('data-short-index'), 10);
          setShort(idx, true);
        });
      });
    }

    // Shuffle button click
    if (shuffleBtn) {
      shuffleBtn.addEventListener('click', () => {
        let nextIndex = Math.floor(Math.random() * CRICKET_COACHING_SHORTS.length);
        if (nextIndex === this.currentShortIndex && CRICKET_COACHING_SHORTS.length > 1) {
          nextIndex = (nextIndex + 1) % CRICKET_COACHING_SHORTS.length;
        }
        setShort(nextIndex, true);
      });
    }

    // RANDOMLY SELECT ON PAGE LOAD
    const initialRandomIndex = Math.floor(Math.random() * CRICKET_COACHING_SHORTS.length);
    setShort(initialRandomIndex, false);
  }

  // Stat of the Day Widget Controller (Dynamic from 1947–2026 Player Archive)
  buildArchiveStatPool() {
    const D = window.OWCC_STATS_DATA;
    if (!D || !Array.isArray(D.players) || !Array.isArray(D.bat)) return [];

    const byId = new Map();
    const getRec = (pid) => {
      let r = byId.get(pid);
      if (!r) {
        r = {
          pid,
          name: D.players[pid] || '',
          years: new Set(),
          runs: 0, outs: 0, f50: 0, f100: 0, hs: -1, hsno: 0,
          wk: 0, bw: -1, br: 999, f5: 0,
          ct: 0, stp: 0, ro: 0, tot: 0
        };
        byId.set(pid, r);
      }
      return r;
    };

    for (const row of D.bat) {
      const a = getRec(row[0]);
      if (row[2] > 0) a.years.add(row[2]);
      a.runs += row[4] || 0;
      a.outs += row[5] || 0;
      a.f50 += row[6] || 0;
      a.f100 += row[7] || 0;
      if (row[8] != null && (row[8] * 2 + (row[9] || 0)) > (a.hs * 2 + a.hsno)) {
        a.hs = row[8];
        a.hsno = row[9] || 0;
      }
    }

    for (const row of (D.bowl || [])) {
      const a = getRec(row[0]);
      if (row[2] > 0) a.years.add(row[2]);
      a.wk += row[6] || 0;
      a.f5 += row[9] || 0;
      if (row[7] != null && (row[7] > a.bw || (row[7] === a.bw && (row[8] ?? 999) < a.br))) {
        a.bw = row[7];
        a.br = row[8] ?? 999;
      }
    }

    for (const row of (D.fld || [])) {
      const a = getRec(row[0]);
      if (row[2] > 0) a.years.add(row[2]);
      a.ct += row[3] || 0;
      a.stp += row[4] || 0;
      a.ro += row[5] || 0;
      a.tot += row[6] || 0;
    }

    const pool = [];
    for (const a of byId.values()) {
      if (!a.name || a.years.size === 0) continue;
      if (a.runs < 500 && a.wk < 25 && a.tot < 20 && a.f100 < 1 && a.bw < 5) continue;

      const sortedYears = Array.from(a.years).sort((x, y) => x - y);
      const minY = sortedYears[0];
      const maxY = sortedYears[sortedYears.length - 1];
      const rangeStr = minY === maxY ? `${minY}` : `${minY}–${maxY}`;
      const seasonsLabel = `${sortedYears.length} season${sortedYears.length === 1 ? '' : 's'} (${rangeStr})`;
      const parts = a.name.trim().split(/\s+/);
      const initials = parts.length >= 2
        ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
        : a.name.slice(0, 2).toUpperCase();

      let role = 'Club Footballer';
      if (a.stp >= 3) role = `Wicketkeeper (${rangeStr})`;
      else if (a.runs >= 1000 && a.wk >= 50) role = `All-Rounder (${rangeStr})`;
      else if (a.wk > a.runs / 18) role = `Bowler (${rangeStr})`;
      else if (a.runs >= 500) role = `Batter (${rangeStr})`;
      else if (a.tot >= 20) role = `Fielder (${rangeStr})`;

      const facts = [];
      if (a.runs > 0) {
        let batStr = `${a.runs.toLocaleString()} career runs`;
        if (a.hs >= 0) batStr += ` (HS ${a.hs}${a.hsno ? '*' : ''})`;
        if (a.f100 > 0) batStr += `, ${a.f100} ${a.f100 === 1 ? 'century' : 'centuries'}`;
        else if (a.f50 > 0) batStr += `, ${a.f50} fifties`;
        facts.push(batStr);
      }
      if (a.wk > 0) {
        let bowlStr = `${a.wk.toLocaleString()} wickets`;
        if (a.bw >= 0) bowlStr += ` (best ${a.bw}-${a.br < 999 ? a.br : '?'})`;
        if (a.f5 > 0) bowlStr += `, ${a.f5} ${a.f5 === 1 ? '5-fer' : '5-fers'}`;
        facts.push(bowlStr);
      }
      if (a.tot > 0) {
        facts.push(`${a.tot.toLocaleString()} fielding dismissals${a.stp > 0 ? ` incl. ${a.stp} st` : ''}`);
      }

      let val = `${a.runs.toLocaleString()} Runs`;
      if (a.wk >= 25 && a.wk * 20 > a.runs) val = `${a.wk.toLocaleString()} Wkts`;
      else if (a.tot >= 20 && a.runs < 500 && a.wk < 25) val = `${a.tot.toLocaleString()} Dismissals`;

      pool.push({
        player: a.name,
        role,
        desc: `Played ${seasonsLabel} for Old Wilsonians CC: ${facts.join('; ')}.`,
        val,
        sub: seasonsLabel,
        initials
      });
    }

    // Deterministic seeded shuffle so consecutive days span different eras & players
    let seed = 18861947;
    for (let i = pool.length - 1; i > 0; i--) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const j = seed % (i + 1);
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    return pool;
  }

  initStatOfTheDay() {
    const box = document.getElementById('stat-day-box');
    if (!box) return;

    const archivePool = this.buildArchiveStatPool();
    this.statPool = archivePool.length > 0 ? archivePool : [
      {
        player: "Nick Herbert",
        role: "3rd & 4th XI Regular",
        desc: "Has recorded 35 catches and 2 stumpings behind the stumps across 9 seasons (2018–2026), alongside 67 wickets and 509 career runs for the Wilsonians!",
        val: "35 Catches",
        sub: "Career Dismissals",
        initials: "NH"
      },
      {
        player: "Mike Kendrick",
        role: "Club Legend",
        desc: "Stands as OWCC's all-time leading run-scorer with a colossal 22,557 career runs and an astonishing 569 fielding dismissals!",
        val: "22,557 Runs",
        sub: "All-Time Club Record",
        initials: "MK"
      },
      {
        player: "Doug Forbes",
        role: "Master Wicket-Taker",
        desc: "Holds the club bowling pinnacle with 1,578 career wickets across all Saturday senior leagues, including dozens of match-winning 5-wicket hauls!",
        val: "1,578 Wkts",
        sub: "All-Time Wicket Taker",
        initials: "DF"
      },
      {
        player: "Jim Matthews",
        role: "Dual Record Holder",
        desc: "One of only two players in Wilsonians history to pass 20,000 runs (22,519 runs) while simultaneously taking 894 career wickets!",
        val: "22,519 Runs",
        sub: "Club Legend",
        initials: "JM"
      },
      {
        player: "Neil Treacher",
        role: "Top-Order Run Machine",
        desc: "Pounded 16,174 career runs with multiple centuries and 243 fielding catches, anchoring the Wilsonians batting order for generations.",
        val: "16,174 Runs",
        sub: "Career Total",
        initials: "NT"
      },
      {
        player: "Tom Sissons",
        role: "Pace Bowling Maestro",
        desc: "The only other bowler alongside Doug Forbes to surpass 1,200 club wickets, finishing with 1,211 wickets for Old Wilsonians.",
        val: "1,211 Wkts",
        sub: "Historic Milestones",
        initials: "TS"
      },
      {
        player: "Ian Forbes",
        role: "Club Bowler",
        desc: "Took 1,072 career wickets across Kent league campaigns.",
        val: "1,072 Wkts",
        sub: "Career Wickets",
        initials: "IF"
      },
      {
        player: "Mike Pilgrim",
        role: "All-Rounder",
        desc: "Scored 13,369 runs and took 317 dismissals for the Wilsonians across senior divisions.",
        val: "13,369 Runs",
        sub: "Career Runs",
        initials: "MP"
      },
      {
        player: "Nick Bier",
        role: "Batter",
        desc: "Scored 11,265 career runs for the 1st and 2nd Saturday XIs.",
        val: "11,265 Runs",
        sub: "Career Runs",
        initials: "NB"
      },
      {
        player: "Dave Soper",
        role: "Spin Bowler",
        desc: "Took 5-41 bowling vs Bromley Common in Southern Amateur League Division 1.",
        val: "5-41",
        sub: "KCL Match Figures",
        initials: "DS"
      },
      {
        player: "Elliot Bettridge",
        role: "Opening Bowler",
        desc: "Returned 10-0-44-2 against OD CUACO in Southern Amateur League Division 1.",
        val: "2-44 (10 ov)",
        sub: "KCL Div 1 Match Figures",
        initials: "EB"
      },
      {
        player: "Velsen Devarajulu",
        role: "Opening Batter",
        desc: "Scored 57 off 68 balls chasing 255 against OD CUACO in Southern Amateur League Division 1.",
        val: "57 (68b)",
        sub: "KCL Div 1 Innings",
        initials: "VD"
      }
    ];

    // Seed daily index based on calendar day (deterministic per day)
    const now = new Date();
    const daySeed = Math.floor(now.getTime() / (1000 * 60 * 60 * 24));
    this.currentStatIdx = Math.abs(daySeed) % this.statPool.length;

    const dateEl = document.getElementById('stat-day-date');
    if (dateEl) {
      dateEl.textContent = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    }

    this.renderStatOfDay(this.currentStatIdx);

    // Global rollAnotherStat trigger
    window.rollAnotherStat = () => {
      this.currentStatIdx = (this.currentStatIdx + 1 + Math.floor(Math.random() * (this.statPool.length - 1))) % this.statPool.length;
      this.renderStatOfDay(this.currentStatIdx);
    };
  }

  renderStatOfDay(idx) {
    const item = this.statPool[idx];
    if (!item) return;

    const pEl = document.getElementById('stat-day-player');
    const rEl = document.getElementById('stat-day-role');
    const dEl = document.getElementById('stat-day-desc');
    const vEl = document.getElementById('stat-day-highlight-val');
    const sEl = document.getElementById('stat-day-highlight-sub');
    const aEl = document.getElementById('stat-day-avatar');
    const lEl = document.getElementById('stat-day-link');

    if (pEl) pEl.textContent = item.player;
    if (rEl) rEl.textContent = item.role;
    if (dEl) dEl.textContent = item.desc;
    if (vEl) vEl.textContent = item.val;
    if (sEl) sEl.textContent = item.sub;
    if (aEl) aEl.textContent = item.initials;
    if (lEl) lEl.href = `stats.html?player=${encodeURIComponent(item.player)}`;
  }

  initModals() {
    const guideModal = document.getElementById('tech-guide-modal');
    const openGuideBtn = document.getElementById('open-tech-guide-btn');
    const closeGuideBtn = document.getElementById('close-tech-guide-btn');

    if (openGuideBtn && guideModal) {
      openGuideBtn.addEventListener('click', () => guideModal.classList.remove('hidden'));
    }
    if (closeGuideBtn && guideModal) {
      closeGuideBtn.addEventListener('click', () => guideModal.classList.add('hidden'));
    }
    if (guideModal) {
      guideModal.addEventListener('click', (e) => {
        if (e.target === guideModal) guideModal.classList.add('hidden');
      });
    }
  }
}

// Instantiate
window.addEventListener('DOMContentLoaded', () => {
  window.owccApp = new OWCCApp();
});
