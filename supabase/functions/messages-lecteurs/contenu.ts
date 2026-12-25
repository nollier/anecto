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

/**
 * Texte brut en paragraphes HTML : une ligne vide sépare deux paragraphes, un
 * saut simple devient <br>. Jamais `white-space:pre-wrap` : Outlook et Hotmail
 * l'ignorent, et tout le message s'y affichait d'un seul bloc.
 */
export function paragraphes(texte: string, style: string): string {
  const blocs = texte
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n\s*/)
    .map((b) => b.trim())
    .filter(Boolean);
  return blocs
    .map((b, i) => {
      const marge = i === blocs.length - 1 ? '0' : '0 0 14px';
      return `<p style="${style};margin:${marge}">${echapper(b).replace(/\n/g, '<br>')}</p>`;
    })
    .join('\n');
}

/** Le cadre des emails d'Anecto, le même que l'anecdote du jour. */
function cadre(contenu: string): string {
  return `<div style="background:#faf6f2;padding:24px 12px;${POLICE};color:#1a1a1a">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px">
<tr><td style="padding:28px 26px 30px">
<div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1;color:#b3402f;margin-bottom:22px">Anecto</div>
${contenu}
</td></tr>
</table>
</div>`;
}

/** Un encadré titré. En tableau : Outlook ignore les marges internes d'un div. */
function encadre(titre: string, texte: string, fond: string, filet: string): string {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 16px">
<tr><td style="background:${fond};border-left:3px solid ${filet};padding:14px 16px">
<p style="font-size:13px;font-weight:700;color:#666666;margin:0 0 8px">${titre}</p>
${paragraphes(texte, 'font-size:15px;line-height:1.6;color:#333333')}
</td></tr>
</table>`;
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

  const html = cadre(
    messages
      .map(
        (m) => `<p style="font-size:20px;font-weight:700;line-height:1.3;margin:0 0 6px">${echapper(SOURCES[m.source])}${m.sujet ? ` : ${echapper(m.sujet)}` : ''}</p>
<p style="font-size:14px;color:#666666;margin:0 0 18px">${echapper(m.expediteur)}, le ${echapper(date(m.recu_at))}</p>
${encadre('Message reçu', m.message, '#f5f5f5', '#cccccc')}
${m.verification ? encadre('Vérification', m.verification, '#ffffff', '#cccccc') : ''}
${encadre('Réponse proposée', m.brouillon, '#faf6f2', '#b3402f')}
<p style="margin:22px 0 10px"><a href="${echapper(lienReponse(page, m.jeton))}" style="display:inline-block;background:#b3402f;color:#ffffff;font-size:16px;font-weight:700;text-decoration:none;border-radius:12px;padding:14px 24px">Envoyer</a></p>
<p style="font-size:13px;line-height:1.5;color:#666666;margin:0">Le bouton ouvre la réponse, que tu peux corriger. Elle part quand tu confirmes.</p>`
      )
      .join('\n<div style="border-top:1px solid #eeeeee;margin:28px 0"></div>\n')
  );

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
    html: cadre(`${paragraphes(reponse, 'font-size:16px;line-height:1.6;color:#1a1a1a')}
<div style="height:26px;line-height:26px">&nbsp;</div>
${encadre('Ton message', m.message, '#f5f5f5', '#cccccc')}`),
  };
}
