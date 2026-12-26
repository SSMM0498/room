export * from './tuteur.js';

/** Vrai si le texte ressemble à une question ou à une demande, faux pour un mot-clé. */
export function simpleQuestion(texte) {
  const t = texte.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, '\'');
  return /\?$/.test(t) || /^(comment|pourquoi|quoi|quel|quelle|qu'|a quoi|c'est|est-ce|je |j'|aide|explique|ecris|how|why|what|i |help|explain)/.test(t) || t.split(/\s+/).length >= 5;
}
