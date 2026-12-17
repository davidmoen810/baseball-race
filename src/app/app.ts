import { Component, computed, ElementRef, OnDestroy, signal, ViewChild } from '@angular/core';
import { interval, Subscription } from 'rxjs';
import { SeasonStorageService } from './season-storage.service';
import type {
  DivisionChampionRecord,
  DivisionName,
  LeagueChampionRecord,
  LeagueName,
  SeasonRecord,
  TeamSeasonRecord,
} from './season-storage.service';

type Division = DivisionName;
type League = LeagueName;
type Lane = 'away' | 'home';
type PlayoffStage =
  | 'not-started'
  | 'tiebreaker'
  | 'wild-card'
  | 'division-series'
  | 'league-championship'
  | 'world-series'
  | 'complete';
type SeriesRound = Exclude<PlayoffStage, 'not-started' | 'tiebreaker' | 'complete'>;

interface Team {
  name: string;
  abbreviation: string;
  division: Division;
  league: League;
  color: string;
}

interface Game {
  id: number;
  away: Team;
  home: Team;
  awayProgress: number;
  homeProgress: number;
  winner: Team | null;
  lastFlip: Lane | null;
}

interface DivisionWinner {
  division: Division;
  team: Team;
}

interface TiebreakerState {
  label: string;
  purpose:
    | { kind: 'division'; division: Division }
    | { kind: 'wild-card'; league: League; secureTeams: Team[] }
    | { kind: 'seed'; league: League; pool: 'division-winners' | 'wild-cards' }
    | { kind: 'league-series-home-field'; league: League }
    | { kind: 'world-series-home-field' };
  candidates: Team[];
  slots: number;
  gameNumber: number;
  eliminated: Team[];
}

interface SeededTeam {
  team: Team;
  seed: number;
  divisionChampion: boolean;
}

interface PlayoffSeries {
  id: string;
  round: SeriesRound;
  league: League | null;
  highSeed: Team;
  lowSeed: Team;
  wins: Record<string, number>;
  gameNumber: number;
}

const TEAMS: Team[] = [
  {
    name: 'Orioles',
    abbreviation: 'BAL',
    division: 'American East',
    league: 'American',
    color: '#d56832',
  },
  {
    name: 'Red Sox',
    abbreviation: 'BOS',
    division: 'American East',
    league: 'American',
    color: '#b8343b',
  },
  {
    name: 'Yankees',
    abbreviation: 'NYY',
    division: 'American East',
    league: 'American',
    color: '#34445a',
  },
  {
    name: 'Rays',
    abbreviation: 'TB',
    division: 'American East',
    league: 'American',
    color: '#3971b9',
  },
  {
    name: 'Blue Jays',
    abbreviation: 'TOR',
    division: 'American East',
    league: 'American',
    color: '#287f99',
  },
  {
    name: 'White Sox',
    abbreviation: 'CWS',
    division: 'American Central',
    league: 'American',
    color: '#3e4a56',
  },
  {
    name: 'Guardians',
    abbreviation: 'CLE',
    division: 'American Central',
    league: 'American',
    color: '#913d52',
  },
  {
    name: 'Tigers',
    abbreviation: 'DET',
    division: 'American Central',
    league: 'American',
    color: '#c76a31',
  },
  {
    name: 'Royals',
    abbreviation: 'KC',
    division: 'American Central',
    league: 'American',
    color: '#315b9d',
  },
  {
    name: 'Twins',
    abbreviation: 'MIN',
    division: 'American Central',
    league: 'American',
    color: '#b8343b',
  },
  {
    name: 'Astros',
    abbreviation: 'HOU',
    division: 'American West',
    league: 'American',
    color: '#bf7131',
  },
  {
    name: 'Angels',
    abbreviation: 'LAA',
    division: 'American West',
    league: 'American',
    color: '#a83845',
  },
  {
    name: 'Athletics',
    abbreviation: 'ATH',
    division: 'American West',
    league: 'American',
    color: '#40734e',
  },
  {
    name: 'Mariners',
    abbreviation: 'SEA',
    division: 'American West',
    league: 'American',
    color: '#286c67',
  },
  {
    name: 'Rangers',
    abbreviation: 'TEX',
    division: 'American West',
    league: 'American',
    color: '#3971b9',
  },
  {
    name: 'Braves',
    abbreviation: 'ATL',
    division: 'National East',
    league: 'National',
    color: '#315b9d',
  },
  {
    name: 'Marlins',
    abbreviation: 'MIA',
    division: 'National East',
    league: 'National',
    color: '#25758c',
  },
  {
    name: 'Mets',
    abbreviation: 'NYM',
    division: 'National East',
    league: 'National',
    color: '#d07832',
  },
  {
    name: 'Phillies',
    abbreviation: 'PHI',
    division: 'National East',
    league: 'National',
    color: '#b8343b',
  },
  {
    name: 'Nationals',
    abbreviation: 'WSH',
    division: 'National East',
    league: 'National',
    color: '#a83d49',
  },
  {
    name: 'Cubs',
    abbreviation: 'CHC',
    division: 'National Central',
    league: 'National',
    color: '#315c9b',
  },
  {
    name: 'Reds',
    abbreviation: 'CIN',
    division: 'National Central',
    league: 'National',
    color: '#b8343b',
  },
  {
    name: 'Brewers',
    abbreviation: 'MIL',
    division: 'National Central',
    league: 'National',
    color: '#bd8a2c',
  },
  {
    name: 'Pirates',
    abbreviation: 'PIT',
    division: 'National Central',
    league: 'National',
    color: '#343b3c',
  },
  {
    name: 'Cardinals',
    abbreviation: 'STL',
    division: 'National Central',
    league: 'National',
    color: '#b63e49',
  },
  {
    name: 'Diamondbacks',
    abbreviation: 'ARI',
    division: 'National West',
    league: 'National',
    color: '#8f3f48',
  },
  {
    name: 'Rockies',
    abbreviation: 'COL',
    division: 'National West',
    league: 'National',
    color: '#55496c',
  },
  {
    name: 'Dodgers',
    abbreviation: 'LAD',
    division: 'National West',
    league: 'National',
    color: '#3971b9',
  },
  {
    name: 'Padres',
    abbreviation: 'SD',
    division: 'National West',
    league: 'National',
    color: '#80613b',
  },
  {
    name: 'Giants',
    abbreviation: 'SF',
    division: 'National West',
    league: 'National',
    color: '#c46b32',
  },
];

