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