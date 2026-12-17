import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { SeasonStorageService } from './season-storage.service';
import type { SeasonRecord } from './season-storage.service';

class MemorySeasonStorage {
  seasons: SeasonRecord[] = [];

  async getAllSeasons(): Promise<SeasonRecord[]> {
    return this.seasons;
  }

  async saveSeason(season: SeasonRecord): Promise<SeasonRecord> {
    const savedSeason = { ...season, id: this.seasons.length + 1 };
    this.seasons = [...this.seasons, savedSeason];
    return savedSeason;
  }

  async updateSeason(season: SeasonRecord): Promise<SeasonRecord> {
    this.seasons = this.seasons.map((existing) =>
      existing.seasonNumber === season.seasonNumber ? season : existing,
    );
    return season;
  }
}

describe('App', () => {
  let storage: MemorySeasonStorage;

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  beforeEach(async () => {
    storage = new MemorySeasonStorage();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [{ provide: SeasonStorageService, useValue: storage }],
    }).compileComponents();
  });

  async function createApp() {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
    return fixture;
  }

  it('creates a 45-game round robin with each team playing nine times', async () => {
    const app = (await createApp()).componentInstance;
    const games = app.games();
    const pairings = new Set(
      games.map((game) => [game.away.name, game.home.name].sort().join(':')),
    );

    expect(games).toHaveLength(45);
    expect(pairings.size).toBe(45);
    for (const team of app.teams) {
      expect(
        games.filter((game) => game.away.name === team.name || game.home.name === team.name),
      ).toHaveLength(9);
    }
    expect(app.storageReady()).toBe(true);
  });

  it('runs the season every 50ms, saves each team record, and starts the next season', async () => {
    const app = (await createApp()).componentInstance;
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.1);

    app.startSeason();
    app.startSeason();

    expect(app.seasonRunning()).toBe(true);
    await vi.advanceTimersByTimeAsync(49);
    expect(app.games()[0].awayProgress).toBe(0);

    await vi.advanceTimersByTimeAsync(50);
    expect(app.games()[0].awayProgress).toBe(1);
    await vi.advanceTimersByTimeAsync(6 * 50);
    expect(app.games()[0].winner?.name).toBe(app.games()[0].away.name);
    expect(app.playedGames()).toBe(1);

    await vi.advanceTimersByTimeAsync(44 * 7 * 50);

    expect(app.playedGames()).toBe(45);
    expect(app.seasonComplete()).toBe(true);
    expect(app.seasonRunning()).toBe(false);
    expect(app.seasonSaved()).toBe(true);
    expect(Math.random).toHaveBeenCalledTimes(45 * 7);
    expect(storage.seasons).toHaveLength(1);
    expect(storage.seasons[0].seasonNumber).toBe(1);
    expect(storage.seasons[0].teamRecords).toHaveLength(10);
    expect(
      storage.seasons[0].teamRecords.every((record) => record.wins + record.losses === 9),
    ).toBe(true);
    expect(app.playoffStage()).toBe('not-started');
  });

  it('gives the Twins the 51% flip advantage when they are the away team', async () => {
    const fixture = await createApp();
    const app = fixture.componentInstance;
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.505);

    expect(app.games()[0].away.name).toBe('Twins');
    app.startSeason();
    await vi.advanceTimersByTimeAsync(50);

    expect(app.games()[0].awayProgress).toBe(1);
    expect(app.games()[0].homeProgress).toBe(0);
    fixture.destroy();
  });

  it('keeps the Twins advantage when they are home and gives the opponent the 49% edge at 0.51', async () => {
    const fixture = await createApp();
    const app = fixture.componentInstance;
    app.games.update((games) =>
      games.map((game) => (game.id === 1 ? { ...game, away: game.home, home: game.away } : game)),
    );
    vi.useFakeTimers();
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.505);

    expect(app.games()[0].home.name).toBe('Twins');
    app.startSeason();
    await vi.advanceTimersByTimeAsync(50);
    expect(app.games()[0].homeProgress).toBe(1);

    random.mockReturnValue(0.51);
    await vi.advanceTimersByTimeAsync(50);
    expect(app.games()[0].awayProgress).toBe(1);
    fixture.destroy();
  });

  it('keeps non-Twins matchups at 50/50', async () => {
    const fixture = await createApp();
    const app = fixture.componentInstance;
    app.games.update((games) =>
      games.map((game) => (game.id === 1 ? { ...game, winner: game.away, awayProgress: 7 } : game)),
    );
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    app.startSeason();
    await vi.advanceTimersByTimeAsync(50);

    const secondGame = app.games()[1];
    expect(secondGame.away.name).not.toBe('Twins');
    expect(secondGame.home.name).not.toBe('Twins');
    expect(secondGame.homeProgress).toBe(1);
    expect(secondGame.awayProgress).toBe(0);
    fixture.destroy();
  });

  it('aggregates a selected team’s all-time record from saved seasons', async () => {
    storage.seasons = [
      {
        id: 1,
        seasonNumber: 1,
        completedAt: '2026-01-01T00:00:00.000Z',
        teamRecords: [{ teamName: 'Twins', wins: 8, losses: 1, playoffWins: 1, playoffLosses: 2 }],
        divisionChampions: [{ division: 'American', teamName: 'Twins' }],
        leagueChampion: null,
      },
      {
        id: 2,
        seasonNumber: 2,
        completedAt: '2027-01-01T00:00:00.000Z',
        teamRecords: [{ teamName: 'Twins', wins: 6, losses: 3, playoffWins: 2, playoffLosses: 1 }],
        divisionChampions: [{ division: 'American', teamName: 'Twins' }],
        leagueChampion: 'Twins',
      },
    ];
    const app = (await createApp()).componentInstance;
    const twins = app.teams.find((team) => team.name === 'Twins');

    if (!twins) {
      throw new Error('Twins should be present in the league.');
    }

    expect(app.historyFor(twins)).toHaveLength(2);
    expect(app.historyFor(twins).map((record) => record.seasonNumber)).toEqual([2, 1]);
    expect(app.overallRecordFor(twins)).toEqual({ wins: 17, losses: 7 });
    expect(app.divisionChampionshipsFor(twins)).toBe(2);
    expect(app.leagueChampionshipsFor(twins)).toBe(1);
    expect(app.seasonNumber()).toBe(3);
  });

  it('starts playoffs only when requested, runs a best-of-three, and saves champions', async () => {
    const app = (await createApp()).componentInstance;
    app.games.update((games) =>
      games.map((game) => {
        const winner =
          game.away.name === 'Twins' || game.home.name === 'Twins'
            ? game.away.name === 'Twins'
              ? game.away
              : game.home
            : game.away.name === 'Dodgers' || game.home.name === 'Dodgers'
              ? game.away.name === 'Dodgers'
                ? game.away
                : game.home
              : game.away;
        return {
          ...game,
          winner,
          awayProgress: winner.name === game.away.name ? 7 : 0,
          homeProgress: winner.name === game.home.name ? 7 : 0,
        };
      }),
    );
    const savedSeason = await storage.saveSeason({
      seasonNumber: 1,
      completedAt: '2026-01-01T00:00:00.000Z',
      teamRecords: app.teams.map((team) => ({ teamName: team.name, ...app.recordFor(team) })),
      divisionChampions: [],
      leagueChampion: null,
    });
    app.seasonRecords.set([savedSeason]);
    app.seasonSaved.set(true);

    expect(app.playoffStage()).toBe('not-started');
    expect(app.seasonRunning()).toBe(false);

    vi.useFakeTimers();
    let flips = 0;
    vi.spyOn(Math, 'random').mockImplementation(() => {
      const currentGameResult = Math.floor(flips / 7);
      flips += 1;
      return currentGameResult === 1 ? 0.9 : 0.1;
    });
    app.startPlayoffs();

    expect(app.playoffStage()).toBe('world-series');
    await Promise.resolve();
    expect(app.divisionTitlesSaved()).toBe(true);
    expect(app.seasonRunning()).toBe(true);
    await vi.advanceTimersByTimeAsync(299);
    expect(app.playoffGame()?.awayProgress).toBe(0);
    await vi.advanceTimersByTimeAsync(300);
    expect(app.playoffGame()?.awayProgress).toBe(1);
    await vi.advanceTimersByTimeAsync(6 * 300);
    expect(app.worldSeriesWins()['Twins']).toBe(1);
    await vi.advanceTimersByTimeAsync(7 * 300);
    expect(app.worldSeriesWins()['Dodgers']).toBe(1);
    expect(app.worldSeriesGameNumber()).toBe(3);
    expect(app.playoffStage()).toBe('world-series');
    await vi.advanceTimersByTimeAsync(7 * 300);

    expect(app.playoffStage()).toBe('complete');
    expect(app.leagueChampion()?.name).toBe('Twins');
    expect(app.playoffSaved()).toBe(true);
    expect(storage.seasons[0].divisionChampions).toEqual([
      { division: 'American', teamName: 'Twins' },
      { division: 'National', teamName: 'Dodgers' },
    ]);
    expect(storage.seasons[0].leagueChampion).toBe('Twins');
    expect(
      storage.seasons[0].teamRecords.find((record) => record.teamName === 'Twins'),
    ).toMatchObject({ playoffWins: 2, playoffLosses: 1 });
    expect(
      storage.seasons[0].teamRecords.find((record) => record.teamName === 'Dodgers'),
    ).toMatchObject({ playoffWins: 1, playoffLosses: 2 });
    expect(app.divisionChampionshipsFor(app.teams[0])).toBe(1);
    expect(app.leagueChampionshipsFor(app.teams[0])).toBe(1);
    app.resetSeason();
    expect(app.seasonNumber()).toBe(2);
  });

  it('schedules a one-game tiebreaker when division leaders are tied', async () => {
    const app = (await createApp()).componentInstance;
    app.games.update((games) =>
      games.map((game) => {
        const opponents = [game.away.name, game.home.name];
        let winner = game.away;
        if (opponents.includes('Twins')) {
          winner = opponents.includes('Guardians')
            ? game.away.name === 'Guardians'
              ? game.away
              : game.home
            : game.away.name === 'Twins'
              ? game.away
              : game.home;
        } else if (opponents.includes('Royals')) {
          winner = game.away.name === 'Royals' ? game.away : game.home;
        }

        return {
          ...game,
          winner,
          awayProgress: winner.name === game.away.name ? 7 : 0,
          homeProgress: winner.name === game.home.name ? 7 : 0,
        };
      }),
    );
    const savedSeason = await storage.saveSeason({
      seasonNumber: 1,
      completedAt: '2026-01-01T00:00:00.000Z',
      teamRecords: app.teams.map((team) => ({ teamName: team.name, ...app.recordFor(team) })),
      divisionChampions: [],
      leagueChampion: null,
    });
    app.seasonRecords.set([savedSeason]);
    app.seasonSaved.set(true);
    expect(app.recordFor(app.teams[0])).toEqual({ wins: 8, losses: 1 });
    expect(app.recordFor(app.teams[1])).toEqual({ wins: 8, losses: 1 });

    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    app.startPlayoffs();

    expect(app.playoffStage()).toBe('tiebreaker');
    expect(app.seasonRunning()).toBe(true);
    expect(app.playoffGame()?.away.name).toBe('Twins');
    expect(app.playoffGame()?.home.name).toBe('Royals');
    await vi.advanceTimersByTimeAsync(7 * 300);

    expect(app.divisionChampionFor('American')?.name).toBe('Twins');
    expect(app.playoffRecords()['Twins']).toEqual({ wins: 1, losses: 0 });
    expect(app.playoffRecords()['Royals']).toEqual({ wins: 0, losses: 1 });
    expect(app.playoffStage()).toBe('world-series');
    expect(app.divisionTitlesSaved()).toBe(true);
    expect(app.seasonRunning()).toBe(true);
  });

  it('opens the season-history dialog from a team name', async () => {
    const fixture = await createApp();
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    const showModal = vi.fn(() => dialog.setAttribute('open', ''));
    Object.defineProperty(dialog, 'showModal', { configurable: true, value: showModal });

    const teamButton = fixture.nativeElement.querySelector(
      '.team-name-button',
    ) as HTMLButtonElement;
    teamButton.click();
    fixture.detectChanges();

    expect(showModal).toHaveBeenCalledOnce();
    expect(dialog.textContent).toContain('Twins');
    expect(dialog.textContent).toContain('ALL-TIME RECORD');
    expect(dialog.textContent).toContain('No completed seasons for this team yet.');
  });
});
