import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { AsyncLexiconRepository } from './repo-types';
import type { LexiconRepository } from './repository';

export interface CurrentUserSummary {
  id: string;
  email: string | null;
}

export function isSupabaseMode(): boolean {
  return isSupabaseConfigured();
}

export async function getCurrentUserSummary(): Promise<CurrentUserSummary | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getClaims();
    if (error || !data) {
      return null;
    }
    const sub = data.claims.sub;
    if (typeof sub !== 'string' || sub.trim().length === 0) {
      return null;
    }
    const email = typeof data.claims.email === 'string' ? data.claims.email : null;
    return { id: sub, email };
  } catch {
    return null;
  }
}

function wrapSyncRepository(repo: LexiconRepository): AsyncLexiconRepository {
  return {
    async healthCheck() {
      return repo.healthCheck();
    },
    async getBootstrap(now) {
      return repo.getBootstrap(now);
    },
    async listDecks(now) {
      return repo.listDecks(now);
    },
    async getDeck(id) {
      return repo.getDeck(id);
    },
    async createDeck(input, now) {
      return repo.createDeck(input, now);
    },
    async updateDeck(id, patch, now) {
      return repo.updateDeck(id, patch, now);
    },
    async deleteDeck(id) {
      return repo.deleteDeck(id);
    },
    async listCards(filters) {
      return repo.listCards(filters);
    },
    async listCardsByDeck(deckId) {
      return repo.listCardsByDeck(deckId);
    },
    async getCard(id) {
      return repo.getCard(id);
    },
    async createCard(input, now) {
      return repo.createCard(input, now);
    },
    async createCardWithVariants(input, now) {
      return repo.createCardWithVariants(input, now);
    },
    async updateCard(id, patch, now) {
      return repo.updateCard(id, patch, now);
    },
    async deleteCard(id) {
      return repo.deleteCard(id);
    },
    async resetCardProgress(id, now) {
      return repo.resetCardProgress(id, now);
    },
    async bulkCardAction(action, now) {
      return repo.bulkCardAction(action, now);
    },
    async getStudyQueue(now, deckId, options) {
      return repo.getStudyQueue(now, deckId, options);
    },
    async submitReview(cardId, rating, now) {
      return repo.submitReview(cardId, rating, now);
    },
    async undoLastReview(options, now) {
      return repo.undoLastReview(options, now);
    },
    async getLatestUndo(deckId) {
      return repo.getLatestUndo(deckId);
    },
    async getStats(now) {
      return repo.getStats(now);
    },
    async getAllTags() {
      return repo.getAllTags();
    },
    async getSettings() {
      return repo.getSettings();
    },
    async updateSettings(patch) {
      return repo.updateSettings(patch);
    },
    async commitImport(params) {
      return repo.commitImport(params);
    },
    async exportFullState() {
      return repo.exportFullState();
    },
    async restoreFullState(state) {
      return repo.restoreFullState(state);
    },
    async resetToSeed(now) {
      return repo.resetToSeed(now);
    },
  };
}

export async function getActiveRepository(): Promise<AsyncLexiconRepository> {
  if (isSupabaseConfigured()) {
    const { createSupabaseRepository } = await import('./supabase-repository');
    return createSupabaseRepository();
  }
  const { getRepository } = await import('./repository');
  return wrapSyncRepository(getRepository());
}