const STEPS = [1, 2, 3, 4, 5, 6, 7];
const GAMES_PER_ROUND = TEAMS.length / 2;
const TWINS_FLIP_CHANCE = 0.51;
const LEAGUES: League[] = ['American', 'National'];
const DIVISIONS: Division[] = [
  'American East',
  'American Central',
  'American West',
  'National East',
  'National Central',
  'National West',
];
const SERIES_ROUND_NAMES: Record<SeriesRound, string> = {
  'wild-card': 'Wild Card',
  'division-series': 'Division Series',
  'league-championship': 'League Championship',
  'world-series': 'World Series',
};

function createSchedule(): Game[] {
  const anchor = TEAMS[0];
  let rotating = TEAMS.slice(1);
  const schedule: Game[] = [];

  for (let round = 0; round < TEAMS.length - 1; round += 1) {
    const roundTeams = [anchor, ...rotating];

    for (let pairing = 0; pairing < GAMES_PER_ROUND; pairing += 1) {
      const first = roundTeams[pairing];
      const second = roundTeams[TEAMS.length - pairing - 1];
      const swapHomeAway = (round + pairing) % 2 === 1;

      schedule.push({
        id: schedule.length + 1,
        away: swapHomeAway ? second : first,
        home: swapHomeAway ? first : second,
        awayProgress: 0,
        homeProgress: 0,
        winner: null,
        lastFlip: null,
      });
    }

    rotating = [rotating[rotating.length - 1], ...rotating.slice(0, -1)];
  }

  return schedule;
}

function advanceGame(game: Game, coinToss: number): Game {
  if (game.winner) {
    return game;
  }

  let lastFlip: Lane;
  if (game.away.name === 'Twins') {
    lastFlip = coinToss < TWINS_FLIP_CHANCE ? 'away' : 'home';
  } else if (game.home.name === 'Twins') {
    lastFlip = coinToss < TWINS_FLIP_CHANCE ? 'home' : 'away';
  } else {
    lastFlip = coinToss < 0.5 ? 'away' : 'home';
  }
  const awayProgress = game.awayProgress + Number(lastFlip === 'away');
  const homeProgress = game.homeProgress + Number(lastFlip === 'home');

  return {
    ...game,
    awayProgress,
    homeProgress,
    lastFlip,
    winner: awayProgress === 7 ? game.away : homeProgress === 7 ? game.home : null,
  };
}

