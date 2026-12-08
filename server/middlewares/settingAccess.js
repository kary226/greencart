import authStaff from './authStaff.js';
import { requireAnyPermission } from './permission.js';

/**
 * Contrôle d'accès aux paramètres du site, CLÉ PAR CLÉ.
 *
 * Avant : GET /api/setting/:key était public pour TOUTES les clés, et
 * POST /api/setting/update acceptait n'importe quelle clé dès que l'appelant
 * avait `admin.configure` OU `shein.update`. Conséquences :
 *
 *   · n'importe qui pouvait lire les seuils de double approbation financière
 *     (finance.approval.*, financeApprovalThresholds) — donc savoir sous quel
 *     montant une opération échappe à la seconde validation ;
 *   · un compte assistant_shein (shein.update seulement) pouvait réécrire ces
 *     mêmes seuils, ou n'importe quel autre réglage.
 *
 * Règle maintenant :
 *   · lecture publique : liste blanche explicite, rien d'autre ;
 *   · réglages Shein (préfixe « shein ») : shein.* ou admin.configure ;
 *   · tout le reste : admin.configure uniquement.
 */

// Seules clés lues par la boutique publique (Cart, ProductDetails,
// AppContext). Toute nouvelle clé publique doit être ajoutée ICI, à dessein.
export const CLES_PUBLIQUES = ['return-policy', 'paymentMethodsEnabled', 'colisSheinActif'];

export const estCleShein = (cle) => typeof cle === 'string' && cle.startsWith('shein');

const exigerDroits = (permissions) => (req, res, next) =>
    authStaff(req, res, (err) => {
        if (err) return next(err);
        return requireAnyPermission(permissions)(req, res, next);
    });

export const droitsLecture = (cle) =>
    estCleShein(cle) ? ['admin.configure', 'shein.view', 'shein.update'] : ['admin.configure'];

export const droitsEcriture = (cle) =>
    estCleShein(cle) ? ['admin.configure', 'shein.update'] : ['admin.configure'];

/** GET /:key — public si la clé est sur liste blanche, sinon staff + droit adapté. */
export const lectureSetting = (req, res, next) => {
    const { key } = req.params;
    if (CLES_PUBLIQUES.includes(key)) return next();
    return exigerDroits(droitsLecture(key))(req, res, next);
};

/** POST /update — le droit exigé dépend de la clé écrite, pas seulement de l'appelant. */
export const ecritureSetting = (req, res, next) => {
    const cle = req.body?.key;
    // Un objet comme { "$ne": null } ne doit jamais arriver jusqu'à Mongo.
    if (typeof cle !== 'string' || !cle.trim()) {
        return res.status(400).json({ success: false, message: 'Clé invalide' });
    }
    return exigerDroits(droitsEcriture(cle))(req, res, next);
};