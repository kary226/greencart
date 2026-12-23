import React, { useState } from 'react';
import { Store, Loader2, RefreshCw } from 'lucide-react';

// Affiché quand la boutique n'a pas pu être chargée. Le serveur recrée la
// boutique manquante à la demande : « Réessayer » règle presque tous les cas.
const BoutiqueIndisponible = ({ erreur, onRetry }) => {
    const [enCours, setEnCours] = useState(false);

    const reessayer = async () => {
        setEnCours(true);
        try { await onRetry?.(); } finally { setEnCours(false); }
    };

    return (
        <div className="bg-white rounded-2xl border border-ink-200/80 p-8 text-center max-w-sm mx-4 sm:mx-auto">
            <Store className="mx-auto text-ink-300 mb-3" size={32} />
            <h3 className="text-base font-semibold text-ink-800">Boutique indisponible</h3>
            <p className="text-[13px] text-ink-500 mt-1">Impossible de la charger. Réessayez.</p>
            {erreur && <p className="text-xs text-ink-400 mt-2 break-words">{erreur}</p>}
            <button
                onClick={reessayer} disabled={enCours}
                className="mt-5 inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-ramses-600 text-white text-sm font-medium hover:bg-ramses-700 transition disabled:opacity-50"
            >
                {enCours ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />} Réessayer
            </button>
        </div>
    );
};

export default BoutiqueIndisponible;