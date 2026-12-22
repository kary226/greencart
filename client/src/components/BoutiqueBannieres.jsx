import React from 'react';
import { Link } from 'react-router-dom';
import { getPresetImageUrl } from '../utils/cloudinaryImage';

// Bannières d'une vitrine de boutique, pour UN emplacement (haut / milieu / bas).
//
// Une seule bannière occupe toute la largeur. Plusieurs bannières défilent
// horizontalement, avec accroche (scroll-snap) : pas de carrousel animé, pas
// de dépendance, et ça se feuillette au pouce sur mobile.
//
// Le texte (titre / sous-titre) est posé sur un dégradé sombre en bas de
// l'image pour rester lisible quelle que soit la photo téléversée.

const Banniere = ({ banniere, pleineLargeur }) => {
    const contenu = (
        <>
            <img
                src={getPresetImageUrl(banniere.image, 'banner')}
                alt={banniere.titre || ''}
                className="absolute inset-0 w-full h-full object-cover"
                loading="lazy"
            />
            {(banniere.titre || banniere.sousTitre) && (
                <div className="absolute inset-x-0 bottom-0 px-4 sm:px-6 pb-4 pt-12 bg-gradient-to-t from-ink-900/75 via-ink-900/30 to-transparent">
                    {banniere.titre && (
                        <p className="text-white font-bold text-base sm:text-xl leading-tight drop-shadow-sm">
                            {banniere.titre}
                        </p>
                    )}
                    {banniere.sousTitre && (
                        <p className="text-white/85 text-xs sm:text-sm mt-1 leading-snug">
                            {banniere.sousTitre}
                        </p>
                    )}
                </div>
            )}
        </>
    );

    const classes = `relative block overflow-hidden rounded-2xl bg-ink-100 aspect-[2/1] sm:aspect-[3/1] ${
        pleineLargeur ? 'w-full' : 'shrink-0 w-[88%] sm:w-[70%] snap-center'
    }`;

    // Une bannière liée à un article y mène ; sinon elle est informative.
    if (banniere.produitId) {
        return (
            <Link to={`/products/all/${banniere.produitId}`} className={classes}>
                {contenu}
            </Link>
        );
    }
    return <div className={classes}>{contenu}</div>;
};

const BoutiqueBannieres = ({ bannieres, className = '' }) => {
    if (!bannieres || bannieres.length === 0) return null;

    if (bannieres.length === 1) {
        return (
            <div className={className}>
                <Banniere banniere={bannieres[0]} pleineLargeur />
            </div>
        );
    }

    return (
        <div
            className={`flex gap-3 overflow-x-auto snap-x snap-mandatory pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 ${className}`}
            style={{ scrollbarWidth: 'none' }}
        >
            {bannieres.map((b) => (
                <Banniere key={b._id} banniere={b} />
            ))}
        </div>
    );
};

export default BoutiqueBannieres;