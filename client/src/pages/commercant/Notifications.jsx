import React, { useEffect, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAppContext } from '../../context/AppContext';
import {
    ShoppingBag, Wallet, Banknote, Package, XCircle, Bell, BellRing, Smartphone, Share, CheckCircle2, Loader2,
} from 'lucide-react';
import { Page, Carte, Bouton, Vide } from './ui';

// Type de notification -> icône et couleur.
const TYPES = {
    nouvelle_commande: { icone: ShoppingBag, classe: 'bg-ramses-50 text-ramses-700' },
    fonds_liberes: { icone: Wallet, classe: 'bg-ok-50 text-ok-500' },
    commande_annulee: { icone: XCircle, classe: 'bg-ink-100 text-ink-500' },
    retrait_payee: { icone: Banknote, classe: 'bg-ok-50 text-ok-500' },
    retrait_en_cours: { icone: Banknote, classe: 'bg-blue-50 text-blue-700' },
    retrait_rejetee: { icone: Banknote, classe: 'bg-ramses-50 text-ramses-700' },
    article_ajoute: { icone: Package, classe: 'bg-blue-50 text-blue-700' },
    test: { icone: BellRing, classe: 'bg-ink-100 text-ink-600' },
};

const depuis = (date) => {
    const s = Math.max(0, (Date.now() - new Date(date).getTime()) / 1000);
    if (s < 60) return "À l'instant";
    if (s < 3600) return `Il y a ${Math.floor(s / 60)} min`;
    if (s < 86400) return `Il y a ${Math.floor(s / 3600)} h`;
    return new Date(date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
};

const estIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

// Carte « recevoir les alertes sur ce téléphone » : un seul état affiché à la fois.
const CarteAlertes = ({ notifs }) => {
    const { isPWAInstalled } = useAppContext();
    const [enCours, setEnCours] = useState(false);

    const activer = async () => {
        setEnCours(true);
        const r = await notifs.activer();
        setEnCours(false);
        if (r.ok) toast.success('Notifications activées');
        else if (r.raison === 'refuse') toast.error('Autorisation refusée');
        else toast.error(r.message || "Impossible d'activer les notifications");
    };
    const essayer = async () => {
        setEnCours(true);
        try {
            const d = await notifs.essayer();
            if (d.success && d.appareils === 0) toast.error('Aucun appareil enregistré. Activez d’abord les notifications.');
            else if (d.success) toast.success('Notification envoyée');
        } catch { toast.error('Envoi impossible'); } finally { setEnCours(false); }
    };

    // iPhone : les notifications ne fonctionnent qu'une fois l'application ajoutée à l'écran d'accueil.
    if (!notifs.peutActiver) {
        return (
            <Carte className="p-4 mb-3">
                <div className="flex items-start gap-3">
                    <Smartphone size={20} className="text-ramses-600 shrink-0 mt-0.5" />
                    <div className="text-sm">
                        <p className="font-semibold">Installez l'application pour être alerté</p>
                        {estIOS() ? (
                            <ol className="mt-2 grid gap-1.5 text-[13px] text-ink-600 list-decimal pl-4">
                                <li>Ouvrez cette page dans <strong>Safari</strong>.</li>
                                <li>Touchez <Share size={13} className="inline -mt-0.5" /> <strong>Partager</strong>.</li>
                                <li>Choisissez <strong>Sur l'écran d'accueil</strong>, puis ouvrez l'application depuis l'icône.</li>
                            </ol>
                        ) : (
                            <p className="mt-1 text-[13px] text-ink-600">Ce navigateur ne gère pas les notifications. Utilisez Chrome, puis choisissez « Installer l'application ».</p>
                        )}
                    </div>
                </div>
            </Carte>
        );
    }

    if (notifs.permission === 'denied') {
        return (
            <Carte className="p-4 mb-3">
                <p className="text-sm font-semibold">Notifications bloquées</p>
                <p className="text-[13px] text-ink-600 mt-1">Autorisez-les dans les réglages du navigateur (cadenas près de l'adresse, ou réglages de l'application), puis revenez ici.</p>
            </Carte>
        );
    }

    if (notifs.abonne) {
        return (
            <Carte className="p-4 mb-3 flex items-center gap-3">
                <CheckCircle2 size={22} className="text-ok-500 shrink-0" />
                <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold">Alertes activées</p>
                    <p className="text-[13px] text-ink-500">Sur cet appareil.</p>
                </div>
                <Bouton variante="contour" className="h-9 px-3" onClick={essayer} disabled={enCours}>Tester</Bouton>
                <button onClick={notifs.desactiver} className="text-[13px] text-ink-400 underline underline-offset-2">Couper</button>
            </Carte>
        );
    }

    return (
        <Carte className="p-4 mb-3">
            <div className="flex items-start gap-3">
                <BellRing size={22} className="text-ramses-600 shrink-0 mt-0.5" />
                <div className="flex-1">
                    <p className="text-sm font-semibold">Soyez alerté en direct</p>
                    <p className="text-[13px] text-ink-500 mt-0.5">Nouvelle commande, paiement reçu, retrait payé.</p>
                    <Bouton className="mt-3 w-full" onClick={activer} disabled={enCours}>
                        {enCours && <Loader2 size={16} className="animate-spin" />} Activer les notifications
                    </Bouton>
                    {!isPWAInstalled && <p className="text-[11px] text-ink-400 mt-2">Astuce : installez aussi l'application pour un accès direct.</p>}
                </div>
            </div>
        </Carte>
    );
};

// Installation de l'application (Android / Chrome) ; l'iPhone passe par « Partager ».
const CarteInstallation = () => {
    const { canInstallPWA, installPWA, isPWAInstalled } = useAppContext();
    if (isPWAInstalled || !canInstallPWA) return null;
    return (
        <Carte className="p-4 mb-3 flex items-center gap-3">
            <Smartphone size={22} className="text-ramses-600 shrink-0" />
            <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">Installer l'application</p>
                <p className="text-[13px] text-ink-500">Une icône sur votre écran d'accueil.</p>
            </div>
            <Bouton className="h-10 px-4" onClick={installPWA}>Installer</Bouton>
        </Carte>
    );
};

const Notifications = () => {
    const { notifs } = useOutletContext();
    const navigate = useNavigate();

    useEffect(() => { notifs.charger(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const ouvrir = (n) => {
        if (!n.lu) notifs.marquerLues([n._id]);
        navigate(n.lien || '/commercant/dashboard');
    };

    return (
        <Page
            titre="Notifications" retour="/commercant/dashboard"
            action={notifs.nonLues > 0 && (
                <button onClick={() => notifs.marquerLues()} className="text-[13px] font-medium !text-ramses-700">Tout marquer lu</button>
            )}
        >
            <CarteAlertes notifs={notifs} />
            <CarteInstallation />

            <Carte className="overflow-hidden">
                {notifs.liste.length === 0 ? (
                    <Vide icone={Bell} titre="Aucune notification" texte="Vos commandes et paiements apparaîtront ici." />
                ) : (
                    <ul className="divide-y divide-ink-100">
                        {notifs.liste.map((n) => {
                            const cfg = TYPES[n.type] || TYPES.test;
                            const Icone = cfg.icone;
                            return (
                                <li key={n._id}>
                                    <button onClick={() => ouvrir(n)} className={`w-full text-left px-4 py-3.5 flex items-start gap-3 transition hover:bg-ink-50 ${n.lu ? '' : 'bg-ramses-50/40'}`}>
                                        <span className={`w-10 h-10 rounded-xl grid place-items-center shrink-0 ${cfg.classe}`}><Icone size={18} /></span>
                                        <span className="min-w-0 flex-1">
                                            <span className="flex items-center gap-2">
                                                <span className={`text-sm ${n.lu ? 'font-medium' : 'font-semibold'} truncate`}>{n.titre}</span>
                                                {!n.lu && <span className="w-2 h-2 rounded-full bg-ramses-600 shrink-0" />}
                                            </span>
                                            {n.corps && <span className="block text-[13px] text-ink-500 mt-0.5">{n.corps}</span>}
                                            <span className="block text-xs text-ink-400 mt-1">{depuis(n.createdAt)}</span>
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </Carte>
            {notifs.encore && (
                <Bouton variante="contour" className="w-full mt-4" onClick={() => notifs.charger(true)} disabled={notifs.chargement}>Voir plus</Bouton>
            )}
        </Page>
    );
};

export default Notifications;