import React, { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Navigate, Outlet, useNavigate, Link, useLocation } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';
// Mêmes compteurs que la console : /api/console sert aussi le commerçant.
import { useCompteurs } from '../../utils/useCompteurs';
import { useNotificationsStaff } from '../../utils/useNotificationsStaff';
import {
    Home, Package, ShoppingBag, TrendingUp, Wallet, Store, Banknote, Image as ImageIcon,
    LogOut, Loader2, AlertTriangle, Tags, Bell,
} from 'lucide-react';

// Barre du bas : les 5 écrans de tous les jours.
const ONGLETS = [
    { nom: 'Accueil', path: '/commercant/dashboard', icone: Home },
    { nom: 'Articles', path: '/commercant/produits', icone: Package },
    { nom: 'Commandes', path: '/commercant/commandes', icone: ShoppingBag },
    { nom: 'Ventes', path: '/commercant/ventes', icone: TrendingUp },
    { nom: 'Portefeuille', path: '/commercant/portefeuille', icone: Wallet },
];

// Le reste vit dans le menu du profil.
const MENU = [
    { nom: 'Retraits', path: '/commercant/retraits', icone: Banknote },
    { nom: 'Catégories', path: '/commercant/rayons', icone: Tags },
    { nom: 'Bannières', path: '/commercant/bannieres', icone: ImageIcon },
    { nom: 'Ma boutique', path: '/commercant/boutique', icone: Store },
];

