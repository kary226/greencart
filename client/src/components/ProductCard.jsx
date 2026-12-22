import React, { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { useAppContext } from "../context/AppContext";
import { getPresetImageUrl } from "../utils/cloudinaryImage";
import { useBoutiquesPubliques } from "../utils/useBoutiquesPubliques";
import { Store } from "lucide-react";

const LOW_STOCK_THRESHOLD = 5;

const ProductCard = ({ product }) => {
  const { addToWishlist, removeFromWishlist, currency, isInWishlist } = useAppContext();
  const [imgIdx, setImgIdx] = useState(0);
  const [imgLoaded, setImgLoaded] = useState(false);

  // Boutique du produit, pour la mention « Vendu par ». Le hook doit rester
  // avant le retour anticipé ci-dessous (ordre des Hooks).
  const boutiques = useBoutiquesPubliques();

  // [FIX] Les Hooks doivent s'exécuter dans le même ordre à chaque rendu —
  // le useMemo ci-dessous doit rester AVANT ce retour anticipé, sinon React
  // plante ("Rendered fewer hooks than expected") dès qu'un rendu reçoit
  // product=null après un rendu où product était défini.
  const price = product?.price;
  const offerPrice = product?.offerPrice;
  const variants = product?.variants;

  const { displayPrice, discount, totalStock, isOutOfStock, isLowStock } = useMemo(() => {
    if (!product) {
      return { displayPrice: 0, discount: null, totalStock: 0, isOutOfStock: true, isLowStock: false };
    }
    const disc = offerPrice && price ? Math.round(((price - offerPrice) / price) * 100) : null;
    const total = variants?.length > 0
      ? variants.reduce((acc, v) => acc + (v.stock || 0), 0)
      : (product.inStock ? 1 : 0);
    const outOfStock = total === 0;
    const hasRealStock = variants?.length > 0;
    const lowStock = hasRealStock && !outOfStock && total <= LOW_STOCK_THRESHOLD;

    return {
      displayPrice: offerPrice || price,
      discount: disc,
      totalStock: total,
      isOutOfStock: outOfStock,
      isLowStock: lowStock,
    };
  }, [product, price, offerPrice, variants]);

  if (!product) return null;

  const { _id, name, image, category } = product;
  const isWishlisted = isInWishlist ? isInWishlist(_id) : false;
  const images = image || [];
  const mainImg = images[imgIdx] || images[0];

  // ✅ Extraire les couleurs et tailles uniques
  const uniqueColors = variants?.length > 0 
      ? [...new Set(variants.map(v => v.color).filter(Boolean))] 
      : [];

  const uniqueSizes = variants?.length > 0 
      ? [...new Set(variants.map(v => v.size).filter(Boolean))] 
      : [];

  // Limiter à 3 couleurs affichées
  const displayColors = uniqueColors.slice(0, 3);
  const hasMoreColors = uniqueColors.length > 3;

  // Limiter à 3 tailles affichées
  const displaySizes = uniqueSizes.slice(0, 3);
  const hasMoreSizes = uniqueSizes.length > 3;

  const categorySlug = category?.slug || product.categorySlug || "all";

  // Article attribué à une boutique : on en affiche le nom. Les articles de
  // la plateforme (sans boutique) n'ont aucune mention.
  const boutiqueId = product.boutiqueId?._id || product.boutiqueId;
  const boutique = boutiqueId && boutiques ? boutiques.get(String(boutiqueId)) : null;

  // ✅ Déterminer quoi afficher
  const hasColors = uniqueColors.length > 0;
  const hasSizes = uniqueSizes.length > 0;

  return (
    <div className={`sc-card${isOutOfStock ? ' sc-card-out' : ''}`}>
      <Link 
        to={`/products/${categorySlug}/${_id}`} 
        className={`sc-card-img-wrap${isOutOfStock ? ' sc-out-of-stock' : ''}`}
        onMouseEnter={() => images[1] && setImgIdx(1)}
        onMouseLeave={() => setImgIdx(0)}
      >
        {!imgLoaded && mainImg && <div className="sc-skeleton" />}
        
        {mainImg ? (
          <img
            src={getPresetImageUrl(mainImg, "card")}
            alt={name}
            className={`sc-img${imgLoaded ? ' loaded' : ''}`}
            loading="lazy"
            onLoad={() => setImgLoaded(true)}
          />
        ) : (
          <div className="sc-no-img" />
        )}

        {/* Badges */}
        {discount && !isOutOfStock && (
          <span className="sc-badge sc-promo">-{discount}%</span>
        )}
        {isLowStock && !discount && (
          <span className="sc-badge sc-low">+ que {totalStock}</span>
        )}

        {/* Rupture de stock */}
        {isOutOfStock && (
          <div className="sc-out-overlay">
            <span className="sc-out-ribbon">Épuisé</span>
          </div>
        )}

        {/* Wishlist */}
        <button
          className={`sc-wishlist${isWishlisted ? " active" : ""}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            isWishlisted ? removeFromWishlist?.(_id) : addToWishlist?.(_id);
          }}
          aria-label={isWishlisted ? `Retirer ${name} des favoris` : `Ajouter ${name} aux favoris`}
          aria-pressed={isWishlisted}
        >
          {/* Couleurs pilotées par la CSS via currentColor : la règle
              .sc-wishlist.active suffit, plus de hex en dur dans le JSX. */}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
          </svg>
        </button>
      </Link>

      {/* Infos produit */}
      <Link to={`/products/${categorySlug}/${_id}`} className={`sc-info${isOutOfStock ? ' sc-info-out' : ''}`}>
        <p className="sc-name">{name}</p>
        <div className="sc-prices">
          <span className="sc-price">
            {Number(displayPrice).toLocaleString("fr-FR")} {currency}
          </span>
          {offerPrice && price > offerPrice && (
            <span className="sc-old">
              {Number(price).toLocaleString("fr-FR")} {currency}
            </span>
          )}
        </div>

        {/* ✅ AFFICHAGE DES COULEURS OU TAILLES */}
        {!isOutOfStock && (
          <div className="sc-variants-info">
            {/* Cas 1 : Couleurs disponibles */}
            {hasColors && (
              <div className="sc-colors">
                <div className="sc-colors-dots">
                  {displayColors.map((color, idx) => {
                    const variant = product.variants.find(v => v.color === color);
                    const colorCode = variant?.colorCode || '#ccc';
                    return (
                      <span 
                        key={idx} 
                        className="sc-color-dot"
                        style={{ backgroundColor: colorCode }}
                        title={color}
                      />
                    );
                  })}
                </div>
                {hasMoreColors && (
                  <span className="sc-variant-count">+{uniqueColors.length - 3}</span>
                )}
              </div>
            )}

            {/* Cas 2 : Pas de couleurs mais des tailles */}
            {!hasColors && hasSizes && (
              <div className="sc-sizes">
                {displaySizes.map((size, idx) => (
                  <span key={idx} className="sc-size-tag">{size}</span>
                ))}
                {hasMoreSizes && (
                  <span className="sc-variant-count">+{uniqueSizes.length - 3}</span>
                )}
              </div>
            )}
          </div>
        )}
      </Link>

      {/* Vendu par — lien vers la vitrine de la boutique */}
      {boutique && (
        <Link
          to={`/boutique/${boutique._id}`}
          className="flex items-center gap-1.5 min-w-0 px-2 pb-3 -mt-1 text-[11px] leading-tight text-ink-400 hover:text-ramses-600 transition-colors"
          aria-label={`Vendu par ${boutique.nom} — voir la boutique`}
        >
          <Store size={12} className="shrink-0" aria-hidden="true" />
          <span className="truncate">
            Vendu par <span className="font-semibold text-ink-700">{boutique.nom}</span>
          </span>
        </Link>
      )}
    </div>
  );
};

export default ProductCard;