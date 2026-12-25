import { useState, useEffect, useCallback, useRef } from 'react';
import { useAppContext } from '../context/AppContext';

// Notifications du commerçant : boîte de réception + notifications téléphone.
//
//  · « Temps réel » : le serveur envoie une notification push dès qu'un
//    événement survient (nouvelle commande, fonds libérés…). Quand l'app est
//    ouverte, le service worker la prévient aussitôt ; en plus, un relevé
//    léger toutes les 30 s (en pause si l'écran est caché) sert de filet.

const urlBase64ToUint8Array = (base64String) => {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const brut = window.atob(base64);
    return Uint8Array.from([...brut].map((c) => c.charCodeAt(0)));
};

const supporte = () => typeof window !== 'undefined'
    && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export const useNotificationsStaff = ({ actif = true } = {}) => {
    const { axios } = useAppContext();
    const [nonLues, setNonLues] = useState(0);
    const [liste, setListe] = useState([]);
    const [encore, setEncore] = useState(false);
    const [chargement, setChargement] = useState(false);
    const [permission, setPermission] = useState(() => (supporte() ? Notification.permission : 'unsupported'));
    const [abonne, setAbonne] = useState(false);
    const page = useRef(1);

    // Pastille sur l'icône de l'app : suit le nombre de notifications non lues.
    const compteurRecu = useRef(false);
    useEffect(() => {
        if (!compteurRecu.current || !('setAppBadge' in navigator)) return;
        const maj = nonLues > 0 ? navigator.setAppBadge(nonLues) : navigator.clearAppBadge();
        maj.catch(() => {});
    }, [nonLues]);

    const relever = useCallback(async () => {
        try {
            const { data } = await axios.get('/api/notifications/compteur');
            if (data.success) {
                compteurRecu.current = true;
                setNonLues(data.nonLues);
                // Même valeur qu'avant : l'effet ne se relance pas, or le
                // service worker a pu poser une pastille entre-temps.
                if (data.nonLues === 0) navigator.clearAppBadge?.().catch(() => {});
            }
        } catch { /* silencieux : simple relevé */ }
    }, [axios]);

    const charger = useCallback(async (suite = false) => {
        setChargement(true);
        try {
            page.current = suite ? page.current + 1 : 1;
            const { data } = await axios.get(`/api/notifications?page=${page.current}`);
            if (data.success) {
                setListe((prev) => (suite ? [...prev, ...data.notifications] : data.notifications));
                setNonLues(data.nonLues);
                setEncore(data.encore);
            }
        } catch { /* silencieux */ } finally {
            setChargement(false);
        }
    }, [axios]);

    const marquerLues = useCallback(async (ids = null) => {
        setListe((prev) => prev.map((n) => (!ids || ids.includes(n._id) ? { ...n, lu: true } : n)));
        setNonLues((n) => (ids ? Math.max(0, n - ids.length) : 0));
        try { await axios.post('/api/notifications/lues', ids ? { ids } : {}); } catch { relever(); }
    }, [axios, relever]);

    // Relevé régulier + rafraîchissement immédiat au retour sur l'écran / à la réception d'une push.
    useEffect(() => {
        if (!actif) return undefined;
        relever();
        const tick = setInterval(() => { if (document.visibilityState === 'visible') relever(); }, 30_000);
        const retour = () => { if (document.visibilityState === 'visible') relever(); };
        const surMessage = (e) => { if (e.data?.type === 'push-recu') { relever(); } };
        document.addEventListener('visibilitychange', retour);
        navigator.serviceWorker?.addEventListener('message', surMessage);
        return () => {
            clearInterval(tick);
            document.removeEventListener('visibilitychange', retour);
            navigator.serviceWorker?.removeEventListener('message', surMessage);
        };
    }, [actif, relever]);

    const abonnerAppareil = useCallback(async () => {
        const { data: cle } = await axios.get('/api/notifications/cle');
        if (!cle.success) throw new Error(cle.message || 'Notifications indisponibles');
        const registration = await navigator.serviceWorker.ready;
        let souscription = await registration.pushManager.getSubscription();
        if (!souscription) {
            souscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(cle.cle),
            });
        }
        const json = souscription.toJSON();
        await axios.post('/api/notifications/abonner', { subscription: { endpoint: json.endpoint, keys: json.keys } });
        setAbonne(true);
    }, [axios]);

    // Si l'autorisation est déjà donnée : on (ré)enregistre l'appareil discrètement,
    // ce qui répare aussi un abonnement expiré ou réattribué.
    useEffect(() => {
        if (!actif || !supporte() || Notification.permission !== 'granted') return;
        abonnerAppareil().catch(() => {});
    }, [actif, abonnerAppareil]);

    const activer = useCallback(async () => {
        if (!supporte()) return { ok: false, raison: 'non_supporte' };
        const resultat = await Notification.requestPermission();
        setPermission(resultat);
        if (resultat !== 'granted') return { ok: false, raison: 'refuse' };
        try {
            await abonnerAppareil();
            return { ok: true };
        } catch (error) {
            return { ok: false, raison: 'erreur', message: error.message };
        }
    }, [abonnerAppareil]);

    const desactiver = useCallback(async () => {
        try {
            const registration = await navigator.serviceWorker.ready;
            const souscription = await registration.pushManager.getSubscription();
            if (souscription) {
                await axios.post('/api/notifications/desabonner', { endpoint: souscription.endpoint });
                await souscription.unsubscribe();
            }
        } catch { /* on considère l'appareil désabonné */ }
        setAbonne(false);
    }, [axios]);

    const essayer = useCallback(async () => {
        const { data } = await axios.post('/api/notifications/essai');
        return data;
    }, [axios]);

    return {
        nonLues, liste, encore, chargement, charger, marquerLues, relever,
        permission, abonne: abonne || (permission === 'granted'), peutActiver: supporte(), activer, desactiver, essayer,
    };
};