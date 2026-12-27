import React, { useCallback, useEffect, useState } from 'react';
import { Bot, List, MessageSquare, Table2, Target, WifiOff } from 'lucide-react';
import {
  api,
  cacheOfflineData,
  getStoredToken,
  getStoredUser,
  loadOfflineData,
  setStoredAuth,
} from './api.js';
import { useMatchSocket } from './hooks/useMatchSocket.js';
import { useNotifications } from './hooks/useNotifications.js';
import { useMatchSounds } from './hooks/useMatchSounds.js';
import { Header } from './components/Header.jsx';
import { Scoreboard } from './components/Scoreboard.jsx';
import { BallFeed } from './components/BallFeed.jsx';
import { ScorecardTab } from './components/ScorecardTab.jsx';
import { PredictionsPanel } from './components/PredictionsPanel.jsx';
import { ChatPanel } from './components/ChatPanel.jsx';
import { AskMatchPanel } from './components/AskMatchPanel.jsx';
import { InningsSummaryCard } from './components/InningsSummaryCard.jsx';
import { AdminControls } from './components/AdminControls.jsx';
import { AuthModal } from './components/AuthModal.jsx';
import { MatchIntelligence } from './components/MatchIntelligence.jsx';
import { FanPollPanel } from './components/FanPollPanel.jsx';
import { OperationsPanel } from './components/OperationsPanel.jsx';
import { MatchMoments } from './components/MatchMoments.jsx';
import { MatchTimeline } from './components/MatchTimeline.jsx';
import { MatchAnalytics } from './components/MatchAnalytics.jsx';
import { FantasyTeamBuilder } from './components/FantasyTeamBuilder.jsx';
import { CricketHome } from './components/CricketHome.jsx';
import { TournamentManager } from './components/TournamentManager.jsx';
import { TournamentSchedule } from './components/TournamentSchedule.jsx';
import { UpcomingFixtures } from './components/UpcomingFixtures.jsx';
import { FloatingLiveScore } from './components/FloatingLiveScore.jsx';
import { PlayerComparison } from './components/PlayerComparison.jsx';
import { MatchReplay } from './components/MatchReplay.jsx';

