import { IDBFactory } from 'fake-indexeddb';
import { SeasonStorageService } from './season-storage.service';
import type { SeasonRecord } from './season-storage.service';

describe('SeasonStorageService', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('persists and retrieves season records from IndexedDB', async () => {
    const storage = new SeasonStorageService();
    const season: SeasonRecord = {
      seasonNumber: 1,
      completedAt: '2026-01-01T00:00:00.000Z',
      teamRecords: [
        { teamName: 'Twins', wins: 5, losses: 4 },
        { teamName: 'Royals', wins: 4, losses: 5 },
      ],
      divisionChampions: [],
      leagueChampion: null,
    };

    const savedSeason = await storage.saveSeason(season);
    const seasons = await storage.getAllSeasons();

    expect(savedSeason.id).toBe(1);
    expect(seasons).toEqual([savedSeason]);
  });

  it('returns seasons in season-number order', async () => {
    const storage = new SeasonStorageService();
    const season = (seasonNumber: number): SeasonRecord => ({
      seasonNumber,
      completedAt: `202${seasonNumber}-01-01T00:00:00.000Z`,
      teamRecords: [],
      divisionChampions: [],
      leagueChampion: null,
    });

    await storage.saveSeason(season(2));
    await storage.saveSeason(season(1));

    expect((await storage.getAllSeasons()).map((entry) => entry.seasonNumber)).toEqual([1, 2]);
  });

  it('normalizes archived seasons that predate league pennant records', async () => {
    const storage = new SeasonStorageService();
    const savedSeason = await storage.saveSeason({
      seasonNumber: 1,
      completedAt: '2026-01-01T00:00:00.000Z',
      teamRecords: [],
      divisionChampions: [],
      leagueChampion: null,
    });

    await storage.updateSeason({ ...savedSeason, leagueChampions: undefined });

    expect((await storage.getAllSeasons())[0].leagueChampions).toEqual([]);
  });

  it('updates division and league championships on the saved season', async () => {
    const storage = new SeasonStorageService();
    const savedSeason = await storage.saveSeason({
      seasonNumber: 1,
      completedAt: '2026-01-01T00:00:00.000Z',
      teamRecords: [],
      divisionChampions: [],
      leagueChampion: null,
    });
    const updatedSeason = {
      ...savedSeason,
      divisionChampions: [{ division: 'American' as const, teamName: 'Twins' }],
      leagueChampion: 'Twins',
    };

    await storage.updateSeason(updatedSeason);

    expect(await storage.getAllSeasons()).toEqual([updatedSeason]);
  });
});
