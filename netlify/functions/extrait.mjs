/**
 * Envoi de l'extrait (prologue, 10 premières pages).
 *
 * Appelée en POST sur /api/extrait par le formulaire "Recevez le prologue".
 * INDÉPENDANTE de Netlify Forms : aucune collision possible avec
 * submission-created.js, qui ne traite que le formulaire "contact".
 *
 * Prérequis :
 *   - RESEND_API_KEY en variable d'environnement Netlify.
 *   - Le PDF déposé dans /telechargements/ à la racine du dépôt.
 *   - Domaine de l'adresse FROM vérifié dans Resend.
 *
 * Protection contre les robots (décembre 2026) :
 *   - GET  /api/extrait : délivre une petite question et un jeton signé.
 *   - POST /api/extrait : exige le jeton, un délai minimal et la bonne réponse.
 *   - Chaque jeton ne sert qu'une fois.
 *   - Un seul envoi par adresse et par jour, et PLAFOND_JOUR envois au total.
 */

import { createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { getStore } from "@netlify/blobs";

const PLAFOND_JOUR = 15;               // envois maximum par jour, tous visiteurs confondus
const DELAI_MIN_MS = 3000;             // un humain met plus de 3 s à remplir le formulaire
const DELAI_MAX_MS = 2 * 3600 * 1000;  // au-delà, une nouvelle question est posée

const OWNER_EMAIL = "amizeret@gmail.com";
const FROM = "Aurélien Mizeret <hello@aurelienmizeret.com>";

// Chemin du PDF, relatif à la racine du site. L'URL absolue est reconstruite
// à partir du domaine réel de la requête : fonctionne aussi bien sur
// cequeliafaitdenous.com que sur une preview Netlify.
const PDF_FILE = "/telechargements/extrait-livre-9f3c21.pdf.pdf";
const PDF_NAME = "Ce-que-l-IA-fait-de-nous-Prologue.pdf";

const LINKS = {
  site: "https://aurelienmizeret.com/",
  linkedin: "https://www.linkedin.com/in/aur%C3%A9lien-mizeret/",
  whatsapp: "https://wa.me/33619958971",
  youtube: "https://www.youtube.com/@Le_dirigeant_augment%C3%A9",
  events: "https://www.eventbrite.fr/o/121541945462"
};

// ---- Palette (identique à submission-created.js) ----
const C = {
  paper: "#F4F2EA", card: "#FBFAF4", encre: "#152230", texte: "#374553",
  muet: "#67757F", ligne: "#E2DED2", bleu: "#255C82", ambre: "#C99A4A", ivoire: "#F6F3E9"
};

const esc = (s = "") =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
           .replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Enveloppe commune : bandeau + carte centrée, compatible clients mail.
function shell(innerHTML, preheader = "") {
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:${C.paper};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper};padding:28px 12px;">
  <tr><td align="center">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background:${C.card};border:1px solid ${C.ligne};border-radius:18px;overflow:hidden;">
      <tr><td style="background:${C.bleu};padding:22px 32px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="font-family:Georgia,'Times New Roman',serif;font-size:18px;font-weight:600;color:${C.ivoire};">Ce que l'IA fait de nous</td>
          <td align="right" style="font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:rgba(246,243,233,.75);">Aurélien Mizeret</td>
        </tr></table>
      </td></tr>
      <tr><td style="height:4px;background:${C.ambre};"></td></tr>
      <tr><td style="padding:34px 32px 30px 32px;font-family:Arial,Helvetica,sans-serif;color:${C.texte};font-size:15px;line-height:1.6;">
        ${innerHTML}
      </td></tr>
      <tr><td style="padding:18px 32px;border-top:1px solid ${C.ligne};font-family:Arial,Helvetica,sans-serif;font-size:12px;color:${C.muet};">
        Envoyé depuis <a href="${LINKS.site}" style="color:${C.bleu};text-decoration:none;">aurelienmizeret.com</a>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;
}