@Component({
  imports: [],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App implements OnDestroy {
  readonly teams = TEAMS;
  readonly steps = STEPS;
  readonly leagues = LEAGUES;
  readonly divisions = DIVISIONS;
  readonly games = signal<Game[]>(createSchedule());
  readonly selectedGameId = signal(1);
  readonly seasonRunning = signal(false);
  readonly playoffStage = signal<PlayoffStage>('not-started');
  readonly playoffGame = signal<Game | null>(null);
  readonly divisionChampions = signal<DivisionWinner[]>([]);
  readonly leagueChampions = signal<Partial<Record<League, Team>>>({});
  readonly leagueChampion = signal<Team | null>(null);
  readonly activeTiebreaker = signal<TiebreakerState | null>(null);
  readonly pendingTiebreakers = signal<TiebreakerState[]>([]);
  readonly pendingLeagueSeries = signal<PlayoffSeries[]>([]);
  readonly wildCardTeams = signal<Record<League, Team[]>>({ American: [], National: [] });
  readonly activeSeries = signal<PlayoffSeries | null>(null);
  readonly seriesQueue = signal<PlayoffSeries[]>([]);
  readonly postseasonSeries = signal<PlayoffSeries[]>([]);
  readonly seriesIndex = signal(0);
  readonly completedSeriesWinners = signal<Record<string, Team>>({});
  readonly playoffSeeds = signal<Record<string, number>>({});
  readonly playoffSeedOrder = signal<Record<string, number>>({});
  readonly playoffRecords = signal<Record<string, { wins: number; losses: number }>>({});
  readonly divisionTitlesSaved = signal(false);
  readonly playoffSaved = signal(false);
  readonly seasonNumber = signal(1);
  readonly seasonRecords = signal<SeasonRecord[]>([]);
  readonly storageLoading = signal(true);
  readonly storageReady = signal(false);
  readonly storageError = signal<string | null>(null);
  readonly seasonSaving = signal(false);
  readonly seasonSaved = signal(false);
  readonly selectedTeam = signal<Team | null>(null);
  readonly flipMessage = signal('Start the season to watch the race unfold.');
  readonly seasonComplete = computed(() => this.playedGames() === this.games().length);
  readonly playedGames = computed(() => this.games().filter((game) => game.winner !== null).length);
  readonly seasonProgress = computed(() => (this.playedGames() / this.games().length) * 100);
  readonly currentGame = computed(() => {
    const stage = this.playoffStage();
    if (stage !== 'not-started' && stage !== 'complete') {
      return this.playoffGame();
    }

    return this.seasonComplete()
      ? null
      : (this.games().find((game) => game.id === this.selectedGameId()) ?? null);
  });
  readonly selectedTeamSeasons = computed(() => {
    const team = this.selectedTeam();
    return team ? this.historyFor(team) : [];
  });
  readonly selectedTeamOverall = computed(() => {
    const team = this.selectedTeam();
    return team ? this.overallRecordFor(team) : { wins: 0, losses: 0 };
  });

  private seasonSubscription: Subscription | null = null;

  @ViewChild('teamHistoryDialog')
  private teamHistoryDialog?: ElementRef<HTMLDialogElement>;

  constructor(private readonly seasonStorage: SeasonStorageService) {
    void this.loadSeasonArchive();
  }

  gamesForDivision(division: Division): Team[] {
    return this.teams
      .filter((team) => team.division === division)
      .sort((first, second) => {
        const firstRecord = this.recordFor(first);
        const secondRecord = this.recordFor(second);
        return secondRecord.wins - firstRecord.wins || firstRecord.losses - secondRecord.losses;
      });
  }

  recordFor(team: Team): { wins: number; losses: number } {
    const results = this.games().filter(
      (game) => game.winner && (game.away.name === team.name || game.home.name === team.name),
    );

    return {
      wins: results.filter((game) => game.winner?.name === team.name).length,
      losses: results.filter((game) => game.winner?.name !== team.name).length,
    };
  }

  historyFor(team: Team): Array<
    TeamSeasonRecord &
      Pick<SeasonRecord, 'seasonNumber' | 'completedAt'> & {
        divisionChampion: boolean;
        americanLeagueChampion: boolean;
        nationalLeagueChampion: boolean;
        leagueChampion: boolean;
      }
  > {
    return this.seasonRecords()
      .flatMap((season) => {
        const record = season.teamRecords.find((entry) => entry.teamName === team.name);
        return record
          ? [
              {
                ...record,
                seasonNumber: season.seasonNumber,
                completedAt: season.completedAt,
                divisionChampion: season.divisionChampions.some(
                  (champion) => champion.teamName === team.name,
                ),
                americanLeagueChampion:
                  season.leagueChampions?.some(
                    (champion) => champion.league === 'American' && champion.teamName === team.name,
                  ) ?? false,
                nationalLeagueChampion:
                  season.leagueChampions?.some(
                    (champion) => champion.league === 'National' && champion.teamName === team.name,
                  ) ?? false,
                leagueChampion: season.leagueChampion === team.name,
              },
            ]
          : [];
      })
      .sort((first, second) => second.seasonNumber - first.seasonNumber);
  }

  overallRecordFor(team: Team): { wins: number; losses: number } {
    return this.historyFor(team).reduce(
      (total, season) => ({
        wins: total.wins + season.wins + (season.playoffWins ?? 0),
        losses: total.losses + season.losses + (season.playoffLosses ?? 0),
      }),
      { wins: 0, losses: 0 },
    );
  }

  divisionChampionshipsFor(team: Team): number {
    return this.seasonRecords().filter((season) =>
      season.divisionChampions.some((champion) => champion.teamName === team.name),
    ).length;
  }

  leagueChampionshipsFor(team: Team): number {
    return this.seasonRecords().reduce(
      (count, season) =>
        count +
        (season.leagueChampions?.filter((champion) => champion.teamName === team.name).length ?? 0),
      0,
    );
  }

  worldSeriesChampionshipsFor(team: Team): number {
    return this.seasonRecords().filter((season) => season.leagueChampion === team.name).length;
  }

  formatSeasonDate(value: string): string {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(value));
  }

  openTeamHistory(team: Team): void {
    this.selectedTeam.set(team);
    this.teamHistoryDialog?.nativeElement.showModal();
  }

  closeTeamHistory(): void {
    this.teamHistoryDialog?.nativeElement.close();
  }

  onHistoryDialogClose(): void {
    this.selectedTeam.set(null);
  }

  onHistoryDialogClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeTeamHistory();
    }
  }

  retryStorage(): void {
    if (this.storageLoading() || this.storageReady()) {
      return;
    }

    void this.loadSeasonArchive();
  }

  startSeason(): void {
    if (
      this.seasonRunning() ||
      this.seasonSaving() ||
      !this.storageReady() ||
      this.seasonComplete()
    ) {
      return;
    }

    const firstUnplayedGame = this.games().find((game) => !game.winner);
    if (!firstUnplayedGame) {
      return;
    }

    this.selectedGameId.set(firstUnplayedGame.id);
    this.seasonRunning.set(true);
    this.flipMessage.set('Season underway — one coin flip every 50 milliseconds.');
    this.seasonSubscription = interval(50).subscribe(() => this.playNextFlip());
  }

  startPlayoffs(): void {
    if (
      !this.seasonComplete() ||
      !this.seasonSaved() ||
      this.seasonSaving() ||
      this.playoffStage() !== 'not-started'
    ) {
      return;
    }

    this.storageError.set(null);
    this.divisionTitlesSaved.set(false);
    this.playoffSaved.set(false);
    this.leagueChampion.set(null);
    this.leagueChampions.set({});
    this.wildCardTeams.set({ American: [], National: [] });
    this.completedSeriesWinners.set({});
    this.playoffSeeds.set({});
    this.playoffSeedOrder.set({});
    this.playoffRecords.set({});
    this.activeSeries.set(null);
    this.seriesQueue.set([]);
    this.postseasonSeries.set([]);
    this.seriesIndex.set(0);

    const champions: DivisionWinner[] = [];
    const tieBreakers: TiebreakerState[] = [];
    for (const division of this.divisions) {
      const leaders = this.divisionLeaders(division);
      if (leaders.length === 1) {
        champions.push({ division, team: leaders[0] });
      } else {
        tieBreakers.push({
          label: `${division} division title`,
          purpose: { kind: 'division', division },
          candidates: leaders,
          slots: 1,
          gameNumber: 1,
          eliminated: [],
        });
      }
    }

    this.divisionChampions.set(champions);
    this.pendingTiebreakers.set(tieBreakers.slice(1));
    this.pendingLeagueSeries.set([]);
    if (tieBreakers.length > 0) {
      this.beginTiebreaker(tieBreakers[0]);
      return;
    }

    this.prepareWildCardTiebreakers();
  }

  retrySavePlayoffs(): void {
    if (this.playoffStage() !== 'complete' || this.seasonSaving() || this.playoffSaved()) {
      return;
    }

    void this.persistPlayoffChampionships();
  }

  retrySaveDivisionChampions(): void {
    const stage = this.playoffStage();
    if (
      stage === 'not-started' ||
      stage === 'tiebreaker' ||
      stage === 'complete' ||
      this.seasonSaving() ||
      this.seasonRunning() ||
      this.divisionTitlesSaved()
    ) {
      return;
    }

    void this.persistDivisionChampions();
  }

  divisionChampionFor(division: Division): Team | null {
    return (
      this.divisionChampions().find((champion) => champion.division === division)?.team ?? null
    );
  }

  seriesWinsFor(team: Team): number {
    return this.activeSeries()?.wins[team.name] ?? 0;
  }

  seriesScore(): string {
    const series = this.activeSeries();
    if (!series) {
      return '0–0';
    }

    return `${this.seriesWinsFor(series.highSeed)}–${this.seriesWinsFor(series.lowSeed)}`;
  }

  seedFor(team: Team): number | null {
    return this.playoffSeeds()[team.name] ?? null;
  }

  postseasonFieldFor(league: League): SeededTeam[] {
    const divisionWinners = this.sortForSeed(
      this.divisionChampions()
        .filter((champion) => champion.team.league === league)
        .map((champion) => champion.team),
      league,
      'division-winners',
    );
    const wildCards = this.sortForSeed(this.wildCardTeams()[league], league, 'wild-cards');
    return [
      ...divisionWinners.map((team, index) => ({ team, seed: index + 1, divisionChampion: true })),
      ...wildCards.map((team, index) => ({ team, seed: index + 4, divisionChampion: false })),
    ];
  }

  seriesRoundLabel(): string {
    const stage = this.playoffStage();
    if (stage === 'wild-card') {
      return 'WILD CARD SERIES';
    }
    if (stage === 'division-series') {
      return 'DIVISION SERIES';
    }
    if (stage === 'league-championship') {
      return 'LEAGUE CHAMPIONSHIP SERIES';
    }
    return 'WORLD SERIES';
  }

  seriesName(series: PlayoffSeries): string {
    return series.league
      ? `${series.league} ${SERIES_ROUND_NAMES[series.round]}`
      : SERIES_ROUND_NAMES[series.round];
  }

  playoffContext(): string {
    if (this.playoffStage() === 'tiebreaker') {
      return `${this.activeTiebreaker()?.label ?? 'PLAYOFF'} TIEBREAKER`.toUpperCase();
    }

    const series = this.activeSeries();
    return series?.league
      ? `${series.league.toUpperCase()} LEAGUE · ${this.seriesRoundLabel()}`
      : this.seriesRoundLabel();
  }

  playoffTitle(): string {
    if (this.playoffStage() === 'tiebreaker') {
      return 'One game decides who advances.';
    }

    if (this.playoffStage() === 'world-series') {
      return 'A best-of-seven World Series.';
    }

    return `Best-of-seven ${this.seriesRoundLabel().toLowerCase()}.`;
  }

  selectGame(game: Game): void {
    if (this.seasonRunning()) {
      return;
    }

    this.selectedGameId.set(game.id);
    this.flipMessage.set(
      game.winner
        ? `${game.winner.name} won this matchup.`
        : 'Start the season to watch the race unfold.',
    );
  }

  resetSeason(): void {
    if (this.seasonRunning() || this.seasonSaving()) {
      return;
    }

    if (
      this.seasonComplete() &&
      (!this.seasonSaved() || this.playoffStage() !== 'complete' || !this.playoffSaved())
    ) {
      return;
    }

    if (this.seasonComplete()) {
      this.seasonNumber.update((number) => number + 1);
    }

    this.games.set(createSchedule());
    this.selectedGameId.set(1);
    this.playoffStage.set('not-started');
    this.playoffGame.set(null);
    this.divisionChampions.set([]);
    this.leagueChampions.set({});
    this.leagueChampion.set(null);
    this.activeSeries.set(null);
    this.seriesQueue.set([]);
    this.postseasonSeries.set([]);
    this.seriesIndex.set(0);
    this.completedSeriesWinners.set({});
    this.playoffSeeds.set({});
    this.playoffSeedOrder.set({});
    this.playoffRecords.set({});
    this.wildCardTeams.set({ American: [], National: [] });
    this.activeTiebreaker.set(null);
    this.pendingTiebreakers.set([]);
    this.pendingLeagueSeries.set([]);
    this.divisionTitlesSaved.set(false);
    this.seasonSaved.set(false);
    this.playoffSaved.set(false);
    this.storageError.set(null);
    this.flipMessage.set('Start the season to watch the race unfold.');
  }

  roundFor(game: Game): number {
    return Math.ceil(game.id / GAMES_PER_ROUND);
  }

  ngOnDestroy(): void {
    this.seasonSubscription?.unsubscribe();
  }

  retrySaveSeason(): void {
    if (
      !this.seasonComplete() ||
      this.playoffStage() !== 'not-started' ||
      this.seasonSaving() ||
      this.seasonSaved()
    ) {
      return;
    }

    void this.persistCompletedSeason();
  }

  private async loadSeasonArchive(): Promise<void> {
    this.storageLoading.set(true);
    this.storageError.set(null);

    try {
      const seasons = await this.seasonStorage.getAllSeasons();
      this.seasonRecords.set(seasons);
      this.seasonNumber.set(
        seasons.reduce((highest, season) => Math.max(highest, season.seasonNumber), 0) + 1,
      );
      this.storageReady.set(true);
    } catch (error) {
      this.storageReady.set(false);
      this.storageError.set(`Could not open the season archive. ${this.errorDescription(error)}`);
    } finally {
      this.storageLoading.set(false);
    }
  }

  private async persistCompletedSeason(): Promise<void> {
    if (!this.seasonComplete() || this.seasonSaving() || this.seasonSaved()) {
      return;
    }

    this.seasonSaving.set(true);
    this.storageError.set(null);

    const season: SeasonRecord = {
      seasonNumber: this.seasonNumber(),
      completedAt: new Date().toISOString(),
      teamRecords: this.teams.map((team) => ({
        teamName: team.name,
        ...this.recordFor(team),
      })),
      divisionChampions: [],
      leagueChampions: [],
      leagueChampion: null,
    };

    try {
      const savedSeason = await this.seasonStorage.saveSeason(season);
      this.seasonRecords.update((seasons) =>
        [...seasons, savedSeason].sort((first, second) => first.seasonNumber - second.seasonNumber),
      );
      this.seasonSaved.set(true);
      this.flipMessage.set('Season complete. Team records saved to the archive.');
    } catch (error) {
      this.storageError.set(
        `Season ${this.seasonNumber()} finished, but its records could not be saved. ${this.errorDescription(error)}`,
      );
      this.flipMessage.set('Season complete, but saving the team records failed.');
    } finally {
      this.seasonSaving.set(false);
    }
  }

  private playNextFlip(): void {
    const game = this.currentGame();
    if (!game || game.winner) {
      this.storageError.set('The current matchup could not be found. The game clock has stopped.');
      this.stopGameClock();
      return;
    }

    const updatedGame = advanceGame(game, Math.random());
    if (this.playoffStage() !== 'not-started' && this.playoffStage() !== 'complete') {
      this.playoffGame.set(updatedGame);
    } else {
      this.replaceGame(updatedGame);
    }

    if (!updatedGame.winner) {
      const advancingTeam = updatedGame.lastFlip === 'away' ? updatedGame.away : updatedGame.home;
      const progress =
        updatedGame.lastFlip === 'away' ? updatedGame.awayProgress : updatedGame.homeProgress;
      this.flipMessage.set(`${advancingTeam.name} wins the flip and moves to step ${progress}.`);
      return;
    }

    if (this.playoffStage() !== 'not-started' && this.playoffStage() !== 'complete') {
      this.recordPlayoffResult(updatedGame, updatedGame.winner);
      if (this.playoffStage() === 'tiebreaker') {
        this.finishTiebreakerGame(updatedGame.winner);
      } else {
        this.finishSeriesGame(updatedGame.winner);
      }
      return;
    }

    const nextGame = this.games().find((scheduledGame) => !scheduledGame.winner);
    if (nextGame) {
      this.selectedGameId.set(nextGame.id);
      this.flipMessage.set(
        `${updatedGame.winner.name} wins. Next up: ${nextGame.away.name} vs ${nextGame.home.name}.`,
      );
      return;
    }

    this.flipMessage.set(`${updatedGame.winner.name} wins the final matchup. Season complete.`);
    this.finishSeason();
  }

  private replaceGame(updatedGame: Game): void {
    this.games.update((games) =>
      games.map((game) => (game.id === updatedGame.id ? updatedGame : game)),
    );
  }

  private recordPlayoffResult(game: Game, winner: Team): void {
    const loser = game.away.name === winner.name ? game.home : game.away;
    this.playoffRecords.update((records) => ({
      ...records,
      [winner.name]: {
        wins: (records[winner.name]?.wins ?? 0) + 1,
        losses: records[winner.name]?.losses ?? 0,
      },
      [loser.name]: {
        wins: records[loser.name]?.wins ?? 0,
        losses: (records[loser.name]?.losses ?? 0) + 1,
      },
    }));
  }

  private finishSeason(): void {
    this.stopGameClock();
    if (this.seasonComplete()) {
      void this.persistCompletedSeason();
    }
  }

  private divisionLeaders(division: Division): Team[] {
    const standings = this.gamesForDivision(division);
    const mostWins = Math.max(...standings.map((team) => this.recordFor(team).wins));
    return standings
      .filter((team) => this.recordFor(team).wins === mostWins)
      .sort((first, second) => first.name.localeCompare(second.name));
  }

  private sortByRecord(teams: Team[]): Team[] {
    return [...teams].sort((first, second) => {
      const firstRecord = this.recordFor(first);
      const secondRecord = this.recordFor(second);
      return (
        secondRecord.wins - firstRecord.wins ||
        firstRecord.losses - secondRecord.losses ||
        first.name.localeCompare(second.name)
      );
    });
  }

  private sortForSeed(
    teams: Team[],
    league: League,
    pool: 'division-winners' | 'wild-cards',
  ): Team[] {
    const orders = this.playoffSeedOrder();
    return [...teams].sort((first, second) => {
      const firstRecord = this.recordFor(first);
      const secondRecord = this.recordFor(second);
      return (
        secondRecord.wins - firstRecord.wins ||
        firstRecord.losses - secondRecord.losses ||
        (orders[`${league}:${pool}:${first.name}`] ?? Number.MAX_SAFE_INTEGER) -
          (orders[`${league}:${pool}:${second.name}`] ?? Number.MAX_SAFE_INTEGER) ||
        first.name.localeCompare(second.name)
      );
    });
  }

  private beginTiebreaker(state: TiebreakerState): void {
    if (state.candidates.length < 2 || state.candidates.length <= state.slots) {
      this.storageError.set('The playoff tiebreaker does not have enough tied teams.');
      this.stopGameClock();
      return;
    }

    this.activeTiebreaker.set(state);
    this.playoffStage.set('tiebreaker');
    this.playoffGame.set(
      this.createPlayoffGame(state.gameNumber, state.candidates[0], state.candidates[1]),
    );
    this.flipMessage.set(`${state.label} tiebreaker. One game decides who advances.`);
    this.startPlayoffClock();
  }

  private finishTiebreakerGame(winner: Team): void {
    const state = this.activeTiebreaker();
    const game = this.playoffGame();
    if (!state || !game) {
      this.storageError.set('The division tiebreaker has no active matchup.');
      this.stopGameClock();
      return;
    }

    const loser = game.away.name === winner.name ? game.home : game.away;
    const survivors = [
      winner,
      ...state.candidates.filter((team) => team.name !== winner.name && team.name !== loser.name),
    ];
    if (survivors.length > state.slots) {
      const nextState = {
        ...state,
        candidates: survivors,
        gameNumber: state.gameNumber + 1,
        eliminated: state.purpose.kind === 'seed' ? [loser, ...state.eliminated] : state.eliminated,
      };
      this.activeTiebreaker.set(nextState);
      this.playoffGame.set(
        this.createPlayoffGame(
          nextState.gameNumber,
          nextState.candidates[0],
          nextState.candidates[1],
        ),
      );
      this.flipMessage.set(`${winner.name} advances in the ${state.label} tiebreaker.`);
      return;
    }

    this.activeTiebreaker.set(null);
    if (state.purpose.kind === 'division') {
      const { division } = state.purpose;
      const divisionChampion = survivors[0];
      this.divisionChampions.update((champions) => [
        ...champions.filter((champion) => champion.division !== division),
        { division, team: divisionChampion },
      ]);
      this.flipMessage.set(`${divisionChampion.name} wins the ${division} tiebreaker.`);
    } else if (state.purpose.kind === 'wild-card') {
      const { league, secureTeams } = state.purpose;
      this.wildCardTeams.update((wildCards) => ({
        ...wildCards,
        [league]: [...secureTeams, ...survivors],
      }));
      this.flipMessage.set(
        `${survivors.map((team) => team.name).join(', ')} advance as wild cards.`,
      );
    } else if (state.purpose.kind === 'seed') {
      const { league, pool } = state.purpose;
      const ranking = [winner, loser, ...state.eliminated];
      this.playoffSeedOrder.update((orders) => ({
        ...orders,
        ...Object.fromEntries(
          ranking.map((team, index) => [`${league}:${pool}:${team.name}`, index]),
        ),
      }));
      this.flipMessage.set(`${winner.name} wins the ${state.label} seed tiebreaker.`);
    } else if (state.purpose.kind === 'league-series-home-field') {
      const { league } = state.purpose;
      this.pendingLeagueSeries.update((series) => [
        ...series,
        this.createSeries(
          `${league}-league-championship`,
          'league-championship',
          league,
          winner,
          loser,
        ),
      ]);
      const [nextTiebreaker, ...remainingTiebreakers] = this.pendingTiebreakers();
      this.pendingTiebreakers.set(remainingTiebreakers);
      if (nextTiebreaker) {
        this.beginTiebreaker(nextTiebreaker);
      } else {
        this.startSeriesRound('league-championship', this.pendingLeagueSeries());
      }
      return;
    } else {
      this.beginWorldSeries(winner, loser);
      return;
    }

    const [nextTiebreaker, ...remainingTiebreakers] = this.pendingTiebreakers();
    this.pendingTiebreakers.set(remainingTiebreakers);
    if (nextTiebreaker) {
      this.beginTiebreaker(nextTiebreaker);
      return;
    }

    if (state.purpose.kind === 'division') {
      this.prepareWildCardTiebreakers();
    } else if (state.purpose.kind === 'wild-card') {
      this.prepareSeedTiebreakers();
    } else if (state.purpose.kind === 'seed') {
      this.buildWildCardRound();
    }
  }

  private prepareWildCardTiebreakers(): void {
    const selections: Record<League, Team[]> = { American: [], National: [] };
    const tieBreakers: TiebreakerState[] = [];

    for (const league of this.leagues) {
      const divisionChampions = this.divisionChampions()
        .filter((champion) => champion.team.league === league)
        .map((champion) => champion.team);
      const nonChampions = this.sortByRecord(
        this.teams.filter(
          (team) =>
            team.league === league &&
            !divisionChampions.some((champion) => champion.name === team.name),
        ),
      );
      let slots = 3;
      let index = 0;
      while (slots > 0 && index < nonChampions.length) {
        const wins = this.recordFor(nonChampions[index]).wins;
        const tiedTeams = nonChampions
          .slice(index)
          .filter((team) => this.recordFor(team).wins === wins);
        if (tiedTeams.length <= slots) {
          selections[league].push(...tiedTeams);
          slots -= tiedTeams.length;
          index += tiedTeams.length;
          continue;
        }

        tieBreakers.push({
          label: `${league} League Wild Card cutoff`,
          purpose: {
            kind: 'wild-card',
            league,
            secureTeams: selections[league],
          },
          candidates: tiedTeams,
          slots,
          gameNumber: 1,
          eliminated: [],
        });
        break;
      }

      if (slots === 0) {
        continue;
      }
      if (
        tieBreakers.every(
          (state) => state.purpose.kind !== 'wild-card' || state.purpose.league !== league,
        )
      ) {
        this.storageError.set(`${league} League does not have three wild card teams.`);
        this.stopGameClock();
        return;
      }
    }

    this.wildCardTeams.set(selections);
    this.pendingTiebreakers.set(tieBreakers.slice(1));
    if (tieBreakers.length > 0) {
      this.beginTiebreaker(tieBreakers[0]);
      return;
    }

    this.prepareSeedTiebreakers();
  }

  private prepareSeedTiebreakers(): void {
    const tieBreakers: TiebreakerState[] = [];
    for (const league of this.leagues) {
      const pools: Array<{
        name: 'division-winners' | 'wild-cards';
        teams: Team[];
      }> = [
        {
          name: 'division-winners',
          teams: this.divisionChampions()
            .filter((champion) => champion.team.league === league)
            .map((champion) => champion.team),
        },
        { name: 'wild-cards', teams: this.wildCardTeams()[league] },
      ];

      for (const pool of pools) {
        const sorted = this.sortByRecord(pool.teams);
        let index = 0;
        while (index < sorted.length) {
          const wins = this.recordFor(sorted[index]).wins;
          const tiedTeams = sorted
            .slice(index)
            .filter((team) => this.recordFor(team).wins === wins);
          if (tiedTeams.length > 1) {
            tieBreakers.push({
              label: `${league} League ${pool.name === 'division-winners' ? 'division-winner' : 'wild-card'} seeding`,
              purpose: { kind: 'seed', league, pool: pool.name },
              candidates: tiedTeams,
              slots: 1,
              gameNumber: 1,
              eliminated: [],
            });
          }
          index += tiedTeams.length;
        }
      }
    }

    this.pendingTiebreakers.set(tieBreakers.slice(1));
    if (tieBreakers.length > 0) {
      this.beginTiebreaker(tieBreakers[0]);
      return;
    }

    this.buildWildCardRound();
  }

  private buildWildCardRound(): void {
    const series: PlayoffSeries[] = [];
    for (const league of this.leagues) {
      const divisionWinners = this.sortForSeed(
        this.divisionChampions()
          .filter((champion) => champion.team.league === league)
          .map((champion) => champion.team),
        league,
        'division-winners',
      );
      const wildCards = this.sortForSeed(this.wildCardTeams()[league], league, 'wild-cards');
      if (divisionWinners.length !== 3 || wildCards.length !== 3) {
        this.storageError.set(
          `${league} League needs three division winners and three wild cards.`,
        );
        this.stopGameClock();
        return;
      }

      const seededTeams = [
        ...divisionWinners.map((team, index) => ({ team, seed: index + 1 })),
        ...wildCards.map((team, index) => ({ team, seed: index + 4 })),
      ];
      for (const seeded of seededTeams) {
        this.playoffSeeds.update((seeds) => ({ ...seeds, [seeded.team.name]: seeded.seed }));
      }
      series.push(
        this.createSeries(
          `${league}-wild-card-3-6`,
          'wild-card',
          league,
          seededTeams[2].team,
          seededTeams[5].team,
        ),
        this.createSeries(
          `${league}-wild-card-4-5`,
          'wild-card',
          league,
          seededTeams[3].team,
          seededTeams[4].team,
        ),
      );
    }

    this.stopGameClock();
    this.startSeriesRound('wild-card', series);
    this.flipMessage.set('The 12-team postseason field is set. Wild Card Series are up next.');
    void this.persistDivisionChampions();
  }

  private advancePlayoffRound(round: SeriesRound): void {
    const winners = this.completedSeriesWinners();
    if (round === 'wild-card') {
      const series = this.leagues.flatMap((league) => [
        this.createSeries(
          `${league}-division-1`,
          'division-series',
          league,
          this.teamForSeed(league, 1),
          this.requiredSeriesWinner(`${league}-wild-card-4-5`, winners),
        ),
        this.createSeries(
          `${league}-division-2`,
          'division-series',
          league,
          this.teamForSeed(league, 2),
          this.requiredSeriesWinner(`${league}-wild-card-3-6`, winners),
        ),
      ]);
      this.startSeriesRound('division-series', series);
      return;
    }

    if (round === 'division-series') {
      const series: PlayoffSeries[] = [];
      const tieBreakers: TiebreakerState[] = [];
      for (const league of this.leagues) {
        const finalists = this.sortByRecord([
          this.requiredSeriesWinner(`${league}-division-1`, winners),
          this.requiredSeriesWinner(`${league}-division-2`, winners),
        ]);
        if (this.recordFor(finalists[0]).wins === this.recordFor(finalists[1]).wins) {
          tieBreakers.push({
            label: `${league} League Championship home-field advantage`,
            purpose: { kind: 'league-series-home-field', league },
            candidates: finalists,
            slots: 1,
            gameNumber: 1,
            eliminated: [],
          });
        } else {
          series.push(
            this.createSeries(
              `${league}-league-championship`,
              'league-championship',
              league,
              finalists[0],
              finalists[1],
            ),
          );
        }
      }

      this.pendingLeagueSeries.set(series);
      this.pendingTiebreakers.set(tieBreakers.slice(1));
      if (tieBreakers.length > 0) {
        this.beginTiebreaker(tieBreakers[0]);
      } else {
        this.startSeriesRound('league-championship', series);
      }
      return;
    }

    if (round === 'league-championship') {
      const american = this.requiredSeriesWinner('American-league-championship', winners);
      const national = this.requiredSeriesWinner('National-league-championship', winners);
      this.leagueChampions.set({ American: american, National: national });
      const americanWins = this.recordFor(american).wins;
      const nationalWins = this.recordFor(national).wins;
      if (americanWins === nationalWins) {
        this.beginTiebreaker({
          label: 'World Series home-field advantage',
          purpose: { kind: 'world-series-home-field' },
          candidates: [american, national],
          slots: 1,
          gameNumber: 1,
          eliminated: [],
        });
        return;
      }

      this.beginWorldSeries(
        americanWins > nationalWins ? american : national,
        americanWins > nationalWins ? national : american,
      );
      return;
    }

    const champion = this.requiredSeriesWinner('world-series', winners);
    this.leagueChampion.set(champion);
    this.playoffStage.set('complete');
    this.activeSeries.set(null);
    this.playoffGame.set(null);
    this.flipMessage.set(`${champion.name} wins the World Series and the league championship.`);
    this.stopGameClock();
    void this.persistPlayoffChampionships();
  }

  private finishSeriesGame(winner: Team): void {
    const series = this.activeSeries();
    if (!series) {
      this.storageError.set('The current postseason series could not be found.');
      this.stopGameClock();
      return;
    }

    const wins = { ...series.wins, [winner.name]: (series.wins[winner.name] ?? 0) + 1 };
    if (wins[winner.name] === 4) {
      this.completedSeriesWinners.update((results) => ({ ...results, [series.id]: winner }));
      const nextIndex = this.seriesIndex() + 1;
      if (nextIndex < this.seriesQueue().length) {
        this.seriesIndex.set(nextIndex);
        this.setActiveSeries(this.seriesQueue()[nextIndex]);
        this.flipMessage.set(`${winner.name} wins the series. The next matchup is ready.`);
      } else {
        this.advancePlayoffRound(series.round);
      }
      return;
    }

    const updatedSeries = { ...series, wins, gameNumber: series.gameNumber + 1 };
    this.activeSeries.set(updatedSeries);
    this.playoffGame.set(this.createSeriesGame(updatedSeries));
    this.flipMessage.set(
      `${winner.name} wins Game ${series.gameNumber}. Series score: ${this.seriesScore()}.`,
    );
  }

  private beginWorldSeries(highSeed: Team, lowSeed: Team): void {
    this.startSeriesRound('world-series', [
      this.createSeries('world-series', 'world-series', null, highSeed, lowSeed),
    ]);
    this.flipMessage.set('The World Series is ready. First to four wins is champion.');
  }

  private createSeries(
    id: string,
    round: SeriesRound,
    league: League | null,
    highSeed: Team,
    lowSeed: Team,
  ): PlayoffSeries {
    return {
      id,
      round,
      league,
      highSeed,
      lowSeed,
      wins: { [highSeed.name]: 0, [lowSeed.name]: 0 },
      gameNumber: 1,
    };
  }

  private startSeriesRound(round: SeriesRound, series: PlayoffSeries[]): void {
    if (series.length === 0) {
      this.storageError.set(`The ${round} round has no scheduled series.`);
      this.stopGameClock();
      return;
    }

    this.playoffStage.set(round);
    this.seriesQueue.set(series);
    this.postseasonSeries.update((previous) => [...previous, ...series]);
    this.seriesIndex.set(0);
    this.setActiveSeries(series[0]);
  }

  private setActiveSeries(series: PlayoffSeries): void {
    this.activeSeries.set(series);
    this.playoffGame.set(this.createSeriesGame(series));
  }

  private createSeriesGame(series: PlayoffSeries): Game {
    const highSeedHosts = [1, 2, 6, 7].includes(series.gameNumber);
    return this.createPlayoffGame(
      series.gameNumber,
      highSeedHosts ? series.lowSeed : series.highSeed,
      highSeedHosts ? series.highSeed : series.lowSeed,
    );
  }

  private teamForSeed(league: League, seed: number): Team {
    const divisionWinners = this.sortForSeed(
      this.divisionChampions()
        .filter((champion) => champion.team.league === league)
        .map((champion) => champion.team),
      league,
      'division-winners',
    );
    const wildCards = this.sortForSeed(this.wildCardTeams()[league], league, 'wild-cards');
    const team = seed <= 3 ? divisionWinners[seed - 1] : wildCards[seed - 4];
    if (!team) {
      throw new Error(`Could not find ${league} League seed ${seed}.`);
    }
    return team;
  }

  private requiredSeriesWinner(id: string, winners: Record<string, Team>): Team {
    const winner = winners[id];
    if (!winner) {
      throw new Error(`The postseason series "${id}" has no winner.`);
    }
    return winner;
  }

  private createPlayoffGame(id: number, away: Team, home: Team): Game {
    return {
      id,
      away,
      home,
      awayProgress: 0,
      homeProgress: 0,
      winner: null,
      lastFlip: null,
    };
  }

  private startPlayoffClock(): void {
    this.seasonRunning.set(true);
    this.seasonSubscription?.unsubscribe();
    this.seasonSubscription = interval(300).subscribe(() => this.playNextFlip());
  }

  private stopGameClock(): void {
    this.seasonRunning.set(false);
    this.seasonSubscription?.unsubscribe();
    this.seasonSubscription = null;
  }

  private async persistDivisionChampions(): Promise<void> {
    if (this.seasonSaving() || this.divisionTitlesSaved()) {
      return;
    }

    const currentSeason = this.seasonRecords().find(
      (season) => season.seasonNumber === this.seasonNumber(),
    );
    if (!currentSeason) {
      this.storageError.set('The season archive is missing the division championship record.');
      return;
    }

    this.seasonSaving.set(true);
    this.storageError.set(null);
    const updatedSeason: SeasonRecord = {
      ...currentSeason,
      leagueChampions: currentSeason.leagueChampions ?? [],
      divisionChampions: this.divisionChampions().map((champion): DivisionChampionRecord => ({
        division: champion.division,
        teamName: champion.team.name,
      })),
      leagueChampion: null,
    };

    try {
      const savedSeason = await this.seasonStorage.updateSeason(updatedSeason);
      this.seasonRecords.update((seasons) =>
        seasons.map((season) =>
          season.seasonNumber === savedSeason.seasonNumber ? savedSeason : season,
        ),
      );
      this.divisionTitlesSaved.set(true);
      this.flipMessage.set('Division champions saved. The postseason series are underway.');
      this.startPlayoffClock();
    } catch (error) {
      this.storageError.set(
        `Division champions could not be saved. ${this.errorDescription(error)}`,
      );
      this.flipMessage.set('Saving division champions failed. Retry to start the postseason.');
    } finally {
      this.seasonSaving.set(false);
    }
  }

  private async persistPlayoffChampionships(): Promise<void> {
    if (this.seasonSaving() || this.playoffSaved()) {
      return;
    }

    const currentSeason = this.seasonRecords().find(
      (season) => season.seasonNumber === this.seasonNumber(),
    );
    const leagueChampion = this.leagueChampion();
    if (!currentSeason || !leagueChampion) {
      this.storageError.set('The season archive is missing the championship record.');
      return;
    }
    const leagueChampions: LeagueChampionRecord[] = [];
    for (const league of this.leagues) {
      const champion = this.leagueChampions()[league];
      if (!champion) {
        this.storageError.set(`The ${league} League champion is missing from the playoff record.`);
        return;
      }
      leagueChampions.push({ league, teamName: champion.name });
    }

    this.seasonSaving.set(true);
    this.storageError.set(null);
    const updatedSeason: SeasonRecord = {
      ...currentSeason,
      teamRecords: currentSeason.teamRecords.map((record) => ({
        ...record,
        playoffWins: this.playoffRecords()[record.teamName]?.wins ?? 0,
        playoffLosses: this.playoffRecords()[record.teamName]?.losses ?? 0,
      })),
      divisionChampions: this.divisionChampions().map((champion): DivisionChampionRecord => ({
        division: champion.division,
        teamName: champion.team.name,
      })),
      leagueChampions,
      leagueChampion: leagueChampion.name,
    };

    try {
      const savedSeason = await this.seasonStorage.updateSeason(updatedSeason);
      this.seasonRecords.update((seasons) =>
        seasons.map((season) =>
          season.seasonNumber === savedSeason.seasonNumber ? savedSeason : season,
        ),
      );
      this.playoffSaved.set(true);
      this.flipMessage.set('Championships saved to the season archive.');
    } catch (error) {
      this.storageError.set(
        `The championships could not be saved. ${this.errorDescription(error)}`,
      );
      this.flipMessage.set('The World Series is complete, but saving championships failed.');
    } finally {
      this.seasonSaving.set(false);
    }
  }

  private errorDescription(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
