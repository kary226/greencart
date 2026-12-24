import mongoose from 'mongoose';
import NotificationStaff from '../models/NotificationStaff.js';
import PushSubscription from '../models/PushSubscription.js';
import { notifierStaff } from '../services/notificationService.js';

// Routes de la boîte de notifications du staff (commerçant). L'identité vient
// TOUJOURS du jeton (req.staffUser), jamais du corps de la requête.

// GET /api/notifications?page=1 — liste paginée + compteur
export const listerNotifications = async (req, res) => {
    try {
        const destinataireId = req.staffUser._id;
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limite = 20;

        const [notifications, nonLues] = await Promise.all([
            NotificationStaff.find({ destinataireId })
                .sort('-createdAt').skip((page - 1) * limite).limit(limite + 1).lean(),
            NotificationStaff.countDocuments({ destinataireId, lu: false }),
        ]);
        const encore = notifications.length > limite;
        res.json({ success: true, notifications: notifications.slice(0, limite), nonLues, encore });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// GET /api/notifications/compteur — appelé souvent : volontairement minimal
export const compterNonLues = async (req, res) => {
    try {
        const nonLues = await NotificationStaff.countDocuments({ destinataireId: req.staffUser._id, lu: false });
        res.json({ success: true, nonLues });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// POST /api/notifications/lues — { ids?: [...] } ; sans ids = tout marquer lu
export const marquerLues = async (req, res) => {
    try {
        const filtre = { destinataireId: req.staffUser._id, lu: false };
        const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((i) => mongoose.isValidObjectId(i)) : null;
        if (ids) filtre._id = { $in: ids };
        await NotificationStaff.updateMany(filtre, { $set: { lu: true } });
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// GET /api/notifications/cle — clé publique VAPID (évite de la dupliquer côté client)
export const cleVapid = (req, res) => {
    const cle = process.env.VAPID_PUBLIC_KEY;
    if (!cle) return res.json({ success: false, message: 'Notifications indisponibles pour le moment' });
    res.json({ success: true, cle });
};

// POST /api/notifications/abonner — { subscription: { endpoint, keys } }
export const abonner = async (req, res) => {
    try {
        const { subscription } = req.body || {};
        if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
            return res.status(400).json({ success: false, message: "Données d'abonnement invalides" });
        }
        // Un même appareil ne peut appartenir qu'à un compte : l'endpoint est unique,
        // il est donc réattribué si quelqu'un d'autre se connecte sur ce téléphone.
        await PushSubscription.findOneAndUpdate(
            { endpoint: subscription.endpoint },
            {
                userId: String(req.staffUser._id),
                endpoint: subscription.endpoint,
                keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
                userAgent: req.headers['user-agent'] || '',
            },
            { upsert: true, new: true }
        );
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// POST /api/notifications/essai — envoie une notification de test à soi-même
export const essai = async (req, res) => {
    try {
        const appareils = await PushSubscription.countDocuments({ userId: String(req.staffUser._id) });
        await notifierStaff([req.staffUser._id], {
            type: 'test',
            titre: 'Notifications activées',
            corps: 'Vous recevrez ici vos commandes et vos paiements.',
            lien: '/commercant/notifications',
        });
        res.json({ success: true, appareils });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// POST /api/notifications/desabonner — { endpoint }
export const desabonner = async (req, res) => {
    try {
        const { endpoint } = req.body || {};
        if (!endpoint) return res.status(400).json({ success: false, message: 'Endpoint manquant' });
        await PushSubscription.deleteOne({ endpoint, userId: String(req.staffUser._id) });
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};