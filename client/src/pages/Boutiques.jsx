import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Store } from 'lucide-react';
import SEO from '../components/SEO';
import { useBoutiquesPubliques } from '../utils/useBoutiquesPubliques';
import { getPresetImageUrl } from '../utils/cloudinaryImage';

// Annuaire des boutiques : la boutique principale RAMCI toujours en premier,
// puis celles des commerçants, avec une recherche par nom.

const Pastille = ({ to, nom, sous, logo, principale }) => (
    <Link to={to} className="group flex flex-col items-center text-center gap-2.5 p-2 rounded-2xl !text-ink-900">
        <span className={`w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden grid place-items-center ring-1 transition group-hover:ring-2 ${principale ? 'bg-ramses-600 ring-ramses-600 !text-white' : 'bg-ink-50 ring-ink-200 group-hover:ring-ink-900'}`}>
            {principale
                ? <Store size={40} strokeWidth={1.6} aria-hidden="true" />
                : logo
                ? <img src={logo} alt="" className="w-full h-full object-cover" loading="lazy" />
                : <span className="font-display text-3xl text-ink-300">{nom?.[0]?.toUpperCase()}</span>}
        </span>
        <span className="min-w-0 w-full">
            <span className="block text-sm font-semibold text-ink-900 leading-tight line-clamp-2">{nom}</span>
            {sous && <span className="block text-xs text-ink-400 mt-0.5">{sous}</span>}
        </span>
    </Link>
);

const Boutiques = () => {
    const map = useBoutiquesPubliques();
    const [terme, setTerme] = useState('');

    const liste = useMemo(() => {
        const t = terme.trim().toLowerCase();
        return [...(map?.values() || [])]
            .filter((b) => b.nom?.toLowerCase().includes(t))
            .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    }, [map, terme]);

    const montrePrincipale = !terme.trim() || 'ramci'.includes(terme.trim().toLowerCase());

    return (
        <>
            <SEO title="Boutiques" description="Toutes les boutiques de Ramci." url="https://www.ramci.ci/boutiques" />
            <div className="max-w-5xl mx-auto pt-4 pb-14 px-1">
                <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink-900">Boutiques</h1>

                <div className="relative mt-4 mb-6 max-w-md">
                    <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none" />
                    <input
                        type="search" value={terme} onChange={(e) => setTerme(e.target.value)} placeholder="Rechercher une boutique"
                        className="w-full h-12 pl-11 pr-4 rounded-full border border-ink-200 bg-white text-sm outline-none focus:border-ink-900 focus:ring-2 focus:ring-ink-100 transition"
                    />
                </div>

                {map === null ? (
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-4">
                        {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-36 rounded-2xl bg-ink-100 animate-pulse" />)}
                    </div>
                ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-x-3 gap-y-5">
                        {montrePrincipale && <Pastille to="/products" nom="Ramci" sous="Boutique principale" principale />}
                        {liste.map((b) => (
                            <Pastille
                                key={b._id} to={`/boutique/${b._id}`} nom={b.nom}
                                sous={b.nbArticles ? `${b.nbArticles} article${b.nbArticles > 1 ? 's' : ''}` : null}
                                logo={b.logo ? getPresetImageUrl(b.logo, 'categoryIcon') : null}
                            />
                        ))}
                    </div>
                )}

                {map !== null && liste.length === 0 && !montrePrincipale && (
                    <div className="text-center py-16">
                        <Store size={28} className="mx-auto text-ink-300 mb-2" />
                        <p className="text-sm text-ink-500">Aucune boutique ne porte ce nom.</p>
                    </div>
                )}
            </div>
        </>
    );
};

export default Boutiques;