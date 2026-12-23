import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAppContext } from '../context/AppContext';
import ProductCard from '../components/ProductCard';
import BoutiqueBannieres from '../components/BoutiqueBannieres';
import SEO from '../components/SEO';
import { getPresetImageUrl } from '../utils/cloudinaryImage';
import { Store, MapPin, PackageSearch, ChevronLeft } from 'lucide-react';

// Vitrine publique d'une boutique : son identité, puis tous ses articles.
//
// Parti pris : la page appartient au CATALOGUE. L'en-tête reste sobre (pas de
// couleur d'accent propre au commerçant) et la grille est exactement celle
// des autres listes du site — un client qui arrive ici depuis une fiche
// produit ne doit pas avoir l'impression d'avoir changé de site.
//
// Le commerçant s'exprime uniquement par ses BANNIÈRES, posées à trois
// endroits : en haut sous l'en-tête, au milieu de la grille, en bas.

const Squelette = () => (
    <div className="max-w-7xl mx-auto pt-6 pb-12">
        <div className="flex items-center gap-4 mb-6">
            <div className="w-16 h-16 rounded-2xl bg-ink-100 animate-pulse" />
            <div className="flex-1 space-y-2">
                <div className="h-6 w-1/2 rounded-lg bg-ink-100 animate-pulse" />
                <div className="h-3.5 w-1/3 rounded-lg bg-ink-100 animate-pulse" />
            </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 md:gap-5">
            {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="aspect-[3/4] rounded-2xl bg-ink-100 animate-pulse" />
            ))}
        </div>
    </div>
);

