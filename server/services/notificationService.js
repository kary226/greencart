import NotificationStaff from '../models/NotificationStaff.js';
import PushSubscription from '../models/PushSubscription.js';
import StaffUser from '../models/StaffUser.js';
import webpush from '../configs/webpush.js';

// Service de notifications : boîte de réception + push téléphone.
//
// Règle absolue : une notification ne doit JAMAIS faire échouer l'opération
// métier qui la déclenche (commande, libération de fonds, retrait). Toutes
// les fonctions exportées avalent donc leurs erreurs.
//
// Le serveur tourne en serverless : une promesse non attendue peut être
// coupée à la fin de la requête. On attend donc l'envoi, avec un délai
// maximum pour ne pas ralentir la réponse.

const DELAI_PUSH_MS = 4000;

const pushActive = () => Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

const envoyerPush = async (ids, { titre, corps, lien, type }) => {
    if (!pushActive() || ids.length === 0) return;

    const cibles = ids.map(String);
    // userId : abonnements enregistrés avant l'ajout de staffId.
    const abonnements = await PushSubscription.find({
        $or: [{ staffId: { $in: cibles } }, { userId: { $in: cibles } }],
    }).lean();
    if (!abonnements.length) return;

    const charge = JSON.stringify({ title: titre, body: corps, url: lien, tag: type });

    const envois = abonnements.map(async (sub) => {
        try {
            await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, charge, { TTL: 60 * 60 * 12, urgency: 'high' });
        } catch (erreur) {
            // 404/410 : l'appareil a révoqué l'abonnement (app désinstallée…).
            if (erreur.statusCode === 404 || erreur.statusCode === 410) {
                await PushSubscription.deleteOne({ _id: sub._id });
            } else {
                console.error('Erreur envoi push staff:', erreur.message);
            }
        }
    });

    await Promise.race([
        Promise.allSettled(envois),
        new Promise((resolve) => setTimeout(resolve, DELAI_PUSH_MS)),
    ]);
};

/**
 * Notifie des membres du staff précis.
 * @param {Array} ids  identifiants des destinataires
 * @param {{type:string, titre:string, corps?:string, lien?:string, boutiqueId?:any}} notif
 */
export const notifierStaff = async (ids, notif) => {
    try {
        const destinataires = [...new Set((ids || []).map(String))];
        if (destinataires.length === 0) return;

        const lien = notif.lien || '/commercant/dashboard';
        await NotificationStaff.insertMany(destinataires.map((id) => ({
            destinataireId: id,
            boutiqueId: notif.boutiqueId || null,
            type: notif.type,
            titre: notif.titre,
            corps: notif.corps || '',
            lien,
        })));

        await envoyerPush(destinataires, { ...notif, lien, corps: notif.corps || '' });
    } catch (erreur) {
        console.error('Erreur notifierStaff:', erreur.message);
    }
};

/** Notifie les comptes commerçants actifs d'une boutique. */
export const notifierBoutique = async (boutiqueId, notif) => {
    try {
        if (!boutiqueId) return;
        const comptes = await StaffUser.find({ role: 'commercant', boutiqueId, statut: 'actif' }).select('_id').lean();
        await notifierStaff(comptes.map((c) => c._id), { ...notif, boutiqueId });
    } catch (erreur) {
        console.error('Erreur notifierBoutique:', erreur.message);
    }
};

export const fcfa = (n) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR')} FCFA`;
export const refCommande = (order) => String(order?._id || '').slice(-6).toUpperCase();