export default function App() {
  const [theme, setTheme] = useState(() => {
    if (typeof window === 'undefined') return 'dark';
    try {
      const saved = window.localStorage.getItem('krikbuzz-theme');
      return saved === 'light' || saved === 'dark' ? saved : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try { window.localStorage.setItem('krikbuzz-theme', theme); } catch { /* storage may be unavailable */ }
  }, [theme]);

  const [matches, setMatches] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState(() => {
    if (typeof window === 'undefined') return 'demo';
    return new URLSearchParams(window.location.search).get('match') || 'demo';
  });
  const [activePage, setActivePage] = useState(() => {
    if (typeof window === 'undefined') return 'home';
    const params = new URLSearchParams(window.location.search);
    return params.get('page') === 'home' ? 'home' : (params.get('page') === 'match' || params.has('match') ? 'match' : 'home');
  });
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [hasOlderBalls, setHasOlderBalls] = useState(false);
  const [loadingOlderBalls, setLoadingOlderBalls] = useState(false);
  const [olderBallsError, setOlderBallsError] = useState('');
  const [socketBootstrap, setSocketBootstrap] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [myPredictions, setMyPredictions] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [inningsSummaries, setInningsSummaries] = useState([]);
  const [intelligence, setIntelligence] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [polls, setPolls] = useState([]);
  const [pollLeaderboard, setPollLeaderboard] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isOfflineCached, setIsOfflineCached] = useState(false);
  const [flashKey, setFlashKey] = useState(0);

  // Desktop tabs
  const [leftTab, setLeftTab] = useState('feed'); // feed | scorecard
  const [rightTab, setRightTab] = useState('predict'); // predict | chat | ask
  // Mobile unified bottom nav
  const [mobileTab, setMobileTab] = useState('feed'); // feed | scorecard | predict | chat | ask

  // Auth
  const [user, setUser] = useState(() => getStoredUser());
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const notif = useNotifications(user, selectedMatchId);
  const matchSounds = useMatchSounds();

  // Restore / verify stored token on boot
  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    api
      .me()
      .then((res) => {
        setUser(res.user);
        setStoredAuth(token, res.user);
      })
      .catch(() => {
        setUser(null);
        setStoredAuth('', null);
      });
  }, []);

  // Load initial match list & selected match data (with offline cache fallback!)
  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      setLoading(true);
      setError('');
      setMatch(null);
      setBalls([]);
      setHasOlderBalls(false);
      setOlderBallsError('');
      setSocketBootstrap(null);
      setLeaderboard([]);
      setMyPredictions([]);
      setChatMessages([]);
      setInningsSummaries([]);
      try {
        const [{ matches: list }, bootstrap, { leaderboard: lb }, { messages: chat }] =
          await Promise.all([
            api.listMatches(),
            api.getMatchBootstrap(selectedMatchId, 120),
            api.getLeaderboard(selectedMatchId),
            api.getChat(selectedMatchId),
          ]);
        const detail = bootstrap.match;

        if (cancelled) return;
        setMatches(list);
        setMatch(detail);
        setInningsSummaries(detail.inningsSummaries || []);
        const cycleBalls = bootstrap.balls
          .filter((b) => b.cycle === bootstrap.cycle)
          .sort((a, b) => b.seq - a.seq);
        setBalls(cycleBalls);
        setHasOlderBalls(Boolean(bootstrap.hasOlderBalls));
        setLeaderboard(lb);
        setChatMessages(chat);
        setIsOfflineCached(false);

        cacheOfflineData(`match_${selectedMatchId}`, detail);
        cacheOfflineData(`balls_${selectedMatchId}`, cycleBalls.slice(0, 60));
        setSocketBootstrap({ matchId: selectedMatchId, lastSeq: bootstrap.lastSeq });
        cacheOfflineData('matches_list', list);
      } catch (err) {
        if (cancelled) return;
        // Offline PWA fallback
        const cachedMatch = loadOfflineData(`match_${selectedMatchId}`);
        const cachedBalls = loadOfflineData(`balls_${selectedMatchId}`);
        const cachedList = loadOfflineData('matches_list');
        if (cachedMatch) {
          setMatch(cachedMatch);
          setBalls(cachedBalls || []);
          setHasOlderBalls(false);
          setMatches(cachedList || [cachedMatch]);
          setSocketBootstrap({
            matchId: selectedMatchId,
            lastSeq: Number.isSafeInteger(cachedMatch.lastSeq) && cachedMatch.lastSeq >= 0
              ? cachedMatch.lastSeq
              : 0,
          });
          setIsOfflineCached(true);
        } else {
          setError(err.message || 'Unable to load match centre');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadInitial();
    return () => {
      cancelled = true;
    };
  }, [selectedMatchId]);

  // Load complete server-side analytics (the live feed intentionally retains
  // only a small recent window for fast rendering).
  useEffect(() => {
    let cancelled = false;
    if (!selectedMatchId || !match) {
      setAnalytics(null);
      return undefined;
    }
    const timer = setTimeout(() => {
      api.getAnalytics(selectedMatchId)
        .then((result) => {
          if (!cancelled && result.cycle === match.cycle) setAnalytics(result.analytics);
        })
        .catch(() => { if (!cancelled) setAnalytics(null); });
    }, 700);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [selectedMatchId, match?.lastSeq, match?.cycle]);

  // Refresh transparent chase intelligence when the score changes.
  useEffect(() => {
    let cancelled = false;
    if (!selectedMatchId || !match) {
      setIntelligence(null);
      return undefined;
    }
    api.getIntelligence(selectedMatchId)
      .then((result) => { if (!cancelled) setIntelligence(result); })
      .catch(() => { if (!cancelled) setIntelligence(null); });
    return () => { cancelled = true; };
  }, [selectedMatchId, match?.lastSeq, match?.cycle, match?.innings, match?.status]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.getPolls(selectedMatchId), api.getPollLeaderboard(selectedMatchId)])
      .then(([pollResult, leaderboardResult]) => {
        if (cancelled) return;
        setPolls(pollResult.polls || []);
        setPollLeaderboard(leaderboardResult.leaderboard || []);
      })
      .catch(() => {
        if (!cancelled) {
          setPolls([]);
          setPollLeaderboard([]);
        }
      });
    return () => { cancelled = true; };
  }, [selectedMatchId, user?.id, match?.cycle]);

  // Fetch user's predictions when authenticated or match changes
  const refreshMyPredictions = useCallback(async () => {
    if (!user || !selectedMatchId) {
      setMyPredictions([]);
      return;
    }
    try {
      const res = await api.getMyPredictions(selectedMatchId);
      setMyPredictions(res.predictions || []);
    } catch {
      // ignore
    }
  }, [user, selectedMatchId]);

  useEffect(() => {
    void refreshMyPredictions();
  }, [refreshMyPredictions, match?.cycle]);

  // Real-time WebSocket connection with automatic gapless replay
  const { connectionState, replayedCount } = useMatchSocket({
    matchId: selectedMatchId,
    enabled: socketBootstrap?.matchId === selectedMatchId,
    initialSeq: socketBootstrap?.lastSeq ?? null,
    onSnapshot: (msg) => {
      if (msg.match) {
        setMatch({
          ...msg.match,
          nextPredictableOver: computeNextOverClient(msg.match, msg.match.maxOvers || 5),
        });
        setInningsSummaries(msg.inningsSummaries || []);
        cacheOfflineData(`match_${selectedMatchId}`, msg.match);
        setIsOfflineCached(false);
      }
      if (Array.isArray(msg.leaderboard)) {
        setLeaderboard(msg.leaderboard);
      }
      setChatMessages(Array.isArray(msg.chatHistory) ? msg.chatHistory : []);
    },
    onBall: (msg) => {
      matchSounds.playBallEvent(msg);
      setFlashKey((k) => k + 1);
      setBalls((prev) => {
        if (prev.some((b) => b.seq === msg.seq)) return prev;
        // If ball belongs to a new cycle, reset visible feed cleanly
        const filtered =
          prev.length > 0 && msg.cycle && prev[0].cycle !== msg.cycle ? [] : prev;
        const next = [msg, ...filtered];
        cacheOfflineData(`balls_${selectedMatchId}`, next.slice(0, 60));
        return next;
      });
      if (msg.matchState) {
        setMatch((prev) => {
          const updated = {
            ...prev,
            ...msg.matchState,
            cycle: msg.cycle ?? prev?.cycle,
            lastSeq: msg.seq,
            // Recompute next predictable over client-side seamlessly
            nextPredictableOver: computeNextOverClient(msg.matchState, prev?.maxOvers || 5),
          };
          cacheOfflineData(`match_${selectedMatchId}`, updated);
          return updated;
        });
      }
      if (msg.isWicket && !msg.replay && match) {
        notif.notifyWicket(msg, match.title);
      }
    },
    onCorrection: (msg) => {
      setBalls((prev) => {
        const next = prev.map((ball) => ball.id === msg.ball?.id ? msg.ball : ball);
        cacheOfflineData(`balls_${selectedMatchId}`, next.slice(0, 60));
        return next;
      });
      if (msg.matchState) {
        setMatch((prev) => {
          const updated = { ...prev, ...msg.matchState, cycle: msg.cycle ?? prev?.cycle, lastSeq: msg.seq, nextPredictableOver: computeNextOverClient(msg.matchState, prev?.maxOvers || 5) };
          cacheOfflineData(`match_${selectedMatchId}`, updated);
          return updated;
        });
      }
    },
    onCommentaryUpdate: (msg) => {
      setBalls((prev) =>
        prev.map((b) =>
          b.id === msg.ballId || b.seq === msg.seq
            ? { ...b, commentary: msg.commentary, aiGenerated: true }
            : b
        )
      );
    },
    onChat: (message) => {
      if (!message) return;
      setChatMessages((prev) => {
        if (prev.some((m) => m.id === message.id)) return prev;
        return [...prev, message].slice(-100);
      });
    },
    onPoll: (updatedPoll) => {
      if (updatedPoll) setPolls((current) => current.map((item) => item.id === updatedPoll.id ? updatedPoll : item));
    },
    onLeaderboard: (lb) => {
      if (Array.isArray(lb)) {
        setLeaderboard(lb);
      }
      void refreshMyPredictions();
    },
    onInningsSummary: (sum) => {
      if (!sum) return;
      setInningsSummaries((prev) => {
        const filtered = prev.filter(
          (s) => !(s.cycle === sum.cycle && s.innings === sum.innings)
        );
        return [...filtered, sum].sort((a, b) => a.innings - b.innings);
      });
    },
    onCycleReset: (msg) => {
      setBalls([]);
      setHasOlderBalls(false);
      setOlderBallsError('');
      setInningsSummaries([]);
      setMyPredictions([]);
      if (msg.match) {
        setMatch({
          ...msg.match,
          nextPredictableOver: computeNextOverClient(msg.match, msg.match.maxOvers || 5),
        });
      }
    },
    onStatus: (status) => {
      setMatch((prev) => (prev ? { ...prev, status } : prev));
    },
  });

  // Handlers
  async function handleLogin(creds) {
    const res = await api.login(creds);
    setStoredAuth(res.token, res.user);
    setUser(res.user);
  }

  async function handleSignup(payload) {
    const res = await api.signup(payload);
    setStoredAuth(res.token, res.user);
    setUser(res.user);
  }

  async function handleLogout() {
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      const subscription = await registration?.pushManager?.getSubscription();
      if (subscription) {
        await api.unsubscribePush(subscription.endpoint);
        await subscription.unsubscribe();
      }
    } catch {
      // A failed remote unsubscribe must not prevent the user from logging out.
    }
    setStoredAuth('', null);
    setUser(null);
    setMyPredictions([]);
  }

  async function handleSubmitPrediction(payload) {
    const res = await api.submitPrediction(selectedMatchId, payload);
    setMyPredictions((prev) => [res.prediction, ...prev]);
    const lb = await api.getLeaderboard(selectedMatchId);
    setLeaderboard(lb.leaderboard || []);
  }

  async function handleVotePoll(pollId, optionIndex) {
    const result = await api.votePollById(pollId, optionIndex);
    setPolls((current) => current.map((item) => item.id === result.poll.id ? result.poll : item));
  }

  async function handleSettlePoll(pollId, correctOptionIndex) {
    const result = await api.settlePoll(pollId, correctOptionIndex);
    setPolls((current) => current.map((item) => item.id === pollId ? result.poll : item));
    setPollLeaderboard(result.leaderboard || []);
  }

  async function handleSendChat(text) {
    const res = await api.sendChat(selectedMatchId, text);
    setChatMessages((prev) => {
      if (prev.some((m) => m.id === res.message.id)) return prev;
      return [...prev, res.message].slice(-100);
    });
  }

  async function handleAskMatch(question) {
    return api.askMatch(selectedMatchId, question);
  }

  async function handleSimulate(payload) {
    const res = await api.simulate(selectedMatchId, payload);
    if (res.match) {
      setMatch((prev) => ({ ...prev, ...res.match }));
    }
  }

  async function handleCorrectDelivery(ballId, payload) {
    return api.correctDelivery(selectedMatchId, ballId, payload);
  }

  async function handleLoadOlderBalls() {
    if (loadingOlderBalls || !hasOlderBalls || balls.length === 0) return;
    const oldestSeq = Number(balls[balls.length - 1]?.seq);
    if (!Number.isSafeInteger(oldestSeq) || oldestSeq < 1) return;
    setLoadingOlderBalls(true);
    try {
      const page = await api.getBallsBefore(selectedMatchId, oldestSeq, 120);
      setOlderBallsError('');
      setBalls((previous) => {
        const known = new Set(previous.map((ball) => ball.seq));
        const older = page.balls.filter((ball) => !known.has(ball.seq));
        return [...previous, ...older].sort((left, right) => right.seq - left.seq);
      });
      setHasOlderBalls(Boolean(page.hasMore));
    } catch (err) {
      setOlderBallsError(err.message || 'Unable to load older deliveries');
    } finally {
      setLoadingOlderBalls(false);
    }
  }

  function navigateTo(page) {
    setActivePage(page);
    const url = new URL(window.location.href);
    if (page === 'match') {
      url.searchParams.set('page', 'match');
      url.searchParams.set('match', selectedMatchId);
    } else {
      url.searchParams.set('page', 'home');
    }
    window.history.replaceState({}, '', url);
  }

  function openMatch(matchId) {
    setSelectedMatchId(matchId);
    setActivePage('match');
    const url = new URL(window.location.href);
    url.searchParams.set('page', 'match');
    url.searchParams.set('match', matchId);
    window.history.replaceState({}, '', url);
  }

  return (
    <div className="min-h-screen bg-pitch-950 text-slate-100 pb-20 lg:pb-8">
      <Header
        matches={matches}
        theme={theme}
        onToggleTheme={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')}
        selectedMatchId={selectedMatchId}
        onSelectMatch={(id) => { setSelectedMatchId(id); navigateTo('match'); }}
        connectionState={connectionState}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
        notifSupported={notif.supported}
        notifEnabled={notif.enabled}
        notifPushEnabled={notif.pushEnabled}
        notifPushError={notif.pushError}
        onToggleNotif={notif.toggle}
        soundEnabled={matchSounds.enabled}
        onToggleSound={matchSounds.toggle}
      />

      <nav aria-label="Main navigation" className="sticky top-[53px] z-20 border-b border-slate-800/70 bg-pitch-950/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl gap-2 px-3 py-2 sm:px-4">
          <button type="button" onClick={() => navigateTo('home')} aria-current={activePage === 'home' ? 'page' : undefined} className={`rounded-lg px-3 py-2 text-xs font-bold transition ${activePage === 'home' ? 'bg-emerald-500/15 text-emerald-300' : 'text-slate-400 hover:text-white'}`}>Home</button>
          <button type="button" onClick={() => navigateTo('match')} aria-current={activePage === 'match' ? 'page' : undefined} className={`rounded-lg px-3 py-2 text-xs font-bold transition ${activePage === 'match' ? 'bg-emerald-500/15 text-emerald-300' : 'text-slate-400 hover:text-white'}`}>Match centre</button>
        </div>
      </nav>

      {activePage === 'home' ? (
        <>
          <CricketHome matches={matches} onOpenMatch={openMatch} />
          <UpcomingFixtures onOpenMatch={openMatch} />
          <TournamentSchedule onOpenMatch={openMatch} />
          {user?.role === 'admin' && <TournamentManager onOpenMatch={openMatch} />}
          <FloatingLiveScore matches={matches} onOpenMatch={openMatch} />
        </>
      ) : (
      <main className="mx-auto max-w-6xl px-3 pt-3 sm:px-4 sm:pt-4">
        {/* Offline / Replay notices */}
        {isOfflineCached && (
          <div className="mb-3 flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <WifiOff className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
            <span>You&apos;re offline. Showing the last cached scorecard — live feed will resume automatically.</span>
          </div>
        )}

        {replayedCount > 0 && connectionState === 'live' && (
          <div className="mb-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-medium text-emerald-300">
            Caught up seamlessly — replayed {replayedCount} missed ball{replayedCount === 1 ? '' : 's'} after reconnect.
          </div>
        )}

        {error && !match ? (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-8 text-center">
            <p className="text-sm font-bold text-rose-200">Could not connect to Krikbuzz Live</p>
            <p className="mt-1 text-xs text-rose-300/80">{error}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-xl bg-rose-500 px-4 py-2 text-xs font-bold text-white hover:bg-rose-400"
            >
              Retry
            </button>
          </div>
        ) : loading && !match ? (
          <div className="space-y-4">
            <div className="h-52 animate-pulse rounded-2xl bg-pitch-900 border border-slate-800" />
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 h-72 animate-pulse rounded-2xl bg-pitch-900 border border-slate-800" />
              <div className="lg:col-span-5 h-72 animate-pulse rounded-2xl bg-pitch-900 border border-slate-800" />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left primary column */}
            <div className="lg:col-span-7 space-y-3.5">
              <Scoreboard
                match={match}
                flashKey={flashKey}
                isOfflineCached={isOfflineCached}
              />

              <div className="flex justify-end">
                <a
                  href={`/api/matches/${encodeURIComponent(selectedMatchId)}/report.csv`}
                  download
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-pitch-900 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                >
                  Download match report (CSV)
                </a>
              </div>

              {user?.role === 'admin' && match && (
                <AdminControls match={match} balls={balls} onSimulate={handleSimulate} onCorrectDelivery={handleCorrectDelivery} />
              )}

              <MatchIntelligence data={intelligence} loading={!intelligence && Boolean(match)} />
              <MatchAnalytics balls={balls} match={match} analytics={analytics} />
              <FantasyTeamBuilder match={match} analytics={analytics} user={user} onOpenAuth={() => setAuthModalOpen(true)} />
              <PlayerComparison match={match} />
              <FanPollPanel
                polls={polls}
                user={user}
                leaderboard={pollLeaderboard}
                onVote={handleVotePoll}
                onSettle={handleSettlePoll}
                onOpenAuth={() => setAuthModalOpen(true)}
              />
              <MatchMoments matchId={selectedMatchId} cycle={match?.cycle} lastSeq={match?.lastSeq} />
              <MatchTimeline matchId={selectedMatchId} cycle={match?.cycle} lastSeq={match?.lastSeq} />
              <MatchReplay matchId={selectedMatchId} cycle={match?.cycle} lastSeq={match?.lastSeq} />
              {user?.role === 'admin' && <OperationsPanel matchId={selectedMatchId} />}

              {inningsSummaries.length > 0 && (
                <InningsSummaryCard summaries={inningsSummaries} />
              )}

              {/* Desktop left tabs */}
              <div className="hidden lg:block space-y-3">
                <div
                  className="flex gap-1.5 rounded-xl bg-pitch-900 p-1 border border-slate-800 w-fit"
                  role="tablist"
                  aria-label="Match feed views"
                  onKeyDown={(event) => moveTabFocus(event, ['feed', 'scorecard'])}
                >
                  <button
                    type="button"
                    role="tab"
                    id="left-tab-feed"
                    data-tab-id="feed"
                    aria-controls="left-tab-panel"
                    aria-selected={leftTab === 'feed'}
                    tabIndex={leftTab === 'feed' ? 0 : -1}
                    onClick={() => setLeftTab('feed')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      leftTab === 'feed'
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <List className="h-3.5 w-3.5" aria-hidden="true" />
                    Ball-by-Ball
                  </button>
                  <button
                    type="button"
                    role="tab"
                    id="left-tab-scorecard"
                    data-tab-id="scorecard"
                    aria-controls="left-tab-panel"
                    aria-selected={leftTab === 'scorecard'}
                    tabIndex={leftTab === 'scorecard' ? 0 : -1}
                    onClick={() => setLeftTab('scorecard')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      leftTab === 'scorecard'
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Full Scorecard
                  </button>
                </div>

                <div
                  role="tabpanel"
                  id="left-tab-panel"
                  aria-labelledby={leftTab === 'feed' ? 'left-tab-feed' : 'left-tab-scorecard'}
                  tabIndex={0}
                >
                  {leftTab === 'feed' ? (
                    <BallFeed balls={balls} loading={loading} hasOlderBalls={hasOlderBalls} loadingOlderBalls={loadingOlderBalls} olderBallsError={olderBallsError} onLoadOlder={handleLoadOlderBalls} />
                  ) : (
                    <ScorecardTab key={selectedMatchId} match={match} />
                  )}
                </div>
              </div>

              {/* Mobile active tab view */}
              <div className="lg:hidden">
                {mobileTab === 'feed' && <BallFeed balls={balls} loading={loading} />}
                {mobileTab === 'scorecard' && <ScorecardTab key={selectedMatchId} match={match} />}
                {mobileTab === 'predict' && (
                  <PredictionsPanel
                    key={selectedMatchId}
                    match={match}
                    user={user}
                    myPredictions={myPredictions}
                    leaderboard={leaderboard}
                    onSubmitPrediction={handleSubmitPrediction}
                    onOpenAuth={() => setAuthModalOpen(true)}
                  />
                )}
                {mobileTab === 'chat' && (
                  <ChatPanel
                    key={selectedMatchId}
                    messages={chatMessages}
                    user={user}
                    onSendChat={handleSendChat}
                    onOpenAuth={() => setAuthModalOpen(true)}
                  />
                )}
                {mobileTab === 'ask' && <AskMatchPanel key={selectedMatchId} onAskMatch={handleAskMatch} />}
              </div>
            </div>

            {/* Desktop right interactive rail */}
            <aside className="hidden lg:block lg:col-span-5 space-y-3">
              <div
                role="tablist"
                aria-label="Interactive panels"
                onKeyDown={(event) => moveTabFocus(event, ['predict', 'chat', 'ask'])}
                className="grid grid-cols-3 gap-1 rounded-xl bg-pitch-900 p-1 border border-slate-800"
              >
                <button
                  type="button"
                  role="tab"
                  id="right-tab-predict"
                  data-tab-id="predict"
                  aria-controls="right-tab-panel"
                  aria-selected={rightTab === 'predict'}
                  tabIndex={rightTab === 'predict' ? 0 : -1}
                  onClick={() => setRightTab('predict')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                    rightTab === 'predict'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Target className="h-3.5 w-3.5" aria-hidden="true" />
                  Predict
                </button>
                <button
                  type="button"
                  role="tab"
                  id="right-tab-chat"
                  data-tab-id="chat"
                  aria-controls="right-tab-panel"
                  aria-selected={rightTab === 'chat'}
                  tabIndex={rightTab === 'chat' ? 0 : -1}
                  onClick={() => setRightTab('chat')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                    rightTab === 'chat'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  Chat
                </button>
                <button
                  type="button"
                  role="tab"
                  id="right-tab-ask"
                  data-tab-id="ask"
                  aria-controls="right-tab-panel"
                  aria-selected={rightTab === 'ask'}
                  tabIndex={rightTab === 'ask' ? 0 : -1}
                  onClick={() => setRightTab('ask')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                    rightTab === 'ask'
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                  Ask AI
                </button>
              </div>

              <div
                role="tabpanel"
                id="right-tab-panel"
                aria-labelledby={`right-tab-${rightTab}`}
                tabIndex={0}
              >
              {rightTab === 'predict' && (
                <PredictionsPanel
                  key={selectedMatchId}
                  match={match}
                  user={user}
                  myPredictions={myPredictions}
                  leaderboard={leaderboard}
                  onSubmitPrediction={handleSubmitPrediction}
                  onOpenAuth={() => setAuthModalOpen(true)}
                />
              )}
              {rightTab === 'chat' && (
                <ChatPanel
                  key={selectedMatchId}
                  messages={chatMessages}
                  user={user}
                  onSendChat={handleSendChat}
                  onOpenAuth={() => setAuthModalOpen(true)}
                />
              )}
              {rightTab === 'ask' && <AskMatchPanel key={selectedMatchId} onAskMatch={handleAskMatch} />}
              </div>
            </aside>
          </div>
        )}
      </main>
      )}

      {/* Match-only mobile bottom navigation */}
      {activePage === 'match' && (
      <nav
        aria-label="Match centre navigation"
        className="fixed bottom-0 inset-x-0 z-30 lg:hidden border-t border-slate-800 bg-pitch-950/95 backdrop-blur-md"
      >
        <div className="grid grid-cols-5 px-1 py-1.5">
          {[
            { id: 'feed', label: 'Feed', icon: List },
            { id: 'scorecard', label: 'Score', icon: Table2 },
            { id: 'predict', label: 'Predict', icon: Target },
            { id: 'chat', label: 'Chat', icon: MessageSquare },
            { id: 'ask', label: 'Ask AI', icon: Bot },
          ].map((item) => {
            const Icon = item.icon;
            const active = mobileTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMobileTab(item.id)}
                className={`flex flex-col items-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold transition ${
                  active ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
      )}

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onLogin={handleLogin}
        onSignup={handleSignup}
      />
    </div>
  );
}

function moveTabFocus(event, tabIds) {
  const key = event.key;
  if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(key)) return;
  const tabs = Array.from(event.currentTarget.querySelectorAll('[role="tab"]'));
  if (!tabs.length) return;
  const currentIndex = tabs.indexOf(document.activeElement);
  const startIndex = currentIndex < 0 ? 0 : currentIndex;
  const nextIndex = key === 'Home'
    ? 0
    : key === 'End'
      ? tabs.length - 1
      : (startIndex + (key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
  event.preventDefault();
  const nextTab = tabs.find((tab) => tab.dataset.tabId === tabIds[nextIndex]);
  nextTab?.focus();
  nextTab?.click();
}

function computeNextOverClient(state, maxOvers) {
  if (!state) return null;
  if (state.innings === 1 && !state.innings1?.isComplete) {
    const nextOver = Math.floor((state.innings1?.legalBalls || 0) / 6) + 1;
    const started =
      (state.innings1?.legalBalls || 0) % 6 > 0 ||
      state.innings1?.oversSummary?.some((o) => o.over === nextOver && o.balls?.length > 0);
    const candidate = started ? nextOver + 1 : nextOver;
    return candidate <= maxOvers ? { innings: 1, over: candidate } : { innings: 2, over: 1 };
  }
  if (!state.innings2?.isComplete) {
    const nextOver = Math.floor((state.innings2?.legalBalls || 0) / 6) + 1;
    const started =
      (state.innings2?.legalBalls || 0) % 6 > 0 ||
      state.innings2?.oversSummary?.some((o) => o.over === nextOver && o.balls?.length > 0);
    const candidate = started ? nextOver + 1 : nextOver;
    return candidate <= maxOvers ? { innings: 2, over: candidate } : null;
  }
  return null;
}
