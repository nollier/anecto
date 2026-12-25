// Les deux emails de cette fonction : les brouillons à valider, pour Nico, et
// la réponse, pour le lecteur.

export interface Message {
  jeton: string;
  source: 'retour' | 'idee' | 'email';
  expediteur: string;
  sujet: string | null;
  message: string;
  recu_at: string;
  verification: string | null;
  brouillon: string;
}

const SOURCES: Record<Message['source'], string> = {
  retour: 'Retour sur une anecdote',
  idee: 'Boîte à idées',
  email: 'Email',
};

const POLICE = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";

export function echapper(valeur: string): string {
  return valeur
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Le jeton est dans le fragment : il n'atteint pas le serveur de la page. */
export function lienReponse(page: string, jeton: string): string {
  return `${page}#t=${jeton}`;
}

export function emailBrouillons(messages: Message[], page: string): { sujet: string; texte: string; html: string } {
  const date = (iso: string) => new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' });

  const texte = messages
    .map((m) =>
      [
        `${SOURCES[m.source]}${m.sujet ? ` : ${m.sujet}` : ''}`,
        `De ${m.expediteur}, le ${date(m.recu_at)}`,
        '',
        'Message reçu :',
        m.message,
        ...(m.verification ? ['', 'Vérification :', m.verification] : []),
        '',
        'Réponse proposée :',
        m.brouillon,
        '',
        `Relire et envoyer : ${lienReponse(page, m.jeton)}`,
      ].join('\n')
    )
    .join('\n\n----------\n\n');

  const bloc = (titre: string, corps: string, style: string) =>
    `<div style="margin-top:14px;padding:12px 14px;${style}">
  <div style="font-size:12px;color:#777;margin-bottom:6px">${titre}</div>
  <div style="font-size:15px;line-height:1.5;white-space:pre-wrap">${echapper(corps)}</div>
</div>`;

  const html = `<div style="${POLICE};max-width:600px;margin:0 auto;padding:24px;color:#1a1a1a">
${messages
  .map(
    (m) => `<div style="margin:0 0 32px;padding:0 0 28px;border-bottom:1px solid #eee">
<div style="font-size:17px;font-weight:600">${echapper(SOURCES[m.source])}${m.sujet ? ` : ${echapper(m.sujet)}` : ''}</div>
<div style="font-size:13px;color:#777;margin-top:4px">${echapper(m.expediteur)}, le ${echapper(date(m.recu_at))}</div>
${bloc('Message reçu', m.message, 'background:#f5f5f5')}
${m.verification ? bloc('Vérification', m.verification, 'border:1px solid #eee') : ''}
${bloc('Réponse proposée', m.brouillon, 'background:#faf6f2;border-left:3px solid #b3402f')}
<div style="margin-top:18px"><a href="${echapper(lienReponse(page, m.jeton))}" style="display:inline-block;background:#b3402f;color:#fff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:6px">Envoyer</a></div>
<div style="font-size:12px;color:#777;margin-top:8px">Le bouton ouvre la réponse, que tu peux corriger. Elle part quand tu confirmes.</div>
</div>`
  )
  .join('\n')}
</div>`;

  return {
    sujet:
      messages.length === 1
        ? 'Anecto : un lecteur attend ta réponse'
        : `Anecto : ${messages.length} lecteurs attendent ta réponse`,
    texte,
    html,
  };
}

/** Le message d'origine est cité : le lecteur sait à quoi on répond. */
export function emailReponse(
  m: Pick<Message, 'source' | 'sujet' | 'message'>,
  reponse: string
): { sujet: string; texte: string; html: string } {
  const sujet =
    m.source === 'email' && m.sujet
      ? /^re\s*:/i.test(m.sujet)
        ? m.sujet
        : `Re: ${m.sujet}`
      : 'Anecto : réponse à ton message';
  return {
    sujet: sujet.replace(/[\r\n]+/g, ' ').slice(0, 200),
    texte: `${reponse}\n\nTon message :\n${m.message.split('\n').map((l) => `> ${l}`).join('\n')}`,
    html: `<div style="${POLICE};max-width:520px;margin:0 auto;padding:32px 24px;color:#1a1a1a">
<div style="font-size:16px;line-height:1.6;white-space:pre-wrap">${echapper(reponse)}</div>
<div style="margin-top:28px;padding-left:12px;border-left:3px solid #ddd;color:#777;font-size:14px;line-height:1.5"><div style="margin-bottom:6px">Ton message :</div><div style="white-space:pre-wrap">${echapper(m.message)}</div></div>
</div>`,
  };
}
