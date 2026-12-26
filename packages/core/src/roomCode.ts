/** No 0/O, 1/I/L or U: codes are read aloud across a noisy room. Matches the database generator. */
export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const ROOM_CODE_LENGTH = 6;
export const DECK_CODE_LENGTH = 10;

export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^0-9A-Z]/g, '');
}

export function isCode(code: string, length: number): boolean {
  return code.length === length && [...code].every((c) => CODE_ALPHABET.includes(c));
}

export type AppLink = { type: 'room' | 'deck'; code: string };

/** Accepts a bare code, an https invitation link or a podcastgame:// link. */
export function parseInvite(input: string): AppLink | null {
  const text = input.trim();
  const m = /(?:^|[/:])(r|d|join|deck)\/([0-9A-Za-z-]{4,24})(?:[/?#\s]|$)/.exec(text);
  const type = m && (m[1] === 'd' || m[1] === 'deck') ? 'deck' : 'room';
  const code = normalizeCode(m ? m[2]! : text);
  if (isCode(code, type === 'deck' ? DECK_CODE_LENGTH : ROOM_CODE_LENGTH)) return { type, code };
  if (!m && isCode(code, DECK_CODE_LENGTH)) return { type: 'deck', code };
  return null;
}

/** `webBase` is empty until the owner has a domain: links then use the app's own scheme. */
export function buildLink(link: AppLink, webBase: string, scheme = 'podcastgame'): string {
  const path = `${link.type === 'room' ? 'r' : 'd'}/${link.code}`;
  return webBase ? `${webBase.replace(/\/+$/, '')}/${path}` : `${scheme}://${path}`;
}
