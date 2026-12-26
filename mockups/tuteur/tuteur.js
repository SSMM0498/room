/** Ce que les deux pages partagent : la conversation avec le tuteur. */

export function el(balise, attributs = {}, ...enfants) {
  const un = document.createElement(balise);
  for (const [nom, valeur] of Object.entries(attributs)) {
    if (nom.startsWith('on')) un.addEventListener(nom.slice(2), valeur);
    else if (valeur !== false && valeur != null) un.setAttribute(nom, valeur === true ? '' : valeur);
  }
  un.append(...enfants.filter(enfant => enfant != null));
  return un;
}

export const params = new URLSearchParams(location.search);
export const lesCas = await fetch('/api/cas').then(r => r.json());
export const cas = lesCas.find(un => un.id === Number(params.get('cas')));

const session = Math.random().toString(36).slice(2);
const coche = id => document.getElementById(id)?.checked ?? false;

/** Le texte du modèle est toujours posé comme du texte, jamais comme du HTML. */
function ecrire(zone, texte) {
  zone.replaceChildren(...texte.split(/(`[^`]+`)/).filter(Boolean).map(bout => (/^`[^`]+`$/.test(bout) ? el('code', {}, bout.slice(1, -1)) : bout)));
}

export const carteContenu = un => el(un.lien ? 'a' : 'div', { class: 'contenu', href: un.lien && `${un.lien}&suite=1` }, el('small', {}, un.type), el('b', {}, un.titre), el('small', {}, un.lien ? 'Ouvrir dans l’atelier' : un.info));

const REFUS = {
  compte: ['Il faut un compte pour interroger le tuteur. La recherche, elle, marche sans compte.', 'Se connecter'],
  quota: ['Tu as posé tes 5 questions du jour. Le tuteur revient demain ; les cours et la recherche restent ouverts.'],
  panne: ['Le tuteur ne répond pas pour le moment. Ta question n’est pas décomptée.'],
};

/** Garde les échanges, pour continuer dans l'atelier ce qui a commencé dans la barre de recherche. */
const garder = (qui, texte) => sessionStorage.setItem('fil', JSON.stringify([...lireFil(), { qui, texte }].slice(-6)));
export const lireFil = () => { try { return JSON.parse(sessionStorage.getItem('fil')) ?? []; } catch { return []; } };
export const oublierFil = () => sessionStorage.removeItem('fil');
export function rappeler(fil) {
  for (const { qui, texte } of lireFil()) {
    const zone = el('div', { class: qui });
    ecrire(zone, texte);
    fil.append(zone);
  }
}

/**
 * Pose une question et écrit la réponse dans `fil`. `agir` reçoit ce qui touche à
 * l'atelier : montrer un endroit, appliquer une correction.
 */
