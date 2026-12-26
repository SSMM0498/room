/** Words that open a question or a request, in both languages, without accents. */
const OPENINGS = /^(?:(?:qu'|j'|c'|expliqu)|(?:comment|pourquoi|quoi|quel|quelle|quels|quelles|que|qui|a quoi|est-ce|peut-on|puis-je|je|aide|aidez-moi|ecris|ecrivez|montre|montrez|how|why|what|which|where|when|who|can|could|do|does|is|are|i|i'm|help|explain|show|write)(?![a-z]))/;

/** Whether a text typed in the search field is a question for the tutor rather than words to look for. */
export function isQuestion(text: string): boolean {
  const plain = text.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/’/g, '\'');
  return /\?$/.test(plain) || OPENINGS.test(plain) || plain.split(/\s+/).length >= 5;
}

/** Cuts an answer into paragraphs, and each into plain text and `code`. */
export function tutorParagraphs(text: string): Array<Array<{ code: boolean; text: string }>> {
  // The French signs that follow a space stay on the line of their word.
  return text.replace(/ (?=[?!:;»])/g, '\u00A0').split(/\n{2,}/).filter(part => part.trim()).map(part =>
    part.split('`').map((piece, index) => ({ code: index % 2 === 1, text: piece })).filter(piece => piece.text));
}