// ---- Mail au lecteur : le prologue ----
function extraitEmail(pdfUrl) {
  const linkStyle = `color:${C.bleu};text-decoration:none;font-weight:bold;`;
  const inner = `
    <p style="margin:0 0 6px;font-family:Georgia,serif;font-size:24px;color:${C.encre};">Voici le prologue.</p>
    <p style="margin:0 0 18px;">Il est en pièce jointe de ce message. Prenez-le lentement — ce ne sont pas des pages qu'on survole.</p>

    <div style="margin:0 0 26px;padding:18px 22px;background:${C.paper};border-left:3px solid ${C.ambre};border-radius:6px;">
      <div style="font-family:Georgia,serif;font-style:italic;font-size:17px;line-height:1.5;color:${C.encre};">
        « Nous n'aurons pas été remplacés.<br>Nous nous serons absentés. »
      </div>
      <div style="margin-top:10px;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:${C.muet};">Prologue — L'éclaireur</div>
    </div>

    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 26px;"><tr>
      <td style="background:${C.bleu};border-radius:100px;">
        <a href="${pdfUrl}" style="display:inline-block;padding:14px 30px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;color:${C.ivoire};text-decoration:none;">Ouvrir le prologue</a>
      </td>
    </tr></table>

    <p style="margin:0 0 8px;">Si quelque chose vous heurte ou vous parle, répondez simplement à ce message : il arrive directement chez moi, et je lis tout.</p>
    <p style="margin:0 0 8px;">En attendant la sortie, on peut aussi se croiser ici :</p>
    <p style="margin:0 0 24px;line-height:2;">
      <a href="${LINKS.site}" style="${linkStyle}">Le site</a> &nbsp;·&nbsp;
      <a href="${LINKS.linkedin}" style="${linkStyle}">LinkedIn</a> &nbsp;·&nbsp;
      <a href="${LINKS.youtube}" style="${linkStyle}">YouTube</a> &nbsp;·&nbsp;
      <a href="${LINKS.events}" style="${linkStyle}">Mes événements</a>
    </p>

    <p style="margin:0;padding-top:18px;border-top:1px solid ${C.ligne};font-family:Georgia,serif;font-size:15px;color:${C.encre};">
      Aurélien Mizeret<br>
      <span style="font-family:Arial,Helvetica,sans-serif;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:${C.muet};">Consultant · Formateur · Éclaireur</span>
    </p>`;
  return shell(inner, "Le prologue de « Ce que l'IA fait de nous » vous attend en pièce jointe.");
}

// ---- Notification interne ----
function notifEmail(email, when) {
  const inner = `
    <p style="margin:0 0 6px;font-family:Georgia,serif;font-size:22px;color:${C.encre};">Prologue demandé</p>
    <p style="margin:0 0 20px;color:${C.muet};">Nouvelle inscription via le formulaire de la landing page.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td style="padding:10px 0;border-top:1px solid ${C.ligne};font-family:Arial,Helvetica,sans-serif;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:${C.muet};width:130px;">E-mail</td>
        <td style="padding:10px 0;border-top:1px solid ${C.ligne};font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${C.encre};">
          <a href="mailto:${esc(email)}" style="color:${C.bleu};text-decoration:none;">${esc(email)}</a>
        </td>
      </tr>
      <tr>
        <td style="padding:10px 0;border-top:1px solid ${C.ligne};font-family:Arial,Helvetica,sans-serif;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:${C.muet};">Reçu le</td>
        <td style="padding:10px 0;border-top:1px solid ${C.ligne};font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${C.encre};">${esc(when)}</td>
      </tr>
    </table>`;
  return shell(inner, `Prologue demandé — ${email}`);
}

async function send(key, body) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const detail = await res.text();
    console.error("Resend error", res.status, detail);
    return false;
  }
  return true;
}

// ---- Protection contre les robots ----
const NOMBRES = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf"];

const signer = (key, texte) =>
  createHmac("sha256", key).update("extrait:" + texte).digest("base64url");

function nouveauDefi(key) {
  const a = randomInt(2, 10), b = randomInt(2, 10);
  const id = randomUUID(), t = Date.now();
  const sceau = signer(key, `${id}.${t}.${a + b}`);
  return { question: `Combien font ${NOMBRES[a]} plus ${NOMBRES[b]} ?`, jeton: `${id}.${t}.${sceau}` };
}

