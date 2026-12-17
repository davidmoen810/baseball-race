import { Component, computed, ElementRef, OnDestroy, signal, ViewChild } from '@angular/core';
import { interval, Subscription } from 'rxjs';
import { SeasonStorageService } from './season-storage.service';
import type {
  DivisionChampionRecord,
  DivisionName,
  SeasonRecord,
  TeamSeasonRecord,
} from './season-storage.service';

type Division = DivisionName;
type Lane = 'away' | 'home';
type PlayoffStage = 'not-started' | 'tiebreaker' | 'world-series' | 'complete';

interface Team {
  name: string;
  abbreviation: string;
  division: Division;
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
  division: Division;
  candidates: Team[];
  pairings: Array<[Team, Team]>;
  pairingIndex: number;
  wins: Record<string, number>;
}

const TEAMS: Team[] = [
  { name: 'Twins', abbreviation: 'MIN', division: 'American', color: '#b8343b' },
  { name: 'Royals', abbreviation: 'KC', division: 'American', color: '#315b9d' },
  { name: 'Tigers', abbreviation: 'DET', division: 'American', color: '#c76a31' },
  { name: 'Guardians', abbreviation: 'CLE', division: 'American', color: '#913d52' },
  { name: 'White Sox', abbreviation: 'CWS', division: 'American', color: '#3e4a56' },
  { name: 'Cubs', abbreviation: 'CHC', division: 'National', color: '#315c9b' },
  { name: 'Brewers', abbreviation: 'MIL', division: 'National', color: '#bd8a2c' },
  { name: 'Cardinals', abbreviation: 'STL', division: 'National', color: '#b63e49' },
  { name: 'Giants', abbreviation: 'SF', division: 'National', color: '#c46b32' },
  { name: 'Dodgers', abbreviation: 'LAD', division: 'National', color: '#3971b9' },
];

