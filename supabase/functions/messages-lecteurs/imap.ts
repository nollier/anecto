// Lecture seule d'une boîte IMAP, réduite à ce qu'il faut ici : se connecter,
// lister les messages récents, en lire quelques-uns.
//
// EXAMINE au lieu de SELECT, BODY.PEEK au lieu de BODY : rien n'est marqué
// comme lu, déplacé ni supprimé dans la boîte.

export interface Connexion {
  read(tampon: Uint8Array): Promise<number | null>;
  write(octets: Uint8Array): Promise<number>;
}

interface Reponse {
  texte: string;
  litteraux: Uint8Array[];
}

export interface MessageBrut {
  /** UIDVALIDITY et UID : stable tant que la boîte n'est pas recréée. */
  cle: string;
  brut: Uint8Array;
}

const MOIS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `25-Dec-2026`, le format de date d'IMAP. */
export function dateImap(date: Date): string {
  return `${date.getUTCDate()}-${MOIS[date.getUTCMonth()]}-${date.getUTCFullYear()}`;
}

function citer(valeur: string): string {
  if (/[\r\n\0]/.test(valeur)) throw new Error('Identifiant IMAP invalide.');
  return `"${valeur.replace(/(["\\])/g, '\\$1')}"`;
}

export class ClientImap {
  private tampon = new Uint8Array(0);
  private numero = 0;
  private readonly connexion: Connexion;

  constructor(connexion: Connexion) {
    this.connexion = connexion;
  }

  private async remplir(): Promise<void> {
    const morceau = new Uint8Array(32768);
    const lus = await this.connexion.read(morceau);
    if (lus === null) throw new Error('Connexion IMAP fermée par le serveur.');
    const suite = new Uint8Array(this.tampon.length + lus);
    suite.set(this.tampon);
    suite.set(morceau.subarray(0, lus), this.tampon.length);
    this.tampon = suite;
  }

  private prendre(taille: number): Uint8Array {
    const pris = this.tampon.slice(0, taille);
    this.tampon = this.tampon.slice(taille);
    return pris;
  }

  private async ligne(): Promise<string> {
    for (;;) {
      const fin = this.tampon.indexOf(10);
      if (fin >= 0) return new TextDecoder().decode(this.prendre(fin + 1)).replace(/\r?\n$/, '');
      await this.remplir();
    }
  }

  /** Une réponse complète : une ligne `{n}` est suivie de n octets bruts. */
  private async reponse(): Promise<Reponse> {
    let texte = '';
    const litteraux: Uint8Array[] = [];
    for (;;) {
      const ligne = await this.ligne();
      texte += ligne;
      const taille = ligne.match(/\{(\d+)\}$/);
      if (!taille) return { texte, litteraux };
      while (this.tampon.length < Number(taille[1])) await this.remplir();
      litteraux.push(this.prendre(Number(taille[1])));
    }
  }

  private async commande(nom: string, commande: string): Promise<Reponse[]> {
    const etiquette = `A${++this.numero}`;
    const octets = new TextEncoder().encode(`${etiquette} ${commande}\r\n`);
    for (let i = 0; i < octets.length; ) i += await this.connexion.write(octets.subarray(i));

    const reponses: Reponse[] = [];
    for (;;) {
      const r = await this.reponse();
      if (!r.texte.startsWith(`${etiquette} `)) {
        reponses.push(r);
        continue;
      }
      // `nom`, jamais `commande` : celle de LOGIN contient le mot de passe.
      if (!r.texte.startsWith(`${etiquette} OK`)) {
        throw new Error(`IMAP ${nom} refusé : ${r.texte.slice(etiquette.length + 1, 200)}`);
      }
      return reponses;
    }
  }

  async ouvrir(utilisateur: string, motDePasse: string): Promise<string> {
    const accueil = await this.reponse();
    if (!accueil.texte.startsWith('* OK')) throw new Error('Serveur IMAP indisponible.');
    await this.commande('LOGIN', `LOGIN ${citer(utilisateur)} ${citer(motDePasse)}`);
    const boite = await this.commande('EXAMINE', 'EXAMINE INBOX');
    const validite = boite.map((r) => r.texte.match(/UIDVALIDITY (\d+)/)?.[1]).find(Boolean);
    if (!validite) throw new Error('IMAP : UIDVALIDITY absent.');
    return validite;
  }

  async depuis(date: Date): Promise<number[]> {
    const reponses = await this.commande('SEARCH', `UID SEARCH SINCE ${dateImap(date)}`);
    return reponses
      .filter((r) => /^\* SEARCH/i.test(r.texte))
      .flatMap((r) => r.texte.split(' ').slice(2).filter(Boolean).map(Number))
      .sort((a, b) => a - b);
  }

  /** Les `octetsMax` premiers octets du message ; null s'il a disparu. */
  async lire(uid: number, octetsMax: number): Promise<Uint8Array | null> {
    const reponses = await this.commande('FETCH', `UID FETCH ${uid} (UID BODY.PEEK[]<0.${octetsMax}>)`);
    return reponses.find((r) => r.litteraux.length > 0)?.litteraux[0] ?? null;
  }

  async fermer(): Promise<void> {
    await this.commande('LOGOUT', 'LOGOUT');
  }
}

/** Les messages récents dont la clé n'est pas dans `connus`, du plus ancien au plus récent. */
export async function nouveauxMessages(
  client: ClientImap,
  acces: { utilisateur: string; motDePasse: string },
  options: { depuis: Date; connus: (cles: string[]) => Promise<Set<string>>; max: number; octetsMax: number }
): Promise<{ messages: MessageBrut[]; restants: number }> {
  const validite = await client.ouvrir(acces.utilisateur, acces.motDePasse);
  const uids = await client.depuis(options.depuis);
  const cle = (uid: number) => `${validite}-${uid}`;
  const connus = await options.connus(uids.map(cle));
  const nouveaux = uids.filter((uid) => !connus.has(cle(uid)));

  const messages: MessageBrut[] = [];
  for (const uid of nouveaux.slice(0, options.max)) {
    const brut = await client.lire(uid, options.octetsMax);
    if (brut) messages.push({ cle: cle(uid), brut });
  }
  return { messages, restants: Math.max(0, nouveaux.length - options.max) };
}
