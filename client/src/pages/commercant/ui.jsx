import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, X, ChevronLeft } from 'lucide-react';
import BoutiqueIndisponible from './BoutiqueIndisponible';

// Petits éléments communs à tout l'espace commerçant : même look partout,
// et chaque page reste courte.

export const fcfa = (n) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR')} FCFA`;
export const nombre = (n) => (Number(n) || 0).toLocaleString('fr-FR');

export const Chargement = () => (
    <div className="flex justify-center py-24">
        <Loader2 className="animate-spin text-ramses-600" size={26} />
    </div>
);

// Garde commune : chargement de la boutique / boutique indisponible.
export const GardeBoutique = ({ ctx, children }) => {
    if (ctx.boutiqueEnCours) return <Chargement />;
    if (!ctx.boutique) {
        return <div className="py-10"><BoutiqueIndisponible erreur={ctx.erreurBoutique} onRetry={ctx.rechargerBoutique} /></div>;
    }
    return children;
};

export const Page = ({ titre, action, retour, etroit = false, children }) => (
    <div className={`${etroit ? 'max-w-2xl' : 'max-w-6xl'} mx-auto px-4 sm:px-6 pt-5 pb-8`}>
        {retour && (
            <Link to={retour} className="inline-flex items-center gap-1 text-sm !text-ink-500 hover:!text-ink-800 mb-2 -ml-1">
                <ChevronLeft size={16} /> Retour
            </Link>
        )}
        <div className="flex items-center justify-between gap-3 mb-4">
            <h1 className="font-display text-[22px] font-semibold text-ink-900 tracking-tight">{titre}</h1>
            {action}
        </div>
        {children}
    </div>
);

export const Carte = ({ className = '', children }) => (
    <div className={`bg-white rounded-2xl border border-ink-200/80 ${className}`}>{children}</div>
);

const TONS = {
    ok: 'bg-ok-50 text-ok-500',
    warn: 'bg-warn-50 text-warn-500',
    rouge: 'bg-ramses-50 text-ramses-700',
    gris: 'bg-ink-100 text-ink-500',
    info: 'bg-blue-50 text-blue-700',
};
export const Pastille = ({ ton = 'gris', children }) => (
    <span className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${TONS[ton] || TONS.gris}`}>
        {children}
    </span>
);

export const Vide = ({ icone: Icone, titre, texte }) => (
    <div className="py-14 px-6 text-center">
        {Icone && <Icone size={30} className="mx-auto text-ink-300 mb-3" />}
        <p className="text-sm font-medium text-ink-700">{titre}</p>
        {texte && <p className="text-[13px] text-ink-400 mt-1">{texte}</p>}
    </div>
);

export const Bouton = ({ variante = 'primaire', className = '', children, ...props }) => {
    const styles = {
        primaire: 'bg-ramses-600 text-white hover:bg-ramses-700',
        doux: 'bg-ink-100 text-ink-700 hover:bg-ink-200',
        contour: 'bg-white border border-ink-200 text-ink-700 hover:bg-ink-50',
        danger: 'bg-white border border-ramses-200 text-ramses-700 hover:bg-ramses-50',
    };
    return (
        <button
            {...props}
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 h-11 text-sm font-medium transition active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none ${styles[variante]} ${className}`}
        >
            {children}
        </button>
    );
};

export const Champ = ({ label, aide, children }) => (
    <label className="block">
        {label && <span className="block text-[13px] font-medium text-ink-700 mb-1.5">{label}</span>}
        {children}
        {aide && <span className="block text-xs text-ink-400 mt-1">{aide}</span>}
    </label>
);

export const classeChamp =
    'w-full h-11 px-3.5 rounded-xl border border-ink-200 bg-white text-base sm:text-sm outline-none transition focus:border-ramses-500 focus:ring-2 focus:ring-ramses-100';

// Fenêtre : feuille qui monte du bas sur mobile, boîte centrée sur grand écran.
export const Feuille = ({ titre, sousTitre, onClose, pied, children }) => {
    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        const avant = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = avant; };
    }, [onClose]);

    return (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true">
            <button type="button" aria-label="Fermer" onClick={onClose} className="absolute inset-0 bg-ink-900/40" />
            <div className="relative bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl max-h-[88vh] flex flex-col shadow-2xl">
                <div className="px-5 pt-4 pb-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <h3 className="font-display text-lg font-semibold text-ink-900">{titre}</h3>
                        {sousTitre && <p className="text-[13px] text-ink-400 truncate">{sousTitre}</p>}
                    </div>
                    <button onClick={onClose} className="p-2 -mr-2 rounded-xl text-ink-400 hover:bg-ink-100" aria-label="Fermer">
                        <X size={18} />
                    </button>
                </div>
                <div className="px-5 pb-4 overflow-y-auto">{children}</div>
                {pied && (
                    <div className="px-5 pt-3 border-t border-ink-100" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
                        {pied}
                    </div>
                )}
            </div>
        </div>
    );
};