// Renvoie null si tout est bon, sinon le message à afficher.
function controler(key, jeton, reponse) {
  const [id, t, sceau, reste] = String(jeton || "").split(".");
  const age = Date.now() - Number(t);
  if (!id || !sceau || reste !== undefined || !Number.isFinite(age)) {
    return "Répondez à la petite question pour recevoir les pages.";
  }
  if (age > DELAI_MAX_MS) return "La question a expiré, en voici une nouvelle.";
  const r = String(reponse ?? "").trim();
  if (!/^\d{1,2}$/.test(r)) return "Répondez à la question en chiffres.";
  const attendu = Buffer.from(signer(key, `${id}.${t}.${Number(r)}`));
  const recu = Buffer.from(sceau);
  if (attendu.length !== recu.length || !timingSafeEqual(attendu, recu)) {
    return "Ce n'est pas la bonne réponse, en voici une nouvelle.";
  }
  if (age < DELAI_MIN_MS) return "Un peu trop rapide. Répondez à cette nouvelle question.";
  return null;
}

const json = (corps, status = 200) =>
  Response.json(corps, { status, headers: { "Cache-Control": "no-store" } });

export default async (req) => {
  if (req.method !== "POST" && req.method !== "GET") {
    return new Response("Method not allowed", { status: 405 });
  }

  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.error("RESEND_API_KEY manquante, aucun e-mail envoyé.");
    return json({ error: "configuration" }, 500);
  }

  if (req.method === "GET") return json(nouveauDefi(key));

  let data;
  try {
    data = await req.json();
  } catch {
    data = null;
  }
  if (!data || typeof data !== "object") return json({ error: "Requête illisible." }, 400);

  const refuser = (motif, message) => {
    console.log("Demande refusée :", motif);
    return json({ error: message, defi: nouveauDefi(key) }, 403);
  };

  // Pas de champ piège : le remplissage automatique des navigateurs le complétait
  // et de vrais lecteurs étaient pris pour des robots.

  const email = String(data.email || "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) {
    return json({ error: "Vérifiez votre adresse email." }, 400);
  }

  const refus = controler(key, data.jeton, data.reponse);
  if (refus) return refuser(refus, refus);

  // URL absolue du PDF, déduite du domaine réellement utilisé.
  const pdfUrl = new URL(PDF_FILE, req.url).href;

  // Sans e-mail : le lecteur obtient le PDF à l'écran, personne n'est notifié.
  const lienDirect = (motif) => {
    console.log("Lien direct sans e-mail :", motif);
    return json({ ok: true, envoye: false, pdf: PDF_FILE });
  };

  const jour = new Date().toISOString().slice(0, 10);
  const cle = `envois/${jour}/${signer(key, "adresse:" + email)}`;
  let store;
  try {
    store = getStore({ name: "extrait-protection", consistency: "strong" });
    const id = String(data.jeton).split(".")[0];
    const usage = await store.set(`jetons/${jour}/${id}`, "1", { onlyIfNew: true });
    if (!usage.modified) return refuser("jeton déjà utilisé", "Répondez à cette nouvelle question.");

    const { blobs } = await store.list({ prefix: `envois/${jour}/` });
    if (blobs.length >= PLAFOND_JOUR) return lienDirect("plafond du jour atteint");

    const reservation = await store.set(cle, "1", { onlyIfNew: true });
    if (!reservation.modified) return lienDirect("adresse déjà servie aujourd'hui");
  } catch (e) {
    console.error("Stockage de protection indisponible", e);
    return lienDirect("stockage indisponible");
  }

  const ok = await send(key, {
    from: FROM,
    to: [email],
    reply_to: OWNER_EMAIL,
    subject: "Le prologue — Ce que l'IA fait de nous",
    html: extraitEmail(pdfUrl),
    attachments: [{ filename: PDF_NAME, path: pdfUrl }]
  });

  if (!ok) {
    await store.delete(cle).catch(() => {});
    return json({ error: "L'envoi a échoué. Réessayez, ou écrivez-moi via le formulaire de contact.", defi: nouveauDefi(key) }, 502);
  }

  // Notification pour l'auteur.
  const when = new Date().toLocaleString("fr-FR", {
    dateStyle: "long", timeStyle: "short", timeZone: "Europe/Brussels"
  });
  await send(key, {
    from: FROM,
    to: [OWNER_EMAIL],
    reply_to: email,
    subject: `Prologue demandé — ${email}`,
    html: notifEmail(email, when)
  });

  return json({ ok: true, envoye: true });
};

export const config = { path: "/api/extrait" };
