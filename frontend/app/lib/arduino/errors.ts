import { ARDUINO_LIBRARIES, type ArduinoCompileIssue } from '~~/shared/utils/arduino';

const LIB_LIST = ARDUINO_LIBRARIES.join(', ');

/**
 * Translates compiler error codes into plain-language French or English messages,
 * matching the Phase 1 specification's "Erreurs en clair" table.
 */
export function translateCompileError(err: ArduinoCompileIssue, locale: 'fr' | 'en'): string {
  const fr = locale === 'fr';
  switch (err.code) {
    case 'missing-semicolon':
      return fr
        ? 'Il manque un point-virgule (;) à la fin de cette instruction.'
        : 'A semicolon (;) is missing at the end of this statement.';
    case 'not-declared': {
      const name = err.args?.name ?? '?';
      return fr
        ? `Le nom « ${name} » est inconnu ici : variable non déclarée ou faute de frappe.`
        : `The name "${name}" is unknown here: undeclared variable or typo.`;
    }
    case 'expected-brace':
    case 'unexpected-brace':
      return fr
        ? 'Il manque une accolade fermante } (ou accolade en trop).'
        : 'Missing closing brace } (or stray brace).';
    case 'expected-paren':
      return fr
        ? 'Il manque une parenthèse fermante ).'
        : 'Missing closing parenthesis ).';
    case 'missing-header': {
      const header = err.args?.header ?? '?';
      return fr
        ? `La bibliothèque « ${header} » n’est pas disponible. Bibliothèques fournies : ${LIB_LIST}.`
        : `Library "${header}" is not available. Supported libraries: ${LIB_LIST}.`;
    }
    case 'too-few-arguments': {
      const fn = err.args?.fn ?? '';
      return fr
        ? `Il manque une valeur dans l’appel de la fonction ${fn}().`
        : `Too few arguments passed to function ${fn}().`;
    }
    case 'undefined-reference-setup':
    case 'undefined-reference-loop':
      return fr
        ? 'Le programme doit contenir les fonctions setup() et loop().'
        : 'The program must define both setup() and loop().';
    case 'stray-char':
      return fr
        ? 'Caractère interdit détecté, souvent un guillemet typographique copié depuis un document.'
        : 'Stray non-ASCII character found, often a curly quote pasted from a document.';
    case 'lvalue-required':
      return fr
        ? 'Affectation impossible ici. Pour comparer deux valeurs, utilisez ==.'
        : 'Cannot assign here. To compare two values, write ==.';
    case 'sketch-too-big':
      return fr
        ? 'Le programme dépasse la mémoire de la carte (32 256 octets).'
        : 'The program exceeds the board’s memory (32,256 bytes).';
    case 'ram-too-big':
      return fr
        ? 'Les variables du programme dépassent la mémoire vive de la carte (2 048 octets).'
        : 'The program’s variables exceed the board’s RAM (2,048 bytes).';
    case 'forbidden-include':
    case 'forbidden-directive':
      return fr
        ? `Cette inclusion n’est pas autorisée. Bibliothèques fournies : ${LIB_LIST}.`
        : `This include is not allowed. Supported libraries: ${LIB_LIST}.`;
    case 'undefined-reference': {
      const name = err.args?.name ?? '?';
      return fr
        ? `La fonction « ${name} » est annoncée mais jamais écrite.`
        : `Function "${name}" is declared but never defined.`;
    }
    case 'empty-sketch':
      return fr ? 'Le programme est vide.' : 'The program is empty.';
    case 'code-too-long':
      return fr ? 'Le programme dépasse la limite de 100 Ko.' : 'The program exceeds the 100 KB limit.';
    case 'compile-timeout':
      return fr
        ? 'La compilation a pris trop de temps et a été arrêtée. Simplifiez le programme, puis réessayez.'
        : 'Compilation took too long and was stopped. Simplify the program, then retry.';
    case 'compile-killed':
      return fr
        ? 'La compilation demandait trop de mémoire et a été arrêtée.'
        : 'Compilation needed too much memory and was stopped.';
    case 'busy':
      return fr
        ? 'Le service de compilation est très demandé. Réessayez dans un instant.'
        : 'The compilation service is busy. Retry in a moment.';
    default:
      // No translation: the compiler's own message.
      return err.raw;
  }
}