const BoutiqueVitrine = () => {
    const { id } = useParams();
    const { axios } = useAppContext();

    const [boutique, setBoutique] = useState(null);
    const [produits, setProduits] = useState([]);
    const [chargement, setChargement] = useState(true);
    const [introuvable, setIntrouvable] = useState(false);
    const [descriptionDepliee, setDescriptionDepliee] = useState(false);
    const [bannieres, setBannieres] = useState([]);
    const [rayons, setRayons] = useState([]);
    const [rayonActif, setRayonActif] = useState(null);

    useEffect(() => {
        let annule = false;

        (async () => {
            setChargement(true);
            setIntrouvable(false);
            try {
                const { data } = await axios.get(`/api/boutiques/${id}`);
                if (annule) return;
                if (data.success) {
                    setBoutique(data.boutique);
                    setProduits(data.produits || []);
                    setRayons(data.rayons || []);
                    setRayonActif(null);
                } else {
                    setIntrouvable(true);
                }
            } catch {
                if (!annule) setIntrouvable(true);
            } finally {
                if (!annule) setChargement(false);
            }
        })();

        return () => { annule = true; };
    }, [axios, id]);

    // Bannières : un confort, jamais bloquant. Si l'appel échoue, la vitrine
    // s'affiche simplement sans elles.
    useEffect(() => {
        let annule = false;
        setBannieres([]);
        (async () => {
            try {
                const { data } = await axios.get(`/api/commercant/vitrine/${id}/bannieres`);
                if (!annule && data.success) setBannieres(data.bannieres || []);
            } catch {
                /* vitrine sans bannières */
            }
        })();
        return () => { annule = true; };
    }, [axios, id]);

    // Remonter en haut quand on arrive depuis une fiche produit.
    useEffect(() => { window.scrollTo(0, 0); }, [id]);

    if (chargement) return <Squelette />;

    if (introuvable || !boutique) {
        return (
            <div className="max-w-7xl mx-auto pt-6 pb-12">
                <div className="text-center py-16 px-6">
                    <div className="w-16 h-16 rounded-full bg-ink-50 flex items-center justify-center mx-auto mb-4">
                        <Store size={26} className="text-ink-400" />
                    </div>
                    <p className="rs-h2 mb-1.5">Boutique indisponible</p>
                    <p className="text-[13px] text-ink-400 mb-6 max-w-[320px] mx-auto">
                        Cette boutique n'existe plus ou n'est pas accessible pour le moment.
                    </p>
                    <Link to="/products" className="rs-btn rs-btn--primary">Voir tous les articles</Link>
                </div>
            </div>
        );
    }

    // Les zones sont peuplées côté serveur (nom de ville / commune) : c'est
    // l'information la plus utile à un acheteur qui hésite — « est-ce qu'ils
    // livrent chez moi ? ».
    const zones = (boutique.zonesLivraison || [])
        .map((z) => z.communeId?.name || z.cityId?.name)
        .filter(Boolean);
    const zonesAffichees = zones.slice(0, 3);
    const zonesRestantes = zones.length - zonesAffichees.length;

    const bannieresDe = (emplacement) => bannieres.filter((b) => b.emplacement === emplacement);
    const bannieresHaut = bannieresDe('haut');
    const bannieresMilieu = bannieresDe('milieu');
    const bannieresBas = bannieresDe('bas');

    // Catégories de la boutique : seulement celles qui contiennent au moins
    // un article en vente, pour ne jamais mener à une page vide.
    const nbParRayon = new Map();
    produits.forEach((p) => { if (p.rayonId) nbParRayon.set(String(p.rayonId), (nbParRayon.get(String(p.rayonId)) || 0) + 1); });
    const rayonsVisibles = rayons.filter((r) => nbParRayon.get(String(r._id)));
    const tousProduits = produits;
    const produitsAffiches = rayonActif ? tousProduits.filter((p) => String(p.rayonId) === String(rayonActif)) : tousProduits;

    // La bannière « milieu » s'insère entre deux rangées d'articles. Sur une
    // petite boutique elle n'aurait plus de milieu : elle passe alors en bas.
    const COUPURE = 6;
    const grilleHaute = bannieresMilieu.length > 0 && produitsAffiches.length > COUPURE ? produitsAffiches.slice(0, COUPURE) : produitsAffiches;
    const grilleBasse = bannieresMilieu.length > 0 && produitsAffiches.length > COUPURE ? produitsAffiches.slice(COUPURE) : [];
    const bannieresFin = bannieresMilieu.length > 0 && produitsAffiches.length <= COUPURE
        ? [...bannieresMilieu, ...bannieresBas]
        : bannieresBas;

    const description = boutique.description?.trim();
    const descriptionLongue = (description?.length || 0) > 150;
    const rayonCourant = rayons.find((r) => String(r._id) === String(rayonActif));

    return (
        <>
            <SEO
                title={boutique.nom}
                description={description || `Découvrez les articles de ${boutique.nom} sur Ramci.`}
                keywords={`${boutique.nom}, boutique, Ramci, Abidjan`}
                url={`https://www.ramci.ci/boutique/${boutique._id}`}
            />

            <div className="max-w-7xl mx-auto pt-3 pb-12">
                <Link to="/boutiques" className="inline-flex items-center gap-1 text-[13px] text-ink-400 hover:text-ink-800 transition mb-2 -ml-1 min-h-[44px]">
                    <ChevronLeft size={16} /> Boutiques
                </Link>

                {/* Identité : un grand nom, une description lisible. */}
                <header className="mb-6 sm:mb-8">
                    <div className="flex items-center gap-4 sm:gap-5">
                        <div className="w-[72px] h-[72px] sm:w-24 sm:h-24 rounded-full bg-ink-50 ring-1 ring-ink-200 overflow-hidden shrink-0 grid place-items-center">
                            {boutique.logo ? (
                                <img src={getPresetImageUrl(boutique.logo, 'thumbnail')} alt={`Logo de ${boutique.nom}`} className="w-full h-full object-cover" width={96} height={96} />
                            ) : (
                                <span className="font-display text-3xl text-ink-300" aria-hidden="true">{boutique.nom?.[0]?.toUpperCase() || 'B'}</span>
                            )}
                        </div>
                        <div className="min-w-0">
                            <h1 className="font-display text-[26px] sm:text-4xl font-semibold leading-[1.1] tracking-tight text-ink-900 break-words">{boutique.nom}</h1>
                            <p className="text-sm text-ink-500 mt-1.5">
                                {produits.length} article{produits.length > 1 ? 's' : ''}
                                {zonesAffichees.length > 0 && (
                                    <span className="inline-flex items-center gap-1 ml-3 align-middle">
                                        <MapPin size={14} className="text-ink-400" aria-hidden="true" />
                                        {zonesAffichees.join(', ')}{zonesRestantes > 0 ? ` +${zonesRestantes}` : ''}
                                    </span>
                                )}
                            </p>
                        </div>
                    </div>

                    {description && (
                        <div className="mt-4 sm:mt-5 max-w-2xl">
                            <p className={`text-[15px] leading-7 text-ink-600 ${descriptionLongue && !descriptionDepliee ? 'line-clamp-3' : ''}`}>
                                {description}
                            </p>
                            {descriptionLongue && (
                                <button type="button" onClick={() => setDescriptionDepliee((v) => !v)} className="text-sm font-semibold text-ink-900 underline underline-offset-4 decoration-ink-300 min-h-[44px]">
                                    {descriptionDepliee ? 'Réduire' : 'Lire la suite'}
                                </button>
                            )}
                        </div>
                    )}
                </header>

                <BoutiqueBannieres bannieres={bannieresHaut} className="mb-6" />

                {/* Catégories du commerçant : Tous + une pastille ronde par catégorie. */}
                {rayonsVisibles.length > 0 && (
                    <nav aria-label="Catégories de la boutique" className="-mx-4 px-4 sm:mx-0 sm:px-0 mb-5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        <ul className="flex gap-4 sm:gap-5 w-max">
                            {[{ _id: null, nom: 'Tout', image: null }, ...rayonsVisibles].map((r) => {
                                const actif = String(rayonActif) === String(r._id);
                                return (
                                    <li key={r._id || 'tout'}>
                                        <button type="button" onClick={() => setRayonActif(r._id)} aria-pressed={actif} className="flex flex-col items-center gap-2 w-[76px] sm:w-24 group">
                                            <span className={`w-[68px] h-[68px] sm:w-20 sm:h-20 rounded-full overflow-hidden grid place-items-center border-2 transition ${actif ? 'border-ramses-600' : 'border-transparent ring-1 ring-ink-200 group-hover:ring-ink-400'} ${r._id ? 'bg-ink-50' : 'bg-ink-900 text-white'}`}>
                                                {r.image
                                                    ? <img src={getPresetImageUrl(r.image, 'categoryIcon')} alt="" className="w-full h-full object-cover" />
                                                    : r._id
                                                        ? <span className="font-display text-xl text-ink-400">{r.nom?.[0]?.toUpperCase()}</span>
                                                        : <span className="text-sm font-semibold">Tout</span>}
                                            </span>
                                            <span className={`text-xs leading-tight text-center line-clamp-2 ${actif ? 'font-semibold text-ink-900' : 'text-ink-600'}`}>{r._id ? r.nom : 'Tous les articles'}</span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </nav>
                )}

                {rayonCourant && (
                    <p className="text-sm text-ink-500 mb-3">
                        <strong className="text-ink-900">{rayonCourant.nom}</strong> · {produitsAffiches.length} article{produitsAffiches.length > 1 ? 's' : ''}
                    </p>
                )}

                {produitsAffiches.length === 0 ? (
                    <div className="text-center py-16 px-6">
                        <div className="w-16 h-16 rounded-full bg-ink-50 flex items-center justify-center mx-auto mb-4">
                            <PackageSearch size={26} className="text-ink-400" />
                        </div>
                        <p className="rs-h2 mb-1.5">Aucun article pour l'instant</p>
                        <p className="text-[13px] text-ink-400 mb-6 max-w-[320px] mx-auto">Revenez plus tard.</p>
                        <Link to="/products" className="rs-btn rs-btn--secondary">Voir tous les articles</Link>
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 md:gap-5">
                            {grilleHaute.map((product) => (<ProductCard key={product._id} product={product} />))}
                        </div>
                        {grilleBasse.length > 0 && (
                            <>
                                <BoutiqueBannieres bannieres={bannieresMilieu} className="my-6" />
                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 md:gap-5">
                                    {grilleBasse.map((product) => (<ProductCard key={product._id} product={product} />))}
                                </div>
                            </>
                        )}
                    </>
                )}

                <BoutiqueBannieres bannieres={bannieresFin} className="mt-8" />
            </div>
        </>
    );
};

export default BoutiqueVitrine;