export async function demander({ fil, question, niveau = 1, compteur, agir = {} }) {
  if (niveau === 1) { fil.append(el('div', { class: 'moi' }, question)); garder('moi', question); }
  const zone = el('div', { class: 'lui' });
  const suite = el('div', { class: 'fil' });
  const attente = el('p', { class: 'muet attente' }, 'Le tuteur regarde…');
  fil.setAttribute('aria-busy', 'true');
  fil.append(attente);
  const refuser = (code) => {
    const [texte, bouton] = REFUS[code] ?? ['La réponse a été coupée.'];
    attente.remove();
    if (code === 'quota' && compteur) compteur.textContent = '0 sur 5 aujourd’hui';
    fil.append(el('div', { class: 'avis fil' }, el('p', {}, texte), el('div', { class: 'rang', hidden: code === 'quota' },
      bouton && el('button', { class: 'fort' }, bouton),
      code !== 'compte' && code !== 'quota' ? el('button', { onclick: () => demander({ fil, question, niveau, compteur, agir }) }, 'Réessayer') : null)));
  };

  let texte = '';
  let fin = null;
  try {
    const reponse = await fetch('/api/tutor', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cas: cas?.id, question, niveau, session, visiteur: coche('visiteur'), panne: coche('panne') }),
    });
    if (!reponse.ok) { refuser((await reponse.json()).code); return false; }
    let reste = '';
    for await (const morceau of flux(reponse.body)) {
      const trames = (reste + morceau).split('\n\n');
      reste = trames.pop();
      for (const trame of trames) {
        const un = JSON.parse(trame.slice(6));
        if (!zone.isConnected) { attente.remove(); fil.append(zone, suite); }
        if (un.type === 'auteur') zone.before(el('span', { class: 'source' }, 'Indice de l’auteur du cours'));
        if (un.type === 'texte') { texte += un.delta; ecrire(zone, texte); }
        if (un.type === 'contenus') suite.append(el('div', { class: 'contenus' }, ...un.contenus.map(carteContenu)));
        if (un.type === 'montrer') { agir.montrer?.(un); suite.append(el('div', { class: 'rang' }, el('button', { onclick: () => agir.montrer?.(un) }, 'Montrer l’endroit'))); }
        if (un.type === 'correction') suite.append(correction(un, agir));
        if (un.type === 'fin') fin = un;
      }
    }
  } catch { /* coupure : dite plus bas */ } finally { fil.removeAttribute('aria-busy'); }
  if (!fin) { refuser('coupure'); return false; }

  garder('lui', texte);
  if (compteur) compteur.textContent = `${fin.restant} sur 5 aujourd’hui`;
  const pied = el('div', { class: 'rang' });
  const encore = (libelle, vers) => el('button', { onclick: () => { pied.remove(); demander({ fil, question, niveau: vers, compteur, agir }); } }, libelle);
  if (niveau < fin.niveaux) pied.append(encore('Plus d’aide', niveau + 1));
  if (niveau + 1 < fin.niveaux) pied.append(encore('Voir la solution', fin.niveaux));
  for (const [libelle, signe] of [['Réponse utile', '👍'], ['Réponse fausse', '👎']]) {
    pied.append(el('button', { 'aria-label': libelle, title: libelle, onclick: (e) => { e.currentTarget.parentNode.querySelectorAll('[aria-label]').forEach(b => b.remove()); pied.append(el('span', { class: 'muet' }, 'Merci, c’est noté.')); } }, signe));
  }
  suite.append(pied);
  return true;
}

async function* flux(body) {
  const lecteur = body.pipeThrough(new TextDecoderStream()).getReader();
  for (let un = await lecteur.read(); !un.done; un = await lecteur.read()) yield un.value;
}

function correction(un, agir) {
  const etat = el('span', { class: 'muet' }, 'Compilation vérifiée (simulée)');
  const bouton = el('button', { class: 'fort' }, 'Appliquer');
  let faite = false;
  bouton.addEventListener('click', () => {
    faite = !faite;
    agir.changer?.(un.ligne, faite ? un.apres : un.avant);
    bouton.textContent = faite ? 'Annuler' : 'Appliquer';
    bouton.className = faite ? '' : 'fort';
    etat.textContent = faite ? 'Correction appliquée' : 'Correction annulée';
  });
  return el('div', { class: 'diff' }, el('div', { class: 'moins' }, `− ${un.avant}`), el('div', { class: 'plus' }, `+ ${un.apres}`), el('div', { class: 'rang' }, bouton, etat));
}

/** Le bandeau de la maquette, qui ne fait pas partie du site. */
export function bandeau() {
  const autre = pas => lesCas.find(un => un.id === (cas?.id ?? 0) + pas);
  const lien = (un, libelle) => un && el('a', { href: `${un.page}.html?cas=${un.id}` }, libelle);
  document.body.prepend(el('div', { class: 'demo' }, el('b', {}, cas ? `Cas ${cas.id} · ${cas.titre}` : 'Essai libre'),
    el('label', {}, el('input', { type: 'checkbox', id: 'visiteur' }), 'Sans compte'), el('label', {}, el('input', { type: 'checkbox', id: 'panne' }), 'IA en panne'),
    lien(autre(-1), '← Précédent'), el('a', { href: '/' }, 'Tous les cas'), lien(autre(1), 'Suivant →')));
}
