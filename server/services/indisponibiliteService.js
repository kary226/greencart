// Articles déclarés indisponibles par un commerçant : combien rendre au client,
// et quoi lui dire.

const ligne = (item) => (Number(item.priceAtOrder) || 0) * (Number(item.quantity) || 0);

// La remise porte-t-elle sur cet article ? Même règle qu'à la commande :
// un coupon boutique ne remise que les articles (éligibles) de sa boutique.
const concerneParCoupon = (item, coupon) => {
    if (!coupon?.boutiqueId) return true;
    if (String(item.boutiqueId) !== String(coupon.boutiqueId)) return false;
    const eligibles = coupon.eligibleProducts || [];
    return eligibles.length === 0 || eligibles.some((p) => String(p) === String(item.product));
};

/**
 * Montant à rendre pour chaque article nouvellement indisponible : ce que le
 * client a réellement payé pour lui (remise déduite). Si plus aucun article
 * n'est disponible, le dernier reçoit tout le solde, livraison comprise.
 *
 * À appeler AVANT d'augmenter order.refundDue.
 */
export const calculerRemboursements = (order, nouveaux, coupon = null) => {
    const articles = order.items || [];
    const remise = Number(order.discountAmount) || 0;
    const base = articles.filter((i) => concerneParCoupon(i, coupon)).reduce((s, i) => s + ligne(i), 0);
    const sousTotal = articles.reduce((s, i) => s + ligne(i), 0);
    const total = Math.max(0, sousTotal - remise + (Number(order.deliveryPrice) || 0));
    let reste = Math.max(0, total - (Number(order.refundDue) || 0));

    const toutIndisponible = articles.length > 0
        && articles.every((i) => i.availabilityStatus === 'unavailable');

    const lignes = nouveaux.map((item, index) => {
        const part = remise > 0 && base > 0 && concerneParCoupon(item, coupon)
            ? (remise * ligne(item)) / base
            : 0;
        const dernier = toutIndisponible && index === nouveaux.length - 1;
        const montant = dernier ? reste : Math.min(reste, Math.max(0, Math.floor(ligne(item) - part)));
        reste -= montant;
        return { item, montant };
    });

    return { lignes, montant: lignes.reduce((s, l) => s + l.montant, 0), toutIndisponible };
};

/** Notification envoyée au client. */
export const messageIndisponibilite = ({ noms, credite, annulee }) => {
    const rcoins = credite > 0 ? ` ${credite.toLocaleString('fr-FR')} RCOINS ont été crédités sur votre compte.` : '';
    return annulee
        ? { title: 'Commande annulée', body: `Aucun article n'est disponible.${rcoins}` }
        : {
            title: noms.length > 1 ? 'Articles indisponibles' : 'Article indisponible',
            body: `${noms.join(', ')} : indisponible.${rcoins} Le reste de votre commande suit son cours.`,
        };
};

/**
 * Disponibilité partielle : « j'en ai 2 sur 3 ». La ligne est coupée en deux :
 * l'originale garde la quantité disponible, une nouvelle porte le manquant.
 * Tout le reste (collecte, portefeuille, remboursement) travaille par ligne et
 * n'a donc rien à savoir de ce découpage.
 *
 * Retourne la nouvelle ligne (quantité manquante), ou null s'il n'y a rien à
 * couper. Seule une ligne encore en attente peut l'être.
 */
export const separerQuantiteManquante = (order, item, disponible) => {
    const commandee = Number(item.quantity);
    const dispo = Number(disponible);
    if (item.availabilityStatus && item.availabilityStatus !== 'pending') return null;
    if (!Number.isInteger(dispo) || dispo <= 0 || dispo >= commandee) return null;

    const copie = typeof item.toObject === 'function' ? item.toObject() : { ...item };
    delete copie._id;
    item.quantity = dispo;
    order.items.push({ ...copie, quantity: commandee - dispo });
    return order.items[order.items.length - 1];
};

/**
 * Le stock permet-il cette quantité ? Un stock à 0 partout signifie « non
 * suivi » tant que l'article reste marqué en vente : on ne bloque pas.
 */
export const stockSuffisant = (product, couleur, taille, quantite) => {
    if (product.inStock === false) return false;
    if (product.variants?.length) {
        if (!product.variants.some((v) => Number(v.stock) > 0)) return true;
        const variante = product.variants.find((v) =>
            (couleur == null ? v.color == null : v.color === couleur) &&
            (taille == null ? v.size == null : v.size === taille));
        return !variante || quantite <= Number(variante.stock || 0);
    }
    return !(Number(product.stock) > 0) || quantite <= Number(product.stock);
};