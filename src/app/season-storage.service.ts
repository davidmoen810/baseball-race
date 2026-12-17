import { Injectable } from '@angular/core';

export interface TeamSeasonRecord {
  teamName: string;
  wins: number;
  losses: number;
  playoffWins?: number;
  playoffLosses?: number;
}

export type LeagueName = 'American' | 'National';
export type DivisionName = 'American' | 'National' | `${LeagueName} ${'East' | 'Central' | 'West'}`;

export interface DivisionChampionRecord {
  division: DivisionName;
  teamName: string;
}

export interface LeagueChampionRecord {
  league: LeagueName;
  teamName: string;
}

export interface SeasonRecord {
  id?: number;
  seasonNumber: number;
  completedAt: string;
  teamRecords: TeamSeasonRecord[];
  divisionChampions: DivisionChampionRecord[];
  leagueChampions?: LeagueChampionRecord[];
  leagueChampion: string | null;
}

const DATABASE_NAME = 'coin-flip-league';
const DATABASE_VERSION = 1;
const SEASONS_STORE = 'seasons';

@Injectable({ providedIn: 'root' })
export class SeasonStorageService {
  private databasePromise: Promise<IDBDatabase> | null = null;

  async getAllSeasons(): Promise<SeasonRecord[]> {
    const database = await this.openDatabase();

    return new Promise((resolve, reject) => {
      const transaction = database.transaction(SEASONS_STORE, 'readonly');
      const request = transaction.objectStore(SEASONS_STORE).getAll() as IDBRequest<SeasonRecord[]>;
      let seasons: SeasonRecord[] = [];

      request.onsuccess = () => {
        seasons = request.result.map((season) => ({
          ...season,
          divisionChampions: season.divisionChampions ?? [],
          leagueChampions: season.leagueChampions ?? [],
          leagueChampion: season.leagueChampion ?? null,
        }));
      };
      transaction.oncomplete = () => {
        resolve(seasons.sort((first, second) => first.seasonNumber - second.seasonNumber));
      };
      transaction.onerror = () => {
        reject(transaction.error ?? new Error('Could not read the season archive.'));
      };
      transaction.onabort = () => {
        reject(transaction.error ?? new Error('Reading the season archive was interrupted.'));
      };
    });
  }

  async saveSeason(season: SeasonRecord): Promise<SeasonRecord> {
    const database = await this.openDatabase();
    const normalizedSeason = { ...season, leagueChampions: season.leagueChampions ?? [] };

    return new Promise((resolve, reject) => {
      const transaction = database.transaction(SEASONS_STORE, 'readwrite');
      const request = transaction.objectStore(SEASONS_STORE).add(normalizedSeason);
      let savedSeason: SeasonRecord | null = null;

      request.onsuccess = () => {
        savedSeason = { ...normalizedSeason, id: Number(request.result) };
      };
      transaction.oncomplete = () => {
        if (savedSeason) {
          resolve(savedSeason);
        } else {
          reject(new Error('The season record was not written to the archive.'));
        }
      };
      transaction.onerror = () => {
        reject(transaction.error ?? new Error('Could not save the season record.'));
      };
      transaction.onabort = () => {
        reject(transaction.error ?? new Error('Saving the season record was interrupted.'));
      };
    });
  }

  async updateSeason(season: SeasonRecord): Promise<SeasonRecord> {
    if (season.id === undefined) {
      throw new Error('Cannot update a season that has not been saved yet.');
    }

    const database = await this.openDatabase();

    return new Promise((resolve, reject) => {
      const transaction = database.transaction(SEASONS_STORE, 'readwrite');
      transaction.objectStore(SEASONS_STORE).put(season);
      transaction.oncomplete = () => resolve(season);
      transaction.onerror = () => {
        reject(transaction.error ?? new Error('Could not update the season record.'));
      };
      transaction.onabort = () => {
        reject(transaction.error ?? new Error('Updating the season record was interrupted.'));
      };
    });
  }

  private openDatabase(): Promise<IDBDatabase> {
    if (typeof indexedDB === 'undefined') {
      return Promise.reject(new Error('IndexedDB is not available in this browser.'));
    }

    if (!this.databasePromise) {
      let wasBlocked = false;
      const requestPromise = new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains(SEASONS_STORE)) {
            request.result.createObjectStore(SEASONS_STORE, {
              keyPath: 'id',
              autoIncrement: true,
            });
          }
        };
        request.onsuccess = () => {
          if (wasBlocked) {
            request.result.close();
            return;
          }

          request.result.onversionchange = () => {
            request.result.close();
            this.databasePromise = null;
          };
          resolve(request.result);
        };
        request.onerror = () => {
          reject(request.error ?? new Error('Could not open the season archive.'));
        };
        request.onblocked = () => {
          wasBlocked = true;
          reject(new Error('The season archive is blocked by another open tab.'));
        };
      });

      this.databasePromise = requestPromise.catch((error: unknown) => {
        this.databasePromise = null;
        throw error;
      });
    }

    return this.databasePromise;
  }
}
