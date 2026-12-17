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

  function setRankedResults(app: App): void {
    const strength = new Map(app.teams.map((team, index) => [team.name, index]));
    app.games.update((games) =>
      games.map((game) => {
        const winner =
          (strength.get(game.away.name) ?? 0) < (strength.get(game.home.name) ?? 0)
            ? game.away
            : game.home;
        return {
          ...game,
          winner,
          awayProgress: winner.name === game.away.name ? 7 : 0,
          homeProgress: winner.name === game.home.name ? 7 : 0,
        };
      }),
    );
  }

  async function saveSeason(app: App): Promise<void> {
    const savedSeason = await storage.saveSeason({
      seasonNumber: app.seasonNumber(),
      completedAt: '2026-01-01T00:00:00.000Z',
      teamRecords: app.teams.map((team) => ({ teamName: team.name, ...app.recordFor(team) })),
      divisionChampions: [],
      leagueChampion: null,
    });
    app.seasonRecords.set([savedSeason]);
    app.seasonSaved.set(true);
  }

  it('creates a 435-game round robin with every MLB team playing each other once', async () => {
    const fixture = await createApp();
    const app = fixture.componentInstance;
    const games = app.games();
    const pairings = new Set(
      games.map((game) => [game.away.name, game.home.name].sort().join(':')),
    );

    expect(app.teams).toHaveLength(30);
    expect(app.divisions).toEqual([
      'American East',
      'American Central',
      'American West',
      'National East',
      'National Central',
      'National West',
    ]);
    expect(games).toHaveLength(435);
    expect(pairings.size).toBe(435);
    for (const team of app.teams) {
      expect(
        games.filter((game) => game.away.name === team.name || game.home.name === team.name),
      ).toHaveLength(29);
    }
    expect(app.storageReady()).toBe(true);
    fixture.destroy();
  });

  it('runs all 435 regular-season games at 50ms per flip and saves all team records', async () => {
    const fixture = await createApp();
    const app = fixture.componentInstance;
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.1);

    app.startSeason();
    vi.advanceTimersByTime(435 * 7 * 50);
    await Promise.resolve();
    await Promise.resolve();

    expect(app.playedGames()).toBe(435);
    expect(app.seasonComplete()).toBe(true);
    expect(app.seasonSaved()).toBe(true);
    expect(Math.random).toHaveBeenCalledTimes(435 * 7);
    expect(storage.seasons[0].teamRecords).toHaveLength(30);
    expect(
      storage.seasons[0].teamRecords.every((record) => record.wins + record.losses === 29),
    ).toBe(true);
    fixture.destroy();
  }, 20000);

  it('keeps the Twins 51% flip advantage regardless of lane', async () => {
    const fixture = await createApp();
    const app = fixture.componentInstance;
    const twinsGame = app
      .games()
      .find((game) => game.away.name === 'Twins' || game.home.name === 'Twins');
    if (!twinsGame) {
      throw new Error('The schedule should include the Twins.');
    }

    const firstGame = app.games()[0];
    app.games.update((games) =>
      games.map((game) =>
        game.id === firstGame.id
          ? { ...twinsGame, id: firstGame.id }
          : game.id === twinsGame.id
            ? { ...firstGame, id: twinsGame.id }
            : game,
      ),
    );
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.505);
    app.startSeason();
    await vi.advanceTimersByTimeAsync(50);

    const updatedGame = app.games()[0];
    expect(updatedGame.awayProgress + updatedGame.homeProgress).toBe(1);
    expect(
      updatedGame.away.name === 'Twins' ? updatedGame.awayProgress : updatedGame.homeProgress,
    ).toBe(1);
    fixture.destroy();
  });

  it('keeps non-Twins matchups at 50/50', async () => {
    const fixture = await createApp();
    const app = fixture.componentInstance;
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    app.startSeason();
    await vi.advanceTimersByTimeAsync(50);

    expect(app.games()[0].awayProgress).toBe(0);
    expect(app.games()[0].homeProgress).toBe(1);
    fixture.destroy();
  });

  it('adds saved postseason results to a team’s all-time record', async () => {
    storage.seasons = [
      {
        id: 1,
        seasonNumber: 1,
        completedAt: '2026-01-01T00:00:00.000Z',
        teamRecords: [{ teamName: 'Twins', wins: 20, losses: 9, playoffWins: 1, playoffLosses: 2 }],
        divisionChampions: [{ division: 'American', teamName: 'Twins' }],
        leagueChampion: null,
      },
      {
        id: 2,
        seasonNumber: 2,
        completedAt: '2027-01-01T00:00:00.000Z',
        teamRecords: [
          { teamName: 'Twins', wins: 18, losses: 11, playoffWins: 2, playoffLosses: 1 },
        ],
        divisionChampions: [{ division: 'American', teamName: 'Twins' }],
        leagueChampions: [{ league: 'American', teamName: 'Twins' }],
        leagueChampion: 'Twins',
      },
    ];
    const fixture = await createApp();
    const app = fixture.componentInstance;
    const twins = app.teams.find((team) => team.name === 'Twins');

    if (!twins) {
      throw new Error('Twins should be present in the league.');
    }

    expect(app.overallRecordFor(twins)).toEqual({ wins: 41, losses: 23 });
    expect(app.divisionChampionshipsFor(twins)).toBe(2);
    expect(app.leagueChampionshipsFor(twins)).toBe(1);
    expect(app.worldSeriesChampionshipsFor(twins)).toBe(1);
    fixture.destroy();
  });

  it('uses a one-game tiebreaker for tied division leaders', async () => {
    const fixture = await createApp();
    const app = fixture.componentInstance;
    app.games.update((games) =>
      games.map((game) => {
        const matchup = [game.away.name, game.home.name];
        let winner = game.away;
        if (matchup.includes('Orioles') && matchup.includes('Red Sox')) {
          winner = game.away.name === 'Orioles' ? game.away : game.home;
        } else if (matchup.includes('Orioles')) {
          const opponent = game.away.name === 'Orioles' ? game.home : game.away;
          winner =
            opponent.name === 'Yankees'
              ? opponent
              : game.away.name === 'Orioles'
                ? game.away
                : game.home;
        } else if (matchup.includes('Red Sox')) {
          winner = game.away.name === 'Red Sox' ? game.away : game.home;
        }

        return {
          ...game,
          winner,
          awayProgress: winner.name === game.away.name ? 7 : 0,
          homeProgress: winner.name === game.home.name ? 7 : 0,
        };
      }),
    );
    await saveSeason(app);

    expect(app.recordFor(app.teams.find((team) => team.name === 'Orioles')!)).toEqual({
      wins: 28,
      losses: 1,
    });
    expect(app.recordFor(app.teams.find((team) => team.name === 'Red Sox')!)).toEqual({
      wins: 28,
      losses: 1,
    });

    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    app.startPlayoffs();

    expect(app.playoffStage()).toBe('tiebreaker');
    expect(app.activeTiebreaker()?.label).toBe('American East division title');
    await vi.advanceTimersByTimeAsync(7 * 300);
    expect(app.divisionChampionFor('American East')?.name).toBe('Orioles');
    fixture.destroy();
  });

  it('uses a one-game tiebreaker for a tied wild-card cutoff', async () => {
    const fixture = await createApp();
    const app = fixture.componentInstance;
    const strength = new Map(app.teams.map((team, index) => [team.name, index]));
    app.games.update((games) =>
      games.map((game) => {
        const matchup = [game.away.name, game.home.name];
        const winner =
          matchup.includes('Rays') && matchup.includes('White Sox')
            ? game.away.name === 'White Sox'
              ? game.away
              : game.home
            : (strength.get(game.away.name) ?? 0) < (strength.get(game.home.name) ?? 0)
              ? game.away
              : game.home;
        return {
          ...game,
          winner,
          awayProgress: winner.name === game.away.name ? 7 : 0,
          homeProgress: winner.name === game.home.name ? 7 : 0,
        };
      }),
    );
    await saveSeason(app);

    const rays = app.teams.find((team) => team.name === 'Rays');
    const blueJays = app.teams.find((team) => team.name === 'Blue Jays');
    if (!rays || !blueJays) {
      throw new Error('Both tied American League teams should exist.');
    }
    expect(app.recordFor(rays)).toEqual({ wins: 25, losses: 4 });
    expect(app.recordFor(blueJays)).toEqual({ wins: 25, losses: 4 });

    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    app.startPlayoffs();

    expect(app.activeTiebreaker()?.label).toBe('American League Wild Card cutoff');
    expect(app.playoffGame()?.away.name).toBe('Blue Jays');
    await vi.advanceTimersByTimeAsync(7 * 300);
    await Promise.resolve();

    expect(app.wildCardTeams().American).toContain(blueJays);
    expect(app.playoffStage()).toBe('wild-card');
    fixture.destroy();
  });

  it('runs the 12-team, seeded postseason through best-of-seven series and archives titles', async () => {
    const fixture = await createApp();
    const app = fixture.componentInstance;
    setRankedResults(app);
    await saveSeason(app);
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.1);

    app.startPlayoffs();
    await Promise.resolve();

    expect(app.playoffStage()).toBe('wild-card');
    expect(app.divisionChampions()).toHaveLength(6);
    expect(app.wildCardTeams().American).toHaveLength(3);
    expect(app.wildCardTeams().National).toHaveLength(3);
    expect(app.divisionTitlesSaved()).toBe(true);
    expect(app.activeSeries()?.round).toBe('wild-card');
    expect(app.seasonRunning()).toBe(true);

    await vi.advanceTimersByTimeAsync(539 * 300);
    await Promise.resolve();

    expect(app.playoffStage()).toBe('complete');
    expect(app.leagueChampions().American).toBeTruthy();
    expect(app.leagueChampions().National).toBeTruthy();
    expect(app.leagueChampion()).toBeTruthy();
    expect(app.playoffSaved()).toBe(true);
    expect(app.postseasonSeries()).toHaveLength(11);
    expect(storage.seasons[0].divisionChampions).toHaveLength(6);
    expect(storage.seasons[0].leagueChampions).toHaveLength(2);
    expect(storage.seasons[0].leagueChampion).toBe(app.leagueChampion()?.name);
    const teamRecords = storage.seasons[0].teamRecords;
    expect(teamRecords.every((record) => record.playoffWins !== undefined)).toBe(true);
    expect(teamRecords.reduce((sum, record) => sum + (record.playoffWins ?? 0), 0)).toBe(
      teamRecords.reduce((sum, record) => sum + (record.playoffLosses ?? 0), 0),
    );
    fixture.destroy();
  });

  it('opens the season-history dialog from a team name', async () => {
    const fixture = await createApp();
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    const showModal = vi.fn(() => dialog.setAttribute('open', ''));
    Object.defineProperty(dialog, 'showModal', { configurable: true, value: showModal });

    const teamButtons = fixture.nativeElement.querySelectorAll(
      '.team-name-button',
    ) as NodeListOf<HTMLButtonElement>;
    const teamButton = Array.from(teamButtons).find(
      (button) => button.textContent?.trim() === 'Twins',
    );
    if (!teamButton) {
      throw new Error('The Twins history button should be present.');
    }
    teamButton.click();
    fixture.detectChanges();

    expect(showModal).toHaveBeenCalledOnce();
    expect(dialog.textContent).toContain('Twins');
    expect(dialog.textContent).toContain('ALL-TIME RECORD');
    expect(dialog.textContent).toContain('No completed seasons for this team yet.');
    fixture.destroy();
  });
});