const CommercantLayout = () => {
    const { axios } = useAppContext();
    const navigate = useNavigate();
    const location = useLocation();
    const [authorized, setAuthorized] = useState(null);
    const [moi, setMoi] = useState(null);
    const [boutique, setBoutique] = useState(null);
    // « pas encore chargée » ≠ « le serveur n'a pas répondu » : une coupure
    // réseau ne doit pas passer pour « aucune boutique ».
    const [boutiqueEnCours, setBoutiqueEnCours] = useState(true);
    const [erreurBoutique, setErreurBoutique] = useState(null);
    const [menuOuvert, setMenuOuvert] = useState(false);
    const menuRef = useRef(null);

    const { parChemin } = useCompteurs({ actif: authorized === true });
    const notifs = useNotificationsStaff({ actif: authorized === true });

    // L'espace commerçant s'installe comme une application à part (« RAMCI Boutique »).
    useEffect(() => {
        const lien = document.getElementById('lien-manifest');
        if (!lien) return undefined;
        const titre = document.getElementById('titre-appli-ios');
        const avant = lien.getAttribute('href');
        const titreAvant = titre?.getAttribute('content');
        lien.setAttribute('href', '/manifest-commercant.webmanifest');
        titre?.setAttribute('content', 'RAMCI Boutique');
        return () => {
            lien.setAttribute('href', avant || '/manifest.webmanifest');
            titre?.setAttribute('content', titreAvant || 'RAMCI');
        };
    }, []);

    const chargerBoutique = useCallback(async () => {
        setBoutiqueEnCours(true);
        setErreurBoutique(null);
        try {
            const { data } = await axios.get('/api/boutiques/moi');
            if (data.success) setBoutique(data.boutique);
            else setErreurBoutique(data.message || 'Boutique indisponible');
        } catch (error) {
            setErreurBoutique(error.response?.data?.message || error.message);
        } finally {
            setBoutiqueEnCours(false);
        }
    }, [axios]);

    useEffect(() => {
        (async () => {
            try {
                const { data } = await axios.get('/api/staff/is-auth');
                if (data.success && data.staffUser?.role === 'commercant') {
                    setMoi(data.staffUser);
                    setAuthorized(true);
                    await chargerBoutique();
                } else {
                    setAuthorized(false);
                    setBoutiqueEnCours(false);
                }
            } catch (error) {
                console.error('Erreur vérification authentification commerçant:', error);
                setAuthorized(false);
                setBoutiqueEnCours(false);
            }
        })();
    }, [axios, chargerBoutique]);

    // Ferme le menu au changement de page et au clic à côté.
    useEffect(() => { setMenuOuvert(false); }, [location.pathname]);
    useEffect(() => {
        if (!menuOuvert) return undefined;
        const fermer = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOuvert(false); };
        document.addEventListener('mousedown', fermer);
        document.addEventListener('touchstart', fermer);
        return () => { document.removeEventListener('mousedown', fermer); document.removeEventListener('touchstart', fermer); };
    }, [menuOuvert]);

    const deconnexion = async () => {
        try { await axios.get('/api/staff/logout'); } catch { /* best-effort */ }
        navigate('/commercant/connexion');
    };

    if (authorized === null) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-ink-50">
                <Loader2 className="animate-spin text-ramses-600" size={28} />
            </div>
        );
    }
    // L'application installée s'ouvre ici : sans session, on renvoie vers la connexion.
    if (authorized === false) return <Navigate to="/commercant/connexion" replace />;

    const pointMenu = MENU.some((m) => parChemin[m.path]);

    return (
        <div className="min-h-screen bg-ink-50 text-ink-900">
            <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-ink-200/70">
                <div className="max-w-6xl mx-auto h-14 px-4 sm:px-6 flex items-center justify-between gap-3">
                    <Link to="/commercant/dashboard" className="flex items-center gap-2.5 min-w-0 !text-ink-900">
                        <span className="w-8 h-8 rounded-lg bg-ramses-600 grid place-items-center overflow-hidden shrink-0">
                            {boutique?.logo
                                ? <img src={boutique.logo} alt="" className="w-full h-full object-cover" />
                                : <Store size={16} className="text-white" />}
                        </span>
                        <span className="font-display text-[17px] font-semibold tracking-tight truncate">
                            {boutique?.nom || 'Ma boutique'}
                        </span>
                    </Link>

                    <div className="flex items-center gap-1.5 shrink-0">
                    <Link to="/commercant/notifications" aria-label={`Notifications${notifs.nonLues ? `, ${notifs.nonLues} non lues` : ''}`}
                        className="relative w-9 h-9 rounded-full grid place-items-center !text-ink-700 hover:bg-ink-100 transition">
                        <Bell size={19} />
                        {notifs.nonLues > 0 && (
                            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-ramses-600 !text-white text-[10px] font-semibold grid place-items-center ring-2 ring-white tabular-nums">
                                {notifs.nonLues > 9 ? '9+' : notifs.nonLues}
                            </span>
                        )}
                    </Link>
                    <div className="relative shrink-0" ref={menuRef}>
                        <button
                            onClick={() => setMenuOuvert((o) => !o)}
                            aria-label="Menu du compte"
                            aria-expanded={menuOuvert}
                            className="relative w-9 h-9 rounded-full bg-ink-100 text-ink-700 font-semibold text-sm grid place-items-center hover:bg-ink-200 transition"
                        >
                            {moi?.nom?.[0]?.toUpperCase() || 'C'}
                            {pointMenu && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-ramses-600 ring-2 ring-white" />}
                        </button>
                        {menuOuvert && (
                            <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl border border-ink-200 shadow-xl p-1.5">
                                <p className="px-3 pt-2 pb-1.5 text-xs text-ink-400 truncate">{moi?.nom}</p>
                                {MENU.map(({ nom, path, icone: Icone }) => (
                                    <Link key={path} to={path} className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm !text-ink-700 hover:bg-ink-50">
                                        <Icone size={17} className="text-ink-400" />
                                        <span className="flex-1">{nom}</span>
                                        {parChemin[path] ? <span className="w-2 h-2 rounded-full bg-ramses-600" /> : null}
                                    </Link>
                                ))}
                                <div className="my-1 border-t border-ink-100" />
                                <button onClick={deconnexion} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-ramses-700 hover:bg-ramses-50">
                                    <LogOut size={17} /> Déconnexion
                                </button>
                            </div>
                        )}
                    </div>
                    </div>
                </div>
            </header>

            {boutique?.statut === 'suspendue' && (
                <div className="bg-ramses-50 border-b border-ramses-200">
                    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-start gap-2.5 text-sm">
                        <AlertTriangle size={17} className="text-ramses-600 shrink-0 mt-0.5" />
                        <p className="text-ramses-800">
                            <strong>Boutique suspendue.</strong> Vos articles sont masqués et le stock est verrouillé.
                            {boutique.motifSuspension ? ` Motif : ${boutique.motifSuspension}` : ''}
                        </p>
                    </div>
                </div>
            )}

            <main className="pb-28">
                <Outlet context={{ notifs, moi, boutique, setBoutique, boutiqueEnCours, erreurBoutique, rechargerBoutique: chargerBoutique }} />
            </main>

            <nav
                aria-label="Navigation principale"
                className="fixed bottom-0 inset-x-0 z-40 px-3 pointer-events-none"
                style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
            >
                <ul className="pointer-events-auto mx-auto max-w-md grid grid-cols-5 gap-1 bg-white rounded-2xl border border-ink-200/80 shadow-[0_8px_30px_rgba(20,20,30,0.12)] p-1.5">
                    {ONGLETS.map(({ nom, path, icone: Icone }) => (
                        <li key={path}>
                            <NavLink
                                to={path}
                                className={({ isActive }) => `relative flex flex-col items-center gap-0.5 py-2 rounded-xl text-[11px] font-medium transition ${
                                    isActive ? 'bg-ramses-600 !text-white' : '!text-ink-500 hover:bg-ink-50'
                                }`}
                            >
                                <Icone size={20} strokeWidth={2} />
                                <span>{nom}</span>
                                {parChemin[path] ? (
                                    <span className="absolute top-1.5 right-[22%] w-2 h-2 rounded-full bg-ramses-600 ring-2 ring-white" />
                                ) : null}
                            </NavLink>
                        </li>
                    ))}
                </ul>
            </nav>
        </div>
    );
};

export default CommercantLayout;