const STEPS = [1, 2, 3, 4, 5, 6, 7];
const GAMES_PER_ROUND = TEAMS.length / 2;
const TWINS_FLIP_CHANCE = 0.51;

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
  readonly divisions: Division[] = ['American', 'National'];
  readonly games = signal<Game[]>(createSchedule());
  readonly selectedGameId = signal(1);
  readonly seasonRunning = signal(false);
  readonly playoffStage = signal<PlayoffStage>('not-started');
  readonly playoffGame = signal<Game | null>(null);
  readonly divisionChampions = signal<DivisionWinner[]>([]);
  readonly leagueChampion = signal<Team | null>(null);
  readonly worldSeriesWins = signal<Record<string, number>>({});
  readonly worldSeriesGameNumber = signal(0);
  readonly activeTiebreaker = signal<TiebreakerState | null>(null);
  readonly pendingTiebreakers = signal<TiebreakerState[]>([]);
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
    if (stage === 'tiebreaker' || stage === 'world-series') {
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
    this.worldSeriesWins.set({});
    this.worldSeriesGameNumber.set(0);

    const champions: DivisionWinner[] = [];
    const tieBreakers: TiebreakerState[] = [];
    for (const division of this.divisions) {
      const leaders = this.divisionLeaders(division);
      if (leaders.length === 1) {
        champions.push({ division, team: leaders[0] });
      } else {
        tieBreakers.push(this.createTiebreakerState(division, leaders));
      }
    }

    this.divisionChampions.set(champions);
    this.pendingTiebreakers.set(tieBreakers.slice(1));
    this.playoffRecords.set({});
    if (tieBreakers.length > 0) {
      const firstTiebreaker = tieBreakers[0];
      this.activeTiebreaker.set(firstTiebreaker);
      this.playoffStage.set('tiebreaker');
      this.setTiebreakerGame(firstTiebreaker);
      this.startPlayoffClock();
      this.flipMessage.set(
        `${firstTiebreaker.division} division tie-breaker. First to step 7 advances.`,
      );
      return;
    }

    this.beginWorldSeries();
  }

  retrySavePlayoffs(): void {
    if (this.playoffStage() !== 'complete' || this.seasonSaving() || this.playoffSaved()) {
      return;
    }

    void this.persistPlayoffChampionships();
  }

  retrySaveDivisionChampions(): void {
    if (
      this.playoffStage() !== 'world-series' ||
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
    return this.worldSeriesWins()[team.name] ?? 0;
  }

  worldSeriesScore(): string {
    const american = this.divisionChampionFor('American');
    const national = this.divisionChampionFor('National');
    if (!american || !national) {
      return '0–0';
    }

    return `${this.seriesWinsFor(american)}–${this.seriesWinsFor(national)}`;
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
    this.leagueChampion.set(null);
    this.worldSeriesWins.set({});
    this.worldSeriesGameNumber.set(0);
    this.playoffRecords.set({});
    this.activeTiebreaker.set(null);
    this.pendingTiebreakers.set([]);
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
    if (this.playoffStage() === 'tiebreaker' || this.playoffStage() === 'world-series') {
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

    if (this.playoffStage() === 'tiebreaker') {
      this.recordPlayoffResult(updatedGame, updatedGame.winner);
      this.finishTiebreakerGame(updatedGame.winner);
      return;
    }
    if (this.playoffStage() === 'world-series') {
      this.recordPlayoffResult(updatedGame, updatedGame.winner);
      this.finishWorldSeriesGame(updatedGame.winner);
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
    return standings.filter((team) => this.recordFor(team).wins === mostWins);
  }

  private createTiebreakerState(division: Division, candidates: Team[]): TiebreakerState {
    const pairings: Array<[Team, Team]> = [];
    for (let first = 0; first < candidates.length; first += 1) {
      for (let second = first + 1; second < candidates.length; second += 1) {
        pairings.push([candidates[first], candidates[second]]);
      }
    }

    return {
      division,
      candidates,
      pairings,
      pairingIndex: 0,
      wins: Object.fromEntries(candidates.map((team) => [team.name, 0])),
    };
  }

  private setTiebreakerGame(state: TiebreakerState): void {
    const pairing = state.pairings[state.pairingIndex];
    if (!pairing) {
      this.storageError.set('The division tiebreaker schedule is empty.');
      this.stopGameClock();
      return;
    }

    this.playoffGame.set(this.createPlayoffGame(state.pairingIndex + 1, pairing[0], pairing[1]));
  }

  private finishTiebreakerGame(winner: Team): void {
    const state = this.activeTiebreaker();
    if (!state) {
      this.storageError.set('The division tiebreaker has no active matchup.');
      this.stopGameClock();
      return;
    }

    const wins = { ...state.wins, [winner.name]: (state.wins[winner.name] ?? 0) + 1 };
    const nextPairingIndex = state.pairingIndex + 1;
    if (nextPairingIndex < state.pairings.length) {
      const nextState = { ...state, wins, pairingIndex: nextPairingIndex };
      this.activeTiebreaker.set(nextState);
      this.setTiebreakerGame(nextState);
      this.flipMessage.set(
        `${winner.name} wins the tiebreaker game. Another ${state.division} matchup is next.`,
      );
      return;
    }

    const mostWins = Math.max(...state.candidates.map((team) => wins[team.name] ?? 0));
    const remainingTiedTeams = state.candidates.filter(
      (team) => (wins[team.name] ?? 0) === mostWins,
    );
    if (remainingTiedTeams.length > 1) {
      const nextState = this.createTiebreakerState(state.division, remainingTiedTeams);
      this.activeTiebreaker.set(nextState);
      this.setTiebreakerGame(nextState);
      this.flipMessage.set(`${state.division} is still tied. A deciding tiebreaker round is next.`);
      return;
    }

    const divisionChampion = remainingTiedTeams[0];
    this.divisionChampions.update((champions) => [
      ...champions.filter((champion) => champion.division !== state.division),
      { division: state.division, team: divisionChampion },
    ]);

    const [nextDivision, ...remainingDivisions] = this.pendingTiebreakers();
    this.pendingTiebreakers.set(remainingDivisions);
    if (nextDivision) {
      this.activeTiebreaker.set(nextDivision);
      this.setTiebreakerGame(nextDivision);
      this.flipMessage.set(
        `${divisionChampion.name} wins the ${state.division} division. ${nextDivision.division} tiebreaker is next.`,
      );
      return;
    }

    this.activeTiebreaker.set(null);
    this.flipMessage.set(`${divisionChampion.name} wins the ${state.division} division.`);
    this.beginWorldSeries();
  }

  private beginWorldSeries(): void {
    const american = this.divisionChampionFor('American');
    const national = this.divisionChampionFor('National');
    if (!american || !national) {
      this.storageError.set('Both division champions must be decided before the World Series.');
      this.stopGameClock();
      return;
    }

    this.stopGameClock();
    this.playoffStage.set('world-series');
    this.worldSeriesGameNumber.set(1);
    this.worldSeriesWins.set({ [american.name]: 0, [national.name]: 0 });
    this.playoffGame.set(this.createPlayoffGame(1, american, national));
    this.flipMessage.set('Saving division champions before the World Series begins.');
    void this.persistDivisionChampions();
  }

  private finishWorldSeriesGame(winner: Team): void {
    const wins = {
      ...this.worldSeriesWins(),
      [winner.name]: (this.worldSeriesWins()[winner.name] ?? 0) + 1,
    };
    this.worldSeriesWins.set(wins);

    if (wins[winner.name] >= 2) {
      this.leagueChampion.set(winner);
      this.playoffStage.set('complete');
      this.playoffGame.set(null);
      this.flipMessage.set(`${winner.name} wins the World Series and the league championship.`);
      this.stopGameClock();
      void this.persistPlayoffChampionships();
      return;
    }

    const gameNumber = this.worldSeriesGameNumber() + 1;
    const american = this.divisionChampionFor('American');
    const national = this.divisionChampionFor('National');
    if (!american || !national) {
      this.storageError.set('Both division champions must be decided before the World Series.');
      this.stopGameClock();
      return;
    }

    this.worldSeriesGameNumber.set(gameNumber);
    this.playoffGame.set(this.createPlayoffGame(gameNumber, american, national));
    this.flipMessage.set(
      `${winner.name} wins World Series Game ${gameNumber - 1}. The series score is ${wins[american.name]}–${wins[national.name]}.`,
    );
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
      this.flipMessage.set('Division champions saved. The World Series is underway.');
      this.startPlayoffClock();
    } catch (error) {
      this.storageError.set(
        `Division champions could not be saved. ${this.errorDescription(error)}`,
      );
      this.flipMessage.set('Saving division champions failed. Retry to start the World Series.');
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
